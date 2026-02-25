from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import List
from bson import ObjectId
from datetime import datetime

from app.database import patients_collection, records_collection, consent_collection
from app.middleware.rbac import require_role
from app.services.privacy import anonymize_patient_data
from app.services.ai_service import chat_with_ai, check_drug_interactions
from app.services.audit import log_access

router = APIRouter(prefix="/api/ai", tags=["AI (Doctor Only)"])


class AIChatRequest(BaseModel):
    patient_id: str
    question: str


class DrugCheckRequest(BaseModel):
    medicines: List[str]
    patient_id: str  # To fetch allergies


@router.post("/summarize/{patient_id}")
async def summarize_patient(
    patient_id: str,
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """AI generates a quick summary of the patient's medical profile. Privacy-preserving."""
    # Verify consent
    consent = await consent_collection.find_one({
        "patient_id": patient_id,
        "requester_id": current_user["id"],
        "status": "APPROVED",
    })
    if not consent:
        raise HTTPException(status_code=403, detail="No active consent for this patient")
    if consent.get("expires_at") and consent["expires_at"] < datetime.utcnow():
        raise HTTPException(status_code=403, detail="Consent has expired. Request new access from the patient.")

    patient = await patients_collection.find_one({"_id": ObjectId(patient_id)})
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")

    records = await records_collection.find(
        {"patient_id": patient_id}
    ).sort("record_date", 1).to_list(200)

    # Anonymize before AI
    anonymized = anonymize_patient_data(patient, records)

    # Get AI summary
    summary = await chat_with_ai(
        anonymized,
        "Provide a concise medical summary of this patient. Highlight key conditions, current medications, allergy risks, and any patterns you notice."
    )

    await log_access(
        patient_id=patient_id,
        accessor_id=current_user["id"],
        accessor_role="DOCTOR",
        action="AI_QUERY",
        resource_type="summary",
        details="AI patient summary generated",
    )

    return {"summary": summary, "anonymized_context_length": len(anonymized)}


@router.post("/chat")
async def ai_chat(
    data: AIChatRequest,
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """Doctor chats with AI about a patient's medical profile. Privacy-preserving."""
    # Verify consent
    consent = await consent_collection.find_one({
        "patient_id": data.patient_id,
        "requester_id": current_user["id"],
        "status": "APPROVED",
    })
    if not consent:
        raise HTTPException(status_code=403, detail="No active consent for this patient")
    if consent.get("expires_at") and consent["expires_at"] < datetime.utcnow():
        raise HTTPException(status_code=403, detail="Consent has expired. Request new access from the patient.")

    patient = await patients_collection.find_one({"_id": ObjectId(data.patient_id)})
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")

    records = await records_collection.find(
        {"patient_id": data.patient_id}
    ).sort("record_date", 1).to_list(200)

    # Anonymize before AI
    anonymized = anonymize_patient_data(patient, records)

    # Chat with AI
    response = await chat_with_ai(anonymized, data.question)

    await log_access(
        patient_id=data.patient_id,
        accessor_id=current_user["id"],
        accessor_role="DOCTOR",
        action="AI_QUERY",
        resource_type="chat",
        details=f"AI chat: {data.question[:100]}",
    )

    return {"response": response}


@router.post("/drug-check")
async def drug_check(
    data: DrugCheckRequest,
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """Check drug interactions for a patient. Uses patient's allergy list."""
    patient = await patients_collection.find_one({"_id": ObjectId(data.patient_id)})
    allergies = patient.get("allergies", []) if patient else []

    response = await check_drug_interactions(data.medicines, allergies)

    await log_access(
        patient_id=data.patient_id,
        accessor_id=current_user["id"],
        accessor_role="DOCTOR",
        action="AI_QUERY",
        resource_type="drug_check",
        details=f"Drug interaction check: {', '.join(data.medicines)}",
    )

    return {"result": response, "medicines_checked": data.medicines, "allergies": allergies}
