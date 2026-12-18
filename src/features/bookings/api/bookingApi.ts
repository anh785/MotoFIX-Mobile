import { httpClient } from '@/api/httpClient';
import type {
  ActiveBooking,
  BookingHistoryFilter,
  BookingOfferSummary,
  BookingProviderLocationResponse,
  BookingRouteResponse,
  ConfirmPaymentPayload,
  CreateBookingPayload,
  CreateQuotePayload,
  CreateReviewPayload,
  QuoteResponse,
  RawSpringPage,
  ReviewResponse,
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

export async function triggerSearchRoundApi(
  bookingId: string,
  expectedRound?: number | null,
): Promise<SearchRoundResponse> {
  const body = expectedRound != null ? { expectedRound } : undefined;
  const response = await httpClient.post<SearchRoundResponse>(
    `/bookings/${bookingId}/search-rounds`,
    body,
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

export async function markBookingEnRouteApi(bookingId: string): Promise<ActiveBooking> {
  const response = await httpClient.patch<ActiveBooking>(`/bookings/${bookingId}/en-route`);
  return response.data;
}

export async function markBookingArrivedApi(bookingId: string): Promise<ActiveBooking> {
  const response = await httpClient.patch<ActiveBooking>(`/bookings/${bookingId}/arrived`);
  return response.data;
}

export async function completeBookingRepairApi(bookingId: string): Promise<ActiveBooking> {
  const response = await httpClient.patch<ActiveBooking>(`/bookings/${bookingId}/complete`);
  return response.data;
}

export async function getBookingProviderLocationApi(
  bookingId: string,
): Promise<BookingProviderLocationResponse> {
  const response = await httpClient.get<BookingProviderLocationResponse>(
    `/bookings/${bookingId}/provider-location`,
  );
  return response.data;
}

export async function getBookingRouteApi(bookingId: string): Promise<BookingRouteResponse> {
  const response = await httpClient.get<BookingRouteResponse>(`/bookings/${bookingId}/route`);
  return response.data;
}

export async function getBookingQuotesApi(bookingId: string): Promise<QuoteResponse[]> {
  const response = await httpClient.get<QuoteResponse[]>(`/bookings/${bookingId}/quotes`);
  return Array.isArray(response.data) ? response.data : [];
}

export async function createQuoteApi(
  bookingId: string,
  payload: CreateQuotePayload,
): Promise<QuoteResponse> {
  const response = await httpClient.post<QuoteResponse>(`/bookings/${bookingId}/quotes`, payload);
  return response.data;
}

export async function reviseQuoteApi(
  bookingId: string,
  payload: CreateQuotePayload,
): Promise<QuoteResponse> {
  const response = await httpClient.post<QuoteResponse>(
    `/bookings/${bookingId}/quotes/revise`,
    payload,
  );
  return response.data;
}

export async function rollbackQuoteApi(bookingId: string): Promise<QuoteResponse> {
  const response = await httpClient.post<QuoteResponse>(`/bookings/${bookingId}/quotes/rollback`);
  return response.data;
}

export async function acceptQuoteApi(bookingId: string, quoteId: string): Promise<QuoteResponse> {
  const response = await httpClient.post<QuoteResponse>(
    `/bookings/${bookingId}/quotes/${quoteId}/accept`,
  );
  return response.data;
}

export async function confirmPaymentApi(
  bookingId: string,
  payload: ConfirmPaymentPayload,
): Promise<ActiveBooking> {
  const response = await httpClient.patch<ActiveBooking>(
    `/bookings/${bookingId}/payment/confirm`,
    payload,
  );
  return response.data;
}

export async function submitBookingReviewApi(
  bookingId: string,
  payload: CreateReviewPayload,
): Promise<ReviewResponse> {
  const response = await httpClient.post<ReviewResponse>(`/bookings/${bookingId}/review`, payload);
  return response.data;
}
