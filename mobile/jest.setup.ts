/**
 * Test set-up for the app's Jest tests (preset jest-expo mocks the native side of Expo modules).
 */
import { jest } from '@jest/globals';

// The cart and location stores persist to AsyncStorage: use its in-memory mock.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Safe-area insets are all zero in tests.
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default,
);
