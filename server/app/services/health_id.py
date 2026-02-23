import secrets
import string


def generate_health_id() -> str:
    """Generate a unique Health ID like MED-8A3F-X9K2."""
    chars = string.ascii_uppercase + string.digits
    part1 = "".join(secrets.choice(chars) for _ in range(4))
    part2 = "".join(secrets.choice(chars) for _ in range(4))
    return f"MED-{part1}-{part2}"
