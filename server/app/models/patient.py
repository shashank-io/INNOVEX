from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import date, datetime


class Address(BaseModel):
    city: str = ""
    state: str = ""


class PatientCreate(BaseModel):
    """Doctor creates a patient profile."""
    name: str = Field(..., min_length=2, max_length=100)
    aadhaar_number: str = Field(..., min_length=12, max_length=12)
    password: str = Field(..., min_length=6)  # Doctor sets password for patient
    phone: Optional[str] = None
    email: Optional[str] = None
    dob: Optional[date] = None
    gender: str = Field(default="Unknown")
    blood_group: str = Field(default="Unknown")
    allergies: List[str] = []
    emergency_contact: str = ""


class PatientUpdate(BaseModel):
    allergies: Optional[List[str]] = None
    emergency_contact: Optional[str] = None
    address: Optional[Address] = None


class PatientResponse(BaseModel):
    id: str
    user_id: Optional[str] = None
    registered_by: str
    health_id: str
    name: str
    aadhaar_masked: str = ""
    phone: Optional[str] = None
    email: Optional[str] = None
    dob: Optional[date] = None
    gender: str
    blood_group: str
    allergies: List[str]
    emergency_contact: str
    created_at: datetime
