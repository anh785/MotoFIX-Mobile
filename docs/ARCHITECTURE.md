# MotoFIX Mobile — Foundation Architecture (Phase 01)

## 1. Guiding Principles
- **Inherit over rewrite**: Reuse pure TypeScript domain types, business rules, formatters, query keys, Vietnamese copy, and design tokens directly from `MotoFIX-Frontend` without creating runtime cross-repo imports.
- **Single Backend**: Serve Web and Mobile from `MotoFIX-Backend` (`com.nhom6.motofix`) without breaking Web contracts or weakening security.
- **Independent EAS Cloud Builds**: `MotoFIX-Mobile` is self-contained inside its own Git repository and targets Expo SDK 58 (`~58.1.3`) + React Native `0.88.2` + TypeScript Strict (`~6.0.3`).
- **No Footer on Mobile**: Web `SiteFooter` is completely removed. Policy/Help/FAQ/Contact content (`src/constants/siteInfo.ts`, `src/config/contact.ts`) is preserved for placement inside Account/Help screens in later phases.

## 2. Directory Layout
```text
MotoFIX-Mobile/
├── assets/images/            # MotoFIX brand marks (red/blue) + hero/process illustrations + Expo app icons
├── docs/                     # Durable engineering architecture docs (tracked)
├── report/                   # Local phase reports & ADB screenshots (gitignored via /report/)
└── src/
    ├── api/                  # Axios client, errorHandler (Render cold-start distinction), healthApi, QueryClient, queryKeys
    ├── app/                  # Expo Router file-based navigation (zero route collisions)
    │   ├── _layout.tsx       # SafeAreaProvider -> QueryClientProvider -> MotoFixThemeProvider -> ToastProvider -> Stack
    │   ├── index.tsx         # Guest/Bootstrap Entry screen + live Backend /health status
    │   ├── forbidden.tsx     # 403 Forbidden
    │   ├── +not-found.tsx    # 404 Not Found
    │   ├── (auth)/           # GuestGuard + customer theme (/login, Phase 2 adds register/forgot/reset)
    │   ├── customer/         # AuthGuard + RoleGuard(['CUSTOMER']) + customer red theme
    │   ├── provider/         # AuthGuard + RoleGuard(['PROVIDER']) + provider blue theme
    │   └── admin/            # AuthGuard + RoleGuard(['ADMIN']) + admin red theme
    ├── components/
    │   ├── guards/           # AuthGuard, GuestGuard, RoleGuard
    │   ├── layout/           # Screen (SafeArea + KeyboardAvoiding, NO Footer), Header
    │   └── ui/               # AppText, BrandLogo, Button, Card, Dialog, Divider, EmptyState, ErrorState, Input, LoadingIndicator, LoadingScreen, StatusBadge, Toast
    ├── config/               # env.ts (EXPO_PUBLIC_* validator), contact.ts
    ├── constants/            # commonIssues.ts, siteInfo.ts
    ├── features/diagnostics/ # __DEV__-only verification modal (excluded from production navigation)
    ├── stores/               # authStore.ts (in-memory Zustand; SecureStore refresh wired in Phase 02)
    ├── theme/                # Exact Web tokens.css design tokens + MotoFixThemeProvider
    ├── types/                # Domain contracts reused from Web (auth, booking, chat, media, provider, vehicle)
    └── utils/                # roles.ts, formatters.ts, bookingRules.ts, safeUrl.ts
```

## 3. State & Data Architecture
- **Server State**: Managed exclusively by `@tanstack/react-query` (`src/api/queryClient.ts`), strictly scoped by `(userId, activeRole)` in `src/api/queryKeys.ts`. Mutations NEVER auto-retry; read queries retry at most once on transient network/5xx errors (never on 4xx, offline, canceled, or Render cold start).
- **Client / Session State**: Managed by `zustand` (`src/stores/authStore.ts`). Access tokens stay strictly in memory (never plain `AsyncStorage`). `sessionEpoch` guards against cross-session or cross-role stale response leakage.
- **Error Normalization (`src/api/errorHandler.ts`)**: Distinguishes `OFFLINE`, `NETWORK_UNAVAILABLE`, `TIMEOUT`, `RENDER_COLD_START` (only when target host is Render + gateway 502/503/504 without JSON business payload or Render timeout while online), `UNAUTHORIZED`, `FORBIDDEN`, `VALIDATION`, `CONFLICT`, `RATE_LIMITED`, `BACKEND_UNAVAILABLE`, `SERVER_ERROR`, and `BUSINESS_ERROR`.

## 4. Phase 02 Authentication Integration Contract
- `src/api/httpClient.ts` exposes `registerHttpAuthHooks({ refreshToken, onSessionInvalidated })` and automatically attaches `Authorization: Bearer <accessToken>` and `X-MotoFix-CSRF: 1` on `/auth/login`, `/auth/refresh`, `/auth/logout`.
- Because `MotoFIX-Backend` currently transports `motofix_refresh` strictly via `HttpOnly` cookie and Android `OkHttp` does not persist cookies securely across app restarts, Phase 02 should add a minimal, opt-in additive mobile token-transport adapter on Backend (e.g., `X-MotoFix-Client: mobile` + `expo-secure-store`) while keeping Web 100% HttpOnly cookie-only. See `report/phase-01/BACKEND-COMPATIBILITY.md` for full details.

## 5. Realtime Foundation (Phase 05)
- Backend exposes native WebSocket STOMP at `/ws` with `Authorization: Bearer <token>` on STOMP `CONNECT`, 10s heartbeats, and topics `/topic/bookings/{id}`, `/topic/bookings/{id}/chat`, `/topic/bookings/{id}/location`, and `/topic/providers/{providerId}/offers`.
- Mobile will reuse `@stomp/stompjs` (native WebSocket, no SockJS) with React Native framing flags (`forceBinaryWSFrames: true`, `appendMissingNULLonIncoming: true`), `NetInfo` + `AppState` lifecycle hooks instead of browser `window` events, and a pure-TS JWT base64url decoder.
