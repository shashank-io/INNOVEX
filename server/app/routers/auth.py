from fastapi import APIRouter, HTTPException, status
from datetime import datetime
from bson import ObjectId

from app.database import users_collection, patients_collection
from app.models.user import UserRegister, UserLogin, UserResponse, TokenResponse, MeResponse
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


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(data: UserRegister):
    """Register a new user with a role."""
    # Check if email already exists
    existing = await users_collection.find_one({"email": data.email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    # Check if phone already exists
    existing_phone = await users_collection.find_one({"phone": data.phone})
    if existing_phone:
        raise HTTPException(status_code=400, detail="Phone number already registered")

    # Generate unique role-based ID
    unique_id = await _generate_unique_id(data.role.value)

    # Create user document
    user_doc = {
        "name": data.name,
        "email": data.email,
        "phone": data.phone,
        "password_hash": hash_password(data.password),
        "role": data.role.value,
        "unique_id": unique_id,
        "specialization": data.specialization,
        "license_number": data.license_number,
        "hospital_id": data.hospital_id,
        "created_at": datetime.utcnow(),
    }

    result = await users_collection.insert_one(user_doc)
    user_id = str(result.inserted_id)

    # Auto-create patient profile for PATIENT role
    if data.role.value == "PATIENT":
        patient_doc = {
            "user_id": user_id,
            "registered_by": user_id,
            "health_id": unique_id,
            "name": data.name,
            "phone": data.phone,
            "dob": "",
            "gender": "",
            "blood_group": "Unknown",
            "allergies": [],
            "emergency_contact": "",
            "address": {"city": "", "state": ""},
            "created_at": datetime.utcnow(),
        }
        await patients_collection.insert_one(patient_doc)

    # Create JWT token
    token = create_access_token(user_id, data.role.value)

    user_response = UserResponse(
        id=user_id,
        name=data.name,
        email=data.email,
        phone=data.phone,
        role=data.role,
        unique_id=unique_id,
        specialization=data.specialization,
        license_number=data.license_number,
        hospital_id=data.hospital_id,
        created_at=user_doc["created_at"],
    )

    return TokenResponse(access_token=token, user=user_response)


@router.post("/login", response_model=TokenResponse)
async def login(data: UserLogin):
    """Login with email and password."""
    user = await users_collection.find_one({"email": data.email})
    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password")

    if not verify_password(data.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    user_id = str(user["_id"])
    token = create_access_token(user_id, user["role"])

    user_response = UserResponse(
        id=user_id,
        name=user["name"],
        email=user["email"],
        phone=user["phone"],
        role=user["role"],
        unique_id=user.get("unique_id"),
        specialization=user.get("specialization"),
        license_number=user.get("license_number"),
        hospital_id=user.get("hospital_id"),
        created_at=user["created_at"],
    )

    return TokenResponse(access_token=token, user=user_response)


@router.get("/me", response_model=MeResponse)
async def get_me(current_user: dict = Depends(get_current_user)):
    """Get the current logged-in user's profile."""
    user_response = UserResponse(
        id=current_user["id"],
        name=current_user["name"],
        email=current_user["email"],
        phone=current_user["phone"],
        role=current_user["role"],
        unique_id=current_user.get("unique_id"),
        specialization=current_user.get("specialization"),
        license_number=current_user.get("license_number"),
        hospital_id=current_user.get("hospital_id"),
        created_at=current_user["created_at"],
    )

    # If patient, include patient profile
    patient_profile = None
    if current_user["role"] == "PATIENT":
        patient = await patients_collection.find_one({"user_id": current_user["id"]})
        if patient:
            patient["id"] = str(patient["_id"])
            del patient["_id"]
            patient_profile = patient

    return MeResponse(user=user_response, patient_profile=patient_profile)

