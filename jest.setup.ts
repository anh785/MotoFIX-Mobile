jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 0,
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      store.delete(key);
    }),
    __store: store,
  };
});

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    addEventListener: jest.fn(() => jest.fn()),
    fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
  },
  addEventListener: jest.fn(() => jest.fn()),
  fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })),
}));

jest.mock('expo-location', () => ({
  Accuracy: { Low: 1, Balanced: 3, High: 4, Highest: 5 },
  ActivityType: { AutomotiveNavigation: 2 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ status: 'granted', canAskAgain: true })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'granted', canAskAgain: true })),
  getBackgroundPermissionsAsync: jest.fn(async () => ({ status: 'granted', canAskAgain: true })),
  requestBackgroundPermissionsAsync: jest.fn(async () => ({ status: 'granted', canAskAgain: true })),
  hasServicesEnabledAsync: jest.fn(async () => true),
  getCurrentPositionAsync: jest.fn(async () => ({
    coords: { latitude: 10.7769, longitude: 106.7009, accuracy: 12, heading: 0, speed: 0 },
    timestamp: Date.now(),
  })),
  getLastKnownPositionAsync: jest.fn(async () => null),
  hasStartedLocationUpdatesAsync: jest.fn(async () => false),
  startLocationUpdatesAsync: jest.fn(async () => {}),
  stopLocationUpdatesAsync: jest.fn(async () => {}),
}));

jest.mock('expo-task-manager', () => ({
  defineTask: jest.fn(),
  isTaskRegisteredAsync: jest.fn(async () => false),
  getTaskOptionsAsync: jest.fn(async () => null),
}));

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  deleteNotificationChannelAsync: jest.fn(async () => {}),
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: 'ExponentPushToken[jest-mock-token]' })),
  getLastNotificationResponseAsync: jest.fn(async () => null),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  AndroidImportance: { UNKNOWN: 0, UNSPECIFIED: 1, NONE: 2, MIN: 3, LOW: 4, DEFAULT: 5, HIGH: 6, MAX: 7 },
  AndroidNotificationVisibility: { UNKNOWN: 0, PUBLIC: 1, PRIVATE: 2, SECRET: 3 },
}));

jest.mock('expo-device', () => ({
  isDevice: true,
  modelId: 'jest-emu',
  modelName: 'Jest Emulator',
  osVersion: '13',
}));

jest.mock('expo-constants', () => ({
  expoConfig: {
    extra: {
      eas: { projectId: '6d52891d-f774-4a76-8a31-f234d62065a2' },
    },
  },
}));

jest.mock('expo-image-picker', () => ({
  MediaTypeOptions: { All: 'All', Images: 'Images', Videos: 'Videos' },
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  requestCameraPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
}));

jest.mock('expo-video', () => ({
  VideoView: () => null,
  useVideoPlayer: jest.fn(() => ({ play: jest.fn(), pause: jest.fn(), release: jest.fn() })),
}));

jest.mock('@rnmapbox/maps', () => ({
  __esModule: true,
  default: {
    setAccessToken: jest.fn(),
    MapView: () => null,
    Camera: () => null,
    PointAnnotation: () => null,
    ShapeSource: () => null,
    LineLayer: () => null,
    FillLayer: () => null,
    CircleLayer: () => null,
  },
  setAccessToken: jest.fn(),
  MapView: () => null,
  Camera: () => null,
  PointAnnotation: () => null,
  ShapeSource: () => null,
  LineLayer: () => null,
  FillLayer: () => null,
  CircleLayer: () => null,
}));

jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(),
    hasPlayServices: jest.fn(async () => true),
    signIn: jest.fn(async () => ({ data: { idToken: 'mock-google-id-token' } })),
    getTokens: jest.fn(async () => ({ idToken: 'mock-google-id-token' })),
    signOut: jest.fn(async () => {}),
  },
  isCancelledResponse: jest.fn(() => false),
}));

jest.mock('@stream-io/video-react-native-sdk', () => ({
  CallingState: {
    IDLE: 'idle',
    RINGING: 'ringing',
    JOINING: 'joining',
    JOINED: 'joined',
    RECONNECTING: 'reconnecting',
    LEFT: 'left',
  },
  StreamVideo: ({ children }: { children: React.ReactNode }) => children,
  StreamVideoClient: {
    getOrCreateInstance: jest.fn(() => ({
      call: jest.fn(() => ({
        join: jest.fn(async () => {}),
        leave: jest.fn(async () => {}),
        camera: { disable: jest.fn(async () => {}) },
        microphone: {
          enable: jest.fn(async () => {}),
          disable: jest.fn(async () => {}),
          toggle: jest.fn(async () => {}),
        },
        state: {
          callingState$: {
            subscribe: jest.fn(() => ({ unsubscribe: jest.fn() })),
          },
        },
      })),
      disconnectUser: jest.fn(async () => {}),
    })),
  },
  callManager: {
    speaker: {
      setForceSpeakerphoneOn: jest.fn(),
    },
  },
}));

jest.mock('@stream-io/react-native-webrtc', () => ({}));

jest.mock('@sentry/react-native', () => ({
  init: jest.fn(),
  captureException: jest.fn(() => 'mock-sentry-event-id'),
  captureMessage: jest.fn(() => 'mock-sentry-message-id'),
  addBreadcrumb: jest.fn(),
  withScope: jest.fn((callback: (scope: Record<string, unknown>) => unknown) => {
    const scope = {
      setLevel: jest.fn(),
      setTag: jest.fn(),
      setContext: jest.fn(),
      setExtra: jest.fn(),
    };
    return callback(scope);
  }),
  wrap: jest.fn((component: unknown) => component),
}));

jest.mock('@expo/vector-icons', () => {
  const mockReact = require('react');
  const { Text } = require('react-native');
  return {
    Feather: ({ name }: { name?: string }) => mockReact.createElement(Text, null, name ?? 'icon'),
    Ionicons: ({ name }: { name?: string }) => mockReact.createElement(Text, null, name ?? 'icon'),
    MaterialIcons: ({ name }: { name?: string }) => mockReact.createElement(Text, null, name ?? 'icon'),
  };
});

jest.mock('react-native-safe-area-context', () => {
  const mockReact = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaProvider: ({ children }: { children: unknown }) =>
      mockReact.createElement(View, null, children),
    SafeAreaView: ({ children }: { children: unknown }) =>
      mockReact.createElement(View, null, children),
    useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 16, left: 0 }),
  };
});

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: jest.fn(() => true),
  }),
  useLocalSearchParams: () => ({}),
  usePathname: () => '/',
  Link: ({ children }: { children: React.ReactNode }) => children,
}));
