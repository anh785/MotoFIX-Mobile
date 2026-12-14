import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api/queryKeys';
import { useAuthStore } from '@/stores/authStore';
import type { CreateVehicleRequest, UpdateVehicleRequest } from '@/types/vehicle';
import { resolveActiveRole } from '@/utils/roles';
import {
  createVehicleApi,
  deleteVehicleApi,
  getMyVehiclesApi,
  updateVehicleApi,
} from '../api/vehicleApi';

export function useVehicles(enabled = true) {
  const status = useAuthStore((state) => state.status);
  const accessToken = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useQuery({
    queryKey: queryKeys.vehicles.list(user?.id, activeRole),
    queryFn: ({ signal }) => getMyVehiclesApi(signal),
    enabled: enabled && status === 'authenticated' && Boolean(accessToken),
  });
}

export function useCreateVehicle() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (payload: CreateVehicleRequest) => createVehicleApi(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.vehicles.list(user?.id, activeRole),
      });
    },
  });
}

export function useUpdateVehicle() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateVehicleRequest }) =>
      updateVehicleApi(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.vehicles.list(user?.id, activeRole),
      });
    },
  });
}

export function useDeleteVehicle() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const activeRole = resolveActiveRole(user);

  return useMutation({
    mutationFn: (id: string) => deleteVehicleApi(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.vehicles.list(user?.id, activeRole),
      });
    },
  });
}
