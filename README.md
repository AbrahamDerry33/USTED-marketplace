# Campus Market

Verified student marketplace for buying and selling campus essentials safely in Ghana cedis (GHS).

Campus Market pairs a Firebase-backed campus commerce platform (listings, real-time buyer–seller chat, local Mobile Money & campus meetup handover verification, Paystack escrow functions, saved items, printable QR flyers, ratings & reviews, and seller analytics) with an Express + Cloud SQL + Gemini backend for Campus Meetup Map grounding and the Campus AI Hub.

---

## Core Features

### Authentication & Optional Verified Student Badge
- **Open Email Registration & Sign-In**: Users can sign up or sign in with any valid email address (Gmail, Yahoo, Outlook, or university domains) via Firebase Email/Password or Google Sign-In (`/auth`).
- **Email Verification Gate**: Standard Firebase email verification (`emailVerified`) is required to browse listings, bookmark saved items, create listings, chat, leave reviews, or place orders.
- **Optional Verified Student Badge**: Verified accounts whose email ends with `.edu`, `.edu.gh`, recognized Ghanaian university domains (e.g., `st.ug.edu.gh`, `st.knust.edu.gh`, `stu.ucc.edu.gh`, `uew.edu.gh`), or custom domains in `VITE_SCHOOL_EMAIL_DOMAINS` automatically earn a non-blocking **Verified Student** badge on their profile and listings.

### Marketplace Listings, Discovery & QR Flyers
- **Browse, Search & Filter (`/`)**: Keyword search, category/condition filtering, GHS price range bounds, sort controls, and 30-day category price trend charts (`PriceTrendChart`).
- **Listing Management (`/sell`, `/listings/:id/edit`, `/my-listings`)**: Create, edit, pause/mark sold, and manage photos (stored in Firebase Storage under `storage.rules`). All prices are stored internally as integer pesewas (`1 GHS = 100 pesewas`).
- **Saved Items (`/saved`)**: Bookmark listings synced across devices via Firestore (`users/{uid}/favorites`).
- **Printable Campus QR Flyers (`/listings/:id/flyer`)**: Generates a high-contrast QR code flyer linking directly to each listing so sellers can print and post physical flyers around campus.

### Orders, Ghana Local Payments & Campus Handover PIN
- **Flexible Payment Methods (`/listings/:id`, `/orders/:orderId`)**:
  - **Pay on Campus Meetup**: Cash or Mobile Money in person (`pay_on_meetup`).
  - **Mobile Money Pre-Payment**: Supports MTN MoMo, Telecel Cash, and ATMoney (`unpaid` -> `proof_submitted` -> `verified`). Buyers view the seller's preferred MoMo network/number and submit a Transaction ID plus optional transfer receipt; sellers verify receipt or flag invalid proofs from Order Details or the Seller Dashboard.
  - **Paystack Escrow Checkout (Cloud Functions)**: `functions/src/index.ts` handles payment initialization, webhook signature checks, verification, and commission splits in pesewas.
- **4-Digit Campus Handover PIN & QR Verification**:
  - Order creation generates a 4-digit handover PIN stored in a buyer-isolated subdocument (`/orders/{orderId}/secrets/handover`) and rendered as a scannable QR code on `OrderDetailsPage`.
  - At the physical campus meetup, the seller enters the buyer's 4-digit PIN (or scans the handover payload) to atomically complete the order (`completed`), verify `pay_on_meetup` payment status, mark the listing `sold`, and record `completedAt`.

### Seller Dashboard, Chat & Verified Buyer Reviews
- **Seller & Buyer Dashboard (`/dashboard`)**:
  - Summary KPI cards: Net Earnings Released (commission-adjusted in GHS), Pending Escrow Balance, Action Needed count, and Active vs. Sold listings.
  - **Orders Needing Action** priority queue highlighting submitted payment proofs awaiting verification and paid orders ready for handover/fulfillment.
  - Weekly sales analytics powered by Recharts and accessible ARIA-labeled controls/status badges.
- **Real-Time Buyer–Seller Chat**: Direct messaging and price offer negotiation per listing (`ListingDetailPage` / `OrdersPage`).
- **Verified Buyer Ratings & Reviews**: Completing an order unlocks `ListingReviewsCard` on `ListingDetailPage`, enforced in `firestore.rules` so reviewers must have a completed order with the seller.

### Campus Meetup Map & AI Hub
- **Campus Meetup Map (`/campus-map`)**: Interactive Google Maps view (`@vis.gl/react-google-maps`) with Gemini Maps Grounding (`/api/maps/grounding`) and saved meetup spots persisted in Cloud SQL (`/api/maps/spots`).
- **Campus AI Hub (`/ai`)**:
  - Gemini multi-turn chat sessions persisted in Cloud SQL (`/api/chat/*`).
  - Image-to-video listing showcase animation backed by the Gemini Interactions API and job tracking (`/api/video/*`).
  - Live voice shopping assistant WebSocket proxy (`/live`) for pricing used gear in GHS and planning daylight campus meetups.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, React Router v7, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide Icons, Motion, Recharts, D3, `qrcode`, `@vis.gl/react-google-maps` |
| **Backend Server** | Node.js, Express 4, `ws` WebSocket server, Vite middleware (`server.ts` on port `3000`) |
| **Cloud SQL** | PostgreSQL (`pg`) with Drizzle ORM (`src/db/schema.ts`, `drizzle-kit`) |
| **Firebase** | Firebase Auth, Cloud Firestore (`firestore.rules`, `firestore.indexes.json`), Firebase Storage (`storage.rules`), Cloud Functions v2 (`functions/`) |
| **AI** | `@google/genai` (server-side proxy routes & `/live` WebSocket) |
| **Testing & Linting** | Vitest 5, `@firebase/rules-unit-testing`, ESLint + `@firebase/eslint-plugin-security-rules`, TypeScript (`tsc --noEmit`) |

---

## Project Structure

```text
.
├── server.ts                    # Express API + WebSocket (/live) + Vite/static entry point (port 3000)
├── firestore.rules              # Firestore security rules (orders, handover PIN isolation, reviews, favorites)
├── firestore.indexes.json       # Composite Firestore indexes
├── storage.rules                # Firebase Storage access rules
├── firebase-blueprint.json      # Firestore schema blueprint
├── firebase.json                # Hosting headers/CSP, emulator ports, functions config
├── security_spec.md             # Security architecture & threat model specification
├── docs/
│   ├── 01-SRS.md                # Software Requirements Specification
│   └── 03-test-plan.md          # Test plan & execution log
├── functions/                   # Firebase Cloud Functions v2 (Paystack & email notification triggers)
│   └── src/
├── tests/
│   └── firestore.rules.test.ts  # Emulator-based Firestore security rules test suite
└── src/
    ├── App.tsx                  # Client routes & layout
    ├── context/                 # AuthContext (Firebase Auth + profile/badge sync)
    ├── db/                      # Drizzle ORM schema & Cloud SQL repository
    ├── middleware/              # Firebase ID token verification for Express routes
    ├── lib/                     # Pure business logic (money, payments, localPayments, dashboard, reviews, chat, etc.)
    │   └── __tests__/           # Vitest unit test suites
    ├── components/              # Reusable UI components (Navbar, Reviews, QR/MoMo panels, etc.)
    ├── pages/                   # Route pages (Browse, Auth, ListingDetail, ListingForm, Flyer, Dashboard, Orders, SavedItems, CampusMap, AiHub)
    └── tests/                   # Domain business-logic test suites (auth, listings, analytics)
```

---

## Environment Variables

Copy `.env.example` to `.env` and fill in the required values:

```bash
cp .env.example .env
```

| Variable | Description |
| --- | --- |
| `GEMINI_API_KEY` | Required server-side API key for `@google/genai` chat, maps grounding, image-to-video, and `/live` voice assistant. |
| `APP_URL` | Hosted URL of the application. |
| `VITE_SCHOOL_EMAIL_DOMAINS` | Optional comma-separated list of extra academic email domains granted the non-blocking **Verified Student** badge (`.edu` and `.edu.gh` are built-in). |
| `VITE_GOOGLE_MAPS_API_KEY` | Google Maps JavaScript API key for `/campus-map`. |
| `VITE_API_BASE_URL` | Optional HTTPS URL of your hosted Express `server.ts` backend when deploying the static `dist/` bundle separately (e.g., Netlify). |
| `ALLOWED_ORIGIN` | Optional comma-separated origins allowed by `server.ts` `/api/*` CORS middleware (defaults to `APP_URL`, `localhost`, `*.netlify.app`, `*.web.app`, `*.firebaseapp.com`, and `*.run.app`). |
| `VITE_RECAPTCHA_SITE_KEY` | Optional Firebase App Check reCAPTCHA v3 site key. |
| `VITE_USE_EMULATORS` | Set to `"true"` to connect client SDKs to local Firebase Emulators. |
| `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD` | Cloud SQL PostgreSQL runtime connection credentials. |
| `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` | Cloud SQL PostgreSQL admin credentials used by Drizzle Kit migrations. |

---

## Local Development & Scripts

Install dependencies:

```bash
npm install
```

Run the development server (Express API + WebSocket + Vite dev middleware on `http://localhost:3000`):

```bash
npm run dev
```

Build the production frontend bundle and run in production mode:

```bash
npm run build
npm start
```

### Static Hosting (Netlify / Firebase Hosting) Notes

If you deploy only the static Vite output (`dist/`) to Netlify or Firebase Hosting without running `server.ts`:
- Set `VITE_GOOGLE_MAPS_API_KEY` in your host's build environment variables to enable the interactive map canvas on `/campus-map`.
- Either enable Firebase Storage on project `infinite-mercury-wbcxw` (and deploy `storage.rules`) **or** set `VITE_API_BASE_URL` to your running `server.ts` HTTPS URL so photo uploads (`/api/media/upload`), AI Hub (`/api/chat/*`, `/api/video/*`, `/live`), and Maps Grounding (`/api/maps/*`) work from your static domain.

### Verification Commands

| Command | Purpose |
| --- | --- |
| `npm test` | Run Vitest unit & business-logic test suites (`vitest run`). |
| `npm run test:watch` | Run Vitest in watch mode. |
| `npm run lint` | Run TypeScript typechecking (`tsc --noEmit`). |
| `npm run lint:rules` | Lint `firestore.rules` with `@firebase/eslint-plugin-security-rules`. |

To run the Firestore security rules suite (`tests/firestore.rules.test.ts`) against the local Firestore Emulator:

```bash
firebase emulators:exec --only firestore "npm test"
```

---

## API Overview (`server.ts`)

All `/api/*` routes (except `/api/health`) and `/live` WebSocket upgrades require a valid Firebase ID token belonging to a verified user.

- `GET /api/health` — Health check probe.
- `GET /api/chat/sessions`, `GET /api/chat/sessions/:id`, `POST /api/chat/send`, `DELETE /api/chat/sessions/:id` — Gemini AI chat persisted in Cloud SQL.
- `POST /api/maps/grounding` — Gemini Google Maps grounding lookup for campus meetup areas.
- `GET /api/maps/spots`, `POST /api/maps/spots`, `DELETE /api/maps/spots/:id` — Saved meetup spots in Cloud SQL.
- `GET /api/video/jobs`, `POST /api/video/animate` — Image-to-video showcase generation and Cloud SQL job history.
- `WS /live` — Bidirectional live audio/text voice assistant proxy via `@google/genai`.

---

## Documentation

- [Software Requirements Specification](docs/01-SRS.md)
- [Test Plan & Execution Log](docs/03-test-plan.md)
- [Security Specification](security_spec.md)
- [Firestore Blueprint](firebase-blueprint.json)
