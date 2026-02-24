from pydantic import BaseModel, EmailStr, Field
from typing import Optional
from datetime import datetime
from enum import Enum


class UserRole(str, Enum):
    PATIENT = "PATIENT"
    DOCTOR = "DOCTOR"
    HOSPITAL_ADMIN = "HOSPITAL_ADMIN"
    SUPER_ADMIN = "SUPER_ADMIN"


# --- Request Models ---

class UserRegister(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    phone: str = Field(..., min_length=10, max_length=15)
    password: str = Field(..., min_length=6)
    role: UserRole
    # Doctor-specific fields
    specialization: Optional[str] = None
    license_number: Optional[str] = None
    hospital_id: Optional[str] = None


class UserLogin(BaseModel):
    email: EmailStr
    password: str


# --- Response Models ---

class UserResponse(BaseModel):
    id: str
    name: str
    email: str
    phone: str
    role: UserRole
    unique_id: Optional[str] = None
    specialization: Optional[str] = None
    license_number: Optional[str] = None
    hospital_id: Optional[str] = None
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class MeResponse(BaseModel):
    user: UserResponse
    patient_profile: Optional[dict] = None  # Included if role is PATIENT
