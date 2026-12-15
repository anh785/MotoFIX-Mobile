import { useEffect, useRef, useState } from 'react';
import { wsClient, type StompMessageHandler, type WsConnectionStatus } from '@/services/wsClient';

export function useWebSocketStatus(): WsConnectionStatus {
  const [status, setStatus] = useState<WsConnectionStatus>(() => wsClient.getStatus());

  useEffect(() => {
    return wsClient.onStatusChange(setStatus);
  }, []);

  return status;
}

export function useWebSocketSubscription(
  destination: string | null,
  handler: StompMessageHandler,
  enabled = true,
): void {
  const handlerRef = useRef(handler);

  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  useEffect(() => {
    if (!enabled || !destination) return;
    return wsClient.subscribe(destination, (message) => {
      handlerRef.current(message);
    });
  }, [destination, enabled]);
}
