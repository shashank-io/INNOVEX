"""
Doctor-specific routes: affiliations, clinic requests, hospital search.
"""

from fastapi import APIRouter, HTTPException, Depends
from datetime import datetime
from bson import ObjectId

from app.database import doctor_affiliations_collection, hospitals_collection
from app.middleware.rbac import require_role

router = APIRouter(prefix="/api/doctor", tags=["Doctor"])


@router.get("/affiliations")
async def get_my_affiliations(current_user: dict = Depends(require_role(["DOCTOR"]))):
    """Get all my hospital/clinic affiliations."""
    affiliations = await doctor_affiliations_collection.find(
        {"doctor_id": current_user["id"]}
    ).to_list(50)

    result = []
    for a in affiliations:
        result.append({
            "id": str(a["_id"]),
            "type": a["type"],  # HOSPITAL or CLINIC
            "status": a["status"],  # PENDING, APPROVED, REJECTED
            "hospital_id": a.get("hospital_id"),
            "hospital_name": a.get("hospital_name", "Independent Clinic"),
            "created_at": a["created_at"],
        })

    return result


@router.get("/has-access")
async def check_access(current_user: dict = Depends(require_role(["DOCTOR"]))):
    """Check if doctor has at least one approved affiliation."""
    approved = await doctor_affiliations_collection.find_one({
        "doctor_id": current_user["id"],
        "status": "APPROVED",
    })
    return {"has_access": approved is not None}


@router.post("/request-clinic")
async def request_clinic_access(current_user: dict = Depends(require_role(["DOCTOR"]))):
    """Doctor requests independent clinic access (needs Super Admin approval)."""
    # Check if already requested or approved
    existing = await doctor_affiliations_collection.find_one({
        "doctor_id": current_user["id"],
        "type": "CLINIC",
        "status": {"$in": ["PENDING", "APPROVED"]},
    })
    if existing:
        if existing["status"] == "APPROVED":
            raise HTTPException(status_code=400, detail="You already have clinic access")
        raise HTTPException(status_code=400, detail="You already have a pending clinic request")

    doc = {
        "doctor_id": current_user["id"],
        "doctor_name": current_user["name"],
        "doctor_license": current_user.get("license_number", ""),
        "hospital_id": None,
        "hospital_name": "Independent Clinic",
        "type": "CLINIC",
        "status": "PENDING",
        "created_at": datetime.utcnow(),
    }
    await doctor_affiliations_collection.insert_one(doc)
    return {"message": "Clinic access request submitted. Awaiting Super Admin approval."}


@router.get("/search-hospitals")
async def search_hospitals(
    q: str = "",
    current_user: dict = Depends(require_role(["DOCTOR"])),
):
    """Search approved hospitals to see available ones."""
    import re
    query = {"is_approved": True}
    if q:
        query["name"] = re.compile(q, re.IGNORECASE)

    hospitals = await hospitals_collection.find(query).limit(20).to_list(20)
    return [
        {
            "id": str(h["_id"]),
            "name": h["name"],
            "registration_number": h["registration_number"],
            "city": h.get("address", {}).get("city", ""),
            "state": h.get("address", {}).get("state", ""),
        }
        for h in hospitals
    ]
