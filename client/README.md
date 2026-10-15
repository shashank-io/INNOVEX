# MedLedger Client 💻

The web client for **MedLedger** — a secure, role-based digital health record platform built with React, TypeScript, and Vite.

---

## 🚀 Tech Stack

- **Framework**: [React 18](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- **Build Tool**: [Vite](https://vite.dev/)
- **Styling**: [Tailwind CSS](https://tailwindcss.com/)
- **Icons**: [Lucide React](https://lucide.dev/)
- **HTTP Client**: [Axios](https://axios-http.com/)
- **Routing**: [React Router DOM v6](https://reactrouter.com/)

---

## 📁 Directory Structure

```
client/
├── public/                 # Static assets & SVG icons
├── src/
│   ├── api/                # Axios instance with auth interceptors
│   ├── assets/             # Images and design assets
│   ├── context/            # Global state (AuthContext)
│   ├── pages/              # Role-specific dashboards & auth views
│   │   ├── Landing.tsx     # Landing page
│   │   ├── Login.tsx       # Authentication
│   │   ├── Register.tsx    # Role registration
│   │   ├── PatientDashboard.tsx
│   │   ├── DoctorDashboard.tsx
│   │   ├── HospitalDashboard.tsx
│   │   └── SuperAdminDashboard.tsx
│   ├── types/              # Shared TypeScript interfaces & types
│   ├── utils/              # Utilities (QR code generation, ID card downloads)
│   ├── App.tsx             # Root router & route guards
│   ├── main.tsx            # Application entry point
│   └── index.css           # Global Tailwind CSS definitions
├── vite.config.ts          # Vite build config & proxy to FastAPI (/api -> :8000)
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
The application will launch at **`http://localhost:5173`**.

> **Note**: Vite proxies `/api` and `/uploads` requests directly to the FastAPI backend running at `http://localhost:8000`.

### 3. Build for Production
```bash
npm run build
```

---

## 🔑 Key Features & Dashboards

- **Patient Portal**: View medical history, health ID card with QR code, and approve/revoke doctor consent requests.
- **Doctor Portal**: Lookup patients by Health ID or QR code, upload diagnosis/prescriptions/lab reports, and access privacy-preserving AI assistant.
- **Hospital Admin**: Manage hospital staff, verify doctor affiliations, and monitor facility activity.
- **Super Admin**: System governance, hospital approvals, and platform audit logs.
