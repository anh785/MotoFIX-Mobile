import { rejectProviderSchema } from '@/features/admin/schemas/rejectProviderSchema';
import { changePasswordSchema } from '@/features/auth/schemas/changePasswordSchema';
import { forgotPasswordSchema } from '@/features/auth/schemas/forgotPasswordSchema';
import { googleLinkSchema, googleRegisterSchema } from '@/features/auth/schemas/googleRegisterSchema';
import { loginSchema } from '@/features/auth/schemas/loginSchema';
import { registerSchema } from '@/features/auth/schemas/registerSchema';
import { resetPasswordWithTokenSchema } from '@/features/auth/schemas/resetPasswordWithTokenSchema';
import { confirmedLocationSchema, rescueDetailsSchema } from '@/features/bookings/schemas/createBookingSchema';
import { createQuoteSchema, toCreateQuotePayload } from '@/features/bookings/schemas/quoteSchema';
import { acceptOfferSchema } from '@/features/provider/schemas/offerResponseSchema';
import { providerProfileSchema } from '@/features/provider/schemas/providerProfileSchema';

describe('Validation Schemas (Jest Unit — AAA)', () => {
  it('validates loginSchema for valid credentials, bad email, and blank password', () => {
    // Arrange
    const valid = { email: 'user@example.com', password: 'secret' };
    const badEmail = { email: 'not-an-email', password: 'secret' };
    const blankPass = { email: 'user@example.com', password: '' };

    // Act & Assert
    expect(loginSchema.safeParse(valid).success).toBe(true);
    expect(loginSchema.safeParse(badEmail).success).toBe(false);
    expect(loginSchema.safeParse(blankPass).success).toBe(false);
  });

  it('validates registerSchema password length and confirmation match', () => {
    // Arrange
    const valid = {
      fullName: 'Nguyen Van A',
      email: 'a@example.com',
      phone: '0901234567',
      password: 'Password123',
      confirmPassword: 'Password123',
    };
    const mismatch = { ...valid, confirmPassword: 'Password456' };
    const tooShort = { ...valid, password: '123', confirmPassword: '123' };

    // Act & Assert
    expect(registerSchema.safeParse(valid).success).toBe(true);
    expect(registerSchema.safeParse(mismatch).success).toBe(false);
    expect(registerSchema.safeParse(tooShort).success).toBe(false);
  });

  it('validates googleRegisterSchema (required phone, no password) and googleLinkSchema', () => {
    // Arrange
    const missingPhone = { fullName: 'Google User', phone: '' };
    const invalidPhone = { fullName: 'Google User', phone: 'abc' };
    const validGoogle = { fullName: 'Google User', phone: '0912345678' };

    // Act & Assert
    expect(googleRegisterSchema.safeParse(missingPhone).success).toBe(false);
    expect(googleRegisterSchema.safeParse(invalidPhone).success).toBe(false);
    expect(googleRegisterSchema.safeParse(validGoogle).success).toBe(true);
    expect(googleLinkSchema.safeParse({ password: '' }).success).toBe(false);
    expect(googleLinkSchema.safeParse({ password: 'Password123' }).success).toBe(true);
  });

  it('validates createQuoteSchema and maps to Backend snake_case payload', () => {
    // Arrange
    const validForm = {
      diagnosisNote: 'Thủng lốp sau',
      items: [{ name: 'Vá lốp', itemType: 'LABOR' as const, quantity: '1', unitPrice: '80000' }],
    };

    // Act
    const parsed = createQuoteSchema.parse(validForm);
    const payload = toCreateQuotePayload(parsed);

    // Assert
    expect(payload.diagnosis_note).toBe('Thủng lốp sau');
    expect(payload.items).toHaveLength(1);
    expect(payload.items[0]).toMatchObject({
      name: 'Vá lốp',
      item_type: 'LABOR',
      quantity: 1,
      unit_price: 80000,
    });
  });

  it('validates acceptOfferSchema price range and arrival minutes bounds', () => {
    // Arrange
    const valid = { estimatedMin: '50000', estimatedMax: '120000', estimatedArrivalMinutes: '15' };
    const badRange = { estimatedMin: '150000', estimatedMax: '100000', estimatedArrivalMinutes: '15' };

    // Act & Assert
    expect(acceptOfferSchema.safeParse(valid).success).toBe(true);
    expect(acceptOfferSchema.safeParse(badRange).success).toBe(false);
  });

  it('validates providerProfileSchema and rejectProviderSchema', () => {
    // Arrange
    const validProfile = {
      businessName: 'Tiệm sửa xe ABC',
      address: '123 Lê Lợi, Q1',
      baseLat: 10.77,
      baseLng: 106.7,
      serviceRadiusKm: '10',
    };
    const badRadius = { ...validProfile, serviceRadiusKm: '0' };

    // Act & Assert
    expect(providerProfileSchema.safeParse(validProfile).success).toBe(true);
    expect(providerProfileSchema.safeParse(badRadius).success).toBe(false);
    expect(rejectProviderSchema.safeParse({ reason: '   ' }).success).toBe(false);
    expect(rejectProviderSchema.safeParse({ reason: 'Thiếu ảnh CCCD mặt sau' }).success).toBe(true);
  });

  it('validates changePasswordSchema, forgotPasswordSchema, and resetPasswordWithTokenSchema', () => {
    // Arrange & Act & Assert
    expect(
      changePasswordSchema.safeParse({
        currentPassword: 'oldPassword',
        newPassword: 'newPassword1',
        confirmPassword: 'newPassword1',
      }).success,
    ).toBe(true);
    expect(
      changePasswordSchema.safeParse({
        currentPassword: 'samePassword',
        newPassword: 'samePassword',
        confirmPassword: 'samePassword',
      }).success,
    ).toBe(false);
    expect(
      changePasswordSchema.safeParse({
        currentPassword: 'oldPassword',
        newPassword: 'newPassword1',
        confirmPassword: 'mismatchPassword',
      }).success,
    ).toBe(false);

    expect(forgotPasswordSchema.safeParse({ email: 'user@example.com' }).success).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: 'invalid' }).success).toBe(false);

    expect(
      resetPasswordWithTokenSchema.safeParse({
        email: 'user@example.com',
        token: '123456',
        newPassword: 'NewPassword1',
        confirmPassword: 'NewPassword1',
      }).success,
    ).toBe(true);
    expect(
      resetPasswordWithTokenSchema.safeParse({
        email: 'user@example.com',
        token: '12345',
        newPassword: 'NewPassword1',
        confirmPassword: 'NewPassword2',
      }).success,
    ).toBe(false);
  });

  it('validates rescueDetailsSchema and confirmedLocationSchema', () => {
    // Arrange & Act & Assert
    expect(
      rescueDetailsSchema.safeParse({
        vehicleBrand: 'Honda',
        vehicleModel: 'Vision',
        vehicleLicensePlate: '59X2-12345',
        problemDescription: 'Xe thủng lốp sau',
      }).success,
    ).toBe(true);
    expect(
      rescueDetailsSchema.safeParse({
        vehicleBrand: '',
        vehicleModel: 'Vision',
        vehicleLicensePlate: '',
        problemDescription: 'Xe thủng lốp sau',
      }).success,
    ).toBe(false);
    expect(
      confirmedLocationSchema.safeParse({
        latitude: 10.7769,
        longitude: 106.7009,
        address: '123 Lê Lợi, Q1',
      }).success,
    ).toBe(true);
    expect(
      confirmedLocationSchema.safeParse({
        latitude: 95,
        longitude: 106.7009,
        address: '',
      }).success,
    ).toBe(false);
  });
});
