import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, View } from 'react-native';
import { normalizeApiError } from '@/api/errorHandler';
import { Header, Screen } from '@/components/layout';
import {
  AppText,
  Button,
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  type InputRef,
  LoadingIndicator,
  useToast,
} from '@/components/ui';
import { useAppTheme } from '@/theme';
import type { Vehicle } from '@/types/vehicle';
import {
  useCreateVehicle,
  useDeleteVehicle,
  useUpdateVehicle,
  useVehicles,
} from '../hooks/useVehicles';
import { vehicleSchema, type VehicleFormValues } from '../schemas/vehicleSchema';

/**
 * Ported directly from MotoFIX-Frontend/src/features/vehicles/pages/VehiclesPage.tsx
 */
export function VehiclesScreen() {
  const { theme } = useAppTheme();
  const { showToast } = useToast();
  const { data: vehicles = [], isLoading, isError, error, refetch } = useVehicles();
  const createMutation = useCreateVehicle();
  const updateMutation = useUpdateVehicle();
  const deleteMutation = useDeleteVehicle();

  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [deletingVehicle, setDeletingVehicle] = useState<Vehicle | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<VehicleFormValues>({
    resolver: zodResolver(vehicleSchema),
    defaultValues: {
      brand: '',
      model: '',
      licensePlate: '',
    },
  });

  const isSubmitting = createMutation.isPending || updateMutation.isPending;
  const modelRef = useRef<InputRef | null>(null);
  const licensePlateRef = useRef<InputRef | null>(null);

  const startEdit = (vehicle: Vehicle) => {
    setFormError(null);
    setEditingVehicle(vehicle);
    reset({
      brand: vehicle.brand,
      model: vehicle.model,
      licensePlate: vehicle.licensePlate ?? '',
    });
  };

  const cancelEdit = () => {
    setFormError(null);
    setEditingVehicle(null);
    reset({ brand: '', model: '', licensePlate: '' });
  };

  const onSubmit = async (values: VehicleFormValues) => {
    if (isSubmitting) return;
    setFormError(null);

    const brand = values.brand.trim();
    const model = values.model.trim();
    const licensePlate = values.licensePlate.trim();

    try {
      if (editingVehicle) {
        await updateMutation.mutateAsync({
          id: editingVehicle.id,
          payload: { brand, model, licensePlate },
        });
        showToast('Đã cập nhật thông tin xe', 'success');
        cancelEdit();
      } else {
        await createMutation.mutateAsync({
          brand,
          model,
          licensePlate: licensePlate || null,
        });
        showToast('Đã thêm xe mới', 'success');
        reset({ brand: '', model: '', licensePlate: '' });
      }
    } catch (err) {
      setFormError(normalizeApiError(err).message);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingVehicle || deleteMutation.isPending) return;
    try {
      await deleteMutation.mutateAsync(deletingVehicle.id);
      if (editingVehicle?.id === deletingVehicle.id) {
        cancelEdit();
      }
      setDeletingVehicle(null);
      showToast('Đã xóa phương tiện', 'success');
    } catch (err) {
      setDeletingVehicle(null);
      showToast(normalizeApiError(err).message, 'error');
    }
  };

  return (
    <Screen header={<Header title="Xe của tôi" subtitle="Quản lý phương tiện" showBack />}>
      <View style={styles.container}>
        <View style={styles.head}>
          <AppText variant="body" tone="subtext">
            Lưu sẵn xe máy để điền nhanh khi cần tạo yêu cầu cứu hộ.
          </AppText>
        </View>

        <Card padding="md" style={styles.listCard}>
          {isLoading ? (
            <LoadingIndicator message="Đang tải danh sách xe..." />
          ) : isError ? (
            <ErrorState
              title="Không thể tải danh sách xe"
              description={normalizeApiError(error).message}
              onRetry={() => {
                void refetch();
              }}
            />
          ) : vehicles.length === 0 ? (
            <EmptyState
              title="Bạn chưa lưu xe nào"
              description="Thêm thông tin xe máy của bạn để điền nhanh khi cần đặt cứu hộ."
            />
          ) : (
            <View style={styles.list}>
              {vehicles.map((vehicle) => {
                const isEditing = editingVehicle?.id === vehicle.id;
                return (
                  <View
                    key={vehicle.id}
                    style={[
                      styles.vehicleRow,
                      {
                        borderColor: isEditing ? theme.colors.primary : theme.colors.border,
                        backgroundColor: isEditing
                          ? theme.colors.primaryLight
                          : theme.colors.white,
                        borderRadius: theme.radii.default,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.vehicleIcon,
                        {
                          backgroundColor: theme.colors.primaryLight,
                          borderRadius: theme.radii.default,
                        },
                      ]}
                    >
                      <Feather name="truck" size={18} color={theme.colors.primary} />
                    </View>

                    <View style={styles.vehicleMeta}>
                      <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
                        {vehicle.brand} {vehicle.model}
                      </AppText>
                      <AppText variant="caption" tone="subtext">
                        Biển số: {vehicle.licensePlate || 'Chưa cập nhật'}
                      </AppText>
                    </View>

                    <View style={styles.actions}>
                      <Pressable
                        onPress={() => startEdit(vehicle)}
                        accessibilityRole="button"
                        accessibilityLabel={`Sửa xe ${vehicle.brand} ${vehicle.model}`}
                        style={[
                          styles.iconBtn,
                          {
                            borderColor: theme.colors.primaryBorder,
                            backgroundColor: theme.colors.white,
                            borderRadius: theme.radii.default,
                          },
                        ]}
                      >
                        <Feather name="edit-2" size={15} color={theme.colors.primaryDark} />
                      </Pressable>

                      <Pressable
                        onPress={() => setDeletingVehicle(vehicle)}
                        accessibilityRole="button"
                        accessibilityLabel={`Xóa xe ${vehicle.brand} ${vehicle.model}`}
                        style={[
                          styles.iconBtn,
                          {
                            borderColor: theme.colors.errorBorder,
                            backgroundColor: theme.colors.white,
                            borderRadius: theme.radii.default,
                          },
                        ]}
                      >
                        <Feather name="trash-2" size={15} color={theme.colors.error} />
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </Card>

        <Card padding="lg" style={styles.formCard}>
          <AppText variant="h2">{editingVehicle ? 'Chỉnh sửa xe' : 'Thêm xe mới'}</AppText>

          {formError ? (
            <View
              accessibilityRole="alert"
              style={[
                styles.alert,
                {
                  backgroundColor: theme.colors.errorLight,
                  borderColor: theme.colors.errorBorder,
                  borderRadius: theme.radii.default,
                },
              ]}
            >
              <Feather name="alert-circle" size={16} color={theme.colors.error} />
              <AppText variant="caption" tone="error" style={styles.alertText}>
                {formError}
              </AppText>
            </View>
          ) : null}

          <View style={styles.form}>
            <Controller
              control={control}
              name="brand"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label="Hãng xe"
                  placeholder="Ví dụ: Honda"
                  required
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => modelRef.current?.focus()}
                  editable={!isSubmitting}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.brand?.message}
                />
              )}
            />

            <Controller
              control={control}
              name="model"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  inputRef={modelRef}
                  label="Dòng xe"
                  placeholder="Ví dụ: Vision"
                  required
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => licensePlateRef.current?.focus()}
                  editable={!isSubmitting}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.model?.message}
                />
              )}
            />

            <Controller
              control={control}
              name="licensePlate"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  inputRef={licensePlateRef}
                  label="Biển số"
                  placeholder="Ví dụ: 59X2-123.45"
                  hint="Tùy chọn, tối đa 30 ký tự"
                  autoCapitalize="characters"
                  returnKeyType="done"
                  onSubmitEditing={() => {
                    void handleSubmit(onSubmit)();
                  }}
                  editable={!isSubmitting}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.licensePlate?.message}
                />
              )}
            />

            <Button
              title={editingVehicle ? 'Lưu thay đổi' : 'Thêm xe'}
              size="lg"
              fullWidth
              loading={isSubmitting}
              onPress={() => {
                void handleSubmit(onSubmit)();
              }}
            />

            {editingVehicle ? (
              <Button
                title="Hủy chỉnh sửa"
                variant="ghost"
                fullWidth
                disabled={isSubmitting}
                onPress={cancelEdit}
              />
            ) : null}
          </View>
        </Card>
      </View>

      <Dialog
        visible={Boolean(deletingVehicle)}
        title="Xóa phương tiện"
        description={
          deletingVehicle
            ? `Bạn có chắc chắn muốn xóa xe ${deletingVehicle.brand} ${deletingVehicle.model} khỏi danh sách?`
            : ''
        }
        confirmLabel="Xóa xe"
        cancelLabel="Hủy"
        confirmVariant="danger"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
        onClose={() => setDeletingVehicle(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 16,
    paddingBottom: 16,
  },
  head: {
    gap: 4,
  },
  listCard: {
    gap: 12,
  },
  list: {
    gap: 10,
  },
  vehicleRow: {
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  vehicleIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  vehicleMeta: {
    flex: 1,
    gap: 2,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formCard: {
    gap: 14,
  },
  alert: {
    borderWidth: 1,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  alertText: {
    flex: 1,
  },
  form: {
    gap: 14,
  },
});
