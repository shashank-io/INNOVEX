# MedLedger — Setup & Developer Guide

> **Secure Digital Health Record Platform** with Consent-Based Access, Privacy-Preserving AI, ML Disease Risk Diagnostics, and Polygon Amoy Blockchain Anchoring.

For deep dives into specific modules, see **[BLOCKCHAIN_README.md](BLOCKCHAIN_README.md)** (Polygon Amoy, POL fees & faucets) and **[ML_README.md](ML_README.md)** (Diabetes & Heart Disease risk models).

---

## Key Features

- **4 Role-Based Portals:** Patient, Doctor, Hospital Admin, and Super Admin.
- **Unique Health ID + QR Card:** Every patient receives a unique `MED-XXXX-XXXX` Health ID with downloadable QR card.
- **OTP Consent-Based Access:** Doctors request temporary access; patients approve via OTP (`123456` in demo mode) and can revoke anytime.
- **Tamper-Proof Blockchain Anchoring:** Every medical record, uploaded report/scan, and saved ML diagnosis automatically anchors a SHA-256 cryptographic digest onto **Polygon Amoy Testnet** (with zero-downtime local cryptographic proof fallback if unconfigured). See [BLOCKCHAIN_README.md](BLOCKCHAIN_README.md).
- **ML Diagnostics (Doctors):** Dedicated clinical risk prediction tab for **Type 2 Diabetes** and **Coronary Heart Disease**, with patient vitals auto-fill and 1-click blockchain record saving.
- **Privacy-Preserving AI Assistant (Doctors):** Powered by Groq (`qwen/qwen3.8-27b`) with automatic PII anonymization before sending clinical summaries to the LLM.
- **Complete Audit Trail:** Every view, creation, and upload action is recorded in `access_logs`.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 7, Tailwind CSS v4, Recharts, Lucide Icons |
| **Backend** | FastAPI (Python), Uvicorn, Pydantic v2 |
| **Database** | MongoDB Atlas (or local MongoDB) via `motor` async driver |
| **ML & AI** | `scikit-learn` (clinical risk models), Groq API (`qwen/qwen3.8-27b`) |
| **Blockchain** | Solidity (`^0.8.20`), `web3.py`, Polygon Amoy Testnet (`Chain ID 80002`) |
| **Auth** | JWT (`python-jose`) + `bcrypt` (`passlib`) |

---

## Prerequisites

Install these on your PC before starting:

1. **Python 3.10 – 3.12** ([python.org](https://www.python.org/downloads/)) — make sure `python` and `pip` are added to `PATH`.
2. **Node.js 18+** & **npm** ([nodejs.org](https://nodejs.org/)).
3. **MongoDB Database** (choose one):
   - **Option A (Recommended):** Free [MongoDB Atlas](https://www.mongodb.com/atlas) M0 cluster.
   - **Option B:** Local [MongoDB Community Server](https://www.mongodb.com/try/download/community) running at `mongodb://localhost:27017/medledger`.
4. **Optional:**
   - [Groq API Key](https://console.groq.com/) (free tier) for live LLM chat in the AI Assistant tab (works in demo fallback mode without it).
   - MetaMask + Polygon Amoy contract details if you want live on-chain transactions (see [BLOCKCHAIN_README.md](BLOCKCHAIN_README.md); works seamlessly in Local Cryptographic Proof mode without it).

---

## Step-by-Step: How to Run This Project on Your PC

### 1. Clone the Repository

```bash
git clone <your-repository-url>
cd Innovex
```

---

### 2. Set Up the Backend (`server/`)

Open a terminal in the project root (`Innovex/`):

```bash
cd server
```

#### (Recommended) Create & Activate a Virtual Environment
- **Windows (PowerShell):**
  ```powershell
  python -m venv .venv
  .venv\Scripts\Activate.ps1
  ```
- **macOS / Linux:**
  ```bash
  python3 -m venv .venv
  source .venv/bin/activate
  ```

#### Install Python Dependencies
```bash
pip install -r requirements.txt
```
> **Note:** If you plan to use Polygon Amoy live blockchain features on Python 3.12, `web3>=6.15.1` (including `web3==8.0.0`) and `fastapi>=0.115.0` are supported automatically.

#### Configure `server/.env`
Copy the template file and edit it with your values:
- **Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example .env
  ```
- **macOS / Linux:**
  ```bash
  cp .env.example .env
  ```

Open `server/.env` and configure:

```env
# Required: MongoDB connection string
MONGO_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/medledger?retryWrites=true&w=majority
# Or for local MongoDB:
# MONGO_URI=mongodb://localhost:27017/medledger

# Required: JWT signing secret (any strong string for local dev)
JWT_SECRET=hackathon-secret-2026
JWT_EXPIRY_HOURS=24

# Optional: Groq LLM key for AI Assistant tab
GROQ_API_KEY=
GROQ_MODEL=qwen/qwen3.8-27b

# Optional: Polygon Amoy Blockchain (leave contract/key blank to use Local Proof mode)
POLYGON_RPC_URL=https://polygon-amoy-bor-rpc.publicnode.com
POLYGON_CHAIN_ID=80002
BLOCKCHAIN_CONTRACT_ADDRESS=
BLOCKCHAIN_PRIVATE_KEY=
POLYGON_EXPLORER_URL=https://amoy.polygonscan.com
```

> **MongoDB Atlas Tip:** In MongoDB Atlas → **Network Access**, make sure your current IP address (or `0.0.0.0/0` for development) is whitelisted, otherwise the backend will time out connecting to Atlas.

---

### 3. Seed Demo Users & Medical Records (Recommended)

From inside the `server/` directory, run:

```bash
python seed_demo.py
```

This populates MongoDB with **2 hospitals**, **5 doctors**, **10 patients**, **consent requests**, **medical records**, and **audit logs**.

#### Demo Login Credentials (All passwords: `demo1234`)

| Role | Email | Notes / Access Setup |
|---|---|---|
| **Doctor (Cardiology)** | `doctor@demo.com` | New doctor (no clinic/hospital access yet) |
| **Doctor (General Medicine)** | `doctor2@demo.com` | Independent Clinic + active patients (`patient@demo.com`, `patient2@demo.com`, etc.) |
| **Doctor (Orthopedics)** | `doctor3@demo.com` | Clinic + 2 Hospitals |
| **Doctor (Dermatology)** | `doctor4@demo.com` | 2 Hospitals |
| **Doctor (Neurology)** | `doctor5@demo.com` | Pending verification |
| **Patient** | `patient@demo.com` | Rahul Desai (can also log in with Aadhaar `987654321010` or Health ID) |
| **Hospital Admin** | `admin@demo.com` | City Heart Hospital |
| **Super Admin** | `superadmin@demo.com` | Platform-wide admin & hospital approvals |

*(If you also want to anchor all seeded demo records onto Polygon Amoy after configuring `BLOCKCHAIN_CONTRACT_ADDRESS` and `BLOCKCHAIN_PRIVATE_KEY`, run `python anchor_all_records.py` from `server/` or `python server/anchor_all_records.py` from root.)*

---

### 4. Start the Backend Server

From inside `server/`:

```bash
uvicorn app.main:app --reload --port 8000
```

Wait until you see:
```text
✅ Database indexes created
🚀 MedLedger API is running!
INFO:     Application startup complete.
```

- API Base URL: `http://127.0.0.1:8000`
- Interactive Swagger API Docs: `http://127.0.0.1:8000/docs`

---

### 5. Set Up & Start the Frontend (`client/`)

Open a **second terminal** in the project root (`Innovex/`):

```bash
cd client
npm install
npm run dev
```

Open the URL printed by Vite in your browser:
- App URL: **`http://localhost:5173`**

Vite automatically proxies `/api` and `/uploads` requests to `http://127.0.0.1:8000` (configured in `client/vite.config.ts`).

---

## Building for Production

To verify TypeScript types and create a production frontend bundle:

```bash
cd client
npm run build
```

---

## Troubleshooting Common Issues

| Issue | Cause & Fix |
|---|---|
| **Login shows `"Not Found"`** | Make sure Uvicorn is running on port `8000` (`http://127.0.0.1:8000`). On Windows, `client/vite.config.ts` is configured to proxy to `127.0.0.1:8000` instead of `localhost:8000` to avoid IPv6 `::1` mismatches. |
| **`ConfigurationError: DNS query name does not exist`** | Your `MONGO_URI` cluster hostname is unreachable or paused. Update `MONGO_URI` in `server/.env` with an active Atlas cluster string or local `mongodb://localhost:27017/medledger`. |
| **`TypeError: Router.__init__() got an unexpected keyword argument 'on_startup'`** | Old FastAPI version incompatible with newer Starlette. Run `pip install --upgrade "fastapi>=0.115.0"`. |
| **Records show `"Polygon Amoy (Anchor Proof)"` instead of live Polygonscan tx** | Either `BLOCKCHAIN_CONTRACT_ADDRESS` / `BLOCKCHAIN_PRIVATE_KEY` is blank in `server/.env`, or your wallet is out of POL. See [BLOCKCHAIN_README.md](BLOCKCHAIN_README.md). |

---

## Project Structure

```text
Innovex/
├── client/                        # React 19 + TypeScript + Vite frontend
│   ├── src/
│   │   ├── api/                   # Axios client with JWT interceptor
│   │   ├── components/            # BlockchainProofModal, MLDiagnostics, Toast, LogoutModal
│   │   ├── context/               # AuthContext
│   │   ├── hooks/                 # Live update polling hooks
│   │   ├── pages/                 # Landing, Login, Register & 4 Role Dashboards
│   │   └── types/                 # Shared TypeScript interfaces
│   └── vite.config.ts             # Dev server & /api -> 127.0.0.1:8000 proxy
├── contracts/
│   └── MedLedgerRegistry.sol      # Solidity smart contract for Polygon Amoy
├── research/                      # ML research notebook
├── server/                        # FastAPI backend
│   ├── app/
│   │   ├── middleware/            # JWT auth & RBAC guards
│   │   ├── models/                # Pydantic schemas
│   │   ├── routers/               # auth, patients, records, consent, ai, admin, super_admin, verification, doctor, ml
│   │   ├── services/              # blockchain.py, ml_service.py, ai.py, privacy.py, audit.py, health_id.py
│   │   ├── config.py              # Environment configuration loader
│   │   ├── database.py            # MongoDB collections & indexes
│   │   └── main.py                # FastAPI entrypoint
│   ├── anchor_all_records.py      # Utility to batch-anchor existing DB records on-chain
│   ├── seed_demo.py               # Populates demo hospitals, users, consents & records
│   ├── requirements.txt           # Python dependencies
│   └── .env.example               # Environment variable template
├── BLOCKCHAIN_README.md           # Detailed blockchain, POL & faucet guide
├── ML_README.md                   # Detailed ML Diabetes & Heart Disease prediction guide
└── README.md                      # This setup & run guide
```
