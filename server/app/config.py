import os
from dotenv import load_dotenv

load_dotenv()

MONGO_URI = os.getenv("MONGO_URI", "mongodb://localhost:27017/medledger")
JWT_SECRET = os.getenv("JWT_SECRET", "hackathon-secret-2026")
JWT_ALGORITHM = "HS256"
JWT_EXPIRY_HOURS = int(os.getenv("JWT_EXPIRY_HOURS", "24"))
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_MODEL = os.getenv("GROQ_MODEL", "qwen/qwen3.8-27b")
MISTRAL_API_KEY = os.getenv("MISTRAL_API_KEY", "")
UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "uploads")

# --- Blockchain (Polygon Amoy / Fallback Cryptographic Ledger) ---
POLYGON_RPC_URL = os.getenv("POLYGON_RPC_URL", "https://rpc-amoy.polygon.technology/")
POLYGON_CHAIN_ID = int(os.getenv("POLYGON_CHAIN_ID", "80002"))
BLOCKCHAIN_CONTRACT_ADDRESS = os.getenv("BLOCKCHAIN_CONTRACT_ADDRESS", "")
BLOCKCHAIN_PRIVATE_KEY = os.getenv("BLOCKCHAIN_PRIVATE_KEY", "")
POLYGON_EXPLORER_URL = os.getenv("POLYGON_EXPLORER_URL", "https://amoy.polygonscan.com")

os.makedirs(UPLOAD_DIR, exist_ok=True)
