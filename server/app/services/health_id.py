import secrets
import string


def _generate_id(prefix: str) -> str:
    """Generate a unique ID like PREFIX-8A3F-X9K2."""
    chars = string.ascii_uppercase + string.digits
    part1 = "".join(secrets.choice(chars) for _ in range(4))
    part2 = "".join(secrets.choice(chars) for _ in range(4))
    return f"{prefix}-{part1}-{part2}"


def generate_health_id() -> str:
    """Generate a unique Health ID like MED-8A3F-X9K2."""
    return _generate_id("MED")


def generate_doctor_id() -> str:
    """Generate a unique Doctor ID like DOC-8A3F-X9K2."""
    return _generate_id("DOC")


def generate_admin_id() -> str:
    """Generate a unique Admin ID like ADM-8A3F-X9K2."""
    return _generate_id("ADM")


def generate_super_id() -> str:
    """Generate a unique Super Admin ID like SUP-8A3F-X9K2."""
    return _generate_id("SUP")
