# MedLedger Client 💻

The web client for **MedLedger** — a secure, role-based digital health record platform built with React 19, TypeScript, Vite 7, and Tailwind CSS v4.

For full-project setup, see the root **[README.md](../README.md)**, **[BLOCKCHAIN_README.md](../BLOCKCHAIN_README.md)**, and **[ML_README.md](../ML_README.md)**.

---

## 🚀 Tech Stack

- **Framework**: [React 19](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- **Build Tool**: [Vite 7](https://vite.dev/)
- **Styling**: [Tailwind CSS v4](https://tailwindcss.com/)
- **Charts & Visualizations**: [Recharts](https://recharts.org/)
- **QR & Scanning**: `qrcode`, `qrcode.react`, `html5-qrcode`
- **Icons**: [Lucide React](https://lucide.dev/)
- **HTTP Client**: [Axios](https://axios-http.com/)
- **Routing**: [React Router DOM v7](https://reactrouter.com/)

---

## 📁 Directory Structure

```text
client/
├── public/                        # Favicon & static assets (vite.svg)
├── src/
│   ├── api/                       # Axios instance with JWT interceptor & 401 handler
│   ├── components/
│   │   ├── BlockchainProofModal.tsx # Web3 audit proof modal, Polygonscan link & live verification
│   │   ├── MLDiagnostics.tsx      # Doctor ML risk predictor (Diabetes & Heart Disease)
│   │   ├── LiveToast.tsx          # Real-time WebSocket toast notifications
│   │   └── LogoutModal.tsx        # Session logout confirmation modal
│   ├── context/                   # AuthContext (JWT session & user state)
│   ├── hooks/
│   │   └── useLiveUpdates.ts      # Live updates & notification hook
│   ├── pages/
│   │   ├── Landing.tsx            # Public landing page
│   │   ├── Login.tsx              # Multi-identifier login (Email / Health ID / License / Aadhaar)
│   │   ├── Register.tsx           # Role-based registration
│   │   ├── PatientDashboard.tsx   # Records, Health ID QR card, consent approval, blockchain proofs
│   │   ├── DoctorDashboard.tsx    # Patient lookup, record uploads, AI Assistant & ML Diagnostics tabs
│   │   ├── AdminDashboard.tsx     # Hospital Admin staff & affiliation management
│   │   └── SuperAdminDashboard.tsx # Super Admin hospital approvals & platform audit logs
│   ├── types/                     # Shared TypeScript interfaces & types
│   ├── utils/
│   │   └── downloadIdCard.ts      # Export patient Health ID card with QR code
│   ├── App.tsx                    # Root router & role-based route guards
│   ├── main.tsx                   # Application entry point
│   └── index.css                  # Global Tailwind CSS v4 styles
├── vite.config.ts                 # Vite config & proxy (/api, /uploads -> http://127.0.0.1:8000)
└── package.json
```

---

## 🛠️ Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Start Development Server
```bash
npm run dev
```
The application launches at **`http://localhost:5173`**.

> **Note:** Make sure the FastAPI backend is running on port `8000`. In `vite.config.ts`, `/api` and `/uploads` are proxied explicitly to `http://127.0.0.1:8000` (avoiding Windows IPv6 `localhost` resolution mismatches).

### 3. Lint & Build for Production
```bash
npm run lint
npm run build
```

---

## 🔑 Key Features & Dashboards

- **Patient Portal (`PatientDashboard.tsx`)**: View chronological medical records, download Health ID QR card, approve/revoke doctor consent requests via OTP, and inspect/verify **Polygon Blockchain Proofs** (`BlockchainProofModal`).
- **Doctor Portal (`DoctorDashboard.tsx`)**: Lookup patients by Health ID or QR scanner, add diagnoses/prescriptions/lab uploads (automatically anchored on Polygon Amoy), chat with the **Privacy-Preserving AI Assistant**, and run **ML Diagnostics** (`MLDiagnostics.tsx`) for Type 2 Diabetes and Coronary Heart Disease risk prediction with 1-click on-chain record saving.
- **Hospital Admin (`AdminDashboard.tsx`)**: Verify doctor affiliations and oversee facility records.
- **Super Admin (`SuperAdminDashboard.tsx`)**: Approve hospitals, manage governance, and monitor platform-wide audit trails.
