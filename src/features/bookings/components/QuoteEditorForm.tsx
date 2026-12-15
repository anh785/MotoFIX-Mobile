import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, Button, Card, Divider, Input, type InputRef } from '@/components/ui';
import { useAppTheme } from '@/theme';
import type { CreateQuotePayload, QuoteItemType, QuoteResponse } from '@/types/booking';
import { formatIntegerWithDots, formatVnd, parseFormattedDigits } from '@/utils/formatters';
import {
  createQuoteSchema,
  toCreateQuotePayload,
  type CreateQuoteFormValues,
} from '../schemas/quoteSchema';

export interface QuoteEditorFormProps {
  mode: 'initial' | 'revise';
  baseQuote?: QuoteResponse | null;
  submitting?: boolean;
  serverError?: string | null;
  onSubmit: (payload: CreateQuotePayload) => Promise<void> | void;
  onCancel?: () => void;
}

function mapQuoteToFormValues(quote?: QuoteResponse | null): CreateQuoteFormValues {
  if (!quote) {
    return {
      diagnosisNote: '',
      items: [
        {
          itemType: 'LABOR',
          name: '',
          quantity: 1,
          unitPrice: 0,
          description: '',
        },
      ],
    };
  }
  return {
    diagnosisNote: quote.diagnosisNote || '',
    items:
      quote.items.length > 0
        ? quote.items.map((item) => ({
            itemType: item.itemType,
            name: item.name,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            description: item.description ?? '',
          }))
        : [
            {
              itemType: 'LABOR',
              name: '',
              quantity: 1,
              unitPrice: 0,
              description: '',
            },
          ],
  };
}

export function QuoteEditorForm({
  mode,
  baseQuote,
  submitting = false,
  serverError,
  onSubmit,
  onCancel,
}: QuoteEditorFormProps) {
  const { theme } = useAppTheme();
  const [dismissedQuoteKey, setDismissedQuoteKey] = useState<string | null>(null);
  const itemRefs = useRef<Map<string, InputRef | null>>(new Map());
  const setItemRef = (key: string, ref: InputRef | null) => {
    if (ref) {
      itemRefs.current.set(key, ref);
    } else {
      itemRefs.current.delete(key);
    }
  };
  const focusItemField = (key: string) => {
    itemRefs.current.get(key)?.focus();
  };
  const [initialQuoteKey] = useState<string | null>(() =>
    baseQuote ? `${baseQuote.id}_${baseQuote.version}` : null,
  );

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<CreateQuoteFormValues>({
    resolver: zodResolver(createQuoteSchema),
    defaultValues: mapQuoteToFormValues(baseQuote),
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'items',
  });

  const watchedItems = useWatch({ control, name: 'items' });

  const calculatedTotal = useMemo(() => {
    if (!Array.isArray(watchedItems)) return 0;
    return watchedItems.reduce((sum, item) => {
      const qty = Number(item?.quantity) || 0;
      const price = Number(item?.unitPrice) || 0;
      return sum + Math.max(0, qty) * Math.max(0, price);
    }, 0);
  }, [watchedItems]);

  const currentBaseKey = baseQuote ? `${baseQuote.id}_${baseQuote.version}` : null;
  const externalSyncNotice =
    Boolean(baseQuote && isDirty && currentBaseKey !== initialQuoteKey && dismissedQuoteKey !== currentBaseKey);

  useEffect(() => {
    if (!baseQuote || isDirty) return;
    reset(mapQuoteToFormValues(baseQuote));
  }, [baseQuote?.id, baseQuote?.version, isDirty, reset, baseQuote]);

  const handleFormSubmit = handleSubmit(async (values) => {
    await onSubmit(toCreateQuotePayload(values));
  });

  return (
    <Card padding="md" style={styles.card}>
      <AppText variant="h3">
        {mode === 'initial' ? 'Lập báo giá sửa chữa' : 'Điều chỉnh báo giá'}
      </AppText>
      <AppText variant="caption" tone="subtext">
        {mode === 'initial'
          ? 'Nhập chẩn đoán và danh sách hạng mục công sửa / phụ tùng để gửi khách hàng duyệt.'
          : 'Tạo phiên bản báo giá mới để gửi khách hàng xác nhận lại.'}
      </AppText>

      {externalSyncNotice && baseQuote ? (
        <View
          style={[
            styles.noticeBox,
            {
              backgroundColor: theme.colors.warningLight,
              borderColor: theme.colors.warningBorder,
              borderRadius: theme.radii.default,
            },
          ]}
        >
          <AppText variant="caption" style={{ color: theme.colors.warningText }}>
            Báo giá trên hệ thống vừa được cập nhật (v{baseQuote.version}). Bạn có muốn đồng bộ hay giữ bản nháp hiện tại?
          </AppText>
          <View style={styles.noticeActions}>
            <Button
              title="Đồng bộ bản mới"
              size="sm"
              variant="secondary"
              onPress={() => {
                reset(mapQuoteToFormValues(baseQuote));
                setDismissedQuoteKey(currentBaseKey);
              }}
            />
            <Button
              title="Giữ bản nháp"
              size="sm"
              variant="ghost"
              onPress={() => setDismissedQuoteKey(currentBaseKey)}
            />
          </View>
        </View>
      ) : null}

      <Controller
        control={control}
        name="diagnosisNote"
        render={({ field: { value, onChange, onBlur } }) => (
          <Input
            label="Chẩn đoán hư hỏng *"
            placeholder="Ví dụ: Thủng săm sau, mòn má phanh..."
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            multiline
            numberOfLines={3}
            style={styles.textarea}
            maxLength={2000}
            error={errors.diagnosisNote?.message}
          />
        )}
      />

      <Divider />

      <View style={styles.itemsHeader}>
        <AppText variant="bodyMedium" weight={theme.fontWeights.bold}>
          Hạng mục chi tiết ({fields.length})
        </AppText>
        <Button
          title="+ Thêm hạng mục"
          size="sm"
          variant="secondary"
          onPress={() =>
            append({
              itemType: 'PART',
              name: '',
              quantity: 1,
              unitPrice: 0,
              description: '',
            })
          }
        />
      </View>

      {fields.map((field, index) => {
        const itemErrors = errors.items?.[index];
        return (
          <View
            key={field.id}
            style={[
              styles.itemCard,
              {
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.gray,
                borderRadius: theme.radii.default,
              },
            ]}
          >
            <View style={styles.itemTopRow}>
              <Controller
                control={control}
                name={`items.${index}.itemType`}
                render={({ field: { value, onChange } }) => (
                  <View style={styles.typeToggleRow}>
                    {(['LABOR', 'PART'] as QuoteItemType[]).map((typeOption) => {
                      const active = value === typeOption;
                      return (
                        <Pressable
                          key={typeOption}
                          onPress={() => onChange(typeOption)}
                          style={[
                            styles.typeChip,
                            {
                              backgroundColor: active ? theme.colors.primary : theme.colors.white,
                              borderColor: active ? theme.colors.primary : theme.colors.border,
                              borderRadius: theme.radii.full,
                            },
                          ]}
                        >
                          <AppText
                            variant="caption"
                            weight={theme.fontWeights.bold}
                            style={{ color: active ? theme.colors.white : theme.colors.text }}
                          >
                            {typeOption === 'LABOR' ? 'Công sửa' : 'Phụ tùng'}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              />

              <Pressable
                disabled={fields.length <= 1}
                onPress={() => remove(index)}
                hitSlop={8}
                accessibilityLabel="Xóa hạng mục"
                style={{ opacity: fields.length <= 1 ? 0.35 : 1 }}
              >
                <Feather name="trash-2" size={18} color={theme.colors.error} />
              </Pressable>
            </View>

            <Controller
              control={control}
              name={`items.${index}.name`}
              render={({ field: { value, onChange, onBlur } }) => (
                <Input
                  inputRef={(ref) => setItemRef(`${index}:name`, ref)}
                  label="Tên hạng mục *"
                  placeholder="Ví dụ: Vá lốp / Thay ruột xe"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => focusItemField(`${index}:quantity`)}
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  maxLength={200}
                  error={itemErrors?.name?.message}
                />
              )}
            />

            <View style={styles.qtyPriceRow}>
              <View style={styles.qtyCol}>
                <Controller
                  control={control}
                  name={`items.${index}.quantity`}
                  render={({ field: { value, onChange } }) => (
                    <Input
                      inputRef={(ref) => setItemRef(`${index}:quantity`, ref)}
                      label="Số lượng *"
                      keyboardType="numeric"
                      returnKeyType="next"
                      submitBehavior="submit"
                      onSubmitEditing={() => focusItemField(`${index}:unitPrice`)}
                      value={value ? String(value) : ''}
                      onChangeText={(txt) => {
                        const parsed = parseFormattedDigits(txt);
                        onChange(parsed ?? 0);
                      }}
                      error={itemErrors?.quantity?.message}
                    />
                  )}
                />
              </View>
              <View style={styles.priceCol}>
                <Controller
                  control={control}
                  name={`items.${index}.unitPrice`}
                  render={({ field: { value, onChange } }) => (
                    <Input
                      inputRef={(ref) => setItemRef(`${index}:unitPrice`, ref)}
                      label="Đơn giá (đ) *"
                      keyboardType="numeric"
                      returnKeyType="next"
                      submitBehavior="submit"
                      onSubmitEditing={() => focusItemField(`${index}:description`)}
                      value={value ? formatIntegerWithDots(value) : ''}
                      placeholder="0"
                      onChangeText={(txt) => {
                        const parsed = parseFormattedDigits(txt);
                        onChange(parsed ?? 0);
                      }}
                      error={itemErrors?.unitPrice?.message}
                    />
                  )}
                />
              </View>
            </View>

            <Controller
              control={control}
              name={`items.${index}.description`}
              render={({ field: { value, onChange, onBlur } }) => (
                <Input
                  inputRef={(ref) => setItemRef(`${index}:description`, ref)}
                  label="Ghi chú hạng mục (tùy chọn)"
                  placeholder="Thông số phụ tùng hoặc bảo hành..."
                  returnKeyType={index < fields.length - 1 ? 'next' : 'done'}
                  submitBehavior={index < fields.length - 1 ? 'submit' : 'blurAndSubmit'}
                  onSubmitEditing={() => {
                    if (index < fields.length - 1) {
                      focusItemField(`${index + 1}:name`);
                    }
                  }}
                  value={value ?? ''}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  maxLength={500}
                  error={itemErrors?.description?.message}
                />
              )}
            />
          </View>
        );
      })}

      <View
        style={[
          styles.totalPreview,
          {
            backgroundColor: theme.colors.primaryLight,
            borderColor: theme.colors.primaryBorder,
            borderRadius: theme.radii.default,
          },
        ]}
      >
        <AppText variant="bodyMedium" weight={theme.fontWeights.semibold}>
          Tổng cộng báo giá
        </AppText>
        <AppText variant="h3" tone="primary">
          {formatVnd(calculatedTotal)}
        </AppText>
      </View>

      {serverError ? (
        <AppText variant="caption" tone="error">
          {serverError}
        </AppText>
      ) : null}

      <View style={styles.actionsRow}>
        {onCancel ? (
          <Button
            title="Hủy chỉnh sửa"
            variant="secondary"
            onPress={onCancel}
            style={styles.flex1}
          />
        ) : null}
        <Button
          title={mode === 'initial' ? 'Gửi báo giá cho khách' : 'Gửi báo giá điều chỉnh'}
          loading={submitting}
          onPress={() => {
            void handleFormSubmit();
          }}
          style={styles.flex1}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
  },
  textarea: {
    minHeight: 74,
    textAlignVertical: 'top',
  },
  noticeBox: {
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  noticeActions: {
    flexDirection: 'row',
    gap: 8,
  },
  itemsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemCard: {
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  typeToggleRow: {
    flexDirection: 'row',
    gap: 6,
  },
  typeChip: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  qtyPriceRow: {
    flexDirection: 'row',
    gap: 10,
  },
  qtyCol: {
    flex: 1,
  },
  priceCol: {
    flex: 2,
  },
  totalPreview: {
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  flex1: {
    flex: 1,
  },
});
