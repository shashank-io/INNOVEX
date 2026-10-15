from fastapi import APIRouter, HTTPException, Depends, status
from datetime import datetime, timedelta
from bson import ObjectId

from app.database import consent_collection, patients_collection, users_collection
from app.models.consent import ConsentRequestCreate, ConsentApprove, ConsentResponse, ConsentStatus
from app.middleware.auth import get_current_user
from app.middleware.rbac import require_role
from app.services.audit import log_access
from app.services.websocket_manager import ws_manager

router = APIRouter(prefix="/api/consent", tags=["Consent"])

MOCK_OTP = "123456"  # Hackathon mock OTP


async def _get_patient_user_id(patient: dict) -> str | None:
    """Helper to locate the user_id for a patient so real-time events can be pushed."""
    if not patient:
        return None
    if patient.get("user_id"):
        return str(patient["user_id"])
    user = await users_collection.find_one({"unique_id": patient.get("health_id")})
    if user:
        return str(user["_id"])
    return None


@router.post("/request", response_model=ConsentResponse, status_code=status.HTTP_201_CREATED)
async def request_consent(
    data: ConsentRequestCreate,
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """Doctor requests access to a patient's records."""
    # Verify patient exists
    patient = await patients_collection.find_one({"_id": ObjectId(data.patient_id)})
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")

    # Check if there's already an active consent
    existing = await consent_collection.find_one({
        "patient_id": data.patient_id,
        "requester_id": current_user["id"],
        "status": "APPROVED",
    })
    if existing:
        exp_at = existing.get("expires_at")
        if isinstance(exp_at, str):
            try:
                exp_at = datetime.fromisoformat(exp_at.replace('Z', '+00:00'))
            except ValueError:
                exp_at = None

        if exp_at and exp_at.replace(tzinfo=None) < datetime.utcnow():
            await consent_collection.update_one(
                {"_id": existing["_id"]},
                {"$set": {"status": "EXPIRED"}},
            )
        else:
            raise HTTPException(status_code=400, detail="You already have active access")

    # Check for pending request
    pending = await consent_collection.find_one({
        "patient_id": data.patient_id,
        "requester_id": current_user["id"],
        "status": "PENDING",
    })
    if pending:
        raise HTTPException(status_code=400, detail="You already have a pending request")

    consent_doc = {
        "patient_id": data.patient_id,
        "requester_id": current_user["id"],
        "status": "PENDING",
        "otp": MOCK_OTP,
        "purpose": data.purpose,
        "duration": data.duration,
        "granted_at": None,
        "expires_at": None,
        "created_at": datetime.utcnow(),
    }

    result = await consent_collection.insert_one(consent_doc)

    # Real-time WebSocket Push to Patient (no polling needed)
    patient_user_id = await _get_patient_user_id(patient)
    if patient_user_id:
        await ws_manager.send_to_user(patient_user_id, {
            "type": "CONSENT_REQUESTED",
            "message": f"Dr. {current_user['name']} has requested access to your medical records.",
            "data": {
                "consent_id": str(result.inserted_id),
                "doctor_name": current_user["name"],
                "purpose": data.purpose,
                "duration": data.duration,
            }
        })

    return ConsentResponse(
        id=str(result.inserted_id),
        patient_id=data.patient_id,
        patient_name=patient["name"],
        patient_health_id=patient["health_id"],
        requester_id=current_user["id"],
        requester_name=current_user["name"],
        status=ConsentStatus.PENDING,
        purpose=data.purpose,
        duration=data.duration,
        created_at=consent_doc["created_at"],
    )


@router.post("/approve/{consent_id}")
async def approve_consent(
    consent_id: str,
    data: ConsentApprove,
    current_user: dict = Depends(require_role(["PATIENT"])),
):
    """Patient approves a consent request with OTP."""
    consent = await consent_collection.find_one({"_id": ObjectId(consent_id)})
    if not consent:
        raise HTTPException(status_code=404, detail="Consent request not found")

    if consent["status"] != "PENDING":
        raise HTTPException(status_code=400, detail="This request is no longer pending")

    # Verify this patient owns this consent
    patient = await patients_collection.find_one({"user_id": current_user["id"]})
    if not patient or str(patient["_id"]) != consent["patient_id"]:
        raise HTTPException(status_code=403, detail="This consent request is not for you")

    # Verify OTP (mock)
    if data.otp != consent["otp"]:
        raise HTTPException(status_code=400, detail="Invalid OTP")

    # Approve
    now = datetime.utcnow()
    granted_duration = data.duration if data.duration else consent.get("duration", 30)
    await consent_collection.update_one(
        {"_id": ObjectId(consent_id)},
        {"$set": {
            "status": "APPROVED",
            "granted_at": now,
            "expires_at": now + timedelta(minutes=granted_duration),
        }},
    )

    await log_access(
        patient_id=consent["patient_id"],
        accessor_id=current_user["id"],
        accessor_role="PATIENT",
        action="CONSENT_GRANT",
        resource_type="consent",
        details=f"Approved access for doctor {consent['requester_id']}",
    )

    # Real-time WebSocket Push to Doctor (instant live UI update)
    doctor_user_id = str(consent["requester_id"])
    await ws_manager.send_to_user(doctor_user_id, {
        "type": "CONSENT_APPROVED",
        "message": f"Patient {patient['name']} approved your record access request! Access active for {granted_duration} mins.",
        "data": {
            "consent_id": consent_id,
            "patient_id": consent["patient_id"],
            "patient_name": patient["name"],
            "patient_health_id": patient["health_id"],
            "duration": granted_duration,
        }
    })

    # Real-time notification to patient's own other open tabs
    await ws_manager.send_to_user(current_user["id"], {
        "type": "CONSENT_STATUS_CHANGED",
        "message": "Consent successfully approved.",
        "data": { "consent_id": consent_id, "status": "APPROVED" }
    })

    return {"message": f"Consent approved. Doctor now has {granted_duration}-minute access."}


@router.post("/deny/{consent_id}")
async def deny_consent(
    consent_id: str,
    current_user: dict = Depends(require_role(["PATIENT"])),
):
    """Patient denies a consent request."""
    consent = await consent_collection.find_one({"_id": ObjectId(consent_id)})
    if not consent:
        raise HTTPException(status_code=404, detail="Consent request not found")

    patient = await patients_collection.find_one({"user_id": current_user["id"]})
    if not patient or str(patient["_id"]) != consent["patient_id"]:
        raise HTTPException(status_code=403, detail="This consent request is not for you")

    await consent_collection.update_one(
        {"_id": ObjectId(consent_id)},
        {"$set": {"status": "DENIED"}},
    )

    # Push to Doctor
    doctor_user_id = str(consent["requester_id"])
    await ws_manager.send_to_user(doctor_user_id, {
        "type": "CONSENT_DENIED",
        "message": f"Patient {patient['name']} declined the record access request.",
        "data": {
            "consent_id": consent_id,
            "patient_id": consent["patient_id"],
            "status": "DENIED"
        }
    })

    return {"message": "Consent denied."}


@router.post("/cancel/{patient_id}")
async def cancel_consent(
    patient_id: str,
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """Doctor cancels a pending consent request."""
    result = await consent_collection.delete_one({
        "patient_id": patient_id,
        "requester_id": current_user["id"],
        "status": "PENDING"
    })
    
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Pending consent request not found")

    # Notify patient
    patient = await patients_collection.find_one({"_id": ObjectId(patient_id)})
    if patient:
        patient_user_id = await _get_patient_user_id(patient)
        if patient_user_id:
            await ws_manager.send_to_user(patient_user_id, {
                "type": "CONSENT_CANCELLED",
                "message": f"Dr. {current_user['name']} cancelled their record access request.",
                "data": { "patient_id": patient_id }
            })
        
    return {"message": "Consent request cancelled."}


@router.post("/revoke/{consent_id}")
async def revoke_consent(
    consent_id: str,
    current_user: dict = Depends(require_role(["PATIENT"])),
):
    """Patient revokes a previously granted consent."""
    consent = await consent_collection.find_one({"_id": ObjectId(consent_id)})
    if not consent:
        raise HTTPException(status_code=404, detail="Consent not found")

    patient = await patients_collection.find_one({"user_id": current_user["id"]})
    if not patient or str(patient["_id"]) != consent["patient_id"]:
        raise HTTPException(status_code=403, detail="Access denied")

    if consent["status"] != "APPROVED":
        raise HTTPException(status_code=400, detail="Can only revoke approved consents")

    await consent_collection.update_one(
        {"_id": ObjectId(consent_id)},
        {"$set": {"status": "REVOKED"}},
    )

    await log_access(
        patient_id=consent["patient_id"],
        accessor_id=current_user["id"],
        accessor_role="PATIENT",
        action="CONSENT_REVOKE",
        resource_type="consent",
        details=f"Revoked access for doctor {consent['requester_id']}",
    )

    # Push to Doctor
    doctor_user_id = str(consent["requester_id"])
    await ws_manager.send_to_user(doctor_user_id, {
        "type": "CONSENT_REVOKED",
        "message": f"Access permissions for patient {patient['name']} were revoked.",
        "data": {
            "consent_id": consent_id,
            "patient_id": consent["patient_id"],
            "status": "REVOKED"
        }
    })

    return {"message": "Consent revoked. Doctor no longer has access."}


@router.post("/release/{patient_id}")
async def release_consent(
    patient_id: str,
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """Doctor voluntarily ends their active access session early before timer expires."""
    consent = await consent_collection.find_one({
        "patient_id": patient_id,
        "requester_id": current_user["id"],
        "status": "APPROVED",
    })
    if not consent:
        raise HTTPException(status_code=404, detail="Active consent session not found")

    now = datetime.utcnow()
    await consent_collection.update_one(
        {"_id": consent["_id"]},
        {"$set": {
            "status": "EXPIRED",
            "expires_at": now,
            "released_by_doctor": True,
        }},
    )

    await log_access(
        patient_id=patient_id,
        accessor_id=current_user["id"],
        accessor_role="DOCTOR",
        action="DOCTOR_RELEASE",
        resource_type="consent",
        details="Doctor voluntarily concluded consultation and released record access early",
    )

    # Real-time WebSocket Push to Patient
    patient = await patients_collection.find_one({"_id": ObjectId(patient_id)})
    if patient:
        patient_user_id = await _get_patient_user_id(patient)
        if patient_user_id:
            await ws_manager.send_to_user(patient_user_id, {
                "type": "CONSENT_RELEASED",
                "message": f"Dr. {current_user['name']} has concluded the consultation and released record access.",
                "data": { "patient_id": patient_id }
            })

    return {"message": "Access permission released successfully."}


@router.get("/my")
async def get_my_consents(current_user: dict = Depends(require_role(["PATIENT"]))):
    """Patient views all consent requests."""
    patient = await patients_collection.find_one({"user_id": current_user["id"]})
    if not patient:
        raise HTTPException(status_code=404, detail="Patient profile not found")

    patient_id = str(patient["_id"])
    consents = await consent_collection.find(
        {"patient_id": patient_id}
    ).sort("created_at", -1).to_list(50)

    now = datetime.utcnow()
    result = []
    for c in consents:
        exp_at = c.get("expires_at")
        if isinstance(exp_at, str):
            try:
                exp_at = datetime.fromisoformat(exp_at.replace('Z', '+00:00'))
            except ValueError:
                exp_at = None

        if exp_at and exp_at.replace(tzinfo=None) < now and c["status"] == "APPROVED":
            await consent_collection.update_one(
                {"_id": c["_id"]},
                {"$set": {"status": "EXPIRED"}},
            )
            c["status"] = "EXPIRED"

        requester = await users_collection.find_one({"_id": ObjectId(c["requester_id"])})
        result.append(ConsentResponse(
            id=str(c["_id"]),
            patient_id=c["patient_id"],
            patient_name=patient["name"],
            patient_health_id=patient["health_id"],
            requester_id=c["requester_id"],
            requester_name=requester["name"] if requester else "Unknown",
            status=c["status"],
            purpose=c["purpose"],
            duration=c.get("duration", 30),
            granted_at=c.get("granted_at"),
            expires_at=c.get("expires_at"),
            created_at=c["created_at"],
        ))

    return result


@router.get("/active")
async def get_active_consents(current_user: dict = Depends(require_role(["DOCTOR"]))):
    """Doctor views their active consents (patients they can access)."""
    consents = await consent_collection.find({
        "requester_id": current_user["id"],
        "status": "APPROVED",
    }).to_list(50)

    now = datetime.utcnow()
    result = []
    for c in consents:
        exp_at = c.get("expires_at")
        if isinstance(exp_at, str):
            try:
                exp_at = datetime.fromisoformat(exp_at.replace('Z', '+00:00'))
            except ValueError:
                exp_at = None

        if exp_at and exp_at.replace(tzinfo=None) < now:
            await consent_collection.update_one(
                {"_id": c["_id"]},
                {"$set": {"status": "EXPIRED"}},
            )
            continue

        patient = await patients_collection.find_one({"_id": ObjectId(c["patient_id"])})
        if patient:
            result.append({
                "consent_id": str(c["_id"]),
                "patient_id": str(patient["_id"]),
                "patient_name": patient["name"],
                "patient_health_id": patient["health_id"],
                "purpose": c["purpose"],
                "granted_at": c.get("granted_at"),
                "expires_at": c.get("expires_at"),
            })

    return result
