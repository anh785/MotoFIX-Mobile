import { z } from 'zod';

export const acceptOfferSchema = z
  .object({
    estimatedMin: z.coerce
      .number({ invalid_type_error: 'Vui lòng nhập giá tối thiểu hợp lệ.' })
      .int('Giá tối thiểu phải là số nguyên.')
      .positive('Giá tối thiểu phải lớn hơn 0 đ.')
      .max(999_999_999_999, 'Giá tối thiểu vượt quá giới hạn cho phép.'),
    estimatedMax: z.coerce
      .number({ invalid_type_error: 'Vui lòng nhập giá tối đa hợp lệ.' })
      .int('Giá tối đa phải là số nguyên.')
      .positive('Giá tối đa phải lớn hơn 0 đ.')
      .max(999_999_999_999, 'Giá tối đa vượt quá giới hạn cho phép.'),
    estimatedArrivalMinutes: z.coerce
      .number({ invalid_type_error: 'Vui lòng nhập thời gian dự kiến hợp lệ.' })
      .int('Thời gian dự kiến phải là số nguyên.')
      .positive('Thời gian dự kiến tối thiểu 1 phút.')
      .max(240, 'Thời gian dự kiến tối đa 240 phút.'),
    note: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự.').optional(),
  })
  .refine((data) => data.estimatedMax >= data.estimatedMin, {
    message: 'Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu.',
    path: ['estimatedMax'],
  });

export type AcceptOfferFormValues = z.infer<typeof acceptOfferSchema>;
