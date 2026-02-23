from fastapi import APIRouter, HTTPException, Depends, status
from datetime import datetime
from bson import ObjectId

from app.database import users_collection, access_logs_collection, hospitals_collection, patients_collection
from app.middleware.rbac import require_role

router = APIRouter(prefix="/api/admin", tags=["Hospital Admin"])


@router.get("/doctors")
async def list_doctors(current_user: dict = Depends(require_role(["HOSPITAL_ADMIN"]))):
    """List all doctors in the admin's hospital."""
    hospital_id = current_user.get("hospital_id")

    query = {"role": "DOCTOR"}
    if hospital_id:
        query["hospital_id"] = hospital_id

    doctors = await users_collection.find(query).to_list(100)

    return [
        {
            "id": str(d["_id"]),
            "name": d["name"],
            "email": d["email"],
            "specialization": d.get("specialization", ""),
            "license_number": d.get("license_number", ""),
            "created_at": d["created_at"],
        }
        for d in doctors
    ]


@router.post("/doctors/add")
async def add_doctor(
    doctor_id: str,
    current_user: dict = Depends(require_role(["HOSPITAL_ADMIN"])),
):
    """Add a doctor to the hospital."""
    doctor = await users_collection.find_one({"_id": ObjectId(doctor_id), "role": "DOCTOR"})
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor not found")

    hospital_id = current_user.get("hospital_id")
    await users_collection.update_one(
        {"_id": ObjectId(doctor_id)},
        {"$set": {"hospital_id": hospital_id}},
    )

    return {"message": f"Doctor {doctor['name']} added to hospital"}


@router.delete("/doctors/{doctor_id}")
async def remove_doctor(
    doctor_id: str,
    current_user: dict = Depends(require_role(["HOSPITAL_ADMIN"])),
):
    """Remove a doctor from the hospital."""
    await users_collection.update_one(
        {"_id": ObjectId(doctor_id)},
        {"$set": {"hospital_id": None}},
    )
    return {"message": "Doctor removed from hospital"}


@router.get("/logs")
async def get_access_logs(current_user: dict = Depends(require_role(["HOSPITAL_ADMIN"]))):
    """View access logs for the hospital."""
    logs = await access_logs_collection.find({}).sort("timestamp", -1).to_list(200)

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


@router.get("/analytics")
async def get_hospital_analytics(current_user: dict = Depends(require_role(["HOSPITAL_ADMIN"]))):
    """Get hospital-level analytics."""
    hospital_id = current_user.get("hospital_id")

    query = {"role": "DOCTOR"}
    if hospital_id:
        query["hospital_id"] = hospital_id

    total_doctors = await users_collection.count_documents(query)
    total_patients = await patients_collection.count_documents({})
    total_logs = await access_logs_collection.count_documents({})

    return {
        "total_doctors": total_doctors,
        "total_patients": total_patients,
        "total_access_events": total_logs,
    }
