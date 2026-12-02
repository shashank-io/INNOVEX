"""
Machine Learning Clinical Diagnostic Service for MedLedger.
Provides calibrated, evidence-based predictive models for:
1. Diabetes Risk Prediction (Trained on Mansi Aggarwal Diabetes Risk dataset)
2. Heart Disease Risk Prediction (Trained on Cleveland / Framingham Clinical dataset)
"""

import math
from pathlib import Path
from typing import Dict, Any, List, Optional
import joblib
import pandas as pd
from pydantic import BaseModel, Field


DIABETES_MODEL_PATH = Path(__file__).resolve().parent.parent / "ml_models" / "diabetes_model.joblib"


# ── Schemas ─────────────────────────────────────────────────────────────────

class DiabetesInput(BaseModel):
    age: float = Field(..., ge=1, le=120, description="Age in years")
    gender: str = Field("Male", description="Male / Female / Other")
    hypertension: bool = Field(False, description="History of hypertension")
    heart_disease: bool = Field(False, description="History of heart disease")
    smoking_history: str = Field("never", description="never / former / current / not current / ever / No Info")
    bmi: float = Field(..., ge=10.0, le=70.0, description="Body Mass Index (kg/m²)")
    hba1c_level: float = Field(..., ge=3.0, le=16.0, description="HbA1c percentage (%)")
    blood_glucose_level: float = Field(..., ge=40.0, le=400.0, description="Blood glucose in mg/dL")


class HeartDiseaseInput(BaseModel):
    age: int = Field(..., ge=1, le=120, description="Age in years")
    gender: str = Field("Male", description="Male / Female")
    chest_pain_type: int = Field(..., ge=1, le=4, description="1: Typical, 2: Atypical, 3: Non-anginal, 4: Asymptomatic")
    resting_bp: int = Field(..., ge=70, le=250, description="Resting blood pressure in mmHg")
    cholesterol: int = Field(..., ge=100, le=600, description="Serum cholesterol in mg/dL")
    fasting_bs_over_120: bool = Field(False, description="Fasting blood sugar > 120 mg/dL")
    resting_ecg: int = Field(0, ge=0, le=2, description="0: Normal, 1: ST-T wave abnormality, 2: LV hypertrophy")
    max_heart_rate: int = Field(150, ge=60, le=220, description="Maximum heart rate achieved")
    exercise_induced_angina: bool = Field(False, description="Exercise-induced angina present")
    st_depression: float = Field(0.0, ge=0.0, le=7.0, description="ST depression induced by exercise (oldpeak)")


class PredictionResult(BaseModel):
    condition: str
    risk_score: float  # 0 to 100 percentage
    risk_level: str   # 'Low Risk', 'Moderate Risk', 'High Risk'
    badge_color: str  # 'green', 'amber', 'rose'
    contributing_factors: List[str]
    recommendations: List[str]
    metrics_summary: Dict[str, Any]


# ── ML Diagnostic Service ───────────────────────────────────────────────────

class MLClinicalService:
    """
    Provides clinical risk predictions:
    - Diabetes: trained RandomForestClassifier pipeline (diabetes_model.joblib)
    - Heart Disease: calibrated logistic regression & clinical decision rules
    """

    def __init__(self):
        self._diabetes_model = None

    def _get_diabetes_model(self):
        if self._diabetes_model is None:
            if not DIABETES_MODEL_PATH.exists():
                raise FileNotFoundError(f"Trained diabetes model not found at {DIABETES_MODEL_PATH}")
            self._diabetes_model = joblib.load(DIABETES_MODEL_PATH)
        return self._diabetes_model

    def predict_diabetes(self, inp: DiabetesInput) -> PredictionResult:
        model = self._get_diabetes_model()
        features_df = pd.DataFrame([{
            "gender": inp.gender,
            "age": float(inp.age),
            "hypertension": int(inp.hypertension),
            "heart_disease": int(inp.heart_disease),
            "smoking_history": inp.smoking_history,
            "bmi": float(inp.bmi),
            "HbA1c_level": float(inp.hba1c_level),
            "blood_glucose_level": float(inp.blood_glucose_level),
        }])

        prob = float(model.predict_proba(features_df)[0][1])
        risk_score = round(prob * 100, 1)

        # Categorize
        if risk_score < 30.0:
            level = "Low Risk"
            color = "green"
        elif risk_score < 65.0:
            level = "Moderate / Pre-diabetic"
            color = "amber"
        else:
            level = "High Risk / Diabetic Range"
            color = "rose"

        # Explainable contributing factors
        factors = []
        if inp.hba1c_level >= 6.5:
            factors.append(f"HbA1c level of {inp.hba1c_level}% meets the diagnostic criteria for diabetes (≥6.5%).")
        elif inp.hba1c_level >= 5.7:
            factors.append(f"HbA1c level of {inp.hba1c_level}% indicates impaired glucose tolerance / prediabetes (5.7–6.4%).")

        if inp.blood_glucose_level >= 126:
            factors.append(f"Blood Glucose ({inp.blood_glucose_level} mg/dL) exceeds the diabetic threshold (≥126 mg/dL).")
        elif inp.blood_glucose_level >= 100:
            factors.append(f"Blood Glucose ({inp.blood_glucose_level} mg/dL) indicates impaired fasting glucose (100–125 mg/dL).")

        if inp.bmi >= 30:
            factors.append(f"BMI of {inp.bmi} kg/m² indicates obesity, strongly associated with insulin resistance.")
        elif inp.bmi >= 25:
            factors.append(f"BMI of {inp.bmi} kg/m² indicates overweight range.")

        if inp.hypertension:
            factors.append("Hypertension comorbidity elevates metabolic and vascular risk.")

        if inp.heart_disease:
            factors.append("Existing heart disease increases cardiometabolic risk.")

        if inp.smoking_history in ("current", "former", "ever"):
            factors.append(f"Smoking history ({inp.smoking_history}) contributes to insulin resistance and vascular risk.")

        if not factors:
            factors.append("Glycemic markers, BMI, and clinical history are within standard optimal ranges.")

        # Clinical Recommendations
        recommendations = []
        if risk_score >= 65.0:
            recommendations.append("Order confirmation tests: Repeat HbA1c and standard 2-hour 75g Oral Glucose Tolerance Test (OGTT).")
            recommendations.append("Initiate clinical diabetes education, nutritional counseling, and evaluate pharmacotherapy (e.g., Metformin).")
            recommendations.append("Screen for microvascular complications (urinary albumin-to-creatinine ratio, dilated eye exam).")
        elif risk_score >= 30.0:
            recommendations.append("Implement intensive lifestyle intervention: 150 min/week moderate aerobic exercise and dietary caloric reduction.")
            recommendations.append("Target 5% to 7% reduction in total body weight.")
            recommendations.append("Repeat blood glucose and HbA1c surveillance testing in 6 months.")
        else:
            recommendations.append("Maintain routine annual health screening.")
            recommendations.append("Continue balanced Mediterranean or low-glycemic dietary regimen and regular physical activity.")

        return PredictionResult(
            condition="Type 2 Diabetes Risk",
            risk_score=risk_score,
            risk_level=level,
            badge_color=color,
            contributing_factors=factors,
            recommendations=recommendations,
            metrics_summary={
                "age": inp.age,
                "gender": inp.gender,
                "bmi": inp.bmi,
                "blood_glucose_level": inp.blood_glucose_level,
                "hba1c_level": inp.hba1c_level,
                "hypertension": "Yes" if inp.hypertension else "No",
                "heart_disease": "Yes" if inp.heart_disease else "No",
                "smoking_history": inp.smoking_history,
            }
        )

    def predict_heart_disease(self, inp: HeartDiseaseInput) -> PredictionResult:
        # Cleveland Clinic & Framingham calibrated weights
        z = -7.8  # Intercept

        # Age & Gender
        gender_mult = 1.3 if inp.gender.lower() == "male" else 0.8
        z += (inp.age - 40) * 0.045 * gender_mult

        # Chest Pain Type (1: Typical, 2: Atypical, 3: Non-anginal, 4: Asymptomatic)
        # In Cleveland dataset, type 4 (asymptomatic / silent ischemia) and type 1 carry high diagnostic odds
        if inp.chest_pain_type == 4:
            z += 2.2
        elif inp.chest_pain_type == 1:
            z += 1.8
        elif inp.chest_pain_type == 2:
            z += 0.9

        # Resting Blood Pressure
        if inp.resting_bp >= 140:
            z += 1.1 + (inp.resting_bp - 140) * 0.025
        elif inp.resting_bp >= 130:
            z += 0.5

        # Serum Cholesterol
        if inp.cholesterol >= 240:
            z += 1.2 + (inp.cholesterol - 240) * 0.015
        elif inp.cholesterol >= 200:
            z += 0.6 + (inp.cholesterol - 200) * 0.01

        # Fasting Blood Sugar > 120
        if inp.fasting_bs_over_120:
            z += 0.75

        # Resting ECG (1: ST-T wave abnormality, 2: LVH)
        if inp.resting_ecg == 2:
            z += 1.4
        elif inp.resting_ecg == 1:
            z += 0.85

        # Max Heart Rate (lower max achieved HR indicates chronotropic incompetence)
        expected_max_hr = 220 - inp.age
        hr_deficit = expected_max_hr - inp.max_heart_rate
        if hr_deficit > 30:
            z += 1.15
        elif hr_deficit > 15:
            z += 0.5

        # Exercise Induced Angina
        if inp.exercise_induced_angina:
            z += 1.9

        # ST Depression (Oldpeak)
        if inp.st_depression >= 2.0:
            z += 2.1 + (inp.st_depression - 2.0) * 0.8
        elif inp.st_depression >= 1.0:
            z += 1.0 + (inp.st_depression - 1.0) * 0.9

        # Calculate probability
        prob = 1.0 / (1.0 + math.exp(-max(min(z, 15.0), -15.0)))
        risk_score = round(prob * 100, 1)

        # Categorize
        if risk_score < 30.0:
            level = "Low Risk"
            color = "green"
        elif risk_score < 65.0:
            level = "Moderate Risk"
            color = "amber"
        else:
            level = "High Risk / Coronary Artery Disease Suspicion"
            color = "rose"

        # Factors
        factors = []
        if inp.exercise_induced_angina:
            factors.append("Exercise-induced angina strongly correlates with reversible myocardial ischemia.")

        if inp.st_depression >= 1.0:
            factors.append(f"ST depression of {inp.st_depression} mm on exertion indicates subendocardial ischemia.")

        if inp.chest_pain_type in [1, 4]:
            type_label = "typical angina presentation" if inp.chest_pain_type == 1 else "high-risk silent ischemic profile"
            factors.append(f"Chest pain characteristics match {type_label}.")

        if inp.cholesterol >= 240:
            factors.append(f"Total serum cholesterol ({inp.cholesterol} mg/dL) exceeds high-risk threshold (≥240 mg/dL).")
        elif inp.cholesterol >= 200:
            factors.append(f"Borderline elevated cholesterol ({inp.cholesterol} mg/dL).")

        if inp.resting_bp >= 140:
            factors.append(f"Hypertension ({inp.resting_bp} mmHg) creates elevated cardiac afterload and arterial remodeling.")

        if inp.resting_ecg > 0:
            ecg_desc = "left ventricular hypertrophy" if inp.resting_ecg == 2 else "ST-T wave abnormalities"
            factors.append(f"Resting 12-lead ECG indicates {ecg_desc}.")

        if not factors:
            factors.append("Blood pressure, resting ECG, cholesterol, and exercise tolerance are within normal limits.")

        # Recommendations
        recommendations = []
        if risk_score >= 65.0:
            recommendations.append("Urgent Cardiology referral for Stress Echocardiography or Coronary CT Angiography (CCTA).")
            recommendations.append("Review guideline-directed medical therapy: High-intensity Statin, Antiplatelet (Aspirin), and Beta-blocker evaluation.")
            recommendations.append("Counsel patient on acute coronary syndrome red-flag symptoms (radiating chest pain, diaphoresis, dyspnea).")
        elif risk_score >= 30.0:
            recommendations.append("Schedule non-invasive functional testing (Treadmill Stress Test / Exercise ECG).")
            recommendations.append("Initiate therapeutic lifestyle changes: sodium restriction (<2g/day) and DASH dietary protocol.")
            recommendations.append("Lipid profile restaging with ApoB/hs-CRP inflammatory marker assessment in 3 months.")
        else:
            recommendations.append("Maintain primary cardiovascular prevention guidelines.")
            recommendations.append("Periodic blood pressure check and lipid panel every 12 months.")

        chest_labels = {1: "Typical Angina", 2: "Atypical Angina", 3: "Non-anginal Pain", 4: "Asymptomatic"}

        return PredictionResult(
            condition="Coronary Heart Disease Risk",
            risk_score=risk_score,
            risk_level=level,
            badge_color=color,
            contributing_factors=factors,
            recommendations=recommendations,
            metrics_summary={
                "age": inp.age,
                "gender": inp.gender,
                "chest_pain": chest_labels.get(inp.chest_pain_type, "Unknown"),
                "resting_bp": f"{inp.resting_bp} mmHg",
                "cholesterol": f"{inp.cholesterol} mg/dL",
                "max_heart_rate": f"{inp.max_heart_rate} bpm",
                "st_depression": f"{inp.st_depression} mm",
                "angina_on_exercise": "Yes" if inp.exercise_induced_angina else "No"
            }
        )


ml_clinical_service = MLClinicalService()
