from datetime import datetime
from app.database import access_logs_collection


async def log_access(
    patient_id: str,
    accessor_id: str,
    accessor_role: str,
    action: str,
    resource_type: str = "",
    details: str = "",
):
    """Write an immutable access log entry."""
    await access_logs_collection.insert_one(
        {
            "patient_id": patient_id,
            "accessor_id": accessor_id,
            "accessor_role": accessor_role,
            "action": action,
            "resource_type": resource_type,
            "details": details,
            "timestamp": datetime.utcnow(),
        }
    )
