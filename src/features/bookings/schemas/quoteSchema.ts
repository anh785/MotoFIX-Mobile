import { z } from 'zod';
import type { CreateQuotePayload } from '@/types/booking';

export const quoteItemSchema = z.object({
  itemType: z.enum(['LABOR', 'PART']),
  name: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập tên hạng mục.')
    .max(200, 'Tên hạng mục tối đa 200 ký tự.'),
  quantity: z.coerce
    .number({ invalid_type_error: 'Số lượng không hợp lệ.' })
    .int('Số lượng phải là số nguyên.')
    .min(1, 'Số lượng tối thiểu là 1.')
    .max(999, 'Số lượng tối đa 999.'),
  unitPrice: z.coerce
    .number({ invalid_type_error: 'Đơn giá không hợp lệ.' })
    .finite('Đơn giá không hợp lệ.')
    .min(0, 'Đơn giá không được âm.')
    .max(999_999_999, 'Đơn giá tối đa 999.999.999 đ.'),
  description: z.string().trim().max(500, 'Mô tả tối đa 500 ký tự.').optional(),
});

export const createQuoteSchema = z.object({
  diagnosisNote: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập chẩn đoán hư hỏng.')
    .max(2000, 'Chẩn đoán tối đa 2000 ký tự.'),
  items: z.array(quoteItemSchema).min(1, 'Báo giá phải có ít nhất 1 hạng mục.'),
});

export type CreateQuoteFormValues = z.infer<typeof createQuoteSchema>;

export function toCreateQuotePayload(values: CreateQuoteFormValues): CreateQuotePayload {
  return {
    diagnosis_note: values.diagnosisNote.trim(),
    items: values.items.map((item) => {
      const desc = item.description?.trim();
      return {
        item_type: item.itemType,
        name: item.name.trim(),
        quantity: item.quantity,
        unit_price: item.unitPrice,
        ...(desc ? { description: desc } : {}),
      };
    }),
  };
}
