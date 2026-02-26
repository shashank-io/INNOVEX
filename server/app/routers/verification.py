"""
Verification endpoints for License, Aadhaar, and OTP.
All verifications are SIMULATED for the hackathon prototype.
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
import hashlib
import re

router = APIRouter(prefix="/api/verify", tags=["Verification"])

# In-memory OTP store (simulated)
_otp_store: dict[str, str] = {}

SIMULATED_OTP = "123456"


# --- Request Models ---

class LicenseVerifyRequest(BaseModel):
    license_number: str = Field(..., min_length=1)
    state: str = Field(..., min_length=1)


class AadhaarVerifyRequest(BaseModel):
    aadhaar_number: str = Field(..., min_length=12, max_length=12)


class SendOtpRequest(BaseModel):
    identifier: str = Field(..., min_length=1)  # phone or aadhaar


class CheckOtpRequest(BaseModel):
    identifier: str = Field(..., min_length=1)
    otp: str = Field(..., min_length=6, max_length=6)


# --- Helpers ---

def mask_aadhaar(aadhaar: str) -> str:
    """Mask aadhaar as XXXX-XXXX-1234."""
    return f"XXXX-XXXX-{aadhaar[-4:]}"


def hash_aadhaar(aadhaar: str) -> str:
    """SHA-256 hash of aadhaar number."""
    return hashlib.sha256(aadhaar.encode()).hexdigest()


def mask_phone(phone: str) -> str:
    """Mask phone as XXXXXX1234."""
    if len(phone) >= 4:
        return "X" * (len(phone) - 4) + phone[-4:]
    return phone


# --- Endpoints ---

STATE_CODES = {
    'Andhra Pradesh': 'AP', 'Arunachal Pradesh': 'AR', 'Assam': 'AS', 'Bihar': 'BR',
    'Chhattisgarh': 'CG', 'Goa': 'GA', 'Gujarat': 'GJ', 'Haryana': 'HR',
    'Himachal Pradesh': 'HP', 'Jharkhand': 'JH', 'Karnataka': 'KA', 'Kerala': 'KL',
    'Madhya Pradesh': 'MP', 'Maharashtra': 'MH', 'Manipur': 'MN', 'Meghalaya': 'ML',
    'Mizoram': 'MZ', 'Nagaland': 'NL', 'Odisha': 'OD', 'Punjab': 'PB',
    'Rajasthan': 'RJ', 'Sikkim': 'SK', 'Tamil Nadu': 'TN', 'Telangana': 'TS',
    'Tripura': 'TR', 'Uttar Pradesh': 'UP', 'Uttarakhand': 'UK', 'West Bengal': 'WB',
    'Delhi': 'DL', 'Chandigarh': 'CH'
}

@router.post("/license")
async def verify_license(data: LicenseVerifyRequest):
    """
    Simulate license verification.
    In production, this would call the state medical council API.
    For the prototype, validates license_number prefix matches state.
    """
    # Basic format check
    if len(data.license_number) < 3:
        raise HTTPException(status_code=400, detail="Invalid license number format")

    expected_prefix = STATE_CODES.get(data.state)
    if not expected_prefix:
        raise HTTPException(status_code=400, detail="Invalid state selected")
        
    if not data.license_number.upper().startswith(expected_prefix):
        raise HTTPException(
            status_code=400, 
            detail=f"License number for {data.state} must start with '{expected_prefix}'"
        )

    # Simulated successful verification
    return {
        "valid": True,
        "license_number": data.license_number.upper(),
        "state": data.state,
        "message": "License verified successfully",
    }


@router.post("/aadhaar")
async def verify_aadhaar(data: AadhaarVerifyRequest):
    """
    Simulate Aadhaar (UIDAI) verification.
    Aadhaar must be exactly 12 digits.
    """
    # Validate: exactly 12 digits
    if not re.match(r"^\d{12}$", data.aadhaar_number):
        raise HTTPException(
            status_code=400,
            detail="Aadhaar number must be exactly 12 digits"
        )

    masked = mask_aadhaar(data.aadhaar_number)
    # Simulated: generate a fake linked phone
    simulated_phone = f"XXXXXX{data.aadhaar_number[-4:]}"

    return {
        "valid": True,
        "masked_aadhaar": masked,
        "masked_phone": simulated_phone,
        "message": "Aadhaar verified successfully. OTP will be sent to linked mobile.",
    }


@router.post("/send-otp")
async def send_otp(data: SendOtpRequest):
    """
    Simulate sending OTP.
    In production, this would send SMS/email via a provider.
    For the prototype, OTP is always 123456.
    """
    # Store the simulated OTP
    _otp_store[data.identifier] = SIMULATED_OTP

    return {
        "sent": True,
        "message": f"OTP sent successfully. (Demo: use {SIMULATED_OTP})",
    }


@router.post("/check-otp")
async def check_otp(data: CheckOtpRequest):
    """
    Verify OTP.
    For prototype, accepts 123456 for any identifier.
    """
    if data.otp != SIMULATED_OTP:
        raise HTTPException(status_code=400, detail="Invalid OTP")

    # Clean up
    _otp_store.pop(data.identifier, None)

    return {
        "verified": True,
        "message": "OTP verified successfully",
    }
