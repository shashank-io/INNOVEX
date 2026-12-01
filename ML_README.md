# MedLedger ML Clinical Diagnostics Guide 🧠

This document explains how MedLedger's **Machine Learning (ML) Diagnostics** module works, how it stays strictly separated from the LLM "Chat with AI" assistant, what datasets and features power the risk models, and how predictions integrate with patient vitals and Polygon Amoy blockchain anchoring.

---

## 1. Design Philosophy: Predictive ML vs. Generative AI

MedLedger separates **predictive clinical scoring** from **generative LLM chat**:

| Feature | **ML Diagnostics Tab** (`MLDiagnostics.tsx`) | **AI Assistant Tab** (`ai_service.py`) |
|---|---|---|
| **Purpose** | Structured disease risk probability calculation | Natural language clinical Q&A, summaries & drug checks |
| **Engine** | Deterministic, calibrated logistic regression / clinical scoring (`ml_service.py`) | Groq LLM (`qwen/qwen3.8-27b`) with PII anonymization |
| **Hallucination Risk** | **Zero** — reproducible mathematical weights & clinical thresholds | Guarded by system prompts & de-identified context |
| **Output** | Numeric Risk Score (`0–100%`), Risk Tier, Explainable Factors & Clinical Actions | Conversational markdown response |
| **Persistence** | 1-click save directly into patient records + **Polygon Amoy Blockchain** | Ephemeral Q&A session |

---

## 2. Research Foundation

Model feature selection and clinical calibration were researched in:
- [`research/diabetes-risk-80-beats-tested-other-models.ipynb`](research/diabetes-risk-80-beats-tested-other-models.ipynb) — Investigates Type 2 Diabetes risk classification using structured patient health metrics and evaluates candidate classifiers (Logistic Regression, Random Forest, XGBoost, etc.).
- Cardiovascular parameters are calibrated against standard **Cleveland Clinic / Framingham Heart Disease** clinical features.

---

## 3. Supported Diagnostic Models

Both models live in [`server/app/services/ml_service.py`](server/app/services/ml_service.py) (`MLClinicalService`) and compute a log-odds score `z`, mapped through the logistic sigmoid function:

```text
Probability = 1 / (1 + exp(-z))        (clamped z in [-15, 15])
Risk Score  = round(Probability * 100, 1)   // 0.0% to 100.0%
```

### Risk Stratification Tiers
- **Low Risk** (`risk_score < 30.0%`) → `green` badge
- **Moderate Risk** (`30.0% <= risk_score < 65.0%`) → `amber` badge (`Moderate / Pre-diabetic` for Diabetes)
- **High Risk** (`risk_score >= 65.0%`) → `rose` badge (`High Risk / Diabetic Range` or `High Risk / Coronary Artery Disease Suspicion`)

---

### Model A: Type 2 Diabetes Risk (`DiabetesInput`)

**Endpoint:** `POST /api/ml/predict/diabetes` *(Doctor role required)*

| Input Field | Type & Valid Range | Clinical Role in Model |
|---|---|---|
| `age` | `int` (`1–120`) | Baseline age-related metabolic risk |
| `gender` | `str` (`Male` / `Female` / `Other`) | Demographic context |
| `bmi` | `float` (`10.0–70.0` kg/m²) | Overweight (`≥25`) & obesity (`≥30`) insulin-resistance weighting |
| `fasting_blood_sugar` | `float` (`40.0–400.0` mg/dL) | Impaired fasting glucose (`100–125`) vs. diabetic threshold (`≥126`) |
| `hba1c_level` | `float` (`3.0–16.0` %) | Prediabetic (`5.7–6.4%`) vs. diabetic (`≥6.5%`) strong predictor |
| `blood_pressure_systolic` | `int` (`70–250` mmHg) | Hypertension comorbidity (`≥130` / `≥140`) |
| `blood_pressure_diastolic` | `int` (`40–150` mmHg) | Recorded in clinical summary |
| `family_history_diabetes` | `bool` | First-degree hereditary risk multiplier |
| `physical_activity_level` | `sedentary` / `moderate` / `active` | Lifestyle penalty (`sedentary`) or protective offset (`active`) |

**Explainable Outputs:**
- **Contributing Factors:** Automatically flags threshold triggers (e.g., `HbA1c >= 6.5%`, `Fasting Blood Sugar >= 126 mg/dL`, `BMI >= 30 kg/m²`, hypertension, family history, sedentary activity).
- **Clinical Recommendations:** Tiered action plans (e.g., confirmatory 2-hour 75g OGTT + Metformin evaluation + microvascular screening for High Risk; 150 min/week exercise + 5–7% weight loss for Moderate Risk; annual screening for Low Risk).

---

### Model B: Coronary Heart Disease Risk (`HeartDiseaseInput`)

**Endpoint:** `POST /api/ml/predict/heart-disease` *(Doctor role required)*

| Input Field | Type & Valid Range | Clinical Role in Model |
|---|---|---|
| `age` | `int` (`1–120`) | Age-adjusted risk scaled by gender multiplier |
| `gender` | `str` (`Male` / `Female`) | Higher baseline risk multiplier for male (`1.3` vs `0.8`) |
| `chest_pain_type` | `int` (`1–4`) | `1`: Typical Angina, `2`: Atypical Angina, `3`: Non-anginal Pain, `4`: Asymptomatic (silent ischemia) |
| `resting_bp` | `int` (`70–250` mmHg) | Hypertension afterload (`≥130` / `≥140`) |
| `cholesterol` | `int` (`100–600` mg/dL) | Borderline (`≥200`) & high-risk hypercholesterolemia (`≥240`) |
| `fasting_bs_over_120` | `bool` | Metabolic/diabetic cardiovascular risk indicator |
| `resting_ecg` | `int` (`0–2`) | `0`: Normal, `1`: ST-T wave abnormality, `2`: Left ventricular hypertrophy |
| `max_heart_rate` | `int` (`60–220` bpm) | Chronotropic incompetence vs. expected max HR (`220 - age`) |
| `exercise_induced_angina` | `bool` | Strong predictor of reversible myocardial ischemia |
| `st_depression` | `float` (`0.0–7.0` mm) | Exercise-induced ST depression (`oldpeak >= 1.0` / `>= 2.0`) |

**Explainable Outputs:**
- **Contributing Factors:** Highlights exercise-induced angina, ST depression, chest pain classification, hypercholesterolemia, hypertension, and resting ECG abnormalities.
- **Clinical Recommendations:** Tiered cardiology protocols (urgent Cardiology referral for Stress Echo/CCTA & GDMT review for High Risk; Treadmill Stress Test & DASH protocol for Moderate Risk; preventive annual monitoring for Low Risk).

---

## 4. Patient Vitals Auto-Fill & Consent Gating

**Endpoint:** `GET /api/ml/prefill/{patient_id}` *(Doctor role + active `APPROVED` patient consent required)*

When a doctor selects an active patient in the **ML Diagnostics** tab (`client/src/components/MLDiagnostics.tsx`):
1. The backend checks `consent_requests` for an unexpired `APPROVED` consent belonging to that doctor and patient (`403` returned otherwise).
2. It calculates the patient's current **Age** from their `dob` and scans their 20 most recent medical records for stored clinical fields (`systolic`, `diastolic`, `bmi`, `blood_sugar`/`glucose`, `hba1c`).
3. Both the Diabetes and Heart Disease forms auto-populate with the patient's latest biometrics so the doctor doesn't have to re-type known vitals.

---

## 5. Saving Predictions to Medical Records & Blockchain

**Endpoint:** `POST /api/ml/save-prediction-record` *(Doctor role + active `APPROVED` patient consent required)*

Clicking **"Anchor Prediction on Polygon Blockchain"** (Save to Records) in `MLDiagnostics.tsx`:
1. Verifies active doctor–patient consent.
2. Creates a `DIAGNOSIS` medical record titled `ML Diagnostic Assessment: <condition>` containing the risk score, risk level, contributing factors, recommendations, and input metrics summary.
3. Computes the canonical **SHA-256 digest** of the assessment payload (`calculate_data_hash`).
4. Calls `blockchain_service.anchor_record(...)` to broadcast the proof to **Polygon Amoy Testnet** (or local proof fallback if unconfigured).
5. Inserts the record into MongoDB (`medical_records`) and writes an audit entry (`access_logs`).
6. The saved assessment immediately appears in both the Doctor's and Patient's timelines with a clickable **Polygon Blockchain Proof** badge.

---

## 6. File Reference

- **ML Service & Schemas:** [`server/app/services/ml_service.py`](server/app/services/ml_service.py)
- **ML API Router:** [`server/app/routers/ml.py`](server/app/routers/ml.py)
- **Frontend Component:** [`client/src/components/MLDiagnostics.tsx`](client/src/components/MLDiagnostics.tsx)
- **Dashboard Integration:** [`client/src/pages/DoctorDashboard.tsx`](client/src/pages/DoctorDashboard.tsx)
- **Research Notebook:** [`research/diabetes-risk-80-beats-tested-other-models.ipynb`](research/diabetes-risk-80-beats-tested-other-models.ipynb)
