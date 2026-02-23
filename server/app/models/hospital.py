from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime


class HospitalCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    registration_number: str = Field(..., min_length=1)
    address: dict = {"city": "", "state": ""}
    phone: str = ""


class HospitalResponse(BaseModel):
    id: str
    name: str
    registration_number: str
    address: dict
    phone: str
    is_approved: bool
    created_at: datetime
