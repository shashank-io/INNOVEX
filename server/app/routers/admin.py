from fastapi import APIRouter, HTTPException, Depends, status
from datetime import datetime
from bson import ObjectId
import re

from app.database import users_collection, access_logs_collection, hospitals_collection, patients_collection, doctor_affiliations_collection
from app.middleware.rbac import require_role

router = APIRouter(prefix="/api/admin", tags=["Hospital Admin"])


@router.get("/doctors")
async def list_doctors(current_user: dict = Depends(require_role(["HOSPITAL_ADMIN"]))):
    """List all doctors affiliated with this hospital."""
    hospital_id = current_user.get("hospital_id")
    if not hospital_id:
        return []

    # Get all approved affiliations for this hospital
    affiliations = await doctor_affiliations_collection.find({
        "hospital_id": hospital_id,
        "status": "APPROVED",
    }).to_list(100)

    doctor_ids = [a["doctor_id"] for a in affiliations]
    if not doctor_ids:
        return []

    doctors = []
    for doc_id in doctor_ids:
        d = await users_collection.find_one({"_id": ObjectId(doc_id), "role": "DOCTOR"})
        if d:
            doctors.append({
                "id": str(d["_id"]),
                "name": d["name"],
                "email": d.get("email", ""),
                "phone": d.get("phone", ""),
                "specialization": d.get("specialization", ""),
                "license_number": d.get("license_number", ""),
                "unique_id": d.get("unique_id", ""),
                "created_at": d["created_at"],
            })

    return doctors


@router.get("/doctors/search")
async def search_doctors(
    q: str,
    current_user: dict = Depends(require_role(["HOSPITAL_ADMIN"])),
):
    """Search for a doctor by license number, unique ID, or name to add them."""
    hospital_id = current_user.get("hospital_id")

    # Search by exact license number, unique ID, or fuzzy name
    regex = re.compile(q, re.IGNORECASE)
    doctors = await users_collection.find({
        "role": "DOCTOR",
        "$or": [
            {"license_number": q},
            {"unique_id": q.upper()},
            {"name": regex},
        ]
    }).limit(10).to_list(10)

    results = []
    for d in doctors:
        doc_id = str(d["_id"])
        # Check if already affiliated with this hospital
        existing = await doctor_affiliations_collection.find_one({
            "doctor_id": doc_id,
            "hospital_id": hospital_id,
            "status": "APPROVED",
        })

        results.append({
            "id": doc_id,
            "name": d["name"],
            "license_number": d.get("license_number", ""),
            "unique_id": d.get("unique_id", ""),
            "phone": d.get("phone", ""),
            "already_affiliated": existing is not None,
        })

    return results


@router.post("/doctors/add")
async def add_doctor(
    data: dict,
    current_user: dict = Depends(require_role(["HOSPITAL_ADMIN"])),
):
    """Add a doctor to the hospital by creating an approved affiliation."""
    doctor_id = data.get("doctor_id")
    if not doctor_id:
        raise HTTPException(status_code=400, detail="doctor_id is required")

    doctor = await users_collection.find_one({"_id": ObjectId(doctor_id), "role": "DOCTOR"})
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor not found")

    hospital_id = current_user.get("hospital_id")
    hospital = await hospitals_collection.find_one({"_id": ObjectId(hospital_id)})
    hospital_name = hospital["name"] if hospital else "Unknown Hospital"

    # Check if already affiliated
    existing = await doctor_affiliations_collection.find_one({
        "doctor_id": doctor_id,
        "hospital_id": hospital_id,
        "status": "APPROVED",
    })
    if existing:
        raise HTTPException(status_code=400, detail="Doctor is already affiliated with this hospital")

    affiliation = {
        "doctor_id": doctor_id,
        "doctor_name": doctor["name"],
        "doctor_license": doctor.get("license_number", ""),
        "hospital_id": hospital_id,
        "hospital_name": hospital_name,
        "type": "HOSPITAL",
        "status": "APPROVED",
        "created_at": datetime.utcnow(),
    }
    await doctor_affiliations_collection.insert_one(affiliation)

    return {"message": f"Dr. {doctor['name']} added to {hospital_name}"}


@router.delete("/doctors/{doctor_id}")
async def remove_doctor(
    doctor_id: str,
    current_user: dict = Depends(require_role(["HOSPITAL_ADMIN"])),
):
    """Remove a doctor's affiliation from this hospital."""
    hospital_id = current_user.get("hospital_id")
    result = await doctor_affiliations_collection.delete_one({
        "doctor_id": doctor_id,
        "hospital_id": hospital_id,
    })
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Affiliation not found")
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

    # Count doctors affiliated with this hospital
    total_doctors = await doctor_affiliations_collection.count_documents({
        "hospital_id": hospital_id,
        "status": "APPROVED",
    })
    total_patients = await patients_collection.count_documents({})
    total_logs = await access_logs_collection.count_documents({})

    return {
        "total_doctors": total_doctors,
        "total_patients": total_patients,
        "total_access_events": total_logs,
    }
