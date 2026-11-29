from fastapi import APIRouter, HTTPException, Depends, status
from datetime import datetime, date
from bson import ObjectId
from typing import Dict, Any, Optional

from app.database import patients_collection, records_collection, consent_collection, users_collection
from app.middleware.auth import get_current_user
from app.middleware.rbac import require_role
from app.services.audit import log_access
from app.services.blockchain import blockchain_service, calculate_data_hash
from app.services.ml_service import (
    ml_clinical_service,
    DiabetesInput,
    HeartDiseaseInput,
    PredictionResult,
)
from pydantic import BaseModel

router = APIRouter(prefix="/api/ml", tags=["Machine Learning Diagnostics"])


class SavePredictionRequest(BaseModel):
    patient_id: str
    condition: str
    risk_score: float
    risk_level: str
    contributing_factors: list[str]
    recommendations: list[str]
    metrics_summary: Dict[str, Any]


@router.post("/predict/diabetes", response_model=PredictionResult)
async def predict_diabetes(
    data: DiabetesInput,
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """Evaluates Type 2 Diabetes risk using clinical ML classifier."""
    return ml_clinical_service.predict_diabetes(data)


@router.post("/predict/heart-disease", response_model=PredictionResult)
async def predict_heart_disease(
    data: HeartDiseaseInput,
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """Evaluates Coronary Heart Disease risk using clinical ML classifier."""
    return ml_clinical_service.predict_heart_disease(data)


@router.get("/prefill/{patient_id}")
async def get_patient_ml_prefill(
    patient_id: str,
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """
    Extracts known clinical metrics for a patient (Age, Gender, latest BP/BMI)
    to prefill ML risk assessment forms. Requires active consent.
    """
    consent = await consent_collection.find_one({
        "patient_id": patient_id,
        "requester_id": current_user["id"],
        "status": "APPROVED",
    })
    if not consent or (consent.get("expires_at") and consent["expires_at"] < datetime.utcnow()):
        raise HTTPException(status_code=403, detail="No active consent for this patient or consent has expired")

    patient = await patients_collection.find_one({"_id": ObjectId(patient_id)})
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")

    # Calculate age from DOB
    age = 45  # Default
    dob_str = patient.get("dob")
    if dob_str:
        try:
            born = datetime.strptime(dob_str, "%Y-%m-%d").date()
            today = date.today()
            age = today.year - born.year - ((today.month, today.day) < (born.month, born.day))
        except Exception:
            pass

    # Find latest records for vitals
    recent_records = await records_collection.find(
        {"patient_id": patient_id}
    ).sort("created_at", -1).to_list(20)

    systolic = 120
    diastolic = 80
    bmi = 24.5
    fbs = 95.0
    hba1c = 5.4

    for r in recent_records:
        rec_data = r.get("data", {})
        if "systolic" in rec_data:
            try: systolic = int(rec_data["systolic"])
            except Exception: pass
        if "diastolic" in rec_data:
            try: diastolic = int(rec_data["diastolic"])
            except Exception: pass
        if "bmi" in rec_data:
            try: bmi = float(rec_data["bmi"])
            except Exception: pass
        if "blood_sugar" in rec_data or "glucose" in rec_data:
            try: fbs = float(rec_data.get("blood_sugar", rec_data.get("glucose")))
            except Exception: pass
        if "hba1c" in rec_data:
            try: hba1c = float(rec_data["hba1c"])
            except Exception: pass

    return {
        "patient_id": str(patient["_id"]),
        "name": patient.get("name"),
        "health_id": patient.get("health_id"),
        "gender": patient.get("gender", "Male"),
        "age": age,
        "blood_pressure_systolic": systolic,
        "blood_pressure_diastolic": diastolic,
        "bmi": bmi,
        "fasting_blood_sugar": fbs,
        "hba1c_level": hba1c
    }


@router.post("/save-prediction-record", status_code=status.HTTP_201_CREATED)
async def save_prediction_record(
    req: SavePredictionRequest,
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """
    Saves an ML diagnostic prediction directly as an immutable patient medical record,
    anchored to Polygon Amoy blockchain.
    """
    # Verify active consent
    consent = await consent_collection.find_one({
        "patient_id": req.patient_id,
        "requester_id": current_user["id"],
        "status": "APPROVED",
    })
    if not consent or (consent.get("expires_at") and consent["expires_at"] < datetime.utcnow()):
        raise HTTPException(status_code=403, detail="No active consent for this patient")

    patient = await patients_collection.find_one({"_id": ObjectId(req.patient_id)})
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")

    title = f"ML Diagnostic Assessment: {req.condition}"
    description = (
        f"Automated clinical risk assessment resulted in {req.risk_score}% ({req.risk_level}). "
        f"Key factors: {'; '.join(req.contributing_factors[:2])}"
    )

    record_id = ObjectId()
    patient_health_id = patient.get("health_id", "MED-UNKNOWN")

    record_hash_payload = {
        "patient_id": req.patient_id,
        "type": "DIAGNOSIS",
        "title": title,
        "description": description,
        "risk_score": req.risk_score,
        "risk_level": req.risk_level,
        "metrics": req.metrics_summary,
        "record_date": date.today().isoformat(),
    }
    doc_hash = calculate_data_hash(record_hash_payload)

    chain_proof = await blockchain_service.anchor_record(
        record_id=str(record_id),
        patient_health_id=patient_health_id,
        doctor_id=current_user["id"],
        document_hash=doc_hash,
        record_type="DIAGNOSIS",
    )

    record_doc = {
        "_id": record_id,
        "patient_id": req.patient_id,
        "doctor_id": current_user["id"],
        "doctor_name": current_user["name"],
        "hospital_name": current_user.get("hospital_name", "Independent Clinic"),
        "type": "DIAGNOSIS",
        "title": title,
        "description": description,
        "data": {
            "ml_condition": req.condition,
            "risk_score": req.risk_score,
            "risk_level": req.risk_level,
            "contributing_factors": req.contributing_factors,
            "recommendations": req.recommendations,
            "metrics": req.metrics_summary,
        },
        "medicines": [],
        "attachment_url": None,
        "document_hash": chain_proof["document_hash"],
        "blockchain_tx_hash": chain_proof["blockchain_tx_hash"],
        "blockchain_network": chain_proof["blockchain_network"],
        "block_number": chain_proof["block_number"],
        "is_verified_on_chain": True,
        "record_date": date.today().isoformat(),
        "created_at": datetime.utcnow(),
    }

    await records_collection.insert_one(record_doc)

    await log_access(
        patient_id=req.patient_id,
        accessor_id=current_user["id"],
        accessor_role="DOCTOR",
        action="CREATE",
        resource_type="record",
        details=f"Saved ML assessment: {title} (Anchored on {chain_proof['blockchain_network']})",
    )

    return {
        "message": "Prediction saved as patient medical record and anchored to blockchain",
        "record_id": str(record_id),
        "blockchain_tx_hash": chain_proof["blockchain_tx_hash"],
        "document_hash": chain_proof["document_hash"],
        "explorer_url": chain_proof["explorer_url"]
    }
