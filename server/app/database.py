from motor.motor_asyncio import AsyncIOMotorClient
from app.config import MONGO_URI

client = AsyncIOMotorClient(MONGO_URI)
db = client.medledger

# Collections
users_collection = db.users
patients_collection = db.patients
records_collection = db.medical_records
consent_collection = db.consent_requests
access_logs_collection = db.access_logs
hospitals_collection = db.hospitals
doctor_affiliations_collection = db.doctor_affiliations


async def create_indexes():
    """Create database indexes on startup."""
    # Drop old strict unique indexes that conflict with new multi-role design
    try:
        await users_collection.drop_index("email_1")
    except Exception:
        pass
    try:
        await users_collection.drop_index("phone_1")
    except Exception:
        pass

    # Email: partial unique index (only enforce uniqueness for non-empty emails)
    await users_collection.create_index(
        "email", unique=True,
        partialFilterExpression={"email": {"$gt": ""}}
    )
    # Phone: non-unique index (same person can be doctor + patient with same phone)
    await users_collection.create_index("phone")
    await users_collection.create_index("unique_id", unique=True, sparse=True)
    await patients_collection.create_index("health_id", unique=True)
    await patients_collection.create_index("user_id")
    await patients_collection.create_index("aadhaar_hash", unique=True, sparse=True)
    await records_collection.create_index("patient_id")
    await records_collection.create_index("doctor_id")
    await consent_collection.create_index("patient_id")
    await consent_collection.create_index("requester_id")
    await access_logs_collection.create_index("patient_id")
    await access_logs_collection.create_index("accessor_id")
    await hospitals_collection.create_index("registration_number", unique=True)
