"""
AI service — uses Groq API for doctor-only medical analysis.
All patient data is anonymized before being sent to the AI.
"""
import httpx
from app.config import GROQ_API_KEY, GROQ_MODEL, MISTRAL_API_KEY

GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"
# Use GROQ key first, fall back to MISTRAL key if provided
ACTIVE_API_KEY = GROQ_API_KEY or MISTRAL_API_KEY
MODEL = GROQ_MODEL or "qwen/qwen3.8-27b"


async def chat_with_ai(anonymized_context: str, question: str) -> str:
    """
    Send anonymized patient data + doctor's question to Groq AI.
    Returns the AI's analysis.
    """
    if not ACTIVE_API_KEY:
        return (
            "[AI Demo Mode] AI API key not configured. "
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
                GROQ_API_URL,
                headers={
                    "Authorization": f"Bearer {ACTIVE_API_KEY}",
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
            choice = data["choices"][0]["message"]
            return choice.get("content") or choice.get("reasoning") or "No response generated."
    except httpx.HTTPStatusError as e:
        error_detail = ""
        try:
            error_detail = e.response.text
        except Exception:
            pass
        return f"[AI Error] Groq API returned status {e.response.status_code}: {error_detail or str(e)}"
    except httpx.HTTPError as e:
        return f"[AI Error] Failed to get response from Groq AI: {str(e)}"


async def check_drug_interactions(medicines: list[str], allergies: list[str]) -> str:
    """Check drug interactions and allergy conflicts using AI."""
    if not ACTIVE_API_KEY:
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
                GROQ_API_URL,
                headers={
                    "Authorization": f"Bearer {ACTIVE_API_KEY}",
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
            choice = data["choices"][0]["message"]
            return choice.get("content") or choice.get("reasoning") or "No response generated."
    except httpx.HTTPStatusError as e:
        error_detail = ""
        try:
            error_detail = e.response.text
        except Exception:
            pass
        return f"[AI Error] Groq API returned status {e.response.status_code}: {error_detail or str(e)}"
    except httpx.HTTPError as e:
        return f"[AI Error] Failed to check interactions: {str(e)}"

