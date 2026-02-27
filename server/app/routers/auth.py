from fastapi import APIRouter, HTTPException, status
from datetime import datetime
from bson import ObjectId
import hashlib
import re

from app.database import users_collection, patients_collection
from app.models.user import (
    UserRegister, UserLogin, UserResponse, TokenResponse, MeResponse,
    UserRole,
)
from app.utils.hashing import hash_password, verify_password
from app.utils.jwt import create_access_token
from app.middleware.auth import get_current_user
from app.services.health_id import (
    generate_health_id,
    generate_doctor_id,
    generate_admin_id,
    generate_super_id,
)
from fastapi import Depends

router = APIRouter(prefix="/api/auth", tags=["Auth"])


def _id_generator_for_role(role: str):
    """Return the appropriate ID generator for a role."""
    generators = {
        "PATIENT": generate_health_id,
        "DOCTOR": generate_doctor_id,
        "HOSPITAL_ADMIN": generate_admin_id,
        "SUPER_ADMIN": generate_super_id,
    }
    return generators[role]


async def _generate_unique_id(role: str) -> str:
    """Generate a unique ID for a role, retrying on collision."""
    generator = _id_generator_for_role(role)
    unique_id = generator()
    while await users_collection.find_one({"unique_id": unique_id}):
        unique_id = generator()
    return unique_id


def _hash_aadhaar(aadhaar: str) -> str:
    return hashlib.sha256(aadhaar.encode()).hexdigest()


def _mask_aadhaar(aadhaar: str) -> str:
    return f"XXXX-XXXX-{aadhaar[-4:]}"


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(data: UserRegister):
    """Register a new PATIENT or DOCTOR. Super Admin and Hospital Admin cannot self-register."""
    role = data.role.value

    # --- DOCTOR validations ---
    if role == "DOCTOR":
        if not data.license_number or not data.state:
            raise HTTPException(status_code=400, detail="License number and state are required for doctors")

        from app.routers.verification import STATE_CODES
        expected_prefix = STATE_CODES.get(data.state)
        if expected_prefix and not data.license_number.upper().startswith(expected_prefix):
            raise HTTPException(
                status_code=400,
                detail=f"License number for {data.state} must start with '{expected_prefix}'"
            )
        data.license_number = data.license_number.upper()

        # Check duplicate license
        existing_license = await users_collection.find_one({"license_number": data.license_number})
        if existing_license:
            raise HTTPException(status_code=400, detail="A doctor with this license number already exists")

    # --- PATIENT validations ---
    if role == "PATIENT":
        if not data.aadhaar_number:
            raise HTTPException(status_code=400, detail="Aadhaar number is required for patients")
        if not re.match(r"^\d{12}$", data.aadhaar_number):
            raise HTTPException(status_code=400, detail="Aadhaar number must be exactly 12 digits")
        if not data.dob:
            raise HTTPException(status_code=400, detail="Date of birth is required for patients")

        # Check if Aadhaar already used
        aadhaar_hash = _hash_aadhaar(data.aadhaar_number)
        existing_patient = await patients_collection.find_one({"aadhaar_hash": aadhaar_hash})
        if existing_patient:
            if existing_patient.get("user_id"):
                raise HTTPException(status_code=400, detail="An account with this Aadhaar already exists. Please login instead.")
            else:
                raise HTTPException(
                    status_code=400,
                    detail="A patient profile with this Aadhaar already exists (registered by a doctor). Please claim your account instead."
                )

    # Check email uniqueness (if provided)
    if data.email:
        existing = await users_collection.find_one({"email": data.email})
        if existing:
            raise HTTPException(status_code=400, detail="Email already registered")

    # Check phone uniqueness within the same role (only if phone provided)
    if data.phone:
        existing_phone = await users_collection.find_one({"phone": data.phone, "role": role})
        if existing_phone:
            raise HTTPException(status_code=400, detail="Phone number already registered for this role")

    # Generate unique role-based ID
    unique_id = await _generate_unique_id(role)

    # Create user document
    user_doc = {
        "name": data.name,
        "email": data.email or "",
        "phone": data.phone or "",
        "password_hash": hash_password(data.password),
        "role": role,
        "unique_id": unique_id,
        "specialization": data.specialization,
        "license_number": data.license_number,
        "state": data.state,
        "hospital_id": data.hospital_id,
        "aadhaar_verified": role == "PATIENT",  # verified during registration flow
        "license_verified": role == "DOCTOR",
        "phone_verified": True,  # verified via OTP during registration
        "created_at": datetime.utcnow(),
    }

    result = await users_collection.insert_one(user_doc)
    user_id = str(result.inserted_id)

    # Auto-create patient profile for PATIENT role
    if role == "PATIENT":
        aadhaar_hash = _hash_aadhaar(data.aadhaar_number)
        patient_doc = {
            "user_id": user_id,
            "registered_by": user_id,
            "health_id": unique_id,
            "name": data.name,
            "aadhaar_hash": aadhaar_hash,
            "aadhaar_masked": _mask_aadhaar(data.aadhaar_number),
            "phone": data.phone or "",
            "email": data.email or "",
            "dob": data.dob or "",
            "gender": data.gender or "",
            "blood_group": data.blood_group or "Unknown",
            "allergies": [],
            "emergency_contact": "",
            "created_at": datetime.utcnow(),
        }
        await patients_collection.insert_one(patient_doc)

    # Create JWT token
    token = create_access_token(user_id, role)

    user_response = UserResponse(
        id=user_id,
        name=data.name,
        email=data.email or "",
        phone=data.phone or "",
        role=data.role,
        unique_id=unique_id,
        specialization=data.specialization,
        license_number=data.license_number,
        state=data.state,
        hospital_id=data.hospital_id,
        aadhaar_verified=user_doc["aadhaar_verified"],
        license_verified=user_doc["license_verified"],
        phone_verified=True,
        created_at=user_doc["created_at"],
    )

    return TokenResponse(access_token=token, user=user_response)


@router.post("/login", response_model=TokenResponse)
async def login(data: UserLogin):
    """Login with any identifier (email, unique_id, license_number, or aadhaar) + password."""
    identifier = data.identifier.strip()

    # Try to find user by multiple fields
    user = None

    # 1. Try email
    user = await users_collection.find_one({"email": identifier})

    # 2. Try unique_id
    if not user:
        user = await users_collection.find_one({"unique_id": identifier})

    # 3. Try license_number (doctors)
    if not user:
        user = await users_collection.find_one({"license_number": identifier})

    # 4. Try Aadhaar (patients) — hash it first and look up patient, then find user
    if not user and re.match(r"^\d{12}$", identifier):
        aadhaar_hash = _hash_aadhaar(identifier)
        patient = await patients_collection.find_one({"aadhaar_hash": aadhaar_hash})
        if patient and patient.get("user_id"):
            user = await users_collection.find_one({"_id": ObjectId(patient["user_id"])})

    if not user:
        raise HTTPException(status_code=401, detail="Invalid credentials")

    if not verify_password(data.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    user_id = str(user["_id"])
    token = create_access_token(user_id, user["role"])

    user_response = UserResponse(
        id=user_id,
        name=user["name"],
        email=user.get("email", ""),
        phone=user["phone"],
        role=user["role"],
        unique_id=user.get("unique_id"),
        specialization=user.get("specialization"),
        license_number=user.get("license_number"),
        state=user.get("state"),
        hospital_id=user.get("hospital_id"),
        aadhaar_verified=user.get("aadhaar_verified", False),
        license_verified=user.get("license_verified", False),
        phone_verified=user.get("phone_verified", False),
        created_at=user["created_at"],
    )

    return TokenResponse(access_token=token, user=user_response)


@router.get("/me")
async def get_me(current_user: dict = Depends(get_current_user)):
    """Get the current logged-in user's profile."""
    from app.database import doctor_affiliations_collection

    user_response = UserResponse(
        id=current_user["id"],
        name=current_user["name"],
        email=current_user.get("email", ""),
        phone=current_user["phone"],
        role=current_user["role"],
        unique_id=current_user.get("unique_id"),
        specialization=current_user.get("specialization"),
        license_number=current_user.get("license_number"),
        state=current_user.get("state"),
        hospital_id=current_user.get("hospital_id"),
        aadhaar_verified=current_user.get("aadhaar_verified", False),
        license_verified=current_user.get("license_verified", False),
        phone_verified=current_user.get("phone_verified", False),
        created_at=current_user["created_at"],
    )

    # If patient, include patient profile
    patient_profile = None
    if current_user["role"] == "PATIENT":
        patient = await patients_collection.find_one({"user_id": current_user["id"]})
        if patient:
            patient["id"] = str(patient["_id"])
            del patient["_id"]
            patient.pop("aadhaar_hash", None)
            patient_profile = patient

    # If doctor, include affiliations and access status
    affiliations = None
    has_access = None
    if current_user["role"] == "DOCTOR":
        affs = await doctor_affiliations_collection.find(
            {"doctor_id": current_user["id"]}
        ).to_list(50)
        affiliations = [
            {
                "id": str(a["_id"]),
                "type": a["type"],
                "status": a["status"],
                "hospital_id": a.get("hospital_id"),
                "hospital_name": a.get("hospital_name", "Independent Clinic"),
            }
            for a in affs
        ]
        has_access = any(a["status"] == "APPROVED" for a in affs)

    return {
        "user": user_response,
        "patient_profile": patient_profile,
        "affiliations": affiliations,
        "has_access": has_access,
    }
