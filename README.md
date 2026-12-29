# 🤝 CircleLend — Community Borrowing & Lending Platform

**CircleLend** is a full-stack web application designed for safe, peer-to-peer (P2P) resource sharing within local communities (neighborhoods, apartment complexes, campuses, and towns). It helps neighbors lend and borrow everyday items—tools, electronics, cameras, camping gear, and books—with built-in verification, condition snapshots, and deposit transparency.

---

## 🌟 Key Features

* **Unified Lender & Borrower Accounts:** Any verified neighbor can both list items to lend and request items to borrow from one dashboard.
* **Smart Location & Catalog Discovery:** Search and filter items by State, District, Town/Pincode, category, or availability.
* **Date Conflict Shield & Extensions:** Interval overlap prevention blocks double-bookings at request, approval, and return-extension stages.
* **6-Digit Pickup & Return PIN + QR Verification:** In-person handover verification with 5-attempt security lockouts.
* **Before & After Condition Snapshots:** Capture live real-time camera photos or upload photos at pickup and return to protect caution deposits.
* **Tamper-Evident Digital Receipts:** Downloadable PDF Rental Agreements & Receipts with HMAC-SHA256 signed QR verification codes.
* **Privacy-Safe Community Wishlist:** Requesters post what they need without exposing street/phone/email details; helpers link verified listings and coordinate in private chat.
* **One-Click Email Password Reset:** Secure SHA-256 hashed single-use reset links via Brevo HTTPS API (with 60-second cooldown and 5/hour rate cap).
* **Safety & Disclaimer + Content Moderation:** Built-in in-person payment safety guidelines, automated text/image moderation, and multi-language UI support (9 Indian languages) + Dark/Light Mode + PWA install support.

---

## 🛠️ Technology Stack

### Backend
* **Java 17 (LTS)** & **Spring Boot 3.3.4**
* **Spring Security + JWT** (`HttpOnly` refresh-token rotation & IP rate limiting)
* **Spring Data JPA & Hibernate** + **PostgreSQL**
* **Brevo HTTPS Email API / Spring Mail** (password reset delivery)
* **Cloudinary** (cloud image storage with local/DB fallback)
* **SpringDoc OpenAPI 2.6.0** (Swagger UI, admin-restricted in production)

### Frontend
* **React 19** + **Vite** + **Tailwind CSS**
* **React Router DOM v7**
* **Axios** (JWT interceptors & refresh mutex)
* **Lucide React**, **QRCode.react**, **html5-qrcode**, **jsPDF**, **html2canvas**

---

## 🚀 Getting Started

### 1. Prerequisites
* **Java 17+** & **Maven 3.8+**
* **Node.js 18+** & **npm**
* **PostgreSQL 16+** (local or Neon/Supabase)

---

### 2. Environment Configuration
1. Copy `backend/.env.example` to `backend/.env`:
   ```bash
   cp backend/.env.example backend/.env
   ```
2. Fill in your database credentials, `JWT_SECRET` (at least 32 characters), Cloudinary keys, AI moderation keys, and Brevo/mail settings (`MAIL_USERNAME`, `BREVO_API_KEY`, `APP_FRONTEND_URL`, `CORS_ALLOWED_ORIGINS`).

---

### 3. Running Locally
**Backend** (starts on `http://localhost:8080`):
```bash
cd backend
mvn spring-boot:run
```

**Frontend** (starts on `http://localhost:5173`):
```bash
cd frontend
npm install
npm run dev
```

---

## 📁 Project Structure

```text
CircleLend/
├── backend/                  # Spring Boot 3.3 / Java 17 REST API
│   ├── src/main/java/com/shareit/
│   │   ├── config/           # Security, CORS, Cloudinary, OpenAPI, DB migrations
│   │   ├── controller/       # REST endpoints (/api/auth, /items, /requests, /files, ...)
│   │   ├── dto/              # Request & response DTOs
│   │   ├── exception/        # Global error handling
│   │   ├── model/            # JPA entities & enums
│   │   ├── repository/       # Spring Data JPA repositories
│   │   ├── security/         # JWT filter, rate limiter, HTML sanitizer, PII masker
│   │   ├── service/          # Business logic, AI moderation, mail, Cloudinary storage
│   │   └── util/             # Shared helpers (location query, moderation, URL normalizer)
│   ├── src/main/resources/   # application.properties (env-driven)
│   └── src/test/java/        # JUnit 5 & Spring context unit/integration tests
├── frontend/                 # React 19 + Vite + Tailwind CSS PWA
│   ├── public/               # PWA manifest, service worker, SVG/PNG icons
│   └── src/
│       ├── components/       # Reusable UI modals, avatars, navigation, calendars
│       ├── context/          # Auth, Theme, Language, Location, Toast providers
│       ├── data/             # Location metadata
│       ├── hooks/            # Custom React hooks
│       ├── pages/            # Route pages (Home, ItemDetail, Dashboard, Settings, ...)
│       ├── services/         # Axios API client & token refresh interceptors
│       └── utils/            # Date, geo, image/HEIC conversion, compression, i18n
└── .github/workflows/        # GitHub Actions CI pipeline
```

---

## 🔒 Security & Secrets
* All API keys, database passwords, and JWT secrets are loaded strictly from environment variables (`backend/.env` locally, Render/Vercel Environment Variables in production) and excluded from Git via `.gitignore`.
* No online payment gateway is integrated—all deposits and rental settlements happen face-to-face after physical item inspection.

---

## 📄 License
This project is licensed under the MIT License.
