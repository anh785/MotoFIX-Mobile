import { create } from 'zustand';
import type { MediaType, UploadedMedia } from '@/types/media';

export interface ConfirmedLocation {
  latitude: number;
  longitude: number;
  address: string;
  accuracyM?: number | null;
}

export type DraftMediaStatus = 'pending' | 'uploading' | 'uploaded' | 'error';

export interface DraftMediaItem {
  id: string;
  uri: string;
  name: string;
  type: string;
  fileSize?: number | null;
  mediaType: MediaType;
  status: DraftMediaStatus;
  progress: number;
  uploaded?: UploadedMedia;
  error?: string;
}

interface RescueDraftState {
  confirmedLocation: ConfirmedLocation | null;
  selectedVehicleId: string | null;
  vehicleBrand: string;
  vehicleModel: string;
  vehicleLicensePlate: string;
  problemDescription: string;
  mediaItems: DraftMediaItem[];
  setConfirmedLocation: (location: ConfirmedLocation | null) => void;
  setVehicleFields: (fields: {
    selectedVehicleId?: string | null;
    vehicleBrand?: string;
    vehicleModel?: string;
    vehicleLicensePlate?: string;
  }) => void;
  setProblemDescription: (value: string) => void;
  addMediaItems: (items: DraftMediaItem[]) => void;
  updateMediaItem: (id: string, patch: Partial<DraftMediaItem>) => void;
  removeMediaItem: (id: string) => void;
  resetDraft: () => void;
}

const initialState = {
  confirmedLocation: null as ConfirmedLocation | null,
  selectedVehicleId: null as string | null,
  vehicleBrand: '',
  vehicleModel: '',
  vehicleLicensePlate: '',
  problemDescription: '',
  mediaItems: [] as DraftMediaItem[],
};

export const useRescueDraftStore = create<RescueDraftState>((set) => ({
  ...initialState,
  setConfirmedLocation: (confirmedLocation) => set({ confirmedLocation }),
  setVehicleFields: (fields) =>
    set((state) => ({
      selectedVehicleId:
        fields.selectedVehicleId !== undefined ? fields.selectedVehicleId : state.selectedVehicleId,
      vehicleBrand: fields.vehicleBrand !== undefined ? fields.vehicleBrand : state.vehicleBrand,
      vehicleModel: fields.vehicleModel !== undefined ? fields.vehicleModel : state.vehicleModel,
      vehicleLicensePlate:
        fields.vehicleLicensePlate !== undefined
          ? fields.vehicleLicensePlate
          : state.vehicleLicensePlate,
    })),
  setProblemDescription: (problemDescription) => set({ problemDescription }),
  addMediaItems: (items) =>
    set((state) => ({
      mediaItems: [...state.mediaItems, ...items],
    })),
  updateMediaItem: (id, patch) =>
    set((state) => ({
      mediaItems: state.mediaItems.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    })),
  removeMediaItem: (id) =>
    set((state) => ({
      mediaItems: state.mediaItems.filter((item) => item.id !== id),
    })),
  resetDraft: () => set({ ...initialState }),
}));
