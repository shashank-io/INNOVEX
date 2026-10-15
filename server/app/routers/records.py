from fastapi import APIRouter, HTTPException, Depends, UploadFile, File, status
from datetime import datetime
from bson import ObjectId
import os
import uuid

from app.database import records_collection, patients_collection, consent_collection, users_collection
from app.models.record import RecordCreate, RecordResponse
from app.middleware.auth import get_current_user
from app.middleware.rbac import require_role
from app.services.audit import log_access
from app.config import UPLOAD_DIR

router = APIRouter(prefix="/api/records", tags=["Medical Records"])


@router.post("/", response_model=RecordResponse, status_code=status.HTTP_201_CREATED)
async def create_record(
    data: RecordCreate,
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """Doctor creates a medical record for a patient."""
    # Verify patient exists
    patient = await patients_collection.find_one({"_id": ObjectId(data.patient_id)})
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")

    # Verify doctor has consent
    consent = await consent_collection.find_one({
        "patient_id": data.patient_id,
        "requester_id": current_user["id"],
        "status": "APPROVED",
    })
    if not consent or (consent.get("expires_at") and consent["expires_at"] < datetime.utcnow()):
        raise HTTPException(status_code=403, detail="No active consent for this patient or consent has expired")

    # Get hospital name if doctor is linked to one
    hospital_name = None
    if current_user.get("hospital_id"):
        from app.database import hospitals_collection
        hospital = await hospitals_collection.find_one({"_id": ObjectId(current_user["hospital_id"])})
        if hospital:
            hospital_name = hospital["name"]

    record_doc = {
        "patient_id": data.patient_id,
        "doctor_id": current_user["id"],
        "doctor_name": current_user["name"],
        "hospital_name": hospital_name,
        "type": data.type.value,
        "title": data.title,
        "description": data.description,
        "data": data.data,
        "medicines": [m.model_dump() for m in data.medicines],
        "attachment_url": None,
        "record_date": data.record_date.isoformat(),
        "created_at": datetime.utcnow(),
    }

    result = await records_collection.insert_one(record_doc)

    await log_access(
        patient_id=data.patient_id,
        accessor_id=current_user["id"],
        accessor_role="DOCTOR",
        action="CREATE",
        resource_type="record",
        details=f"Created {data.type.value}: {data.title}",
    )

    # Real-time WebSocket Push to Patient
    from app.services.websocket_manager import ws_manager
    patient_user_id = patient.get("user_id")
    if not patient_user_id:
        user = await users_collection.find_one({"unique_id": patient.get("health_id")})
        if user:
            patient_user_id = str(user["_id"])
    if patient_user_id:
        await ws_manager.send_to_user(str(patient_user_id), {
            "type": "RECORD_ADDED",
            "message": f"New {data.type.value} record added by Dr. {current_user['name']}: {data.title}",
            "data": {
                "record_id": str(result.inserted_id),
                "title": data.title,
                "type": data.type.value,
            }
        })

    return RecordResponse(
        id=str(result.inserted_id),
        patient_id=data.patient_id,
        doctor_id=current_user["id"],
        doctor_name=current_user["name"],
        type=data.type,
        title=data.title,
        description=data.description,
        data=data.data,
        medicines=data.medicines,
        attachment_url=None,
        record_date=data.record_date,
        created_at=record_doc["created_at"],
    )


@router.get("/patient/{patient_id}")
async def get_patient_records(
    patient_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Get all records for a patient. Requires consent for doctors."""
    if current_user["role"] == "DOCTOR":
        consent = await consent_collection.find_one({
            "patient_id": patient_id,
            "requester_id": current_user["id"],
            "status": "APPROVED",
        })
        if not consent or (consent.get("expires_at") and consent["expires_at"] < datetime.utcnow()):
            raise HTTPException(status_code=403, detail="No active consent or consent has expired")

        await log_access(
            patient_id=patient_id,
            accessor_id=current_user["id"],
            accessor_role="DOCTOR",
            action="VIEW",
            resource_type="records",
            details="Viewed patient records",
        )
    elif current_user["role"] == "PATIENT":
        patient = await patients_collection.find_one({"user_id": current_user["id"]})
        if not patient or str(patient["_id"]) != patient_id:
            raise HTTPException(status_code=403, detail="Access denied")
    else:
        raise HTTPException(status_code=403, detail="Access denied")

    records = await records_collection.find(
        {"patient_id": patient_id}
    ).sort("record_date", -1).to_list(200)

    result = []
    for r in records:
        doctor = await users_collection.find_one({"_id": ObjectId(r["doctor_id"])})
        r["id"] = str(r["_id"])
        r["doctor_name"] = doctor["name"] if doctor else "Unknown"
        del r["_id"]
        result.append(r)

    return result


@router.get("/{record_id}")
async def get_record(
    record_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Get a single medical record by ID."""
    record = await records_collection.find_one({"_id": ObjectId(record_id)})
    if not record:
        raise HTTPException(status_code=404, detail="Record not found")

    # Access check
    if current_user["role"] == "DOCTOR":
        consent = await consent_collection.find_one({
            "patient_id": record["patient_id"],
            "requester_id": current_user["id"],
            "status": "APPROVED",
        })
        if not consent or (consent.get("expires_at") and consent["expires_at"] < datetime.utcnow()):
            raise HTTPException(status_code=403, detail="No active consent or consent has expired")
    elif current_user["role"] == "PATIENT":
        patient = await patients_collection.find_one({"user_id": current_user["id"]})
        if not patient or str(patient["_id"]) != record["patient_id"]:
            raise HTTPException(status_code=403, detail="Access denied")
    else:
        raise HTTPException(status_code=403, detail="Access denied")

    doctor = await users_collection.find_one({"_id": ObjectId(record["doctor_id"])})
    record["id"] = str(record["_id"])
    record["doctor_name"] = doctor["name"] if doctor else "Unknown"
    del record["_id"]

    return record


@router.post("/{record_id}/upload")
async def upload_attachment(
    record_id: str,
    file: UploadFile = File(...),
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """Doctor uploads an attachment (report, scan) to a record."""
    record = await records_collection.find_one({"_id": ObjectId(record_id)})
    if not record:
        raise HTTPException(status_code=404, detail="Record not found")

    # Only the creating doctor can upload
    if record["doctor_id"] != current_user["id"]:
        raise HTTPException(status_code=403, detail="Only the creating doctor can upload")

    # Save file
    ext = os.path.splitext(file.filename)[1] if file.filename else ".pdf"
    filename = f"{uuid.uuid4()}{ext}"
    filepath = os.path.join(UPLOAD_DIR, filename)

    content = await file.read()
    with open(filepath, "wb") as f:
        f.write(content)

    # Update record
    await records_collection.update_one(
        {"_id": ObjectId(record_id)},
        {"$set": {"attachment_url": f"/uploads/{filename}"}},
    )

    await log_access(
        patient_id=record["patient_id"],
        accessor_id=current_user["id"],
        accessor_role="DOCTOR",
        action="CREATE",
        resource_type="attachment",
        details=f"Uploaded file to record {record_id}",
    )

    return {"message": "File uploaded", "url": f"/uploads/{filename}"}
