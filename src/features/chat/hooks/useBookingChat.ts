import { useMutation, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { queryClient } from '@/api/queryClient';
import { queryKeys } from '@/api/queryKeys';
import { useWebSocketStatus } from '@/hooks/useWebSocket';
import { wsClient } from '@/services/wsClient';
import { useAuthStore } from '@/stores/authStore';
import type {
  ChatHistoryCache,
  ChatMessageResponse,
  SendChatMessagePayload,
} from '@/types/chat';
import { resolveActiveRole } from '@/utils/roles';
import {
  CHAT_PAGE_SIZE,
  getBookingChatContactApi,
  getBookingMessagesApi,
  sendBookingMessageApi,
} from '../api/chatApi';
import { useChatStore, type ChatRole } from '../services/chatStore';
import { mergeChatMessages } from '../utils/chatMessages';

const MAX_RECONNECT_CATCHUP_PAGES = 20;
const CHAT_FALLBACK_POLL_MS = 12_000;

function toChatRole(role: ReturnType<typeof resolveActiveRole>): ChatRole | null {
  return role === 'CUSTOMER' || role === 'PROVIDER' ? role : null;
}

export async function fetchLatestChatSnapshot(
  bookingId: string,
  existing?: ChatHistoryCache,
): Promise<ChatHistoryCache> {
  const firstPage = await getBookingMessagesApi(bookingId, 0, CHAT_PAGE_SIZE);
  const totalPages = Math.max(1, firstPage.totalPages);
  const lastPageIndex = totalPages - 1;

  if (existing?.hydratedFromServer && existing.latestLoadedPage != null) {
    const startPage = Math.min(existing.latestLoadedPage, lastPageIndex);
    const endPage = Math.min(lastPageIndex, startPage + MAX_RECONNECT_CATCHUP_PAGES - 1);
    let merged = [...existing.messages];

    for (let p = startPage; p <= endPage; p += 1) {
      const pageRes = p === 0 ? firstPage : await getBookingMessagesApi(bookingId, p, CHAT_PAGE_SIZE);
      merged = mergeChatMessages(merged, pageRes.content);
    }

    return {
      messages: merged,
      earliestLoadedPage: existing.earliestLoadedPage,
      latestLoadedPage: endPage,
      totalPages,
      totalElements: firstPage.totalElements,
      pageSize: CHAT_PAGE_SIZE,
      hasMoreOlder: existing.earliestLoadedPage > 0,
      hydratedFromServer: true,
    };
  }

  if (totalPages <= 1) {
    return {
      messages: mergeChatMessages(existing?.messages ?? [], firstPage.content),
      earliestLoadedPage: 0,
      latestLoadedPage: 0,
      totalPages,
      totalElements: firstPage.totalElements,
      pageSize: CHAT_PAGE_SIZE,
      hasMoreOlder: false,
      hydratedFromServer: true,
    };
  }

  const latestPage = await getBookingMessagesApi(bookingId, lastPageIndex, CHAT_PAGE_SIZE);
  return {
    messages: mergeChatMessages(existing?.messages ?? [], latestPage.content),
    earliestLoadedPage: lastPageIndex,
    latestLoadedPage: lastPageIndex,
    totalPages,
    totalElements: latestPage.totalElements,
    pageSize: CHAT_PAGE_SIZE,
    hasMoreOlder: lastPageIndex > 0,
    hydratedFromServer: true,
  };
}

export function useBookingChat({
  bookingId,
  enabled,
  isOpen,
}: {
  bookingId?: string;
  enabled: boolean;
  isOpen: boolean;
}) {
  const user = useAuthStore((s) => s.user);
  const authStatus = useAuthStore((s) => s.status);
  const userId = user?.id;
  const chatRole = toChatRole(resolveActiveRole(user));
  const isAuthenticated = authStatus === 'authenticated' && Boolean(userId) && Boolean(chatRole);
  const wsStatus = useWebSocketStatus();
  const [loadingOlder, setLoadingOlder] = useState(false);
  const loadingOlderRef = useRef(false);

  const qKey = useMemo(
    () => queryKeys.bookings.messages(userId, chatRole, bookingId),
    [userId, chatRole, bookingId],
  );

  const query = useQuery<ChatHistoryCache>({
    queryKey: qKey,
    queryFn: async () => {
      const existing = queryClient.getQueryData<ChatHistoryCache>(qKey);
      const snapshot = await fetchLatestChatSnapshot(bookingId!, existing);
      const latestInCache = queryClient.getQueryData<ChatHistoryCache>(qKey);
      const combined = mergeChatMessages(latestInCache?.messages ?? [], snapshot.messages);

      if (userId && chatRole) {
        useChatStore.getState().markSeenMessageIds(
          userId,
          chatRole,
          combined.map((m) => m.id),
        );
      }

      return {
        ...snapshot,
        messages: combined,
      };
    },
    enabled: isAuthenticated && Boolean(bookingId) && enabled,
    staleTime: 30_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    retry: (failureCount, err) => {
      const status = normalizeApiError(err).status;
      if (status === 401 || status === 403 || status === 404 || status === 409) return false;
      return failureCount < 1;
    },
  });

  const syncLatestMessages = useCallback(
    async (markUnreadIfClosed: boolean) => {
      if (!isAuthenticated || !bookingId || !enabled) return;
      const existing = queryClient.getQueryData<ChatHistoryCache>(qKey);
      try {
        const snapshot = await fetchLatestChatSnapshot(bookingId, existing);
        const currentCache = queryClient.getQueryData<ChatHistoryCache>(qKey);
        const existingIds = new Set((currentCache?.messages ?? []).map((m) => m.id));
        const combined = mergeChatMessages(currentCache?.messages ?? [], snapshot.messages);

        queryClient.setQueryData<ChatHistoryCache>(qKey, {
          ...snapshot,
          messages: combined,
        });

        if (userId && chatRole) {
          if (markUnreadIfClosed && !isOpen) {
            for (const msg of snapshot.messages) {
              if (!existingIds.has(msg.id)) {
                useChatStore.getState().recordIncomingChatMessage(userId, chatRole, msg);
              }
            }
          } else {
            useChatStore.getState().markSeenMessageIds(
              userId,
              chatRole,
              combined.map((m) => m.id),
            );
          }
        }
      } catch {
        // Keep existing cache on transient catch-up failure
      }
    },
    [isAuthenticated, bookingId, enabled, qKey, userId, chatRole, isOpen],
  );

  const loadOlderMessages = useCallback(async () => {
    if (!bookingId || !enabled || loadingOlderRef.current) return;
    const current = queryClient.getQueryData<ChatHistoryCache>(qKey);
    if (!current || !current.hasMoreOlder || current.earliestLoadedPage <= 0) return;

    const targetPage = current.earliestLoadedPage - 1;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const older = await getBookingMessagesApi(bookingId, targetPage, CHAT_PAGE_SIZE);
      const latestCache = queryClient.getQueryData<ChatHistoryCache>(qKey);
      const merged = mergeChatMessages(older.content, latestCache?.messages ?? current.messages);
      if (userId && chatRole) {
        useChatStore.getState().markSeenMessageIds(
          userId,
          chatRole,
          older.content.map((m) => m.id),
        );
      }
      queryClient.setQueryData<ChatHistoryCache>(qKey, {
        ...(latestCache ?? current),
        messages: merged,
        earliestLoadedPage: targetPage,
        hasMoreOlder: targetPage > 0,
      });
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }, [bookingId, enabled, qKey, userId, chatRole]);

  // Fallback polling ONLY when open AND WS is reconnecting/disconnected
  useEffect(() => {
    const shouldPoll =
      isOpen && enabled && (wsStatus === 'reconnecting' || wsStatus === 'disconnected');
    if (!shouldPoll) return;
    const id = setInterval(() => {
      void syncLatestMessages(false);
    }, CHAT_FALLBACK_POLL_MS);
    return () => clearInterval(id);
  }, [isOpen, enabled, wsStatus, syncLatestMessages]);

  // Reconnect & foreground catch-up
  useEffect(() => {
    if (!enabled || !bookingId) return;
    const unsubReconnect = wsClient.onReconnect(() => {
      void syncLatestMessages(true);
    });
    const appSub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      useChatStore.getState().setAppActive(nextState === 'active');
      if (nextState === 'active') {
        void syncLatestMessages(true);
      }
    });
    return () => {
      unsubReconnect();
      appSub.remove();
    };
  }, [enabled, bookingId, syncLatestMessages]);

  return {
    ...query,
    messages: query.data?.messages ?? [],
    hasMoreOlder: query.data?.hasMoreOlder ?? false,
    loadingOlder,
    loadOlderMessages,
    syncLatestMessages,
  };
}

export function useBookingChatContact(bookingId?: string, enabled = false) {
  const user = useAuthStore((s) => s.user);
  const authStatus = useAuthStore((s) => s.status);
  const chatRole = toChatRole(resolveActiveRole(user));
  const isAuthenticated = authStatus === 'authenticated' && Boolean(user?.id) && Boolean(chatRole);

  return useQuery({
    queryKey: ['bookings', user?.id ?? 'anon', chatRole ?? 'NONE', bookingId ?? 'none', 'chatContact'],
    queryFn: () => getBookingChatContactApi(bookingId!),
    enabled: isAuthenticated && Boolean(bookingId) && enabled,
    staleTime: 60_000,
    retry: false,
  });
}

export function useSendChatMessage(bookingId?: string) {
  const user = useAuthStore((s) => s.user);
  const chatRole = toChatRole(resolveActiveRole(user));
  const qKey = queryKeys.bookings.messages(user?.id, chatRole, bookingId);

  return useMutation<ChatMessageResponse, unknown, string | SendChatMessagePayload>({
    mutationFn: (payload: string | SendChatMessagePayload) =>
      sendBookingMessageApi(bookingId!, payload),
    onSuccess: (created) => {
      if (user?.id && chatRole) {
        useChatStore.getState().markSeenMessageIds(user.id, chatRole, [created.id]);
      }
      queryClient.setQueryData<ChatHistoryCache | undefined>(qKey, (prev) => {
        if (!prev) {
          return {
            messages: [created],
            earliestLoadedPage: 0,
            latestLoadedPage: 0,
            totalPages: 1,
            totalElements: 1,
            pageSize: CHAT_PAGE_SIZE,
            hasMoreOlder: false,
            hydratedFromServer: false,
          };
        }
        return {
          ...prev,
          messages: mergeChatMessages(prev.messages, [created]),
        };
      });
    },
    onError: async (err) => {
      const apiErr = normalizeApiError(err);
      if (apiErr.status === 409 && bookingId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.detail(user?.id, chatRole, bookingId),
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.bookings.active(user?.id, chatRole),
        });
      }
      if ((apiErr.isTimeout || apiErr.status === 0) && bookingId) {
        try {
          const existing = queryClient.getQueryData<ChatHistoryCache>(qKey);
          const snapshot = await fetchLatestChatSnapshot(bookingId, existing);
          queryClient.setQueryData<ChatHistoryCache>(qKey, snapshot);
        } catch {
          // Best-effort resync
        }
      }
    },
  });
}
