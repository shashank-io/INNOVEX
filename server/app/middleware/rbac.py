from fastapi import Depends, HTTPException, status
from app.middleware.auth import get_current_user
from typing import List


def require_role(allowed_roles: List[str]):
    """Dependency that checks if the current user has one of the allowed roles."""

    async def role_checker(current_user: dict = Depends(get_current_user)):
        if current_user.get("role") not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Required roles: {', '.join(allowed_roles)}",
            )
        return current_user

    return role_checker
