from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import date, datetime


class Address(BaseModel):
    city: str = ""
    state: str = ""


class PatientCreate(BaseModel):
    """Doctor creates a patient profile."""
    name: str = Field(..., min_length=2, max_length=100)
    phone: str = Field(..., min_length=10, max_length=15)
    dob: date
    gender: str = Field(..., pattern="^(Male|Female|Other)$")
    blood_group: str = Field(default="Unknown")
    allergies: List[str] = []
    emergency_contact: str = ""
    address: Address = Address()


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
    phone: str
    dob: date
    gender: str
    blood_group: str
    allergies: List[str]
    emergency_contact: str
    address: Address
    created_at: datetime
