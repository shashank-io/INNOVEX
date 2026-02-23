# MedLedger 🏥

> Secure Digital Health Record Platform — Hackathon Prototype

## What is MedLedger?

MedLedger centralizes patient medical records with unique Health IDs, consent-based access, and privacy-preserving AI assistance for doctors.

## Features

- **4 Roles**: Patient, Doctor, Hospital Admin, Super Admin
- **Health ID + QR**: Every patient gets a unique `MED-XXXX-XXXX` ID
- **Consent-Based Access**: Doctors must request access, patients approve via OTP
- **Privacy-Preserving AI**: Doctors chat with AI about patient profiles — all data anonymized before AI sees it
- **Full Audit Trail**: Every data access is logged
- **Role-Based Dashboards**: Each role sees only what they need

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18 + TypeScript + Vite + Tailwind CSS |
| Backend | FastAPI (Python) |
| Database | MongoDB Atlas |
| AI | Mistral Small API |
| Auth | JWT + bcrypt |

## Quick Start

### Prerequisites
- Python 3.10+
- Node.js 18+
- MongoDB Atlas account (free tier)

### Backend
```bash
cd server
pip install -r requirements.txt
cp .env.example .env
# Edit .env with your MongoDB URI and Mistral API key
uvicorn app.main:app --reload --port 8000
```
Swagger docs at http://localhost:8000/docs

### Frontend
```bash
cd client
npm install
npm run dev
```
App at http://localhost:5173

## Demo Flow

1. **Super Admin** registers and approves a hospital
2. **Doctor** registers and creates a patient → Health ID generated
3. **Doctor** adds medical records (diagnoses, prescriptions, lab reports)
4. **Patient** registers and links to their profile → sees Health ID + QR
5. **Doctor** (at a different hospital) looks up patient by Health ID → requests access
6. **Patient** approves with OTP (`123456`) → Doctor gets access
7. **Doctor** uses AI to quickly understand patient history (privacy-preserving)
8. **Patient** revokes access when done

## Environment Variables

```env
MONGO_URI=mongodb+srv://user:pass@cluster.mongodb.net/medledger
JWT_SECRET=your-secret-key
JWT_EXPIRY_HOURS=24
MISTRAL_API_KEY=your-mistral-key  # optional, demo mode works without it
```

## Project Structure

```
medledger/
├── client/          # React + TypeScript frontend
│   └── src/
│       ├── pages/   # All dashboard pages
│       ├── context/ # Auth context
│       ├── api/     # Axios client
│       └── types/   # TypeScript interfaces
├── server/          # FastAPI backend
│   └── app/
│       ├── routers/ # API routes (auth, patients, records, consent, ai, admin)
│       ├── models/  # Pydantic schemas
│       ├── middleware/ # JWT auth + RBAC
│       └── services/  # AI, privacy, audit, health ID
└── README.md
```

---
Built for NDHIL Hackathon 2026
