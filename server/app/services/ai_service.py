"""
AI service — uses Mistral Small API for doctor-only medical analysis.
All patient data is anonymized before being sent to the AI.
"""
import httpx
from app.config import MISTRAL_API_KEY

MISTRAL_API_URL = "https://api.mistral.ai/v1/chat/completions"
MODEL = "mistral-small-latest"


async def chat_with_ai(anonymized_context: str, question: str) -> str:
    """
    Send anonymized patient data + doctor's question to Mistral AI.
    Returns the AI's analysis.
    """
    if not MISTRAL_API_KEY:
        return (
            "[AI Demo Mode] Mistral API key not configured. "
            "In production, this would analyze the patient's medical history and provide insights. "
            f"Context length: {len(anonymized_context)} chars. Question: {question}"
        )

    system_prompt = (
        "You are a medical AI assistant for doctors. You help doctors quickly understand "
        "patient medical profiles and identify important patterns, risks, and drug interactions. "
        "You ONLY receive anonymized patient data (no names, IDs, or contact info). "
        "Be concise, clinical, and highlight critical findings. "
        "Always note if you detect potential drug interactions or allergy conflicts. "
        "Disclaimer: This is an AI tool for reference only. Always verify with clinical judgment."
    )

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": f"Patient Profile:\n{anonymized_context}\n\nDoctor's Question: {question}"},
    ]

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                MISTRAL_API_URL,
                headers={
                    "Authorization": f"Bearer {MISTRAL_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": MODEL,
                    "messages": messages,
                    "temperature": 0.3,
                    "max_tokens": 1000,
                },
            )
            response.raise_for_status()
            data = response.json()
            return data["choices"][0]["message"]["content"]
    except httpx.HTTPError as e:
        return f"[AI Error] Failed to get response from Mistral: {str(e)}"


async def check_drug_interactions(medicines: list[str], allergies: list[str]) -> str:
    """Check drug interactions and allergy conflicts using AI."""
    if not MISTRAL_API_KEY:
        return (
            f"[AI Demo Mode] Would check interactions between: {', '.join(medicines)}. "
            f"Patient allergies: {', '.join(allergies) if allergies else 'None'}."
        )

    prompt = (
        f"Check for drug interactions and allergy conflicts.\n"
        f"Medicines: {', '.join(medicines)}\n"
        f"Patient Allergies: {', '.join(allergies) if allergies else 'None documented'}\n\n"
        f"List any dangerous interactions, allergy conflicts, or warnings. Be concise."
    )

    messages = [
        {"role": "system", "content": "You are a pharmacology AI assistant. Check drug interactions and allergy conflicts. Be concise and clinical. Flag critical interactions with ⚠️."},
        {"role": "user", "content": prompt},
    ]

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                MISTRAL_API_URL,
                headers={
                    "Authorization": f"Bearer {MISTRAL_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": MODEL,
                    "messages": messages,
                    "temperature": 0.2,
                    "max_tokens": 500,
                },
            )
            response.raise_for_status()
            data = response.json()
            return data["choices"][0]["message"]["content"]
    except httpx.HTTPError as e:
        return f"[AI Error] Failed to check interactions: {str(e)}"
