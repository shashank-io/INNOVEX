"""
Privacy layer — strips PII before sending medical data to AI.
This is the core innovation of the privacy-preserving AI system.
"""


def anonymize_patient_data(patient: dict, records: list) -> str:
    """
    Convert patient records into an anonymized text summary for AI.
    Strips: name, phone, email, health_id, address, emergency contact.
    Keeps: age, gender, blood group, allergies, medical records.
    """
    from datetime import date, datetime

    # Calculate age from DOB
    dob = patient.get("dob")
    age = "Unknown"
    if dob:
        if isinstance(dob, str):
            try:
                dob = date.fromisoformat(dob)
            except (ValueError, TypeError):
                dob = None
        if dob:
            today = date.today()
            age = today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))

    gender = patient.get("gender", "Unknown")
    blood_group = patient.get("blood_group", "Unknown")
    allergies = patient.get("allergies", [])

    # Build anonymized summary
    lines = [
        f"Patient Profile: {age} years old, {gender}, Blood Group: {blood_group}",
    ]

    if allergies:
        lines.append(f"Known Allergies: {', '.join(allergies)}")
    else:
        lines.append("Known Allergies: None documented")

    lines.append("")
    lines.append("Medical History (chronological):")

    if not records:
        lines.append("- No records available")
    else:
        for r in records:
            record_date = r.get("record_date", "Unknown date")
            record_type = r.get("type", "UNKNOWN")
            title = r.get("title", "")
            description = r.get("description", "")

            line = f"- [{record_date}] {record_type}: {title}"
            if description:
                line += f" — {description}"

            # Add medicines for prescriptions
            medicines = r.get("medicines", [])
            if medicines:
                med_strs = [f"{m['name']} ({m['dosage']}, {m['duration']})" for m in medicines]
                line += f" | Medicines: {', '.join(med_strs)}"

            # Add structured data if present
            data = r.get("data", {})
            if data:
                vitals = data.get("vitals")
                if vitals:
                    line += f" | Vitals: BP {vitals.get('bp', 'N/A')}, HR {vitals.get('heart_rate', 'N/A')}, Temp {vitals.get('temperature', 'N/A')}"

                result = data.get("result")
                if result:
                    line += f" | Result: {result}"

            lines.append(line)

    return "\n".join(lines)
