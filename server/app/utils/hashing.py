import bcrypt


def _truncate_password(password: str) -> bytes:
    """Truncate password to 72 bytes (bcrypt limit) and return bytes."""
    return password.encode('utf-8')[:72]


def hash_password(password: str) -> str:
    """Hash a password using bcrypt."""
    return bcrypt.hashpw(_truncate_password(password), bcrypt.gensalt()).decode('utf-8')


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a password against its hash."""
    return bcrypt.checkpw(_truncate_password(plain_password), hashed_password.encode('utf-8'))
