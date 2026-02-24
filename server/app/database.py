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


async def create_indexes():
    """Create database indexes on startup."""
    await users_collection.create_index("email", unique=True)
    await users_collection.create_index("phone", unique=True)
    await users_collection.create_index("unique_id", unique=True, sparse=True)
    await patients_collection.create_index("health_id", unique=True)
    await patients_collection.create_index("user_id")
    await records_collection.create_index("patient_id")
    await records_collection.create_index("doctor_id")
    await consent_collection.create_index("patient_id")
    await consent_collection.create_index("requester_id")
    await access_logs_collection.create_index("patient_id")
    await access_logs_collection.create_index("accessor_id")
    await hospitals_collection.create_index("registration_number", unique=True)
