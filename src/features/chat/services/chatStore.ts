import { create } from 'zustand';
import type { ChatMessageResponse } from '@/types/chat';

export type ChatRole = 'CUSTOMER' | 'PROVIDER';

interface ChatState {
  sessionKey: string | null;
  unreadByBooking: Record<string, number>;
  openChatBookingId: string | null;
  nearBottomByBooking: Record<string, boolean>;
  appActive: boolean;
  seenMessageIds: Record<string, true>;
  ensureSession: (userId?: string | null, role?: ChatRole | null) => void;
  setOpenChatBooking: (bookingId: string | null) => void;
  setNearBottom: (bookingId: string, nearBottom: boolean) => void;
  setAppActive: (active: boolean) => void;
  markSeenMessageIds: (
    userId: string | undefined,
    role: ChatRole | null,
    messageIds: string[],
  ) => void;
  recordIncomingChatMessage: (
    userId: string | undefined,
    role: ChatRole | null,
    message: ChatMessageResponse,
  ) => boolean;
  markBookingChatRead: (
    userId: string | undefined,
    role: ChatRole | null,
    bookingId: string,
  ) => void;
  resetChatState: () => void;
}

function buildSessionKey(userId?: string | null, role?: ChatRole | null): string | null {
  if (!userId || !role) return null;
  return `${userId}:${role}`;
}

export const useChatStore = create<ChatState>((set, get) => ({
  sessionKey: null,
  unreadByBooking: {},
  openChatBookingId: null,
  nearBottomByBooking: {},
  appActive: true,
  seenMessageIds: {},

  ensureSession: (userId, role) => {
    const nextKey = buildSessionKey(userId, role);
    if (get().sessionKey !== nextKey) {
      set({
        sessionKey: nextKey,
        unreadByBooking: {},
        openChatBookingId: null,
        nearBottomByBooking: {},
        seenMessageIds: {},
      });
    }
  },

  setOpenChatBooking: (bookingId) => set({ openChatBookingId: bookingId }),

  setNearBottom: (bookingId, nearBottom) =>
    set((state) => ({
      nearBottomByBooking: {
        ...state.nearBottomByBooking,
        [bookingId]: nearBottom,
      },
    })),

  setAppActive: (appActive) => set({ appActive }),

  markSeenMessageIds: (userId, role, messageIds) => {
    if (!userId || !role || messageIds.length === 0) return;
    get().ensureSession(userId, role);
    set((state) => {
      const nextSeen = { ...state.seenMessageIds };
      let changed = false;
      for (const id of messageIds) {
        if (id && !nextSeen[id]) {
          nextSeen[id] = true;
          changed = true;
        }
      }
      return changed ? { seenMessageIds: nextSeen } : state;
    });
  },

  recordIncomingChatMessage: (userId, role, message) => {
    if (!userId || !role || !message?.id || !message?.bookingId) return false;
    get().ensureSession(userId, role);

    const state = get();
    if (state.seenMessageIds[message.id]) {
      return false;
    }

    const isOwn = message.senderId === userId;
    const isNearBottom = state.nearBottomByBooking[message.bookingId] ?? true;
    const isActivelyViewing =
      state.openChatBookingId === message.bookingId && state.appActive && isNearBottom;

    const nextSeen = {
      ...state.seenMessageIds,
      [message.id]: true as const,
    };

    if (isOwn || isActivelyViewing) {
      set({ seenMessageIds: nextSeen });
      return false;
    }

    const prevCount = state.unreadByBooking[message.bookingId] ?? 0;
    set({
      seenMessageIds: nextSeen,
      unreadByBooking: {
        ...state.unreadByBooking,
        [message.bookingId]: prevCount + 1,
      },
    });
    return true;
  },

  markBookingChatRead: (userId, role, bookingId) => {
    if (!userId || !role || !bookingId) return;
    get().ensureSession(userId, role);
    set((state) => {
      if ((state.unreadByBooking[bookingId] ?? 0) === 0) return state;
      return {
        unreadByBooking: {
          ...state.unreadByBooking,
          [bookingId]: 0,
        },
      };
    });
  },

  resetChatState: () =>
    set({
      sessionKey: null,
      unreadByBooking: {},
      openChatBookingId: null,
      nearBottomByBooking: {},
      seenMessageIds: {},
    }),
}));
