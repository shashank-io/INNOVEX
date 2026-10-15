import { useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';

export interface LiveEvent {
    type: string;
    message: string;
    data?: Record<string, any>;
}

interface UseLiveUpdatesOptions {
    onEvent: (event: LiveEvent) => void;
}

export function useLiveUpdates({ onEvent }: UseLiveUpdatesOptions) {
    const { user } = useAuth();
    const wsRef = useRef<WebSocket | null>(null);
    const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const pingIntervalRef = useRef<NodeJS.Timeout | null>(null);
    const onEventRef = useRef(onEvent);

    // Keep callback ref updated
    useEffect(() => {
        onEventRef.current = onEvent;
    }, [onEvent]);

    useEffect(() => {
        if (!user?.id) return;

        let isUnmounted = false;

        const connect = () => {
            if (isUnmounted) return;

            const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
            // Default to port 8000 where backend FastAPI runs
            const host = window.location.hostname || 'localhost';
            const wsUrl = `${protocol}//${host}:8000/ws/${user.id}`;

            try {
                const ws = new WebSocket(wsUrl);
                wsRef.current = ws;

                ws.onopen = () => {
                    console.log(`⚡ [LiveSync] WebSocket connected for ${user.role} (${user.id})`);
                    // Heartbeat ping every 25 seconds to keep connection alive through proxies
                    if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
                    pingIntervalRef.current = setInterval(() => {
                        if (ws.readyState === WebSocket.OPEN) {
                            ws.send('ping');
                        }
                    }, 25000);
                };

                ws.onmessage = (messageEvent) => {
                    try {
                        const eventData: LiveEvent = JSON.parse(messageEvent.data);
                        console.log('⚡ [LiveSync] Received real-time push event:', eventData);
                        if (onEventRef.current) {
                            onEventRef.current(eventData);
                        }
                    } catch (err) {
                        console.error('Failed to parse WebSocket message:', err);
                    }
                };

                ws.onclose = () => {
                    if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
                    if (!isUnmounted) {
                        // Reconnect after 3 seconds without spamming
                        reconnectTimeoutRef.current = setTimeout(() => {
                            connect();
                        }, 3000);
                    }
                };

                ws.onerror = (err) => {
                    console.warn('⚡ [LiveSync] WebSocket connection error:', err);
                    ws.close();
                };
            } catch (e) {
                console.error('Failed to initiate WebSocket:', e);
            }
        };

        connect();

        return () => {
            isUnmounted = true;
            if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
            if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
            if (wsRef.current) {
                wsRef.current.close();
            }
        };
    }, [user?.id, user?.role]);
}
