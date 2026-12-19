import { normalizeApiError } from '@/api/errorHandler';
import { httpClient } from '@/api/httpClient';
import type {
  ActiveBooking,
  BookingHistoryFilter,
  RawSpringPage,
  ReviewResponse,
  SpringPage,
} from '@/types/booking';
import type {
  AcceptOfferRequest,
  DeclineOfferRequest,
  IncomingOffer,
  OfferResultResponse,
  ProviderLocationResponse,
  ProviderProfileRequest,
  ProviderProfileResponse,
  ProviderRevenueResponse,
  UpdateProviderLocationRequest,
} from '@/types/provider';
import { normalizeSpringPage } from '@/utils/formatters';

export async function getMyProviderProfileApi(): Promise<ProviderProfileResponse | null> {
  try {
    const response = await httpClient.get<ProviderProfileResponse>('/providers/me');
    return response.data;
  } catch (err) {
    const apiErr = normalizeApiError(err);
    if (apiErr.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function registerProviderProfileApi(
  payload: ProviderProfileRequest,
): Promise<ProviderProfileResponse> {
  const response = await httpClient.post<ProviderProfileResponse>('/providers/register', payload);
  return response.data;
}

export async function updateMyProviderProfileApi(
  payload: ProviderProfileRequest,
): Promise<ProviderProfileResponse> {
  const response = await httpClient.put<ProviderProfileResponse>('/providers/me', payload);
  return response.data;
}

export async function toggleProviderActiveApi(isActive: boolean): Promise<ProviderProfileResponse> {
  const response = await httpClient.patch<ProviderProfileResponse>('/providers/me/active', {
    isActive,
  });
  return response.data;
}

export async function updateProviderLocationApi(
  payload: UpdateProviderLocationRequest,
  signal?: AbortSignal,
): Promise<ProviderLocationResponse> {
  const response = await httpClient.put<ProviderLocationResponse>('/providers/me/location', payload, { signal });
  return response.data;
}

export async function getIncomingOffersApi(): Promise<IncomingOffer[]> {
  const response = await httpClient.get<IncomingOffer[]>('/providers/incoming-offers');
  return Array.isArray(response.data) ? response.data : [];
}

export async function getIncomingOfferDetailApi(offerId: string): Promise<IncomingOffer> {
  const response = await httpClient.get<IncomingOffer>(`/providers/incoming-offers/${offerId}`);
  return response.data;
}

export async function getAcceptedOffersApi(): Promise<IncomingOffer[]> {
  const response = await httpClient.get<IncomingOffer[]>('/providers/accepted-offers');
  return Array.isArray(response.data) ? response.data : [];
}

export async function getAcceptedOfferDetailApi(offerId: string): Promise<IncomingOffer> {
  const response = await httpClient.get<IncomingOffer>(`/providers/accepted-offers/${offerId}`);
  return response.data;
}

export async function acceptOfferApi(
  offerId: string,
  payload: AcceptOfferRequest,
): Promise<OfferResultResponse> {
  const response = await httpClient.post<OfferResultResponse>(
    `/bookings/${offerId}/offer/accept`,
    payload,
  );
  return response.data;
}

export async function rejectOfferApi(
  offerId: string,
  payload?: DeclineOfferRequest,
): Promise<OfferResultResponse> {
  const trimmedNote = payload?.note?.trim();
  const response = await httpClient.post<OfferResultResponse>(
    `/bookings/${offerId}/offer/reject`,
    trimmedNote ? { note: trimmedNote } : {},
  );
  return response.data;
}

export async function getProviderBookingsApi(
  status: BookingHistoryFilter = 'ALL',
  page = 0,
  size = 10,
): Promise<SpringPage<ActiveBooking>> {
  const params: Record<string, string | number> = {
    page,
    size,
    sort: 'createdAt,desc',
  };
  if (status !== 'ALL') {
    params.status = status;
  }
  const response = await httpClient.get<RawSpringPage<ActiveBooking>>('/providers/bookings', {
    params,
  });
  return normalizeSpringPage(response.data, page, size);
}

export async function getProviderRevenueApi(date?: string): Promise<ProviderRevenueResponse> {
  const params = date ? { date } : undefined;
  const response = await httpClient.get<ProviderRevenueResponse>('/providers/me/revenue', {
    params,
  });
  return response.data;
}

export async function getProviderReviewsApi(providerId: string): Promise<ReviewResponse[]> {
  const response = await httpClient.get<ReviewResponse[]>(`/providers/${providerId}/reviews`);
  return Array.isArray(response.data) ? response.data : [];
}
