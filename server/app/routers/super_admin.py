from fastapi import APIRouter, HTTPException, Depends, status
from datetime import datetime
from bson import ObjectId

from app.database import (
    hospitals_collection, users_collection, patients_collection,
    records_collection, access_logs_collection, doctor_affiliations_collection
)
from app.models.hospital import HospitalCreate, HospitalResponse
from app.middleware.rbac import require_role

router = APIRouter(prefix="/api/super", tags=["Super Admin"])


@router.get("/hospitals")
async def list_hospitals(current_user: dict = Depends(require_role(["SUPER_ADMIN"]))):
    """List all hospitals."""
    hospitals = await hospitals_collection.find({}).sort("created_at", -1).to_list(100)

    return [
        HospitalResponse(
            id=str(h["_id"]),
            name=h["name"],
            registration_number=h["registration_number"],
            address=h.get("address", {}),
            phone=h.get("phone", ""),
            is_approved=h.get("is_approved", False),
            created_at=h["created_at"],
        )
        for h in hospitals
    ]


@router.post("/hospitals", response_model=HospitalResponse, status_code=status.HTTP_201_CREATED)
async def create_hospital(
    data: HospitalCreate,
    current_user: dict = Depends(require_role(["SUPER_ADMIN"])),
):
    """Register a new hospital."""
    existing = await hospitals_collection.find_one({"registration_number": data.registration_number})
    if existing:
        raise HTTPException(status_code=400, detail="Hospital with this registration number already exists")

    hospital_doc = {
        "name": data.name,
        "registration_number": data.registration_number,
        "address": data.address,
        "phone": data.phone,
        "is_approved": False,
        "created_at": datetime.utcnow(),
    }

    result = await hospitals_collection.insert_one(hospital_doc)

    return HospitalResponse(
        id=str(result.inserted_id),
        name=data.name,
        registration_number=data.registration_number,
        address=data.address,
        phone=data.phone,
        is_approved=False,
        created_at=hospital_doc["created_at"],
    )


@router.post("/hospitals/{hospital_id}/approve")
async def approve_hospital(
    hospital_id: str,
    current_user: dict = Depends(require_role(["SUPER_ADMIN"])),
):
    """Approve a hospital."""
    result = await hospitals_collection.update_one(
        {"_id": ObjectId(hospital_id)},
        {"$set": {"is_approved": True}},
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Hospital not found")

    return {"message": "Hospital approved"}


@router.get("/hospitals/{hospital_id}/admins")
async def list_hospital_admins(
    hospital_id: str,
    current_user: dict = Depends(require_role(["SUPER_ADMIN"])),
):
    """List all admins for a specific hospital."""
    admins = await users_collection.find({
        "role": "HOSPITAL_ADMIN",
        "hospital_id": hospital_id,
    }).to_list(50)

    return [
        {
            "id": str(a["_id"]),
            "name": a["name"],
            "email": a.get("email", ""),
            "phone": a.get("phone", ""),
            "unique_id": a.get("unique_id", ""),
            "created_at": a["created_at"],
        }
        for a in admins
    ]


@router.get("/clinic-requests")
async def list_clinic_requests(current_user: dict = Depends(require_role(["SUPER_ADMIN"]))):
    """List all pending clinic access requests from doctors."""
    requests = await doctor_affiliations_collection.find({
        "type": "CLINIC",
        "status": "PENDING",
    }).sort("created_at", -1).to_list(100)

    return [
        {
            "id": str(r["_id"]),
            "doctor_id": r["doctor_id"],
            "doctor_name": r.get("doctor_name", ""),
            "doctor_license": r.get("doctor_license", ""),
            "created_at": r["created_at"],
        }
        for r in requests
    ]


@router.post("/clinic-requests/{request_id}/approve")
async def approve_clinic_request(
    request_id: str,
    current_user: dict = Depends(require_role(["SUPER_ADMIN"])),
):
    """Approve a clinic access request."""
    result = await doctor_affiliations_collection.update_one(
        {"_id": ObjectId(request_id), "type": "CLINIC", "status": "PENDING"},
        {"$set": {"status": "APPROVED", "approved_at": datetime.utcnow()}},
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Request not found")
    return {"message": "Clinic access approved"}


@router.post("/clinic-requests/{request_id}/reject")
async def reject_clinic_request(
    request_id: str,
    current_user: dict = Depends(require_role(["SUPER_ADMIN"])),
):
    """Reject a clinic access request."""
    result = await doctor_affiliations_collection.update_one(
        {"_id": ObjectId(request_id), "type": "CLINIC", "status": "PENDING"},
        {"$set": {"status": "REJECTED"}},
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Request not found")
    return {"message": "Clinic access rejected"}


@router.post("/hospitals/{hospital_id}/create-admin")
async def create_hospital_admin(
    hospital_id: str,
    data: dict,
    current_user: dict = Depends(require_role(["SUPER_ADMIN"])),
):
    """Super Admin creates a Hospital Admin account for a specific hospital."""
    from app.utils.hashing import hash_password
    from app.services.health_id import generate_admin_id

    # Verify hospital exists
    hospital = await hospitals_collection.find_one({"_id": ObjectId(hospital_id)})
    if not hospital:
        raise HTTPException(status_code=404, detail="Hospital not found")

    name = data.get("name", "").strip()
    email = data.get("email", "").strip()
    phone = data.get("phone", "").strip()
    password = data.get("password", "").strip()

    if not all([name, email, phone, password]):
        raise HTTPException(status_code=400, detail="All fields are required: name, email, phone, password")

    if len(password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")

    # Check duplicates
    if await users_collection.find_one({"email": email}):
        raise HTTPException(status_code=400, detail="Email already registered")

    # Generate unique admin ID
    unique_id = generate_admin_id()
    while await users_collection.find_one({"unique_id": unique_id}):
        unique_id = generate_admin_id()

    admin_doc = {
        "name": name,
        "email": email,
        "phone": phone,
        "password_hash": hash_password(password),
        "role": "HOSPITAL_ADMIN",
        "unique_id": unique_id,
        "hospital_id": hospital_id,
        "specialization": None,
        "license_number": None,
        "state": None,
        "aadhaar_verified": False,
        "license_verified": False,
        "phone_verified": True,
        "created_at": datetime.utcnow(),
    }

    result = await users_collection.insert_one(admin_doc)

    return {
        "message": f"Hospital Admin '{name}' created for {hospital['name']}",
        "admin_id": str(result.inserted_id),
        "unique_id": unique_id,
        "email": email,
    }


@router.get("/analytics")
async def get_platform_analytics(current_user: dict = Depends(require_role(["SUPER_ADMIN"]))):
    """Get platform-wide analytics."""
    total_users = await users_collection.count_documents({})
    total_patients = await patients_collection.count_documents({})
    total_doctors = await users_collection.count_documents({"role": "DOCTOR"})
    total_hospitals = await hospitals_collection.count_documents({})
    approved_hospitals = await hospitals_collection.count_documents({"is_approved": True})
    total_records = await records_collection.count_documents({})
    total_access_events = await access_logs_collection.count_documents({})

    # Role breakdown
    role_counts = {}
    for role in ["PATIENT", "DOCTOR", "HOSPITAL_ADMIN", "SUPER_ADMIN"]:
        role_counts[role] = await users_collection.count_documents({"role": role})

    return {
        "total_users": total_users,
        "total_patients": total_patients,
        "total_doctors": total_doctors,
        "total_hospitals": total_hospitals,
        "approved_hospitals": approved_hospitals,
        "total_records": total_records,
        "total_access_events": total_access_events,
        "role_breakdown": role_counts,
    }


@router.get("/audit-logs")
async def get_audit_logs(current_user: dict = Depends(require_role(["SUPER_ADMIN"]))):
    """Get system-wide audit logs."""
    logs = await access_logs_collection.find({}).sort("timestamp", -1).to_list(500)

    return [
        {
            "id": str(log["_id"]),
            "patient_id": log["patient_id"],
            "accessor_id": log["accessor_id"],
            "accessor_role": log.get("accessor_role", ""),
            "action": log["action"],
            "resource_type": log.get("resource_type", ""),
            "details": log.get("details", ""),
            "timestamp": log["timestamp"],
        }
        for log in logs
    ]
