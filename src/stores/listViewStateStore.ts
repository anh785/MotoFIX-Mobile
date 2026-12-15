import { create } from 'zustand';
import type { BookingHistoryFilter } from '../types/booking';
import { formatLocalDateIso } from '../utils/formatters';

export type BookingsTabKey = 'active' | 'history';

export interface BookingsListViewState {
  tab: BookingsTabKey;
  filter: BookingHistoryFilter;
  page: number;
}

export interface ListViewStateStore {
  customerBookings: BookingsListViewState;
  providerBookings: BookingsListViewState;
  providerRevenueDate: string;
  setCustomerBookingsState: (patch: Partial<BookingsListViewState>) => void;
  setProviderBookingsState: (patch: Partial<BookingsListViewState>) => void;
  setProviderRevenueDate: (date: string) => void;
  resetListViewStates: () => void;
}

const createInitialState = () => ({
  customerBookings: {
    tab: 'active' as BookingsTabKey,
    filter: 'ALL' as BookingHistoryFilter,
    page: 0,
  },
  providerBookings: {
    tab: 'active' as BookingsTabKey,
    filter: 'ALL' as BookingHistoryFilter,
    page: 0,
  },
  providerRevenueDate: formatLocalDateIso(),
});

export const useListViewStateStore = create<ListViewStateStore>((set) => ({
  ...createInitialState(),
  setCustomerBookingsState: (patch) =>
    set((state) => ({
      customerBookings: {
        ...state.customerBookings,
        ...patch,
      },
    })),
  setProviderBookingsState: (patch) =>
    set((state) => ({
      providerBookings: {
        ...state.providerBookings,
        ...patch,
      },
    })),
  setProviderRevenueDate: (date) =>
    set(() => ({
      providerRevenueDate: date || formatLocalDateIso(),
    })),
  resetListViewStates: () => set(createInitialState()),
}));
