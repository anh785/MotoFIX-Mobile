import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { queryClient } from '@/api/queryClient';
import { queryKeys } from '@/api/queryKeys';
import { useAuthStore } from '@/stores/authStore';
import { hasAdminRole } from '@/utils/roles';
import {
  approveProviderApi,
  getPendingProvidersApi,
  rejectProviderApi,
} from '../api/adminApi';

export function usePendingProviders(page = 0, size = 10) {
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  const isAdmin = status === 'authenticated' && hasAdminRole(user);

  return useQuery({
    queryKey: queryKeys.admin.pendingProviders(user?.id, page, size),
    queryFn: () => getPendingProvidersApi(page, size),
    enabled: isAdmin,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}

export function useApproveProviderMutation() {
  const userId = useAuthStore((s) => s.user?.id);

  return useMutation({
    mutationFn: (providerId: string) => approveProviderApi(providerId),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.admin.pendingProvidersRoot(userId),
      });
    },
  });
}

export function useRejectProviderMutation() {
  const userId = useAuthStore((s) => s.user?.id);

  return useMutation({
    mutationFn: ({ providerId, reason }: { providerId: string; reason: string }) =>
      rejectProviderApi(providerId, reason),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.admin.pendingProvidersRoot(userId),
      });
    },
  });
}
