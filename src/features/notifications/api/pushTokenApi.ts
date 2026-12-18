import { httpClient } from '@/api/httpClient';
import type { MessageResponse } from '@/types/auth';

export interface RegisterPushTokenRequest {
  expoPushToken: string;
  platform: 'ANDROID' | 'IOS';
  deviceId?: string | null;
}

export async function registerPushTokenApi(
  payload: RegisterPushTokenRequest,
): Promise<MessageResponse> {
  const response = await httpClient.post<MessageResponse>('/push-tokens', payload);
  return response.data;
}

export async function unregisterPushTokenApi(expoPushToken?: string | null): Promise<void> {
  await httpClient.delete('/push-tokens', {
    data: expoPushToken ? { expoPushToken } : {},
  });
}
