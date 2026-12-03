# MedLedger (INNOVEX) — Comprehensive Project & Technical Documentation

> **A Consent-Driven, Tamper-Proof Digital Health Record Platform** integrating Role-Based Access Control (RBAC), Real-Time WebSocket Synchronization, Polygon Amoy Blockchain Anchoring, Privacy-Preserving Generative AI, and Machine Learning Clinical Diagnostics.

---

## 1. Project Overview & Problem Statement

### 1.1 Background & Motivation
Modern healthcare systems suffer from fragmented electronic health records (EHRs), weak patient control over medical data, vulnerability to silent record tampering, and privacy risks when integrating third-party AI tools. Patients frequently lack a unified, portable medical identity, while doctors struggle to obtain timely, verified clinical histories across institutions.

### 1.2 Proposed Solution
**MedLedger** addresses these challenges through five core architectural pillars:
1. **Unified Patient Health Identity:** Every patient receives a unique `MED-XXXX-XXXX` Health ID with a downloadable QR Health Card for instant clinic/hospital lookup.
2. **OTP-Based Time-Bound Consent:** Doctors cannot view or modify a patient's records without explicit, time-limited patient approval via OTP. Patients can monitor, deny, or revoke access at any time, with every action logged in an immutable audit trail.
3. **Tamper-Proof Blockchain Anchoring:** Cryptographic SHA-256 digests of medical records, uploaded files, and saved ML assessments are anchored onto the **Polygon Amoy Testnet** via the `MedLedgerRegistry` Solidity smart contract (with automatic local cryptographic proof fallback for zero-downtime operation).
4. **Privacy-Preserving AI Clinical Assistant:** Before sending patient context to the Groq LLM (`qwen/qwen3.8-27b`), a dedicated anonymization layer strips all Personally Identifiable Information (PII), ensuring compliance with healthcare privacy principles.
5. **Explainable ML Disease Risk Diagnostics:** Trained `scikit-learn` Random Forest pipelines evaluate **Type 2 Diabetes** and **Coronary Heart Disease** risks using auto-filled patient vitals, deterministic clinical factor explanations, and 1-click blockchain record saving.

---

## 2. System Architecture & Tech Stack

### 2.1 High-Level Architecture

```mermaid
flowchart TB
    subgraph Client ["Frontend (React 19 + TypeScript + Vite 7)"]
        UI["Role Dashboards\n(Patient, Doctor, Hospital Admin, Super Admin)"]
        WSClient["useLiveUpdates Hook\n(WebSocket Client)"]
    end

    subgraph Backend ["Backend (FastAPI + Uvicorn)"]
        API["REST Routers\n(/api/auth, /patients, /records, /consent, /ml, /ai, /admin, /super, /verify, /doctor)"]
        Auth["JWT + Bcrypt + RBAC Middleware"]
        WSMgr["ConnectionManager\n(/ws/{user_id})"]
        Privacy["Privacy Layer\n(anonymize_patient_data)"]
        ML["MLClinicalService\n(.joblib Random Forest Pipelines)"]
        BC["BlockchainService\n(web3.py + EIP-1559)"]
    end

    subgraph External ["Data, AI & Blockchain Layer"]
        DB[("MongoDB\n(medledger DB, 7 Collections)")]
        Storage["Local File Storage\n(server/uploads/)"]
        Groq["Groq Cloud API\n(qwen/qwen3.8-27b)"]
        Polygon["Polygon Amoy Testnet\n(MedLedgerRegistry.sol, Chain ID 80002)"]
    end

    UI -->|HTTPS / Axios + JWT| API
    WSClient <-->|WebSocket Push| WSMgr
    API --> Auth
    API --> DB
    API --> Storage
    API --> Privacy --> Groq
    API --> ML
    API --> BC --> Polygon
```

### 2.2 Technology Stack

| Layer | Technologies & Versions | Purpose |
|---|---|---|
| **Frontend** | React `19.2`, TypeScript `~5.9.3`, Vite `7.3`, Tailwind CSS `v4.2` | SPA with role-based dashboards and responsive UI |
| **Frontend Libraries** | `axios`, `react-router-dom` `v7`, `recharts` `v3`, `lucide-react`, `qrcode` / `qrcode.react`, `html5-qrcode`, `react-markdown`, `remark-gfm` | API client, routing, analytics charts, QR generation/scanning, markdown rendering |
| **Backend** | Python `3.10–3.12`, FastAPI (`>=0.115.0`), Uvicorn `0.27`, Pydantic `2.5` | Async REST API, WebSocket server, request/response validation |
| **Database** | MongoDB + `motor` `3.3.2` / `pymongo` `4.6.1` | Async document storage across 7 collections |
| **Authentication** | `python-jose[cryptography]` `3.3.0`, `passlib[bcrypt]` `1.7.4` / `bcrypt` | Stateless JWT (`Bearer`) tokens and salted password hashing |
| **Machine Learning** | `scikit-learn` (`>=1.4.0`), `pandas` (`>=2.0.0`), `joblib` (`>=1.3.0`) | Trained Random Forest risk prediction pipelines |
| **Generative AI** | `httpx` `0.26.0` → Groq OpenAI-compatible API (`qwen/qwen3.8-27b`) | Anonymized clinical summarization, Q&A, and drug interaction checks |
| **Blockchain** | Solidity `^0.8.20`, `web3.py` (`>=7.0.0,<8.0.0`), Polygon Amoy Testnet | On-chain SHA-256 record proof anchoring and verification |

### 2.3 Repository Structure

```text
INNOVEX/
├── client/                          # React + TypeScript + Vite frontend
│   ├── src/
│   │   ├── api/index.ts             # Axios instance with JWT interceptor
│   │   ├── components/              # BlockchainProofModal, MLDiagnostics, LiveToast, LogoutModal
│   │   ├── context/AuthContext.tsx  # Global auth state & token persistence
│   │   ├── hooks/useLiveUpdates.ts  # WebSocket real-time sync hook
│   │   ├── pages/                   # Landing, Login, Register & 4 Role Dashboards
│   │   ├── types/index.ts           # Shared TypeScript interfaces
│   │   └── utils/downloadIdCard.ts  # Printable/downloadable QR Health ID card
│   └── vite.config.ts               # Proxies /api and /uploads to 127.0.0.1:8000
├── contracts/
│   └── MedLedgerRegistry.sol        # Solidity smart contract for Polygon Amoy
├── diabetes/                        # Diabetes dataset (100k rows) & training notebook
├── heart-disease-model/             # UCI Heart Disease dataset (2,943 rows) & notebook
├── research/                        # Exploratory ML benchmarking notebook
├── server/                          # FastAPI backend
│   ├── app/
│   │   ├── middleware/              # auth.py (JWT) & rbac.py (require_role)
│   │   ├── ml_models/               # diabetes_model.joblib & heart_model.joblib
│   │   ├── models/                  # Pydantic schemas (user, patient, record, consent, hospital)
│   │   ├── routers/                 # 10 modular FastAPI routers
│   │   ├── services/                # ai_service, audit, blockchain, health_id, ml_service, privacy, websocket_manager
│   │   ├── utils/                   # hashing.py (bcrypt) & jwt.py
│   │   ├── config.py                # Environment configuration loader
│   │   ├── database.py              # MongoDB client, collections & startup indexes
│   │   └── main.py                  # FastAPI app, CORS, static /uploads, WebSocket /ws/{user_id}
│   ├── anchor_all_records.py        # Batch-anchors existing MongoDB records to Polygon Amoy
│   ├── seed_demo.py                 # Seeds demo hospitals, doctors, patients, consents & records
│   └── requirements.txt
├── BLOCKCHAIN_README.md             # Polygon Amoy, MetaMask, Remix & POL faucet guide
├── ML_README.md                     # ML model metrics, features & auto-fill guide
└── README.md                        # Quickstart & setup guide
```

---

## 3. User Roles, Authentication & Access Control

### 3.1 Role Hierarchy (`UserRole`)
MedLedger enforces strict Role-Based Access Control (RBAC) via `require_role(allowed_roles)` in `server/app/middleware/rbac.py`:

| Role | Self-Registration? | Unique ID Prefix | Capabilities |
|---|---|---|---|
| `PATIENT` | Yes | `MED-XXXX-XXXX` | View own medical timeline, download QR Health ID card, approve/deny/revoke doctor consent requests, view audit logs |
| `DOCTOR` | Yes | `DOC-XXXX-XXXX` | Search/lookup patients (by Health ID, Aadhaar, or QR), request OTP consent, view consented patient timelines, create records & upload files, run ML diagnostics, use AI assistant, request clinic/hospital access |
| `HOSPITAL_ADMIN` | Created by Super Admin | `ADM-XXXX-XXXX` | Manage affiliated doctors (search, add, remove), view hospital access logs and analytics |
| `SUPER_ADMIN` | Seeded / System | `SUP-XXXX-XXXX` | Create & approve hospitals, create Hospital Admins, approve/reject doctor independent clinic requests, view platform-wide analytics and audit logs |

### 3.2 Authentication & Security Mechanisms
- **Multi-Identifier Login (`POST /api/auth/login`):** Users can authenticate using **email**, **`unique_id`** (`MED-...`, `DOC-...`), **medical `license_number`** (doctors), or **12-digit Aadhaar number** (patients, matched via SHA-256 `aadhaar_hash`).
- **Password Hashing (`server/app/utils/hashing.py`):** Uses `bcrypt` with automatic UTF-8 72-byte truncation to prevent `bcrypt` length errors.
- **JWT Tokens (`server/app/utils/jwt.py`):** Issues signed HS256 Bearer tokens (`JWT_EXPIRY_HOURS=24` default) injected automatically into all frontend requests via the Axios interceptor in `client/src/api/index.ts`.
- **Doctor-Assisted Patient Registration & Claiming:** Doctors can register patients without email (`POST /api/patients/`) by providing a 12-digit Aadhaar and initial password; patients can later log in or claim their account (`ClaimAccountRequest`).
- **Verification Endpoints (`/api/verify/*`):** Supports license verification, Aadhaar verification, and OTP send/check flows.

---

## 4. Database Schema & Collections (MongoDB)

The backend connects asynchronously to MongoDB database `medledger` (`server/app/database.py`) using `motor`. On startup, `lifespan()` invokes `create_indexes()`.

| Collection | Purpose | Key Indexes |
|---|---|---|
| `users` | Stores credentials, roles, verification flags, and unique IDs for all 4 roles | Partial unique on `email` (`email > ""`), non-unique on `phone`, sparse unique on `unique_id` |
| `patients` | Patient demographics, masked Aadhaar, `aadhaar_hash`, blood group, allergies, emergency contact, `health_id` | Unique on `health_id`, index on `user_id`, sparse unique on `aadhaar_hash` |
| `medical_records` | Clinical records (`DIAGNOSIS`, `PRESCRIPTION`, `LAB_REPORT`, `SURGERY`, `VACCINATION`, `VITALS`), medicines, attachment URL, and blockchain proof metadata (`document_hash`, `blockchain_tx_hash`, `blockchain_network`, `block_number`, `is_verified_on_chain`) | Indexes on `patient_id` and `doctor_id` |
| `consent_requests` | Doctor-to-patient access requests with `status` (`PENDING`, `APPROVED`, `DENIED`, `REVOKED`, `EXPIRED`), `otp`, `purpose`, `duration`, `granted_at`, `expires_at` | Indexes on `patient_id` and `requester_id` |
| `access_logs` | Immutable audit trail of record views, creations, file uploads, and consent actions | Indexes on `patient_id` and `accessor_id` |
| `hospitals` | Registered healthcare institutions (`name`, `registration_number`, `address`, `phone`, `is_approved`) | Unique on `registration_number` |
| `doctor_affiliations` | Maps doctors to approved hospitals and independent clinic access requests | Queried by `doctor_id` / `hospital_id` |

---

## 5. Application Behavior & Core Workflows

### 5.1 Consent-Based Access Control Flow

```mermaid
sequenceDiagram
    actor Doctor
    participant API as FastAPI Backend
    participant WS as WebSocket Manager
    actor Patient

    Doctor->>API: POST /api/consent/request (patient_id, purpose, duration)
    API->>API: Store PENDING consent with OTP ("123456" in demo mode)
    API->>WS: Push CONSENT_REQUESTED to patient's user_id
    WS-->>Patient: LiveToast notification + UI auto-refresh

    Patient->>API: POST /api/consent/approve/{consent_id} (otp, optional duration)
    API->>API: Verify OTP, set status=APPROVED, compute expires_at
    API->>WS: Push consent approval event to doctor's user_id
    WS-->>Doctor: Patient appears in Active Patients tab

    Note over Doctor,Patient: Doctor can now view timeline, create records, upload files, & run ML/AI

    alt Time Expires
        API->>API: Auto-marks status=EXPIRED when expires_at < now
    else Patient Revokes
        Patient->>API: POST /api/consent/revoke/{consent_id}
        API->>WS: Push revocation event to doctor
    else Doctor Releases
        Doctor->>API: POST /api/consent/release/{patient_id}
    end
```

### 5.2 Medical Record Creation & File Uploads
- **Structured Records (`POST /api/records/`):** Doctors with active `APPROVED` consent create records of type `DIAGNOSIS`, `PRESCRIPTION` (with structured `medicines` list: `name`, `dosage`, `duration`, `notes`), `LAB_REPORT`, `SURGERY`, `VACCINATION`, or `VITALS`.
- **File Attachments (`POST /api/records/{record_id}/upload`):** Doctors can upload scans, PDFs, or lab images to `server/uploads/` (served statically at `/uploads`). The backend computes the SHA-256 hash of the exact raw file bytes and updates the on-chain proof.
- **Audit Logging (`server/app/services/audit.py`):** Every record view, creation, and file upload writes an entry to `access_logs`.

### 5.3 Real-Time Synchronization (WebSockets)
- **Backend (`server/app/services/websocket_manager.py`):** `ConnectionManager` maintains a mapping `user_id -> Set[WebSocket]` at `/ws/{user_id}`.
- **Frontend (`client/src/hooks/useLiveUpdates.ts`):** Automatically connects on login, sends a `ping` heartbeat every **25 seconds**, reconnects after **3 seconds** on disconnect, and triggers `onEvent` callbacks to show `LiveToast` notifications and refresh dashboard data without manual polling.

### 5.4 Role-Based Frontend Portals
1. **Landing, Login & Register (`Landing.tsx`, `Login.tsx`, `Register.tsx`):** Public pages for onboarding, multi-identifier login, and self-registration for Patients and Doctors.
2. **Patient Dashboard (`PatientDashboard.tsx`):**
   - `overview`: Health summary, `MED-XXXX-XXXX` Health ID, and downloadable QR Health Card (`downloadIdCard.ts`).
   - `records`: Chronological medical timeline with attachments and clickable **Blockchain Proof** verification modal (`BlockchainProofModal.tsx`).
   - `consent`: Pending OTP approval requests, active doctor access timers, and 1-click revocation.
3. **Doctor Dashboard (`DoctorDashboard.tsx`):**
   - `active`: Consented patients list, countdown timers, full medical timeline, record creation form, and file upload.
   - `history`: Previously treated patients.
   - `lookup`: Search patients by Health ID, Aadhaar, or live camera QR scan (`html5-qrcode`) and send consent requests.
   - `register`: Register new patients directly.
   - `ai`: Privacy-preserving Groq AI assistant (summarize patient, free-form clinical Q&A, drug interaction & allergy check).
   - `ml`: Clinical ML Diagnostics (`MLDiagnostics.tsx`) for Diabetes and Heart Disease risk scoring.
4. **Hospital Admin Dashboard (`AdminDashboard.tsx`):**
   - `doctors`: Search, add, and remove doctors affiliated with the hospital.
   - `logs`: Hospital-scoped access audit logs.
   - `stats`: Hospital operational analytics.
5. **Super Admin Dashboard (`SuperAdminDashboard.tsx`):**
   - `analytics`: Platform-wide metrics and charts (`recharts`).
   - `hospitals`: Create/approve hospitals and provision Hospital Admin accounts.
   - `audit`: Global audit log viewer.
   - `clinic`: Approve or reject independent clinic access requests from doctors.

---

## 6. Blockchain Integration (Polygon Amoy Testnet)

### 6.1 Privacy-Compliant On-Chain Design
To comply with healthcare privacy regulations (HIPAA, GDPR, DISHA), **zero raw medical data or PII is stored on-chain**. MongoDB and disk storage hold all clinical data off-chain, while **only SHA-256 cryptographic digests and anonymized IDs** are anchored on Polygon Amoy (`Chain ID 80002`).

### 6.2 Smart Contract (`contracts/MedLedgerRegistry.sol`)
Compiled with Solidity `^0.8.20`:
- **`RecordProof` Struct:** Stores `recordId`, `patientHealthId`, `doctorId`, `documentHash`, `recordType`, `timestamp` (`block.timestamp`), and `recordedBy` (`msg.sender`).
- **`anchorRecord(...)`:** Stores or updates a record proof; pushes new `recordId` to `_patientRecordIndex[patientHealthId]` and emits `RecordAnchored` (or `RecordHashUpdated`).
- **`verifyRecord(recordId, documentHash)`:** `view` function (0 gas) comparing `keccak256(bytes(storedHash)) == keccak256(bytes(documentHash))`.
- **`getRecordProof(recordId)` & `getPatientRecordCount(patientHealthId)`:** Read-only audit functions.

### 6.3 Backend Web3 Relayer & Zero-Downtime Fallback (`server/app/services/blockchain.py`)
- **Hash Computation (`calculate_data_hash`):** Uses raw bytes SHA-256 for uploaded files and canonical sorted-key JSON SHA-256 for structured records/ML assessments.
- **Polygon Bor Compatibility:** Injects `ExtraDataToPOAMiddleware` at layer `0` to handle Polygon's 105-byte `extraData` block headers.
- **Dynamic EIP-1559 Gas:** Computes `maxFeePerGas = baseFee * 2 + maxPriorityFeePerGas` (with a `30 Gwei` priority floor) and sets a `500,000` gas limit (`anchorRecord` uses ~295k–313k gas, ~0.02–0.025 POL per record).
- **Zero-Downtime Fallback:** If `BLOCKCHAIN_CONTRACT_ADDRESS`/`BLOCKCHAIN_PRIVATE_KEY` are blank, the RPC is unreachable, or wallet POL reaches `0`, `BlockchainService.anchor_record` catches the error and returns a deterministic local cryptographic proof (`Polygon Amoy (Anchor Proof)`), preventing application crashes.
- **Live Verification (`GET /api/records/{record_id}/verify-chain`):** Recomputes the current file/record SHA-256 hash and calls `verifyRecord` on-chain, surfacing the result in `BlockchainProofModal.tsx`.

---

## 7. Machine Learning Clinical Diagnostics

MedLedger strictly separates **deterministic/predictive ML** (for structured disease risk scoring) from **generative LLM chat** (to eliminate hallucination in numeric risk assessment).

### 7.1 Trained Models & Performance (`server/app/services/ml_service.py`)

| Model | Dataset | Pipeline Architecture | Hold-Out Test Metrics |
|---|---|---|---|
| **Type 2 Diabetes** (`diabetes_model.joblib`) | `diabetes/data.csv` (100,000 rows, 8 features, 8.5% positive) | `ColumnTransformer` (`StandardScaler` on numeric + `OneHotEncoder(handle_unknown="ignore")` on `gender`, `smoking_history`) → `RandomForestClassifier(n_estimators=100, random_state=42)` | $n=20{,}000$: **97.01% Accuracy**, **94.51% Precision**, **68.88% Recall**, **0.9604 ROC-AUC** |
| **Coronary Heart Disease** (`heart_model.joblib`) | `heart-disease-model/UCI_Heart_Disease_Dataset_Combined.csv` (2,943 rows, 10 numeric features, 54.84% positive) | `StandardScaler` → `RandomForestClassifier(n_estimators=100, random_state=42)` | $n=589$: **90.49% Accuracy**, **89.38% Precision**, **93.81% Recall**, **0.9565 ROC-AUC** |

### 7.2 Risk Stratification & Explainability
- **Score Calculation:** `risk_score = round(model.predict_proba(features_df)[0][1] * 100, 1)` (`0.0%–100.0%`).
- **Risk Tiers:**
  - **Low Risk** (`< 30.0%`) → `green`
  - **Moderate Risk** (`30.0% – 64.9%`) → `amber`
  - **High Risk** (`>= 65.0%`) → `rose`
- **Explainable Outputs:** Deterministic clinical threshold checks generate human-readable **contributing factors** (e.g., `HbA1c >= 6.5%`, `Blood Glucose >= 126 mg/dL`, `BMI >= 30`, `ST depression >= 1.0 mm`, `Exercise-induced angina`) and tiered **clinical recommendations**.

### 7.3 Consent-Gated Auto-Fill & Blockchain Persistence
- **Auto-Fill (`GET /api/ml/prefill/{patient_id}`):** Verifies active `APPROVED` consent, computes age from `dob`, scans the patient's 20 most recent records for vitals (`systolic`, `diastolic`, `bmi`, `blood_sugar`/`glucose`, `hba1c`), and pre-populates both diagnostic forms.
- **1-Click Save (`POST /api/ml/save-prediction-record`):** Saves the ML assessment as a `DIAGNOSIS` record, anchors its SHA-256 digest onto Polygon Amoy, and logs the action in `access_logs`.

---

## 8. Privacy-Preserving Generative AI Assistant

### 8.1 PII Anonymization (`server/app/services/privacy.py`)
`anonymize_patient_data(patient, records)` constructs a plain-text clinical summary before any external LLM call:
- **Stripped PII:** `name`, `phone`, `email`, `health_id`, `address`, `emergency_contact`, `aadhaar`.
- **Retained Clinical Context:** Calculated `age` (from `dob`), `gender`, `blood_group`, `allergies`, and chronological medical records (date, type, title, description, prescribed medicines, vitals, and lab results).

### 8.2 Groq LLM Integration (`server/app/services/ai_service.py`)
- Calls `https://api.groq.com/openai/v1/chat/completions` using `httpx.AsyncClient(timeout=30.0)` with model `qwen/qwen3.8-27b` (configurable via `GROQ_MODEL`, with `MISTRAL_API_KEY` fallback).
- **Graceful Demo Fallback:** If no API key is configured, returns structured `[AI Demo Mode]` responses so all UI flows remain testable offline.
- **Capabilities:**
  - `POST /api/ai/summarize/{patient_id}` — Generates a concise clinical summary of a consented patient's history.
  - `POST /api/ai/chat` — Answers doctor questions against the anonymized patient profile.
  - `POST /api/ai/drug-check` — Evaluates prescribed medicines against documented patient allergies for conflicts/interactions.

---

## 9. Complete API Endpoint Reference

| Router Prefix | Endpoints | Access / Role |
|---|---|---|
| `/api/auth` | `POST /register`, `POST /login`, `GET /me` | Public (`register`, `login`), Authenticated (`me`) |
| `/api/patients` | `POST /`, `GET /me`, `GET /me/qr`, `GET /me/records`, `GET /my-patients`, `POST /my-patients/add/{id}`, `DELETE /my-patients/remove/{id}`, `GET /lookup/{query}`, `GET /{patient_id}/timeline` | `PATIENT` (`me*`), `DOCTOR` (creation, lookup, timeline with consent) |
| `/api/records` | `POST /`, `GET /patient/{patient_id}`, `GET /{record_id}`, `POST /{record_id}/upload`, `GET /{record_id}/verify-chain` | `DOCTOR` (create/upload with consent), `PATIENT` / `DOCTOR` (read/verify) |
| `/api/consent` | `POST /request`, `POST /approve/{id}`, `POST /deny/{id}`, `POST /cancel/{patient_id}`, `POST /revoke/{id}`, `POST /release/{patient_id}`, `GET /my`, `GET /active` | `DOCTOR` & `PATIENT` |
| `/api/doctor` | `GET /affiliations`, `GET /has-access`, `POST /request-clinic`, `GET /search-hospitals` | `DOCTOR` |
| `/api/ml` | `POST /predict/diabetes`, `POST /predict/heart-disease`, `GET /prefill/{patient_id}`, `POST /save-prediction-record` | `DOCTOR` (with consent for `prefill` & `save-prediction-record`) |
| `/api/ai` | `POST /summarize/{patient_id}`, `POST /chat`, `POST /drug-check` | `DOCTOR` (with consent) |
| `/api/admin` | `GET /doctors`, `GET /doctors/search`, `POST /doctors/add`, `DELETE /doctors/{id}`, `GET /logs`, `GET /analytics` | `HOSPITAL_ADMIN` |
| `/api/super` | `GET /hospitals`, `POST /hospitals`, `POST /hospitals/{id}/approve`, `GET /hospitals/{id}/admins`, `POST /hospitals/{id}/create-admin`, `GET /clinic-requests`, `POST /clinic-requests/{id}/approve`, `POST /clinic-requests/{id}/reject`, `GET /analytics`, `GET /audit-logs` | `SUPER_ADMIN` |
| `/api/verify` | `POST /license`, `POST /aadhaar`, `POST /send-otp`, `POST /check-otp` | Authenticated / Verification flows |
| WebSocket & Health | `WS /ws/{user_id}`, `GET /`, `GET /health` | Real-time push & health check |

---

## 10. Academic Evaluation: Key Design Decisions, Trade-offs & Future Scope

### 10.1 Key Architectural Decisions & Justifications
1. **Off-Chain Storage + On-Chain Hashes vs. Full On-Chain EHR:** Storing PDFs or JSON records directly on a public blockchain violates HIPAA/GDPR/DISHA right-to-erasure and privacy mandates and incurs prohibitive gas costs. Anchoring only SHA-256 digests in `MedLedgerRegistry.sol` achieves **immutability and public non-repudiation** while keeping sensitive data private and deletable/controllable off-chain.
2. **Polygon Amoy vs. Ethereum Mainnet / Private Ledgers:** Polygon Amoy offers ~2-second block finality, full EVM/Solidity compatibility, free testnet POL faucets, and public verification on `amoy.polygonscan.com`, whereas Ethereum Mainnet has high fees and private-only ledgers lack independent public auditability.
3. **Dedicated Random Forest Pipelines vs. LLM-Only Diagnostics:** LLMs are prone to stochasticity and numerical hallucinations. Separating predictive risk scoring into deterministic `scikit-learn` `.joblib` pipelines guarantees **reproducible probabilities** and **auditable clinical thresholds**, while reserving the LLM strictly for natural-language summarization and Q&A.
4. **WebSocket Push vs. HTTP Polling:** Using FastAPI's `ConnectionManager` (`/ws/{user_id}`) with a 25-second heartbeat eliminates redundant database polling and provides instant UX for OTP consent approvals and revocations.

### 10.2 Known Limitations (Prototype Scope) & Future Enhancements
- **Mock OTP & Verification:** Consent approval currently uses `MOCK_OTP = "123456"` in `server/app/routers/consent.py`; production deployment should integrate an SMS/email OTP gateway (e.g., Twilio) and official NMC/UIDAI verification APIs.
- **Local File Storage:** Uploaded scans/PDFs are stored on local disk (`server/uploads/`). Production should migrate to encrypted cloud object storage (S3) or decentralized content-addressed storage (IPFS / Filecoin).
- **Single Relayer Key:** On-chain transactions are signed by a single backend relayer wallet (`BLOCKCHAIN_PRIVATE_KEY`); future iterations can support hospital-owned multi-sig wallets or meta-transactions (EIP-2771).
- **Model Calibration & Continuous Learning:** Future work can incorporate federated learning across hospitals so models improve without centralizing raw patient records.
