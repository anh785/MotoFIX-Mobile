import NetInfo from '@react-native-community/netinfo';
import { Client, type IMessage, type StompSubscription } from '@stomp/stompjs';
import { AppState, type AppStateStatus } from 'react-native';
import { env } from '@/config/env';
import { useAuthStore } from '@/stores/authStore';

export type WsConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

export type StompMessageHandler = (message: IMessage) => void;

interface TopicSubscriptionEntry {
  destination: string;
  handlers: Set<StompMessageHandler>;
  stompSub: StompSubscription | null;
}

const BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000, 15000] as const;
const WS_DEACTIVATE_TIMEOUT_MS = 1500;

async function safeDeactivateClient(
  client: Client,
  timeoutMs = WS_DEACTIVATE_TIMEOUT_MS,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    await Promise.race([
      client.deactivate().catch(() => {}),
      new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          void client.deactivate({ force: true }).catch(() => {});
          resolve();
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeBase64Url(input: string): string {
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  let output = '';
  for (let i = 0; i < padded.length; i += 4) {
    const c1 = BASE64_CHARS.indexOf(padded[i]);
    const c2 = BASE64_CHARS.indexOf(padded[i + 1]);
    const c3 = padded[i + 2] === '=' ? -1 : BASE64_CHARS.indexOf(padded[i + 2]);
    const c4 = padded[i + 3] === '=' ? -1 : BASE64_CHARS.indexOf(padded[i + 3]);
    if (c1 < 0 || c2 < 0) break;
    output += String.fromCharCode((c1 << 2) | (c2 >> 4));
    if (c3 >= 0) output += String.fromCharCode(((c2 & 15) << 4) | (c3 >> 2));
    if (c4 >= 0) output += String.fromCharCode(((c3 & 3) << 6) | c4);
  }
  return output;
}

function isJwtExpiredOrExpiringSoon(token: string, bufferSeconds = 10): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(decodeBase64Url(parts[1])) as { exp?: unknown };
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
      return false;
    }
    return payload.exp * 1000 <= Date.now() + bufferSeconds * 1000;
  } catch {
    return false;
  }
}

/**
 * Native React Native WebSocket/STOMP client ported from MotoFIX-Frontend/src/services/wsClient.ts.
 * Uses native WebSocket /ws (no SockJS), RN binary frame flags, NetInfo + AppState lifecycle.
 */
class MotoFixMobileWsClient {
  private client: Client | null = null;
  private status: WsConnectionStatus = 'idle';
  private statusListeners = new Set<(status: WsConnectionStatus) => void>();
  private reconnectListeners = new Set<() => void>();
  private subscriptions = new Map<string, TopicSubscriptionEntry>();
  private hasConnectedOnce = false;
  private wasDropped = false;
  private authFailureDetected = false;
  private recoveryAttempted = false;
  private suspendedForOfflineAuth = false;
  private reconnectAttempt = 0;
  private authRecoveryHandler: (() => Promise<string | null>) | null = null;
  private lifecycleChain: Promise<void> = Promise.resolve();
  private lifecycleCleanup: (() => void) | null = null;

  getStatus(): WsConnectionStatus {
    return this.status;
  }

  private getCurrentReconnectDelayMs(): number {
    const idx = Math.min(this.reconnectAttempt, BACKOFF_STEPS_MS.length - 1);
    return BACKOFF_STEPS_MS[idx];
  }

  registerAuthRecovery(handler: () => Promise<string | null>): void {
    this.authRecoveryHandler = handler;
  }

  onStatusChange(listener: (status: WsConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  onReconnect(listener: () => void): () => void {
    this.reconnectListeners.add(listener);
    return () => {
      this.reconnectListeners.delete(listener);
    };
  }

  private setStatus(next: WsConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    for (const listener of this.statusListeners) {
      listener(next);
    }
  }

  private createStompClient(): Client {
    const client = new Client({
      brokerURL: env.wsUrl,
      reconnectDelay: BACKOFF_STEPS_MS[0],
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      forceBinaryWSFrames: true,
      appendMissingNULLonIncoming: true,
      beforeConnect: async () => {
        let token = useAuthStore.getState().accessToken;
        const needsRefresh =
          Boolean(token) && (this.authFailureDetected || isJwtExpiredOrExpiringSoon(token!));

        if (needsRefresh && this.authRecoveryHandler) {
          if (this.recoveryAttempted) {
            this.suspendedForOfflineAuth = useAuthStore.getState().status === 'authenticated';
            await client.deactivate();
            this.setStatus(this.suspendedForOfflineAuth ? 'reconnecting' : 'disconnected');
            return;
          }
          this.recoveryAttempted = true;
          token = await this.authRecoveryHandler();
          this.authFailureDetected = false;
        }

        if (!token || useAuthStore.getState().status !== 'authenticated') {
          this.suspendedForOfflineAuth = useAuthStore.getState().status === 'authenticated';
          await client.deactivate();
          this.setStatus(this.suspendedForOfflineAuth ? 'reconnecting' : 'disconnected');
          return;
        }

        this.suspendedForOfflineAuth = false;
        client.connectHeaders = {
          Authorization: `Bearer ${token}`,
        };
      },
      onConnect: () => {
        const reconnectedAfterDrop = this.hasConnectedOnce && this.wasDropped;
        this.hasConnectedOnce = true;
        this.wasDropped = false;
        this.authFailureDetected = false;
        this.recoveryAttempted = false;
        this.suspendedForOfflineAuth = false;
        this.reconnectAttempt = 0;
        client.reconnectDelay = BACKOFF_STEPS_MS[0];
        this.setStatus('connected');
        this.resubscribeAll();

        if (reconnectedAfterDrop) {
          for (const listener of this.reconnectListeners) {
            listener();
          }
        }
      },
      onDisconnect: () => {
        this.clearStompHandles();
        this.setStatus('disconnected');
      },
      onWebSocketClose: (event) => {
        this.clearStompHandles();
        const closeEvent = event as { code?: number; reason?: string } | undefined;
        const reason = (closeEvent?.reason || '').toLowerCase();
        if (closeEvent?.code === 1008 || reason.includes('expired') || reason.includes('invalid')) {
          this.authFailureDetected = true;
        }

        if (
          this.client?.active &&
          useAuthStore.getState().accessToken &&
          useAuthStore.getState().status === 'authenticated'
        ) {
          if (this.hasConnectedOnce) {
            this.wasDropped = true;
          }
          this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, BACKOFF_STEPS_MS.length - 1);
          client.reconnectDelay = this.getCurrentReconnectDelayMs();
          this.setStatus('reconnecting');
        } else {
          this.setStatus(this.suspendedForOfflineAuth ? 'reconnecting' : 'disconnected');
        }
      },
      onStompError: (frame) => {
        const msg = (frame.headers.message || '').toLowerCase();
        if (
          msg.includes('expired') ||
          msg.includes('credential') ||
          msg.includes('accessdenied') ||
          msg.includes('unauthenticated')
        ) {
          this.authFailureDetected = true;
          this.setStatus('reconnecting');
        }
      },
    });

    return client;
  }

  private ensureClient(): Client {
    if (!this.client) {
      this.client = this.createStompClient();
    }
    return this.client;
  }

  connect(): void {
    const state = useAuthStore.getState();
    if (!state.accessToken || state.status !== 'authenticated') return;

    const client = this.ensureClient();
    if (client.active) return;

    this.hasConnectedOnce = false;
    this.wasDropped = false;
    this.authFailureDetected = false;
    this.recoveryAttempted = false;
    this.suspendedForOfflineAuth = false;
    this.ensureLifecycleListeners();
    this.setStatus('connecting');
    client.activate();
  }

  private triggerReconnectNow(): void {
    if (useAuthStore.getState().status !== 'authenticated') return;
    if (!this.client?.active && !this.suspendedForOfflineAuth) return;
    if (this.wasDropped || this.suspendedForOfflineAuth || !this.client?.connected) {
      this.reconnectAttempt = 0;
      this.recoveryAttempted = false;
      this.authFailureDetected = false;
      this.suspendedForOfflineAuth = false;
      if (this.hasConnectedOnce) {
        this.wasDropped = true;
      }
      this.setStatus(this.hasConnectedOnce ? 'reconnecting' : 'connecting');
      this.lifecycleChain = this.lifecycleChain
        .catch(() => {})
        .then(async () => {
          if (this.client) {
            const current = this.client;
            this.client = null;
            await safeDeactivateClient(current);
          }
          if (useAuthStore.getState().status === 'authenticated') {
            const nextClient = this.ensureClient();
            nextClient.activate();
          }
        });
    }
  }

  private ensureLifecycleListeners(): void {
    if (this.lifecycleCleanup) return;

    let wasOnline = true;
    const unsubNet = NetInfo.addEventListener((netState) => {
      const online = netState.isConnected !== false;
      if (!online && wasOnline) {
        wasOnline = false;
        if (this.client?.active || this.suspendedForOfflineAuth) {
          if (this.hasConnectedOnce) this.wasDropped = true;
          this.setStatus('reconnecting');
        }
      } else if (online && !wasOnline) {
        wasOnline = true;
        this.triggerReconnectNow();
      }
    });

    const appSub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        this.triggerReconnectNow();
      }
    });

    this.lifecycleCleanup = () => {
      unsubNet();
      appSub.remove();
      this.lifecycleCleanup = null;
    };
  }

  async disconnect(clearSubscriptions = true): Promise<void> {
    this.lifecycleChain = this.lifecycleChain
      .catch(() => {})
      .then(async () => {
        this.lifecycleCleanup?.();
        this.clearStompHandles();
        if (clearSubscriptions) {
          this.subscriptions.clear();
        }
        this.hasConnectedOnce = false;
        this.wasDropped = false;
        this.authFailureDetected = false;
        this.recoveryAttempted = false;
        this.suspendedForOfflineAuth = false;
        this.reconnectAttempt = 0;

        if (this.client) {
          const current = this.client;
          this.client = null;
          await safeDeactivateClient(current);
        }

        this.setStatus('disconnected');
      });

    return this.lifecycleChain;
  }

  async reconnectWithNewToken(): Promise<void> {
    await this.disconnect(true);
    this.connect();
  }

  refreshAuthIfNeeded(): void {
    if (!this.client || (!this.client.active && !this.suspendedForOfflineAuth)) return;
    const token = useAuthStore.getState().accessToken;
    if (!token) return;
    this.recoveryAttempted = false;
    this.authFailureDetected = false;
    this.client.connectHeaders = {
      Authorization: `Bearer ${token}`,
    };
    if (this.suspendedForOfflineAuth) {
      this.suspendedForOfflineAuth = false;
      this.client.activate();
    }
  }

  subscribe(destination: string, handler: StompMessageHandler): () => void {
    let entry = this.subscriptions.get(destination);
    if (!entry) {
      entry = { destination, handlers: new Set(), stompSub: null };
      this.subscriptions.set(destination, entry);
    }

    entry.handlers.add(handler);
    if (this.client?.connected && !entry.stompSub) {
      this.attachStompSubscription(entry);
    }

    return () => {
      const current = this.subscriptions.get(destination);
      if (!current) return;
      current.handlers.delete(handler);
      if (current.handlers.size === 0) {
        current.stompSub?.unsubscribe();
        this.subscriptions.delete(destination);
      }
    };
  }

  private attachStompSubscription(entry: TopicSubscriptionEntry): void {
    if (!this.client?.connected || entry.stompSub) return;
    entry.stompSub = this.client.subscribe(entry.destination, (message) => {
      for (const handler of entry.handlers) {
        handler(message);
      }
    });
  }

  private resubscribeAll(): void {
    for (const entry of this.subscriptions.values()) {
      entry.stompSub = null;
      this.attachStompSubscription(entry);
    }
  }

  private clearStompHandles(): void {
    for (const entry of this.subscriptions.values()) {
      entry.stompSub = null;
    }
  }
}

export const wsClient = new MotoFixMobileWsClient();
