import { httpClient } from '@/api/httpClient';
import type {
  ActiveBooking,
  BookingHistoryFilter,
  BookingOfferSummary,
  CreateBookingPayload,
  RawSpringPage,
  SearchRoundResponse,
  SpringPage,
} from '@/types/booking';
import type { PublicProviderProfileResponse } from '@/types/provider';
import { normalizeSpringPage } from '@/utils/formatters';

export async function getActiveBookingApi(): Promise<ActiveBooking | null> {
  const response = await httpClient.get<ActiveBooking | '' | null>('/bookings/active');
  if (response.status === 204 || !response.data) {
    return null;
  }
  return response.data;
}

export async function createBookingApi(payload: CreateBookingPayload): Promise<ActiveBooking> {
  const response = await httpClient.post<ActiveBooking>('/bookings', payload);
  return response.data;
}

export async function getBookingByIdApi(bookingId: string): Promise<ActiveBooking> {
  const response = await httpClient.get<ActiveBooking>(`/bookings/${bookingId}`);
  return response.data;
}

export async function getBookingOffersApi(bookingId: string): Promise<BookingOfferSummary[]> {
  const response = await httpClient.get<BookingOfferSummary[]>(`/bookings/${bookingId}/offers`);
  return Array.isArray(response.data) ? response.data : [];
}

export async function selectBookingOfferApi(
  bookingId: string,
  offerId: string,
): Promise<ActiveBooking> {
  const response = await httpClient.post<ActiveBooking>(
    `/bookings/${bookingId}/offers/${offerId}/select`,
  );
  return response.data;
}

export async function triggerSearchRoundApi(bookingId: string): Promise<SearchRoundResponse> {
  const response = await httpClient.post<SearchRoundResponse>(
    `/bookings/${bookingId}/search-rounds`,
  );
  return response.data;
}

export async function cancelBookingApi(
  bookingId: string,
  reason?: string,
): Promise<ActiveBooking> {
  const trimmed = reason?.trim();
  const response = await httpClient.post<ActiveBooking>(
    `/bookings/${bookingId}/cancel`,
    trimmed ? { reason: trimmed } : {},
  );
  return response.data;
}

export async function getCustomerBookingsApi(
  status: BookingHistoryFilter = 'ALL',
  page = 0,
  size = 10,
): Promise<SpringPage<ActiveBooking>> {
  const params: Record<string, string | number> = { page, size };
  if (status !== 'ALL') {
    params.status = status;
  }
  const response = await httpClient.get<RawSpringPage<ActiveBooking>>('/bookings', { params });
  return normalizeSpringPage(response.data, page, size);
}

export async function getPublicProviderProfileApi(
  providerId: string,
): Promise<PublicProviderProfileResponse> {
  const response = await httpClient.get<PublicProviderProfileResponse>(`/providers/${providerId}`);
  return response.data;
}
