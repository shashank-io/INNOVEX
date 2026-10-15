# MedLedger Server ⚙️

The FastAPI backend for **MedLedger** — providing REST APIs, MongoDB persistence, role-based access control, privacy-preserving AI services, and consent workflows.

---

## 🚀 Tech Stack

- **Framework**: [FastAPI](https://fastapi.tiangolo.com/) (Python 3.10+)
- **Server**: [Uvicorn](https://www.uvicorn.org/) with auto-reloading
- **Database**: [MongoDB Atlas](https://www.mongodb.com/atlas) via [Motor](https://motor.readthedocs.io/) (async driver)
- **AI Engine**: [Groq Cloud](https://groq.com/) (`qwen/qwen3.8-27b`) for medical chat and drug interaction checks
- **Security**: JWT tokens + bcrypt password hashing + RBAC middleware
- **Data Validation**: [Pydantic v2](https://docs.pydantic.dev/)

---

## 📁 Directory Structure

```
server/
├── app/
│   ├── models/             # Pydantic data models & request/response schemas
│   │   ├── user.py
│   │   ├── patient.py
│   │   └── record.py
│   ├── routers/            # API endpoints grouped by domain
│   │   ├── auth.py         # Login, registration, token refresh
│   │   ├── patients.py     # Patient records & profile
│   │   ├── records.py      # Medical record creation & media uploads
│   │   ├── consent.py      # Consent lifecycle (request, OTP approve, revoke)
│   │   ├── doctor.py       # Doctor's patient list & verification
│   │   ├── ai.py           # AI summary, clinical Q&A, drug interaction check
│   │   ├── admin.py        # Hospital administrator endpoints
│   │   └── super_admin.py  # Super admin governance & system audit logs
│   ├── middleware/         # Auth verification & RBAC enforcement
│   ├── services/
│   │   ├── ai_service.py   # Groq API integration (OpenAI-compatible)
│   │   ├── privacy.py      # De-identification & anonymization engine
│   │   ├── audit.py        # Immutable access audit logger
│   │   └── health_id.py    # Unique Health ID generation
│   ├── config.py           # Environment settings loader
│   ├── database.py         # Async MongoDB client & collection handles
│   └── main.py             # FastAPI app entry point & CORS configuration
├── uploads/                # Local directory for medical attachments / reports
├── seed_demo.py            # Demo database seeder script
├── requirements.txt        # Python package dependencies
├── .env.example            # Sample environment variables
└── .env                    # Local secrets (ignored in git)
```

---

## 🛠️ Getting Started

### 1. Create Virtual Environment & Install Dependencies
```bash
python -m venv venv
# Windows:
.\venv\Scripts\activate
# macOS/Linux:
source venv/bin/activate

pip install -r requirements.txt
```

### 2. Configure Environment (`.env`)
Create a `.env` file in the `server` directory (copy from `.env.example`):
```env
MONGO_URI=mongodb+srv://<user>:<password>@cluster.mongodb.net/?appName=MedLedger
JWT_SECRET=your-secret-key-here
JWT_EXPIRY_HOURS=24
GROQ_API_KEY=gsk_your_groq_api_key_here
GROQ_MODEL=qwen/qwen3.8-27b
```

### 3. Run Development Server
```bash
python -m uvicorn app.main:app --reload --port 8000
```
- Interactive API Documentation (Swagger): **`http://localhost:8000/docs`**
- Alternative Docs (ReDoc): **`http://localhost:8000/redoc`**

### 4. Seed Demo Data (Optional)
```bash
python seed_demo.py
```

---

## 🛡️ Privacy & AI Architecture

1. **Strict De-Identification**: Before any patient history is passed to the AI model, [privacy.py](file:///c:/Users/vedan/OneDrive/Desktop/Innovex/server/app/services/privacy.py) strips all direct identifiers (names, contact information, hospital IDs, and government IDs).
2. **Consent Gating**: Doctors can only query the AI assistant if an active, unexpired consent grant exists from the patient.
3. **Audit Trail**: Every AI query, record access, and consent modification is recorded with timestamp and accessor ID in MongoDB.
