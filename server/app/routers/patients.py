from fastapi import APIRouter, HTTPException, Depends, status
from fastapi.responses import StreamingResponse
from datetime import datetime
from bson import ObjectId
from typing import List
import io
import qrcode

from app.database import patients_collection, records_collection, users_collection
from app.models.patient import PatientCreate, PatientUpdate, PatientResponse
from app.middleware.auth import get_current_user
from app.middleware.rbac import require_role
from app.services.health_id import generate_health_id
from app.services.audit import log_access

router = APIRouter(prefix="/api/patients", tags=["Patients"])


@router.post("/", response_model=PatientResponse, status_code=status.HTTP_201_CREATED)
async def register_patient(
    data: PatientCreate,
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """Doctor registers a new patient and generates their Health ID."""
    # Generate unique health ID
    health_id = generate_health_id()
    while await patients_collection.find_one({"health_id": health_id}):
        health_id = generate_health_id()

    # Check if patient with same phone already exists
    existing = await patients_collection.find_one({"phone": data.phone})
    if existing:
        raise HTTPException(status_code=400, detail="Patient with this phone already exists")

    patient_doc = {
        "user_id": None,  # Will be linked if patient registers later
        "registered_by": current_user["id"],
        "health_id": health_id,
        "name": data.name,
        "phone": data.phone,
        "dob": data.dob.isoformat(),
        "gender": data.gender,
        "blood_group": data.blood_group,
        "allergies": data.allergies,
        "emergency_contact": data.emergency_contact,
        "address": data.address.model_dump(),
        "created_at": datetime.utcnow(),
    }

    result = await patients_collection.insert_one(patient_doc)

    await log_access(
        patient_id=str(result.inserted_id),
        accessor_id=current_user["id"],
        accessor_role="DOCTOR",
        action="CREATE",
        resource_type="patient",
        details=f"Registered patient with Health ID {health_id}",
    )

    return PatientResponse(
        id=str(result.inserted_id),
        user_id=None,
        registered_by=current_user["id"],
        health_id=health_id,
        name=data.name,
        phone=data.phone,
        dob=data.dob,
        gender=data.gender,
        blood_group=data.blood_group,
        allergies=data.allergies,
        emergency_contact=data.emergency_contact,
        address=data.address,
        created_at=patient_doc["created_at"],
    )


@router.get("/me", response_model=PatientResponse)
async def get_my_profile(current_user: dict = Depends(require_role(["PATIENT"]))):
    """Patient views their own profile."""
    patient = await patients_collection.find_one({"user_id": current_user["id"]})
    if not patient:
        raise HTTPException(status_code=404, detail="Patient profile not found. Ask your doctor to register you.")

    return PatientResponse(
        id=str(patient["_id"]),
        user_id=patient.get("user_id"),
        registered_by=patient["registered_by"],
        health_id=patient["health_id"],
        name=patient["name"],
        phone=patient["phone"],
        dob=patient["dob"],
        gender=patient["gender"],
        blood_group=patient["blood_group"],
        allergies=patient.get("allergies", []),
        emergency_contact=patient.get("emergency_contact", ""),
        address=patient.get("address", {"city": "", "state": ""}),
        created_at=patient["created_at"],
    )


@router.get("/me/qr")
async def get_my_qr(current_user: dict = Depends(require_role(["PATIENT"]))):
    """Patient downloads their Health ID as a QR code."""
    patient = await patients_collection.find_one({"user_id": current_user["id"]})
    if not patient:
        raise HTTPException(status_code=404, detail="Patient profile not found")

    # Generate QR code
    qr = qrcode.QRCode(version=1, box_size=10, border=4)
    qr.add_data(f"MEDLEDGER|{patient['health_id']}|{patient['name']}")
    qr.make(fit=True)
    img = qr.make_image(fill_color="black", back_color="white")

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)

    return StreamingResponse(buf, media_type="image/png", headers={
        "Content-Disposition": f"attachment; filename={patient['health_id']}.png"
    })


@router.get("/me/records")
async def get_my_records(current_user: dict = Depends(require_role(["PATIENT"]))):
    """Patient views their own medical records."""
    patient = await patients_collection.find_one({"user_id": current_user["id"]})
    if not patient:
        raise HTTPException(status_code=404, detail="Patient profile not found")

    patient_id = str(patient["_id"])
    records = await records_collection.find(
        {"patient_id": patient_id}
    ).sort("record_date", -1).to_list(100)

    result = []
    for r in records:
        # Get doctor name
        doctor = await users_collection.find_one({"_id": ObjectId(r["doctor_id"])})
        doctor_name = doctor["name"] if doctor else "Unknown"

        r["id"] = str(r["_id"])
        r["doctor_name"] = doctor_name
        del r["_id"]
        result.append(r)

    return result


@router.get("/my-patients")
async def get_my_patients(current_user: dict = Depends(require_role(["DOCTOR"]))):
    """Get all patients this doctor has ever attended (created records for)."""
    from app.database import consent_collection

    # Get distinct patient IDs from records created by this doctor
    pipeline = [
        {"$match": {"doctor_id": current_user["id"]}},
        {"$group": {
            "_id": "$patient_id",
            "last_visit": {"$max": "$created_at"},
            "record_count": {"$sum": 1},
        }},
        {"$sort": {"last_visit": -1}},
    ]
    attended = await records_collection.aggregate(pipeline).to_list(200)

    result = []
    for entry in attended:
        patient = await patients_collection.find_one({"_id": ObjectId(entry["_id"])})
        if not patient:
            continue

        # Check if doctor currently has active consent
        consent = await consent_collection.find_one({
            "patient_id": entry["_id"],
            "requester_id": current_user["id"],
            "status": "APPROVED",
        })

        # Check if doctor has a pending consent request
        pending_consent = await consent_collection.find_one({
            "patient_id": entry["_id"],
            "requester_id": current_user["id"],
            "status": "PENDING",
        })

        result.append({
            "patient_id": entry["_id"],
            "patient_name": patient["name"],
            "patient_health_id": patient["health_id"],
            "last_visit": entry["last_visit"],
            "record_count": entry["record_count"],
            "has_active_consent": consent is not None,
            "is_pending": pending_consent is not None,
            "expires_at": consent.get("expires_at") if consent else None,
        })

    return result


@router.get("/lookup/{query}")
async def lookup_patient(
    query: str,
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """Doctor looks up a patient by Health ID or Name (basic info only)."""
    import re
    from datetime import datetime
    from app.database import consent_collection
    
    regex = re.compile(query, re.IGNORECASE)
    cursor = patients_collection.find({
        "$or": [
            {"health_id": query.upper()},
            {"name": regex}
        ]
    }).limit(10)
    
    patients = await cursor.to_list(10)
    if not patients:
        raise HTTPException(status_code=404, detail="Patient not found")

    results = []
    for patient in patients:
        consent = await consent_collection.find_one({
            "patient_id": str(patient["_id"]),
            "requester_id": current_user["id"]
        }, sort=[("created_at", -1)])
        
        status = None
        if consent:
            status = consent["status"]
            if status == "APPROVED" and consent.get("expires_at"):
                exp_at = consent.get("expires_at")
                if isinstance(exp_at, str):
                    try:
                        exp_at = datetime.fromisoformat(exp_at.replace('Z', '+00:00'))
                    except ValueError:
                        exp_at = None
                if exp_at and exp_at.replace(tzinfo=None) < datetime.utcnow():
                    status = "EXPIRED"

        results.append({
            "id": str(patient["_id"]),
            "health_id": patient["health_id"],
            "name": patient["name"],
            "gender": patient["gender"],
            "blood_group": patient["blood_group"],
            "allergies": patient.get("allergies", []),
            "consent_status": status,
        })

    return results


@router.get("/{patient_id}/timeline")
async def get_patient_timeline(
    patient_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Get patient's full medical timeline. Requires consent for doctors."""
    from app.database import consent_collection

    # If patient is viewing own records
    if current_user["role"] == "PATIENT":
        patient = await patients_collection.find_one({"user_id": current_user["id"]})
        if not patient or str(patient["_id"]) != patient_id:
            raise HTTPException(status_code=403, detail="You can only view your own records")
    elif current_user["role"] == "DOCTOR":
        # Check if doctor has active consent
        consent = await consent_collection.find_one({
            "patient_id": patient_id,
            "requester_id": current_user["id"],
            "status": "APPROVED",
        })
        if not consent or (consent.get("expires_at") and consent["expires_at"] < datetime.utcnow()):
            raise HTTPException(status_code=403, detail="No active consent. Request access first.")

        await log_access(
            patient_id=patient_id,
            accessor_id=current_user["id"],
            accessor_role="DOCTOR",
            action="VIEW",
            resource_type="timeline",
            details="Viewed patient timeline",
        )
    else:
        raise HTTPException(status_code=403, detail="Access denied")

    # Fetch records sorted by date
    records = await records_collection.find(
        {"patient_id": patient_id}
    ).sort("record_date", -1).to_list(200)

    patient = await patients_collection.find_one({"_id": ObjectId(patient_id)})

    result = []
    for r in records:
        doctor = await users_collection.find_one({"_id": ObjectId(r["doctor_id"])})
        r["id"] = str(r["_id"])
        r["doctor_name"] = doctor["name"] if doctor else "Unknown"
        del r["_id"]
        result.append(r)

    return {
        "patient": {
            "id": str(patient["_id"]),
            "name": patient["name"],
            "health_id": patient["health_id"],
            "gender": patient["gender"],
            "blood_group": patient["blood_group"],
            "allergies": patient.get("allergies", []),
            "dob": patient.get("dob"),
        },
        "records": result,
    }
