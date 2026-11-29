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
from app.config import POLYGON_EXPLORER_URL
import hashlib
import re as regex_mod

router = APIRouter(prefix="/api/patients", tags=["Patients"])


@router.post("/", response_model=PatientResponse, status_code=status.HTTP_201_CREATED)
async def register_patient(
    data: PatientCreate,
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """Doctor registers a new patient with Aadhaar verification and creates login credentials."""
    from app.utils.hashing import hash_password

    # Validate Aadhaar
    if not regex_mod.match(r"^\d{12}$", data.aadhaar_number):
        raise HTTPException(status_code=400, detail="Aadhaar number must be exactly 12 digits")

    aadhaar_hash = hashlib.sha256(data.aadhaar_number.encode()).hexdigest()
    aadhaar_masked = f"XXXX-XXXX-{data.aadhaar_number[-4:]}"

    # Check if patient with same Aadhaar already exists
    existing = await patients_collection.find_one({"aadhaar_hash": aadhaar_hash})
    if existing:
        raise HTTPException(status_code=400, detail="Patient with this Aadhaar already exists")

    # Generate unique health ID
    health_id = generate_health_id()
    while await patients_collection.find_one({"health_id": health_id}):
        health_id = generate_health_id()

    # Create user account so patient can log in immediately
    user_doc = {
        "name": data.name,
        "email": data.email or "",
        "phone": data.phone or "",
        "password_hash": hash_password(data.password),
        "role": "PATIENT",
        "unique_id": health_id,
        "specialization": None,
        "license_number": None,
        "state": None,
        "hospital_id": None,
        "aadhaar_verified": True,
        "license_verified": False,
        "phone_verified": bool(data.phone),
        "created_at": datetime.utcnow(),
    }
    user_result = await users_collection.insert_one(user_doc)
    user_id = str(user_result.inserted_id)

    # Create patient profile linked to user account
    patient_doc = {
        "user_id": user_id,
        "registered_by": current_user["id"],
        "health_id": health_id,
        "name": data.name,
        "aadhaar_hash": aadhaar_hash,
        "aadhaar_masked": aadhaar_masked,
        "phone": data.phone or "",
        "email": data.email or "",
        "dob": data.dob.isoformat() if data.dob else "",
        "gender": data.gender,
        "blood_group": data.blood_group,
        "allergies": data.allergies,
        "emergency_contact": data.emergency_contact,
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
        user_id=user_id,
        registered_by=current_user["id"],
        health_id=health_id,
        name=data.name,
        aadhaar_masked=aadhaar_masked,
        phone=data.phone,
        email=data.email,
        dob=data.dob,
        gender=data.gender,
        blood_group=data.blood_group,
        allergies=data.allergies,
        emergency_contact=data.emergency_contact,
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
        aadhaar_masked=patient.get("aadhaar_masked", ""),
        phone=patient.get("phone"),
        email=patient.get("email"),
        dob=patient.get("dob"),
        gender=patient["gender"],
        blood_group=patient["blood_group"],
        allergies=patient.get("allergies", []),
        emergency_contact=patient.get("emergency_contact", ""),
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
    img.save(buf)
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
        if r.get("blockchain_tx_hash"):
            r["explorer_url"] = f"{POLYGON_EXPLORER_URL.rstrip('/')}/tx/{r['blockchain_tx_hash']}"
        del r["_id"]
        result.append(r)

    return result


@router.get("/my-patients")
async def get_my_patients(current_user: dict = Depends(require_role(["DOCTOR"]))):
    """Get all patients who have given access to this doctor in past, sorted newest first."""
    from app.database import consent_collection

    doctor_id = current_user["id"]
    now = datetime.utcnow()

    # 1. Patients who have given access to this doctor in the past (approved, expired, revoked, released)
    past_consents = await consent_collection.find({
        "requester_id": doctor_id,
        "$or": [
            {"status": {"$in": ["APPROVED", "EXPIRED", "REVOKED"]}},
            {"granted_at": {"$ne": None}},
            {"released_by_doctor": True},
        ]
    }).to_list(500)

    consent_dates_map = {}
    for c in past_consents:
        pid = str(c["patient_id"])
        c_dt = c.get("last_accessed_at") or c.get("granted_at") or c.get("updated_at") or c.get("created_at")
        if c_dt:
            if isinstance(c_dt, str):
                try:
                    c_dt = datetime.fromisoformat(c_dt.replace('Z', '+00:00')).replace(tzinfo=None)
                except ValueError:
                    c_dt = None
            if c_dt:
                if pid not in consent_dates_map or c_dt > consent_dates_map[pid]:
                    consent_dates_map[pid] = c_dt

    # 2. Patients with medical records created by this doctor
    pipeline = [
        {"$match": {"doctor_id": doctor_id}},
        {"$group": {
            "_id": "$patient_id",
            "last_created": {"$max": "$created_at"},
            "last_record_date": {"$max": "$record_date"},
            "record_count": {"$sum": 1},
        }},
    ]
    attended = await records_collection.aggregate(pipeline).to_list(500)
    attended_map = {}
    for entry in attended:
        pid = entry["_id"]
        dt1 = entry.get("last_created")
        dt2 = entry.get("last_record_date")
        if isinstance(dt2, str):
            try:
                dt2 = datetime.fromisoformat(dt2.replace('Z', '+00:00')).replace(tzinfo=None)
            except ValueError:
                dt2 = None
        best_dt = dt1
        if dt2 and (not best_dt or dt2 > best_dt):
            best_dt = dt2
        attended_map[pid] = {
            "last_visit": best_dt,
            "record_count": entry.get("record_count", 1),
        }

    # 3. Explicitly saved patients on the doctor user profile
    doctor_doc = await users_collection.find_one({"_id": ObjectId(doctor_id)})
    saved_patient_ids = set(doctor_doc.get("saved_patients", [])) if doctor_doc else set()

    # Combine all unique patient IDs: consented + attended records + bookmarked
    all_patient_ids = set(consent_dates_map.keys()) | set(attended_map.keys()) | saved_patient_ids

    result = []

    for pid in all_patient_ids:
        try:
            patient = await patients_collection.find_one({"_id": ObjectId(pid)})
        except Exception:
            patient = None
        if not patient:
            continue

        # Check if doctor currently has active consent
        active_consent = await consent_collection.find_one({
            "patient_id": pid,
            "requester_id": doctor_id,
            "status": "APPROVED",
        })

        # Validate expiration
        is_active = False
        expires_at_val = None
        if active_consent:
            exp_at = active_consent.get("expires_at")
            if isinstance(exp_at, str):
                try:
                    exp_at = datetime.fromisoformat(exp_at.replace('Z', '+00:00'))
                except ValueError:
                    exp_at = None
            if not exp_at or exp_at.replace(tzinfo=None) > now:
                is_active = True
                expires_at_val = active_consent.get("expires_at")

        # Check for pending consent
        pending_consent = await consent_collection.find_one({
            "patient_id": pid,
            "requester_id": doctor_id,
            "status": "PENDING",
        })

        # Compute the latest interaction date for this patient with this doctor
        candidate_dates = []
        if is_active:
            # Active consultation happening now
            candidate_dates.append(now)
        if pid in attended_map and attended_map[pid]["last_visit"]:
            candidate_dates.append(attended_map[pid]["last_visit"])
        if pid in consent_dates_map:
            candidate_dates.append(consent_dates_map[pid])

        # Fallback to patient registration date if no date found
        if not candidate_dates:
            pat_created = patient.get("created_at")
            if isinstance(pat_created, str):
                try:
                    pat_created = datetime.fromisoformat(pat_created.replace('Z', '+00:00')).replace(tzinfo=None)
                except ValueError:
                    pat_created = None
            candidate_dates.append(pat_created or now)

        latest_visit_dt = max(candidate_dates)
        record_count = attended_map[pid]["record_count"] if pid in attended_map else 0

        result.append({
            "patient_id": pid,
            "patient_name": patient["name"],
            "patient_health_id": patient["health_id"],
            "last_visit": latest_visit_dt.isoformat(),
            "record_count": record_count,
            "has_active_consent": is_active,
            "is_pending": pending_consent is not None,
            "expires_at": expires_at_val,
            "is_saved": pid in saved_patient_ids,
        })

    # Sort newest first (descending by latest visit/interaction date)
    result.sort(key=lambda x: str(x["last_visit"] or ""), reverse=True)
    return result


@router.post("/my-patients/add/{patient_id}")
async def add_patient_to_history(
    patient_id: str,
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """Doctor explicitly bookmarks/adds a patient to their Patient History."""
    patient = await patients_collection.find_one({"_id": ObjectId(patient_id)})
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")

    await users_collection.update_one(
        {"_id": ObjectId(current_user["id"])},
        {"$addToSet": {"saved_patients": patient_id}}
    )
    return {"message": f"{patient['name']} added to your Patient History."}


@router.delete("/my-patients/remove/{patient_id}")
async def remove_patient_from_history(
    patient_id: str,
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """Doctor removes a bookmarked patient from their Patient History."""
    await users_collection.update_one(
        {"_id": ObjectId(current_user["id"])},
        {"$pull": {"saved_patients": patient_id}}
    )
    return {"message": "Patient removed from your history list."}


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

        # Update last_accessed_at on consent so last_visit reflects this consultation
        await consent_collection.update_one(
            {"_id": consent["_id"]},
            {"$set": {"last_accessed_at": datetime.utcnow()}}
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
        if r.get("blockchain_tx_hash"):
            r["explorer_url"] = f"{POLYGON_EXPLORER_URL.rstrip('/')}/tx/{r['blockchain_tx_hash']}"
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
