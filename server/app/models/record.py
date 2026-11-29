from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import date, datetime
from enum import Enum


class RecordType(str, Enum):
    DIAGNOSIS = "DIAGNOSIS"
    PRESCRIPTION = "PRESCRIPTION"
    LAB_REPORT = "LAB_REPORT"
    SURGERY = "SURGERY"
    VACCINATION = "VACCINATION"
    VITALS = "VITALS"


class Medicine(BaseModel):
    name: str
    dosage: str
    duration: str
    notes: str = ""


class RecordCreate(BaseModel):
    patient_id: str
    type: RecordType
    title: str = Field(..., min_length=1, max_length=200)
    description: str = ""
    data: Dict[str, Any] = {}
    medicines: List[Medicine] = []  # For prescriptions
    record_date: date


class RecordResponse(BaseModel):
    id: str
    patient_id: str
    doctor_id: str
    doctor_name: str = ""
    type: RecordType
    title: str
    description: str
    data: Dict[str, Any]
    medicines: List[Medicine]
    attachment_url: Optional[str] = None
    document_hash: Optional[str] = None
    blockchain_tx_hash: Optional[str] = None
    blockchain_network: Optional[str] = None
    block_number: Optional[int] = None
    is_verified_on_chain: bool = False
    record_date: date
    created_at: datetime
