from fastapi import APIRouter, HTTPException, Depends, status
from datetime import datetime
from bson import ObjectId

from app.database import (
    hospitals_collection, users_collection, patients_collection,
    records_collection, access_logs_collection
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
