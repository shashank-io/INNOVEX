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
from app.services.blockchain import blockchain_service, calculate_data_hash
from app.config import UPLOAD_DIR, POLYGON_EXPLORER_URL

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

    # Generate ObjectId and anchor cryptographic proof
    record_id = ObjectId()
    patient_health_id = patient.get("health_id", "MED-UNKNOWN")

    record_hash_payload = {
        "patient_id": data.patient_id,
        "type": data.type.value,
        "title": data.title,
        "description": data.description,
        "medicines": [m.model_dump() for m in data.medicines],
        "record_date": data.record_date.isoformat(),
    }
    doc_hash = calculate_data_hash(record_hash_payload)

    chain_proof = await blockchain_service.anchor_record(
        record_id=str(record_id),
        patient_health_id=patient_health_id,
        doctor_id=current_user["id"],
        document_hash=doc_hash,
        record_type=data.type.value,
    )

    record_doc = {
        "_id": record_id,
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
        "document_hash": chain_proof["document_hash"],
        "blockchain_tx_hash": chain_proof["blockchain_tx_hash"],
        "blockchain_network": chain_proof["blockchain_network"],
        "block_number": chain_proof["block_number"],
        "is_verified_on_chain": True,
        "record_date": data.record_date.isoformat(),
        "created_at": datetime.utcnow(),
    }

    await records_collection.insert_one(record_doc)

    await log_access(
        patient_id=data.patient_id,
        accessor_id=current_user["id"],
        accessor_role="DOCTOR",
        action="CREATE",
        resource_type="record",
        details=f"Created {data.type.value}: {data.title} (Anchored on {chain_proof['blockchain_network']})",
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
            "message": f"New {data.type.value} record added by Dr. {current_user['name']}: {data.title} [Verified on Blockchain]",
            "data": {
                "record_id": str(record_id),
                "title": data.title,
                "type": data.type.value,
                "blockchain_tx_hash": chain_proof["blockchain_tx_hash"],
            }
        })

    return RecordResponse(
        id=str(record_id),
        patient_id=data.patient_id,
        doctor_id=current_user["id"],
        doctor_name=current_user["name"],
        type=data.type,
        title=data.title,
        description=data.description,
        data=data.data,
        medicines=data.medicines,
        attachment_url=None,
        document_hash=chain_proof["document_hash"],
        blockchain_tx_hash=chain_proof["blockchain_tx_hash"],
        blockchain_network=chain_proof["blockchain_network"],
        block_number=chain_proof["block_number"],
        is_verified_on_chain=True,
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
        if r.get("blockchain_tx_hash"):
            r["explorer_url"] = f"{POLYGON_EXPLORER_URL.rstrip('/')}/tx/{r['blockchain_tx_hash']}"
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
    if record.get("blockchain_tx_hash"):
        record["explorer_url"] = f"{POLYGON_EXPLORER_URL.rstrip('/')}/tx/{record['blockchain_tx_hash']}"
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

    # Cryptographic hash of the uploaded document/scan/report
    doc_hash = calculate_data_hash(content)

    # Fetch patient health ID
    patient = await patients_collection.find_one({"_id": ObjectId(record["patient_id"])})
    patient_health_id = patient.get("health_id", "MED-UNKNOWN") if patient else "MED-UNKNOWN"

    chain_proof = await blockchain_service.anchor_record(
        record_id=record_id,
        patient_health_id=patient_health_id,
        doctor_id=current_user["id"],
        document_hash=doc_hash,
        record_type="ATTACHMENT",
    )

    # Update record with file and blockchain anchoring metadata
    await records_collection.update_one(
        {"_id": ObjectId(record_id)},
        {"$set": {
            "attachment_url": f"/uploads/{filename}",
            "document_hash": doc_hash,
            "blockchain_tx_hash": chain_proof["blockchain_tx_hash"],
            "blockchain_network": chain_proof["blockchain_network"],
            "block_number": chain_proof["block_number"],
            "is_verified_on_chain": True,
        }},
    )

    await log_access(
        patient_id=record["patient_id"],
        accessor_id=current_user["id"],
        accessor_role="DOCTOR",
        action="CREATE",
        resource_type="attachment",
        details=f"Uploaded file to record {record_id} (Anchored on {chain_proof['blockchain_network']})",
    )

    return {
        "message": "File uploaded and anchored to blockchain",
        "url": f"/uploads/{filename}",
        "document_hash": doc_hash,
        "blockchain_tx_hash": chain_proof["blockchain_tx_hash"],
        "blockchain_network": chain_proof["blockchain_network"],
        "block_number": chain_proof["block_number"],
        "explorer_url": chain_proof["explorer_url"],
    }


@router.get("/{record_id}/verify-chain")
async def verify_record_chain(
    record_id: str,
    current_user: dict = Depends(get_current_user),
):
    """
    Verifies the cryptographic integrity of a record and its attachment against the blockchain.
    """
    record = await records_collection.find_one({"_id": ObjectId(record_id)})
    if not record:
        raise HTTPException(status_code=404, detail="Record not found")

    # Access check (Doctor with consent or Patient himself)
    if current_user["role"] == "DOCTOR":
        consent = await consent_collection.find_one({
            "patient_id": record["patient_id"],
            "requester_id": current_user["id"],
            "status": "APPROVED",
        })
        if not consent or (consent.get("expires_at") and consent["expires_at"] < datetime.utcnow()):
            raise HTTPException(status_code=403, detail="No active consent to view this record")
    elif current_user["role"] == "PATIENT":
        patient = await patients_collection.find_one({"user_id": current_user["id"]})
        if not patient or str(patient["_id"]) != record["patient_id"]:
            raise HTTPException(status_code=403, detail="Access denied")

    stored_hash = record.get("document_hash")
    stored_tx = record.get("blockchain_tx_hash")

    # If there is a physical file attached, read and recompute hash
    file_bytes = None
    attachment_url = record.get("attachment_url")
    if attachment_url and attachment_url.startswith("/uploads/"):
        filename = os.path.basename(attachment_url)
        disk_path = os.path.join(UPLOAD_DIR, filename)
        if os.path.exists(disk_path):
            with open(disk_path, "rb") as f:
                file_bytes = f.read()

    verification_result = await blockchain_service.verify_record(
        record_id=record_id,
        current_data_bytes=file_bytes,
        stored_hash=stored_hash or "",
        stored_tx_hash=stored_tx
    )

    return verification_result
