from typing import Dict, Set
from fastapi import WebSocket
import logging

logger = logging.getLogger("uvicorn")


class ConnectionManager:
    """Manages active WebSocket connections for push notifications without polling."""

    def __init__(self):
        # Maps user_id -> Set of active WebSockets
        self.active_connections: Dict[str, Set[WebSocket]] = {}

    async def connect(self, user_id: str, websocket: WebSocket):
        await websocket.accept()
        if user_id not in self.active_connections:
            self.active_connections[user_id] = set()
        self.active_connections[user_id].add(websocket)
        logger.info(f"⚡ [WebSocket] User connected: {user_id} (Active sockets: {len(self.active_connections[user_id])})")

    def disconnect(self, user_id: str, websocket: WebSocket):
        if user_id in self.active_connections:
            self.active_connections[user_id].discard(websocket)
            if not self.active_connections[user_id]:
                del self.active_connections[user_id]
        logger.info(f"⚡ [WebSocket] User disconnected: {user_id}")

    async def send_to_user(self, user_id: str, message: dict):
        """Send a real-time event to all active sockets of a specific user."""
        if not user_id or user_id not in self.active_connections:
            return

        dead_sockets = set()
        for connection in list(self.active_connections[user_id]):
            try:
                await connection.send_json(message)
            except Exception as exc:
                logger.warning(f"Failed to push message to socket for {user_id}: {exc}")
                dead_sockets.add(connection)

        for dead in dead_sockets:
            self.disconnect(user_id, dead)

    async def broadcast(self, message: dict):
        """Broadcast a message to all connected users."""
        for user_id in list(self.active_connections.keys()):
            await self.send_to_user(user_id, message)


ws_manager = ConnectionManager()
