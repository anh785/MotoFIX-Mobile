import { httpClient } from '@/api/httpClient';
import type { SignedDocumentUrlResponse } from '@/features/media/api/mediaApi';
import type { RawSpringPage, SpringPage } from '@/types/booking';
import type { ProviderProfileResponse } from '@/types/provider';
import { normalizeSpringPage } from '@/utils/formatters';

export async function getPendingProvidersApi(
  page = 0,
  size = 10,
): Promise<SpringPage<ProviderProfileResponse>> {
  const response = await httpClient.get<RawSpringPage<ProviderProfileResponse>>(
    '/admin/providers/pending',
    { params: { page, size } },
  );
  return normalizeSpringPage(response.data, page, size);
}

export async function approveProviderApi(
  providerId: string,
): Promise<ProviderProfileResponse> {
  const response = await httpClient.patch<ProviderProfileResponse>(
    `/admin/providers/${providerId}/approve`,
  );
  return response.data;
}

export async function rejectProviderApi(
  providerId: string,
  reason: string,
): Promise<ProviderProfileResponse> {
  const response = await httpClient.patch<ProviderProfileResponse>(
    `/admin/providers/${providerId}/reject`,
    { reason },
  );
  return response.data;
}

export async function getAdminProviderDocumentSignedUrlApi(
  providerId: string,
  docType: 'id-document' | 'business-license',
): Promise<SignedDocumentUrlResponse> {
  const response = await httpClient.get<SignedDocumentUrlResponse>(
    `/admin/providers/${providerId}/documents/${docType}/signed-url`,
  );
  return response.data;
}
