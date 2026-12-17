# Meat Marine – Fish Market 🐟

Fresh fish & meat delivery app (customer mobile app + shop admin website + backend API).

| Part | Tech | Folder |
|---|---|---|
| Mobile app (Android + iOS) | React Native · Expo SDK 58 · Expo Router · TanStack Query · Zustand | [`mobile/`](mobile/) |
| Shop admin website (served at `/admin`) | React · Vite · TanStack Query | [`admin/`](admin/) |
| REST API | Node.js · Express 5 · TypeScript · Prisma · Zod | [`backend/`](backend/) |
| Database | PostgreSQL | `backend/prisma/schema.prisma` |
| Payments | Razorpay (UPI, cards, net banking) + Cash on delivery | |
| OTP login | MSG91 (console mode for development) | |
| Push | Expo push notifications | |

---

## 1. Run it locally

### Requirements
- **Node.js 22+** (Expo SDK 58 needs Node 22.13 or newer → `nvm install 22 && nvm use 22`)
- PostgreSQL 14+ running locally (or `docker compose up -d db`)
- Expo Go app on your phone, or an Android emulator / iOS simulator

### Backend
```bash
cd backend
cp .env.example .env          # set DATABASE_URL + secrets
npm install
npx prisma migrate dev        # creates tables
npm run db:seed               # demo store, 34 products, coupons, staff accounts
npm run dev                   # http://localhost:4000  (health: /health)
npm run test:smoke            # end-to-end API test (login → order → pay → deliver → refund)
```
In development:
- **OTP** is printed in the API log, and with `DEV_FIXED_OTP=123456` every OTP is `123456`.
- **Payments** run in **mock mode** when Razorpay keys are empty – the app shows a "Simulate payment" screen.

### Mobile app
```bash
cd mobile
npm install
npx expo start                # scan the QR code with Expo Go (phone on the same Wi-Fi)
```
The app finds the API automatically on the machine running Metro (port 4000).
For staging/production set `EXPO_PUBLIC_API_URL=https://api.yourdomain.com` in `mobile/.env`.

### Admin website
```bash
cd admin
npm install
npm run dev                   # http://localhost:5174/admin/  (uses the API on localhost:4000)
npm run build                 # admin/dist – the API then serves it at http://localhost:4000/admin
```
Log in with the demo admin below. Orders, stock, products with photos, categories, banners, coupons and customers
(see [deploy/README.md](deploy/README.md#admin-web-panel)).

### Tests (run before every release)
```bash
cd backend && npm test        # 169 API tests: OTP login, browsing, cart pricing, orders, payments, admin, photos, riders
cd backend && npm run test:smoke   # end-to-end run against the dev API (needs `npm run dev` running)
cd mobile && npm test         # 101 app tests: formatting, cart, API errors, login screen, add button, options
cd mobile && npx tsc --noEmit && npx expo lint
cd admin && npx tsc --noEmit && npm run build
```
The API tests create a throw-away schema in your **local** PostgreSQL (they refuse any other host), use fake SMS
and simulated payments, and drop the schema when they finish. Each feature is tested both ways: the normal path
and the ways it must be refused (other people's data, sold-out stock, full slots, bad coupons, wrong codes,
changed prices, staff-only pages, offline and server errors in the app).

> The demo store is in **Velachery, Chennai** (12 km radius + listed pincodes such as 600042, 600020).
> Use pincode **600042** on the location screen, or set your simulator location near Chennai.
> Change the store in `backend/prisma/seed.ts` (or via the admin API) before going live.

### Demo accounts (after seeding)
| Role | Phone | OTP (dev) |
|---|---|---|
| Admin | 9000000001 | 123456 |
| Store manager (Velachery) | 9000000002 | 123456 |
| Delivery partner | 9000000003 | 123456 |
| Customer | any new number | 123456 |

---

## 2. What's in the app

Same core flow as TenderCuts, plus the gaps we fixed:

| Area | Meat Marine |
|---|---|
| Onboarding | **Browse first** – only a location is needed. Login (OTP) is asked only at checkout. |
| Location | GPS or **pincode**, nearest store auto-selected, "notify me" lead capture for areas we don't serve yet |
| Home | Express ETA / next slot strip, banners, categories (English + Tamil), **Today's catch**, **Order again**, offers, bestsellers |
| Search | Works with **local names** – Vanjaram, Sankara, Nethili, Eral, Nandu, Nattu Kozhi… + recent & popular searches |
| Product | Weight options, **cleaning / cut styles**, and the **net weight you actually receive** for each style (gross vs net transparency), price/kg, catch note, sea/river/farm source |
| Quick add | One bottom sheet: weight + cut + quantity, without leaving the list |
| Cart = checkout | **Single screen**: address, express vs slot (live capacity), **best coupon auto-applied**, wallet, delivery instructions, payment method, bill – no multi-step checkout |
| Free delivery | Progress bar "Add ₹X more for FREE delivery" |
| Stock | Live per-store stock, sold-out handling, **"Notify me when back in stock"** push |
| Payments | Razorpay checkout (UPI intent support) + COD, retry payment for 15 min, auto-cancel & stock release if unpaid, late-payment auto refund |
| Tracking | Live timeline (auto-refresh) + push for every status: placed → confirmed → cleaning & packing → out for delivery → delivered |
| **Fair Weight Guarantee** | Store records actual packed weight; if short beyond 2% the difference is **refunded automatically** (wallet for prepaid, less cash for COD) |
| Cancel | Self-cancel until packing starts – **instant refund to wallet** (or to source by admin) |
| After delivery | Rate order with quick tags, **one-tap reorder** at today's prices |
| Wallet & referral | Wallet ledger, refer & earn (both get ₹100 after friend's first delivered order) |
| Account | Addresses with GPS pin, notifications inbox, WhatsApp/call support |

---

## 3. Architecture

```
mobile (Expo / React Native)
  ├─ src/app/            screens (file-based routing)
  ├─ src/components/     UI kit, product cards, add-to-cart sheet, checkout widgets
  ├─ src/lib/            api client (auto token refresh), react-query hooks, types, formatters
  └─ src/store/          zustand: cart (persisted, works for guests), location, auth (SecureStore)
          │  HTTPS / JSON (Bearer JWT)
          ▼
backend (Express 5 + Prisma)
  ├─ modules/auth        OTP send/verify, JWT access (15 min) + rotating refresh tokens (30 days)
  ├─ modules/stores      serviceability (radius + pincode), delivery slots with capacity, express ETA
  ├─ modules/catalog     home feed, categories, products, search, back-in-stock alerts
  ├─ modules/cart        server-side pricing quote, coupons, best-offer engine, fees, wallet
  ├─ modules/orders      place order (atomic stock reservation), cancel/refund, review, reorder
  ├─ modules/payments    Razorpay verify + webhook (idempotent)
  ├─ modules/admin       dashboard, order ops, weight recording, inventory, catalog, coupons, banners
  ├─ modules/media       photo uploads (kept in PostgreSQL, so backups include them), served at /media
  ├─ admin-web.ts        serves the admin web panel (admin/, React + Vite) at /admin
  ├─ modules/delivery    rider endpoints (picked up / delivered)
  └─ background job      expires unpaid online orders every minute
          ▼
PostgreSQL  (money in paise, weights in grams)
```

Key design decisions
- **Server is the source of truth for prices.** The cart lives on the phone (guests can shop), but every change calls `POST /cart/quote`, and orders are re-priced on the server. If prices change between quote and order the API returns `PRICE_CHANGED`.
- **No overselling.** Stock is decremented with a conditional update inside the order transaction.
- **Idempotent payments.** App callback and Razorpay webhook can both arrive; the order is marked paid once.
- **Store-scoped staff.** Store managers only see their own store's orders and stock.

---

## 4. API overview (`/api/v1`)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/otp/send` · `/auth/otp/verify` · `/auth/refresh` · `/auth/logout` | – | OTP login & sessions |
| GET | `/stores/serviceability?lat&lng` or `?pincode` | – | nearest serving store + express/next slot |
| GET | `/stores/:id/slots` | – | 3 days of slots with remaining capacity |
| GET | `/catalog/home?storeId` | optional | home feed (adds "order again" when logged in) |
| GET | `/catalog/categories/:slug/products` · `/catalog/products/:slug` · `/catalog/search?q` | – | catalog |
| POST | `/catalog/products/:id/notify-me` | user | back-in-stock alert |
| POST | `/cart/quote` | optional | full price breakdown, coupon, fees, stock issues |
| GET | `/cart/coupons` | – | public offers |
| POST/GET | `/orders` · `/orders/:id` | user | place / list / track |
| POST | `/orders/:id/cancel` · `/orders/:id/pay` · `/orders/:id/review` | user | cancel, retry payment, rate |
| GET | `/orders/:id/reorder` | user | items at today's prices |
| POST | `/payments/verify` · `/payments/webhook` | user / Razorpay | payment confirmation |
| GET/PATCH/PUT | `/users/me`, `/users/addresses`, `/users/wallet`, `/users/referral`, `/users/notifications` | user | account |
| * | `/admin/...` | admin / store manager | dashboard, orders, status, **weight**, inventory, products, coupons, banners, customers |
| * | `/delivery/...` | delivery partner | assigned orders, picked up, delivered |

Order status flow: `PENDING_PAYMENT → PLACED → CONFIRMED → PACKING → OUT_FOR_DELIVERY → DELIVERED` (or `CANCELLED`).

---

## 5. Going live checklist

> **Step-by-step server guide: [`deploy/README.md`](deploy/README.md)** – one script sets up AWS EC2
> (Node.js, PostgreSQL, tables, catalog, nginx, HTTPS, firewall, backups): `sudo bash deploy/ec2-setup.sh`.

1. **Store data** – real store address/lat/lng, radius, pincodes, hours (`STORE_*` in `backend/.env`, then `npm run store:sync`); slot timings & capacity in `seed.ts`.
2. **Product photos** – in the admin panel open *Products → a product → Photos* (and *Categories*, *Banners*). Each photo is cropped to the app's shape in the browser; the app shows the sample photos until then.
3. **Marketing copy** – review claims shown in the app ("Kasimedu harbour", "no chemicals", "0–4°C", referral amount) and change anything that isn't true for your business.
4. **Secrets** – long random `JWT_*` / `OTP_SECRET` (`openssl rand -hex 32`).
5. **OTP** – follow the [MSG91 setup guide](deploy/MSG91_SETUP.md): DLT registration, PE–TM chain, sender/template approval, provider check, and real login test → `OTP_PROVIDER=msg91`, `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`.
6. **Razorpay** – live keys + webhook `https://<api>/api/v1/payments/webhook` (events: `payment.captured`, `order.paid`) with `RAZORPAY_WEBHOOK_SECRET`.
7. **Push** – `npx eas-cli@latest init` (adds the EAS projectId), configure FCM (Android) & APNs (iOS) in EAS. Remote push needs a development/production build (not Expo Go on Android).
8. **Deploy API** – AWS EC2 with [`deploy/ec2-setup.sh`](deploy/README.md) (or `backend/Dockerfile` on any container host + managed Postgres). Set `EXPO_PUBLIC_API_URL` for the app.
9. **Build apps** – `npx eas-cli@latest build -p android` / `-p ios`, then `eas submit`.
10. **Legal pages** – privacy policy & terms URLs (required by Play Store / App Store), FSSAI licence number in the app.

## 6. Next phases (not built yet)
- Admin panel: delivery-partner accounts.
- **Delivery partner app** using the `/delivery` API + live rider location on a map.
- Subscriptions (weekly fish box), Tamil language UI, invoices (GST) by email.
