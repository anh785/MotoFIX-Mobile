import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api/queryKeys';
import { useAuthStore } from '@/stores/authStore';
import type { UpdateUserProfileRequest, UserProfileResponse } from '@/types/auth';
import { resolveActiveRole } from '@/utils/roles';
import { getCurrentUserProfileApi, updateUserProfileApi } from '../api/authApi';

export function useCurrentUserProfile() {
  const status = useAuthStore((state) => state.status);
  const accessToken = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useQuery({
    queryKey: queryKeys.auth.me(user?.id, activeRole),
    queryFn: ({ signal }) => getCurrentUserProfileApi(signal),
    enabled: status === 'authenticated' && Boolean(accessToken),
  });
}

export function useUpdateUserProfile() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const updateUser = useAuthStore((state) => state.updateUser);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (payload: UpdateUserProfileRequest) => updateUserProfileApi(payload),
    onSuccess: (updated: UserProfileResponse) => {
      queryClient.setQueryData(queryKeys.auth.me(updated.id, activeRole), updated);
      const current = useAuthStore.getState().user;
      if (current && current.id === updated.id) {
        updateUser({
          ...current,
          fullName: updated.fullName,
          email: updated.email,
          roles: updated.roles,
          currentRole: updated.currentRole,
          gender: updated.gender,
        });
      }
    },
  });
}
