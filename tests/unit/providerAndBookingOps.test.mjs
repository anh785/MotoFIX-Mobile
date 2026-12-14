import assert from 'node:assert/strict';
import test from 'node:test';

import { validateProviderDocumentAsset } from '../../src/features/media/api/mediaApi.ts';
import {
  createQuoteSchema,
  toCreateQuotePayload,
} from '../../src/features/bookings/schemas/quoteSchema.ts';
import { acceptOfferSchema } from '../../src/features/provider/schemas/offerResponseSchema.ts';
import { providerProfileSchema } from '../../src/features/provider/schemas/providerProfileSchema.ts';
import {
  canCustomerCancelBooking,
  canProviderCancelBooking,
  canProviderCompleteBooking,
  canProviderRollbackQuote,
  canTrackProviderLocation,
  canViewBookingRoute,
  isNewerLocationSample,
} from '../../src/utils/bookingRules.ts';
import { getReviewEligibility } from '../../src/utils/formatters.ts';

test('providerProfileSchema validates radius bounds and required fields', () => {
  const ok = providerProfileSchema.safeParse({
    businessName: 'Tiệm sửa xe Minh Phát',
    address: '227 Nguyễn Văn Cừ, Q5',
    serviceRadiusKm: 10,
  });
  assert.equal(ok.success, true);

  const tooFar = providerProfileSchema.safeParse({
    businessName: 'Tiệm A',
    address: 'Q5',
    serviceRadiusKm: 80,
  });
  assert.equal(tooFar.success, false);
});

test('acceptOfferSchema enforces estimatedMax >= estimatedMin and arrival bounds', () => {
  const valid = acceptOfferSchema.safeParse({
    estimatedMin: 100000,
    estimatedMax: 250000,
    estimatedArrivalMinutes: 15,
    note: 'Có sẵn săm xe',
  });
  assert.equal(valid.success, true);

  const invalidRange = acceptOfferSchema.safeParse({
    estimatedMin: 300000,
    estimatedMax: 200000,
    estimatedArrivalMinutes: 15,
  });
  assert.equal(invalidRange.success, false);
});

test('createQuoteSchema and toCreateQuotePayload convert to Backend snake_case', () => {
  const parsed = createQuoteSchema.parse({
    diagnosisNote: 'Thủng săm sau',
    items: [
      {
        itemType: 'LABOR',
        name: 'Công vá / thay săm',
        quantity: 1,
        unitPrice: 50000,
        description: 'Bao gồm kiểm tra van',
      },
      {
        itemType: 'PART',
        name: 'Ruột xe IRC',
        quantity: 1,
        unitPrice: 90000,
      },
    ],
  });

  const payload = toCreateQuotePayload(parsed);
  assert.equal(payload.diagnosis_note, 'Thủng săm sau');
  assert.equal(payload.items[0].item_type, 'LABOR');
  assert.equal(payload.items[0].unit_price, 50000);
  assert.equal(payload.items[1].item_type, 'PART');
  assert.equal(payload.items[1].description, undefined);
});

test('validateProviderDocumentAsset accepts valid images and rejects oversized or non-image files', () => {
  assert.equal(
    validateProviderDocumentAsset({
      uri: 'file:///cccd.jpg',
      name: 'cccd.jpg',
      type: 'image/jpeg',
      fileSize: 1024 * 1024,
    }),
    null,
  );
  assert.ok(
    validateProviderDocumentAsset({
      uri: 'file:///video.mp4',
      name: 'video.mp4',
      type: 'video/mp4',
      fileSize: 1024 * 1024,
    }),
  );
  assert.ok(
    validateProviderDocumentAsset({
      uri: 'file:///big.png',
      name: 'big.png',
      type: 'image/png',
      fileSize: 6 * 1024 * 1024,
    }),
  );
});

test('bookingRules enforces cancel, complete, rollback, and tracking transitions', () => {
  const acceptedQuote = {
    id: 'q1',
    quoteId: 'q1',
    bookingId: 'b1',
    version: 1,
    basedOnQuoteId: null,
    diagnosisNote: 'Test',
    totalAmount: 100000,
    status: 'ACCEPTED',
    createdAt: '2026-12-15T00:00:00Z',
    respondedAt: null,
    items: [],
  };
  const pendingQuote = { ...acceptedQuote, id: 'q2', quoteId: 'q2', version: 2, status: 'PENDING' };

  assert.equal(canCustomerCancelBooking({ status: 'IN_PROGRESS' }, [acceptedQuote]), false);
  assert.equal(canCustomerCancelBooking({ status: 'IN_PROGRESS' }, [acceptedQuote, pendingQuote]), true);
  assert.equal(canCustomerCancelBooking({ status: 'WAITING_PAYMENT' }, [pendingQuote]), false);

  assert.equal(canProviderCancelBooking({ status: 'IN_PROGRESS' }), true);
  assert.equal(canProviderCancelBooking({ status: 'WAITING_PAYMENT' }), false);

  assert.equal(canProviderCompleteBooking({ status: 'IN_PROGRESS' }, [acceptedQuote]), true);
  assert.equal(canProviderCompleteBooking({ status: 'IN_PROGRESS' }, [acceptedQuote, pendingQuote]), false);

  assert.equal(canProviderRollbackQuote({ status: 'IN_PROGRESS' }, [acceptedQuote, pendingQuote]), true);
  assert.equal(canProviderRollbackQuote({ status: 'IN_PROGRESS' }, [acceptedQuote]), false);

  assert.equal(canTrackProviderLocation({ status: 'PROVIDER_EN_ROUTE' }), true);
  assert.equal(canTrackProviderLocation({ status: 'SELECTED_PROVIDER' }), false);

  assert.equal(canViewBookingRoute({ status: 'SELECTED_PROVIDER' }, 'PROVIDER'), true);
  assert.equal(canViewBookingRoute({ status: 'SELECTED_PROVIDER' }, 'CUSTOMER'), false);
  assert.equal(canViewBookingRoute({ status: 'PROVIDER_EN_ROUTE' }, 'CUSTOMER'), true);
});

test('isNewerLocationSample prevents stale packets from overwriting newer coordinates', () => {
  const older = {
    bookingId: 'b1',
    providerId: 'p1',
    latitude: 10.76,
    longitude: 106.68,
    accuracyM: 10,
    heading: null,
    speedMps: null,
    recordedAt: '2026-12-15T10:00:00Z',
    updatedAt: '2026-12-15T10:00:00Z',
    stale: false,
    message: null,
  };
  const newer = { ...older, recordedAt: '2026-12-15T10:00:30Z' };

  assert.equal(isNewerLocationSample(newer, older), true);
  assert.equal(isNewerLocationSample(older, newer), false);
});

test('getReviewEligibility enforces 168h window and reviewed state', () => {
  const baseMs = Date.parse('2026-12-15T00:00:00Z');
  const eligible = getReviewEligibility(
    {
      status: 'COMPLETED',
      isReviewed: false,
      reviewDeadline: null,
      completedAt: '2026-12-15T00:00:00Z',
      updatedAt: null,
      createdAt: '2026-12-15T00:00:00Z',
    },
    baseMs + 2 * 3600 * 1000,
  );
  assert.equal(eligible.state, 'ELIGIBLE');

  const expired = getReviewEligibility(
    {
      status: 'COMPLETED',
      isReviewed: false,
      reviewDeadline: null,
      completedAt: '2026-12-15T00:00:00Z',
      updatedAt: null,
      createdAt: '2026-12-15T00:00:00Z',
    },
    baseMs + 168 * 3600 * 1000,
  );
  assert.equal(expired.state, 'EXPIRED');
});
