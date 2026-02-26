from pydantic import BaseModel, EmailStr, Field
from typing import Optional, List
from datetime import datetime
from enum import Enum


class UserRole(str, Enum):
    PATIENT = "PATIENT"
    DOCTOR = "DOCTOR"
    HOSPITAL_ADMIN = "HOSPITAL_ADMIN"
    SUPER_ADMIN = "SUPER_ADMIN"


class RegisterableRole(str, Enum):
    """Roles that can self-register."""
    PATIENT = "PATIENT"
    DOCTOR = "DOCTOR"


# --- Request Models ---

class UserRegister(BaseModel):
    """Self-registration for PATIENT or DOCTOR only."""
    role: RegisterableRole

    # Common fields
    name: str = Field(..., min_length=2, max_length=100)
    phone: str = Field(..., min_length=10, max_length=15)
    password: str = Field(..., min_length=6)

    # Optional for patients (elderly/children may not have)
    email: Optional[EmailStr] = None

    # Doctor-specific
    license_number: Optional[str] = None
    state: Optional[str] = None
    specialization: Optional[str] = None
    hospital_id: Optional[str] = None

    # Patient-specific
    aadhaar_number: Optional[str] = None  # exactly 12 digits, validated in route
    dob: Optional[str] = None
    gender: Optional[str] = None
    blood_group: Optional[str] = "Unknown"


class UserLogin(BaseModel):
    """Login with any identifier + password."""
    identifier: str = Field(..., min_length=1)  # email, unique_id, license_number, or aadhaar
    password: str


class ClaimAccountRequest(BaseModel):
    """Patient claims a doctor-created account by verifying Aadhaar."""
    aadhaar_number: str = Field(..., min_length=12, max_length=12)
    password: str = Field(..., min_length=6)
    email: Optional[EmailStr] = None
    phone: Optional[str] = None


class CreateAdminRequest(BaseModel):
    """Super Admin creates a Hospital Admin account."""
    name: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    phone: str = Field(..., min_length=10, max_length=15)
    password: str = Field(..., min_length=6)


# --- Response Models ---

class UserResponse(BaseModel):
    id: str
    name: str
    email: Optional[str] = None
    phone: str
    role: UserRole
    unique_id: Optional[str] = None
    specialization: Optional[str] = None
    license_number: Optional[str] = None
    state: Optional[str] = None
    hospital_id: Optional[str] = None
    aadhaar_verified: bool = False
    license_verified: bool = False
    phone_verified: bool = False
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class MeResponse(BaseModel):
    user: UserResponse
    patient_profile: Optional[dict] = None  # Included if role is PATIENT
