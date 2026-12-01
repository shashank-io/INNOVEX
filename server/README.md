# MedLedger Server ⚙️

The FastAPI backend for **MedLedger** — providing REST & WebSocket APIs, MongoDB persistence, role-based access control, privacy-preserving AI services, clinical ML disease risk prediction, and Polygon Amoy blockchain anchoring.

For complete documentation on specific subsystems, see:
- **[Root Setup Guide](../README.md)** — Full PC setup & demo credentials
- **[Blockchain Guide](../BLOCKCHAIN_README.md)** — Polygon Amoy smart contract, POL fees & faucet guide
- **[ML Diagnostics Guide](../ML_README.md)** — Diabetes & Heart Disease prediction models & endpoints

---

## 🚀 Tech Stack

- **Framework**: [FastAPI](https://fastapi.tiangolo.com/) (`>=0.115.0`, Python 3.10–3.12)
- **Server**: [Uvicorn](https://www.uvicorn.org/) with auto-reload
- **Database**: [MongoDB Atlas](https://www.mongodb.com/atlas) (or local MongoDB) via [Motor](https://motor.readthedocs.io/) async driver
- **Blockchain**: [Web3.py](https://web3py.readthedocs.io/) (`ExtraDataToPOAMiddleware`, EIP-1559 fees) + Polygon Amoy (`Chain ID 80002`)
- **AI Engine**: [Groq Cloud](https://groq.com/) (`qwen/qwen3.8-27b`) with strict PII anonymization
- **ML Diagnostics**: Clinical logistic risk classifiers (`ml_service.py`) + research notebooks (`scikit-learn`)
- **Security**: JWT (`python-jose`) + `bcrypt` (`passlib`) + RBAC middleware

---

## 📁 Directory Structure

```text
server/
├── app/
│   ├── models/                    # Pydantic schemas (user, patient, record, consent, hospital)
│   ├── routers/                   # FastAPI API routers
│   │   ├── auth.py                # Registration, multi-identifier login, JWT & /me
│   │   ├── patients.py            # Patient profiles & Health ID lookups
│   │   ├── records.py             # Record creation, file uploads, blockchain anchor & verify-chain
│   │   ├── ml.py                  # ML risk prediction, patient vitals prefill & on-chain save
│   │   ├── consent.py             # Consent lifecycle (request, OTP approve, revoke)
│   │   ├── doctor.py              # Doctor's consented patient list & affiliations
│   │   ├── verification.py        # Aadhaar / medical license verification flows
│   │   ├── ai.py                  # Privacy-preserving AI summary, clinical Q&A & drug checks
│   │   ├── admin.py               # Hospital administrator endpoints
│   │   └── super_admin.py         # Super admin governance & system audit logs
│   ├── middleware/                # JWT authentication (`auth.py`) & RBAC (`rbac.py`)
│   ├── services/
│   │   ├── blockchain.py          # Polygon Amoy Web3 service + local cryptographic fallback
│   │   ├── ml_service.py          # Diabetes & Heart Disease risk predictors
│   │   ├── ai_service.py          # Groq LLM integration
│   │   ├── privacy.py             # PII stripping / de-identification engine
│   │   ├── audit.py               # Access log recorder
│   │   ├── health_id.py           # Unique ID generators (MED / DOC / ADM / SUP)
│   │   └── websocket_manager.py   # Real-time WebSocket event notifications
│   ├── config.py                  # Environment settings loader
│   ├── database.py                # Async MongoDB client, collections & indexes
│   └── main.py                    # FastAPI app entry point, CORS & static /uploads mount
├── uploads/                       # Uploaded patient attachments/scans
├── anchor_all_records.py          # Utility to batch-anchor existing DB records onto Polygon Amoy
├── seed_demo.py                   # Demo database seeder script
├── requirements.txt               # Python dependencies
├── .env.example                   # Sample environment variables
└── .env                           # Local secrets (ignored in git — never commit!)
```

---

## 🛠️ Getting Started

### 1. Create Virtual Environment & Install Dependencies
```bash
python -m venv .venv
# Windows (PowerShell):
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt
```

### 2. Configure Environment (`.env`)
Copy `.env.example` to `.env` inside `server/` and update with your values:

```env
MONGO_URI=mongodb+srv://<user>:<password>@cluster.mongodb.net/medledger
JWT_SECRET=hackathon-secret-2026
JWT_EXPIRY_HOURS=24
GROQ_API_KEY=your-groq-api-key
GROQ_MODEL=qwen/qwen3.8-27b

# Blockchain (Polygon Amoy Testnet - optional; leave contract/key blank for local proof fallback)
POLYGON_RPC_URL=https://polygon-amoy-bor-rpc.publicnode.com
POLYGON_CHAIN_ID=80002
BLOCKCHAIN_CONTRACT_ADDRESS=
BLOCKCHAIN_PRIVATE_KEY=
POLYGON_EXPLORER_URL=https://amoy.polygonscan.com
```

### 3. Seed Demo Data (Recommended)
```bash
python seed_demo.py
```
Creates 2 hospitals, 5 doctors, 10 patients, consent grants, medical records, and audit logs (all passwords: `demo1234`).

If you have live Polygon Amoy credentials configured and want existing seeded records anchored on-chain too:
```bash
python anchor_all_records.py
```

### 4. Run Development Server
```bash
uvicorn app.main:app --reload --port 8000
```
- Interactive Swagger Docs: **`http://127.0.0.1:8000/docs`**
- ReDoc: **`http://127.0.0.1:8000/redoc`**

---

## 🛡️ Security, Privacy & Integrity

1. **Zero On-Chain PII**: Raw medical records and patient details never touch the public blockchain — only SHA-256 hashes and internal/anonymized IDs are anchored via `MedLedgerRegistry.sol` ([BLOCKCHAIN_README.md](../BLOCKCHAIN_README.md)).
2. **Strict AI De-Identification**: [privacy.py](file:///c:/Users/vedan/OneDrive/Desktop/Innovex/server/app/services/privacy.py) strips names, contact details, Aadhaar, and identifiers before calling Groq.
3. **Consent Gating**: Clinical records, AI queries, and ML vitals prefill require an active, unexpired `APPROVED` consent grant from the patient.
4. **Full Audit Trail**: Every access, record creation, file upload, and ML prediction save logs timestamp and actor ID to `access_logs`.
