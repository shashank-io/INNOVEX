from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from contextlib import asynccontextmanager

from app.database import create_indexes
from app.config import UPLOAD_DIR
from app.routers import auth, patients, records, consent, ai, admin, super_admin, verification, doctor, ml


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup and shutdown events."""
    await create_indexes()
    print("✅ Database indexes created")
    print("🚀 MedLedger API is running!")
    yield
    print("👋 MedLedger API shutting down")


app = FastAPI(
    title="MedLedger API",
    description="Secure Digital Health Record Platform — Hackathon Prototype",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS — allow React dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve uploaded files
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

# Register routers
app.include_router(auth.router)
app.include_router(patients.router)
app.include_router(records.router)
app.include_router(consent.router)
app.include_router(ai.router)
app.include_router(admin.router)
app.include_router(super_admin.router)
app.include_router(verification.router)
app.include_router(doctor.router)
app.include_router(ml.router)


from fastapi import WebSocket, WebSocketDisconnect
from app.services.websocket_manager import ws_manager


@app.get("/")
async def root():
    return {
        "name": "MedLedger API",
        "version": "1.0.0",
        "status": "running",
        "docs": "/docs",
    }


@app.get("/health")
async def health():
    return {"status": "healthy"}


@app.websocket("/ws/{user_id}")
async def websocket_endpoint(websocket: WebSocket, user_id: str):
    """Push-based real-time socket for patient and doctor instant UI synchronization."""
    await ws_manager.connect(user_id, websocket)
    try:
        while True:
            # Receive client ping or heartbeat message to maintain socket
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(user_id, websocket)
    except Exception:
        ws_manager.disconnect(user_id, websocket)

