# MedLedger ML Clinical Diagnostics Guide 🧠

This document explains how MedLedger's **Machine Learning (ML) Diagnostics** module works, how it stays strictly separated from the LLM "Chat with AI" assistant, what trained Random Forest pipelines and datasets power the risk models, and how predictions integrate with patient vitals and Polygon Amoy blockchain anchoring.

---

## 1. Design Philosophy: Predictive ML vs. Generative AI

MedLedger separates **predictive clinical scoring** from **generative LLM chat**:

| Feature | **ML Diagnostics Tab** (`MLDiagnostics.tsx`) | **AI Assistant Tab** (`ai_service.py`) |
|---|---|---|
| **Purpose** | Structured disease risk probability calculation | Natural language clinical Q&A, summaries & drug checks |
| **Engine** | Trained scikit-learn `RandomForestClassifier` pipelines (`.joblib`) + rule-based clinical explainability (`ml_service.py`) | Groq LLM (`qwen/qwen3.8-27b`) with PII anonymization |
| **Hallucination Risk** | **Zero** — reproducible `.joblib` model inference & deterministic clinical thresholds | Guarded by system prompts & de-identified context |
| **Output** | Numeric Risk Score (`0–100%`), Risk Tier, Explainable Factors & Clinical Actions | Conversational markdown response |
| **Persistence** | 1-click save directly into patient records + **Polygon Amoy Blockchain** | Ephemeral Q&A session |

---

## 2. Training & Research Foundation

Both production models are trained scikit-learn `Pipeline` artifacts (`RandomForestClassifier` with `n_estimators=100, random_state=42`) stored in `server/app/ml_models/`:

- **Diabetes Model ([`diabetes/diabetes_model.ipynb`](diabetes/diabetes_model.ipynb) | [`diabetes/README.md`](diabetes/README.md)):**
  - Trained on [`diabetes/data.csv`](diabetes/data.csv) (**100,000 patient records**, 8 features: 6 numeric + 2 categorical, 0 missing values; 8.5% positive class).
  - Pipeline: `ColumnTransformer` (`StandardScaler` on numeric features + `OneHotEncoder(handle_unknown="ignore")` on `gender` and `smoking_history`) $\rightarrow$ `RandomForestClassifier(n_estimators=100)`.
  - Hold-out test performance ($n = 20,000$): **97.01% Accuracy**, **94.51% Precision**, **68.88% Recall**, **0.9604 ROC-AUC**.
  - Exported to [`server/app/ml_models/diabetes_model.joblib`](server/app/ml_models/diabetes_model.joblib).
- **Heart Disease Model ([`heart-disease-model/heart_model.ipynb`](heart-disease-model/heart_model.ipynb) | [`heart-disease-model/README.md`](heart-disease-model/README.md)):**
  - Trained on [`heart-disease-model/UCI_Heart_Disease_Dataset_Combined.csv`](heart-disease-model/UCI_Heart_Disease_Dataset_Combined.csv) (**2,943 patient records**, 10 numeric features, 0 missing values; 54.84% positive class).
  - Pipeline: `StandardScaler` $\rightarrow$ `RandomForestClassifier(n_estimators=100)`.
  - Hold-out test performance ($n = 589$): **90.49% Accuracy**, **89.38% Precision**, **93.81% Recall**, **0.9565 ROC-AUC**.
  - Exported to [`server/app/ml_models/heart_model.joblib`](server/app/ml_models/heart_model.joblib).
- **Earlier Exploratory Research:** [`research/diabetes-risk-80-beats-tested-other-models.ipynb`](research/diabetes-risk-80-beats-tested-other-models.ipynb) benchmarks candidate classifiers for diabetes risk.

---

## 3. Supported Diagnostic Models

Both models live in [`server/app/services/ml_service.py`](server/app/services/ml_service.py) (`MLClinicalService`). The `.joblib` pipelines are lazy-loaded on first prediction and compute class-1 probabilities directly from the trained Random Forest ensembles:

```text
Probability = model.predict_proba(features_df)[0][1]
Risk Score  = round(Probability * 100, 1)   // 0.0% to 100.0%
```

### Risk Stratification Tiers
- **Low Risk** (`risk_score < 30.0%`) $\rightarrow$ `green` badge
- **Moderate Risk** (`30.0% <= risk_score < 65.0%`) $\rightarrow$ `amber` badge (`Moderate / Pre-diabetic` for Diabetes, `Moderate Risk` for Heart Disease)
- **High Risk** (`risk_score >= 65.0%`) $\rightarrow$ `rose` badge (`High Risk / Diabetic Range` for Diabetes, `High Risk / Coronary Artery Disease Suspicion` for Heart Disease)

---

### Model A: Type 2 Diabetes Risk (`DiabetesInput`)

**Endpoint:** `POST /api/ml/predict/diabetes` *(Doctor role required)*

| Input Field | Type & Valid Range | Clinical Role & Model Mapping |
|---|---|---|
| `age` | `float` (`1–120`) | Baseline age-related metabolic risk (`age`) |
| `gender` | `str` (`Male` / `Female` / `Other`, default `"Male"`) | Demographic category (`gender`, one-hot encoded) |
| `hypertension` | `bool` (default `False`) | Hypertension comorbidity (`hypertension`, cast to `0`/`1`) |
| `heart_disease` | `bool` (default `False`) | Existing heart disease history (`heart_disease`, cast to `0`/`1`) |
| `smoking_history` | `str` (`never` / `former` / `current` / `not current` / `ever` / `No Info`, default `"never"`) | Smoking exposure (`smoking_history`, one-hot encoded) |
| `bmi` | `float` (`10.0–70.0` kg/m²) | Overweight ($\ge 25$) & obesity ($\ge 30$) insulin-resistance feature (`bmi`) |
| `hba1c_level` | `float` (`3.0–16.0` %) | 2–3 month glycemic average; prediabetic (`5.7–6.4%`) vs. diabetic ($\ge 6.5\%$) (`HbA1c_level`) |
| `blood_glucose_level` | `float` (`40.0–400.0` mg/dL) | Blood glucose concentration (`blood_glucose_level`); impaired ($\ge 100$) vs. diabetic ($\ge 126$) |

**Explainable Outputs:**
- **Contributing Factors:** Deterministic clinical threshold checks flag `HbA1c >= 6.5%` (or `5.7–6.4%`), `Blood Glucose >= 126 mg/dL` (or `100–125 mg/dL`), `BMI >= 30 kg/m²` (or `>= 25 kg/m²`), `hypertension`, `heart_disease`, and `smoking_history` (`current`, `former`, `ever`).
- **Clinical Recommendations:** Tiered action plans (e.g., confirmatory repeat HbA1c + 2-hour 75g OGTT, pharmacotherapy/Metformin evaluation, and microvascular screening for High Risk; 150 min/week exercise + 5–7% weight loss + 6-month retest for Moderate Risk; annual screening for Low Risk).

---

### Model B: Coronary Heart Disease Risk (`HeartDiseaseInput`)

**Endpoint:** `POST /api/ml/predict/heart-disease` *(Doctor role required)*

| Input Field | Type & Valid Range | Clinical Role & Model Mapping |
|---|---|---|
| `age` | `int` (`1–120`) | Age-adjusted cardiovascular risk (`Age`) |
| `gender` | `str` (`Male` / `Female`, default `"Male"`) | Encoded to `Sex` (`1` for `Male`, `0` otherwise) |
| `chest_pain_type` | `int` (`1–4`) | `1`: Typical Angina, `2`: Atypical Angina, `3`: Non-anginal Pain, `4`: Asymptomatic; mapped to `ChestPainType` (`chest_pain_type - 1`, i.e., `0–3`) |
| `resting_bp` | `int` (`70–250` mmHg) | Resting blood pressure / afterload (`RestingBP`) |
| `cholesterol` | `int` (`100–600` mg/dL) | Borderline ($\ge 200$) & high-risk hypercholesterolemia ($\ge 240$) (`Cholesterol`) |
| `fasting_bs_over_120` | `bool` (default `False`) | Fasting blood sugar $> 120$ mg/dL (`FastingBS`, cast to `0`/`1`) |
| `resting_ecg` | `int` (`0–2`, default `0`) | `0`: Normal, `1`: ST-T wave abnormality, `2`: Left ventricular hypertrophy (`RestingECG`) |
| `max_heart_rate` | `int` (`60–220` bpm, default `150`) | Maximum heart rate achieved (`MaxHR`) |
| `exercise_induced_angina` | `bool` (default `False`) | Exercise-induced angina (`ExerciseAngina`, cast to `0`/`1`) |
| `st_depression` | `float` (`0.0–7.0` mm, default `0.0`) | Exercise-induced ST depression (`Oldpeak`) |

**Explainable Outputs:**
- **Contributing Factors:** Highlights exercise-induced angina, ST depression ($\ge 1.0$ mm), chest pain classification (`1` Typical Angina or `4` Asymptomatic), cholesterol ($\ge 240$ or $\ge 200$ mg/dL), hypertension (`resting_bp >= 140` mmHg), and resting ECG abnormalities (`resting_ecg > 0`).
- **Clinical Recommendations:** Tiered cardiology protocols (urgent Cardiology referral for Stress Echo/CCTA & GDMT review for High Risk; Treadmill Stress Test & DASH protocol for Moderate Risk; preventive annual monitoring for Low Risk).

---

## 4. Patient Vitals Auto-Fill & Consent Gating

**Endpoint:** `GET /api/ml/prefill/{patient_id}` *(Doctor role + active `APPROVED` patient consent required)*

When a doctor selects an active patient in the **ML Diagnostics** tab (`client/src/components/MLDiagnostics.tsx`):
1. The backend checks `consent_requests` for an unexpired `APPROVED` consent belonging to that doctor and patient (`403` returned otherwise).
2. It calculates the patient's current **Age** from their `dob` and scans their 20 most recent medical records for stored clinical fields (`systolic`, `diastolic`, `bmi`, `blood_sugar`/`glucose`, `hba1c`).
3. The frontend (`handleAutoFill`) maps those returned vitals into both diagnostic forms:
   - **Diabetes form:** populates `age`, `gender`, `bmi`, `blood_glucose_level` (from `fasting_blood_sugar`), `hba1c_level`, and sets `hypertension = true` when `blood_pressure_systolic >= 140`.
   - **Heart Disease form:** populates `age`, `gender`, `resting_bp` (from `blood_pressure_systolic`), and sets `fasting_bs_over_120 = true` when `fasting_blood_sugar > 120`.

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
- **Serialized Model Pipelines:**
  - [`server/app/ml_models/diabetes_model.joblib`](server/app/ml_models/diabetes_model.joblib)
  - [`server/app/ml_models/heart_model.joblib`](server/app/ml_models/heart_model.joblib)
- **ML API Router:** [`server/app/routers/ml.py`](server/app/routers/ml.py)
- **Frontend Component:** [`client/src/components/MLDiagnostics.tsx`](client/src/components/MLDiagnostics.tsx)
- **Dashboard Integration:** [`client/src/pages/DoctorDashboard.tsx`](client/src/pages/DoctorDashboard.tsx)
- **Training Notebooks & Model Docs:**
  - [`diabetes/diabetes_model.ipynb`](diabetes/diabetes_model.ipynb) & [`diabetes/README.md`](diabetes/README.md)
  - [`heart-disease-model/heart_model.ipynb`](heart-disease-model/heart_model.ipynb) & [`heart-disease-model/README.md`](heart-disease-model/README.md)
- **Exploratory Research Notebook:** [`research/diabetes-risk-80-beats-tested-other-models.ipynb`](research/diabetes-risk-80-beats-tested-other-models.ipynb)
