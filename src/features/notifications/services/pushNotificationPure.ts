export interface PushNotificationData {
  eventId?: string;
  eventType?: string;
  bookingId?: string;
  offerId?: string;
  callId?: string;
  status?: string;
  targetRole?: 'CUSTOMER' | 'PROVIDER';
  openChat?: boolean;
  openCall?: boolean;
}

const EXPO_TOKEN_REGEX = /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/;

export function isValidExpoPushToken(token: unknown): token is string {
  return typeof token === 'string' && token.length <= 255 && EXPO_TOKEN_REGEX.test(token.trim());
}

export function parsePushNotificationData(raw: unknown): PushNotificationData {
  if (!raw || typeof raw !== 'object') {
    return {};
  }
  const rec = raw as Record<string, unknown>;
  const targetRoleRaw = typeof rec.targetRole === 'string' ? rec.targetRole.toUpperCase() : undefined;
  const targetRole =
    targetRoleRaw === 'CUSTOMER' || targetRoleRaw === 'PROVIDER' ? targetRoleRaw : undefined;

  return {
    eventId: typeof rec.eventId === 'string' && rec.eventId.length > 0 ? rec.eventId : undefined,
    eventType:
      typeof rec.eventType === 'string' && rec.eventType.length > 0 ? rec.eventType : undefined,
    bookingId:
      typeof rec.bookingId === 'string' && rec.bookingId.length > 0 ? rec.bookingId : undefined,
    offerId: typeof rec.offerId === 'string' && rec.offerId.length > 0 ? rec.offerId : undefined,
    callId: typeof rec.callId === 'string' && rec.callId.length > 0 ? rec.callId : undefined,
    status: typeof rec.status === 'string' && rec.status.length > 0 ? rec.status : undefined,
    targetRole,
    openChat: rec.openChat === true || rec.openChat === 'true',
    openCall: rec.openCall === true || rec.openCall === 'true',
  };
}

export function shouldDisplayForegroundNotification(params: {
  data: PushNotificationData;
  activeRole?: string | null;
  seenEventIds?: Record<string, true>;
  openChatBookingId?: string | null;
}): boolean {
  const role = (params.activeRole ?? '').toUpperCase();
  if (params.data.targetRole && role && params.data.targetRole !== role) {
    return false;
  }
  if (params.data.eventId && params.seenEventIds?.[params.data.eventId]) {
    return false;
  }
  if (
    params.data.openChat &&
    params.data.bookingId &&
    params.openChatBookingId === params.data.bookingId
  ) {
    return false;
  }
  return true;
}

export type PushNavigationTarget =
  | { pathname: '/customer/bookings/[bookingId]'; params: { bookingId: string; chat?: string } }
  | { pathname: '/provider/bookings/[bookingId]'; params: { bookingId: string; chat?: string } }
  | { pathname: '/provider/offers/[offerId]'; params: { offerId: string } }
  | { pathname: '/customer' }
  | { pathname: '/provider' };

export function resolvePushNavigationTarget(
  data: PushNotificationData,
  activeRole?: string | null,
): PushNavigationTarget | null {
  const role = (activeRole ?? '').toUpperCase();
  if (role !== 'CUSTOMER' && role !== 'PROVIDER') {
    return null;
  }
  if (data.targetRole && data.targetRole !== role) {
    return null;
  }

  if (role === 'CUSTOMER') {
    if (data.bookingId) {
      return {
        pathname: '/customer/bookings/[bookingId]',
        params: {
          bookingId: data.bookingId,
          ...(data.openChat ? { chat: '1' } : {}),
        },
      };
    }
    return { pathname: '/customer' };
  }

  if (data.eventType === 'OFFER_NEW' && data.offerId) {
    return {
      pathname: '/provider/offers/[offerId]',
      params: { offerId: data.offerId },
    };
  }
  if (data.bookingId) {
    return {
      pathname: '/provider/bookings/[bookingId]',
      params: {
        bookingId: data.bookingId,
        ...(data.openChat ? { chat: '1' } : {}),
      },
    };
  }
  return { pathname: '/provider' };
}
