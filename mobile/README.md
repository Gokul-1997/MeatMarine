# Meat Marine – customer app

React Native (Expo SDK 58, Expo Router). See the [root README](../README.md) for the full setup.

```bash
nvm use 22          # Expo SDK 58 needs Node 22.13+
npm install
npx expo start      # scan the QR code with Expo Go, or press i / a for simulator / emulator
```

| Folder | What |
|---|---|
| `src/app/` | Screens (file-based routes). `(tabs)/` = Home, Categories, Cart (checkout), Orders, Account |
| `src/components/` | UI kit, product cards, add-to-cart sheet, checkout widgets |
| `src/lib/` | API client with token refresh, React Query hooks, types, formatting, push, deeplinks |
| `src/store/` | Zustand stores: cart (persisted, guest friendly), location, auth (SecureStore) |
| `assets/images/` | App icon, splash and logo generated from the Meat Marine logo |

Checks: `npx tsc --noEmit` · `npx expo lint` · `npx expo-doctor`

Builds: `npx eas-cli@latest build -p android` (remote push notifications need a dev/production build, not Expo Go).
