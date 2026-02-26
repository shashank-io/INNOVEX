from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime
from enum import Enum


class ConsentStatus(str, Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    DENIED = "DENIED"
    REVOKED = "REVOKED"
    EXPIRED = "EXPIRED"


class ConsentRequestCreate(BaseModel):
    patient_id: str
    purpose: str = Field(..., min_length=1, max_length=500)
    duration: int


class ConsentApprove(BaseModel):
    otp: str
    duration: Optional[int] = None


class ConsentResponse(BaseModel):
    id: str
    patient_id: str
    patient_name: str = ""
    patient_health_id: str = ""
    requester_id: str
    requester_name: str = ""
    status: ConsentStatus
    purpose: str
    duration: int
    granted_at: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    created_at: datetime
