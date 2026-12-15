import { create } from 'zustand';

export type NotificationRole = 'CUSTOMER' | 'PROVIDER';

export interface AppNotification {
  id: string;
  eventType: string;
  title: string;
  body: string;
  bookingId?: string | null;
  offerId?: string | null;
  role: NotificationRole;
  openChat?: boolean;
  createdAtMs: number;
  read: boolean;
}

export interface AddNotificationInput {
  id: string;
  eventType: string;
  title: string;
  body: string;
  bookingId?: string | null;
  offerId?: string | null;
  openChat?: boolean;
  createdAtMs?: number;
}

export const MAX_NOTIFICATIONS = 50;

interface NotificationState {
  sessionKey: string | null;
  items: AppNotification[];
  seenEventIds: Record<string, true>;
  ensureSession: (userId?: string | null, role?: NotificationRole | null) => void;
  addNotification: (
    userId: string | undefined,
    role: NotificationRole | null,
    input: AddNotificationInput,
  ) => boolean;
  markAsRead: (
    userId: string | undefined,
    role: NotificationRole | null,
    notificationId: string,
  ) => void;
  markAllAsRead: (userId: string | undefined, role: NotificationRole | null) => void;
  markBookingChatNotificationsRead: (
    userId: string | undefined,
    role: NotificationRole | null,
    bookingId: string,
  ) => void;
  resetNotifications: () => void;
}

function buildSessionKey(userId?: string | null, role?: NotificationRole | null): string | null {
  if (!userId || !role) return null;
  return `${userId}:${role}`;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  sessionKey: null,
  items: [],
  seenEventIds: {},

  ensureSession: (userId, role) => {
    const nextKey = buildSessionKey(userId, role);
    if (get().sessionKey !== nextKey) {
      set({
        sessionKey: nextKey,
        items: [],
        seenEventIds: {},
      });
    }
  },

  addNotification: (userId, role, input) => {
    if (!userId || !role || !input.id) return false;
    get().ensureSession(userId, role);

    const state = get();
    if (state.seenEventIds[input.id] || state.items.some((item) => item.id === input.id)) {
      return false;
    }

    const item: AppNotification = {
      id: input.id,
      eventType: input.eventType,
      title: input.title,
      body: input.body,
      bookingId: input.bookingId ?? null,
      offerId: input.offerId ?? null,
      role,
      openChat: Boolean(input.openChat),
      createdAtMs: input.createdAtMs ?? Date.now(),
      read: false,
    };

    set({
      seenEventIds: {
        ...state.seenEventIds,
        [input.id]: true,
      },
      items: [item, ...state.items].slice(0, MAX_NOTIFICATIONS),
    });
    return true;
  },

  markAsRead: (userId, role, notificationId) => {
    if (!userId || !role || !notificationId) return;
    get().ensureSession(userId, role);
    set((state) => ({
      items: state.items.map((item) =>
        item.id === notificationId ? { ...item, read: true } : item,
      ),
    }));
  },

  markAllAsRead: (userId, role) => {
    if (!userId || !role) return;
    get().ensureSession(userId, role);
    set((state) => ({
      items: state.items.map((item) => (item.read ? item : { ...item, read: true })),
    }));
  },

  markBookingChatNotificationsRead: (userId, role, bookingId) => {
    if (!userId || !role || !bookingId) return;
    get().ensureSession(userId, role);
    set((state) => {
      let changed = false;
      const nextItems = state.items.map((item) => {
        if (item.eventType === 'CHAT_MESSAGE' && item.bookingId === bookingId && !item.read) {
          changed = true;
          return { ...item, read: true };
        }
        return item;
      });
      return changed ? { items: nextItems } : state;
    });
  },

  resetNotifications: () =>
    set({
      sessionKey: null,
      items: [],
      seenEventIds: {},
    }),
}));
