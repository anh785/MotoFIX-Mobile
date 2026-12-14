import { z } from 'zod';

export const rescueDetailsSchema = z.object({
  vehicleBrand: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập hãng xe (ví dụ: Honda, Yamaha)')
    .max(50, 'Hãng xe tối đa 50 ký tự'),
  vehicleModel: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập dòng xe (ví dụ: Air Blade, Exciter)')
    .max(100, 'Dòng xe tối đa 100 ký tự'),
  vehicleLicensePlate: z
    .string()
    .trim()
    .max(20, 'Biển số xe tối đa 20 ký tự')
    .optional()
    .or(z.literal('')),
  problemDescription: z
    .string()
    .trim()
    .min(1, 'Vui lòng mô tả sự cố xe gặp phải')
    .max(2000, 'Mô tả sự cố tối đa 2.000 ký tự'),
});

export type RescueDetailsFormValues = z.infer<typeof rescueDetailsSchema>;

export const confirmedLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  address: z.string().trim().min(1, 'Vui lòng xác định vị trí cứu hộ').max(500),
});
