import { useEffect, useRef, useState } from 'react';
import api from '../api';

/**
 * Subscribe to real-time menu & item availability updates via SSE,
 * with a lightweight version-check fallback for proxies that buffer streams.
 */
export default function useMenuRealtime({ onAvailabilityChange, onMenuUpdated }) {
  const [isLive, setIsLive] = useState(false);
  const lastVersionRef = useRef(null);
  const availCbRef = useRef(onAvailabilityChange);
  const menuCbRef = useRef(onMenuUpdated);

  useEffect(() => {
    availCbRef.current = onAvailabilityChange;
  }, [onAvailabilityChange]);

  useEffect(() => {
    menuCbRef.current = onMenuUpdated;
  }, [onMenuUpdated]);

  useEffect(() => {
    let es = null;
    let disposed = false;

    const connect = () => {
      if (disposed || typeof EventSource === 'undefined') return;
      es = new EventSource(`${api.getBaseUrl()}/api/menu/events`);

      es.onopen = () => {
        if (!disposed) setIsLive(true);
      };

      es.onmessage = (evt) => {
        if (disposed) return;
        try {
          const data = JSON.parse(evt.data);
          if (typeof data.version === 'number') {
            if (lastVersionRef.current !== null && data.type === 'connected' && data.version !== lastVersionRef.current) {
              menuCbRef.current?.(data);
            }
            lastVersionRef.current = data.version;
          }

          if (data.type === 'availability_changed') {
            availCbRef.current?.(data);
          } else if (data.type === 'menu_updated') {
            menuCbRef.current?.(data);
          }
        } catch {
          // Ignore malformed keepalive frames
        }
      };

      es.onerror = () => {
        if (!disposed) setIsLive(false);
      };
    };

    connect();

    const fallbackInterval = setInterval(async () => {
      try {
        const res = await api.getMenuVersion();
        const serverVersion = res.data?.version;
        if (typeof serverVersion === 'number') {
          if (lastVersionRef.current !== null && serverVersion !== lastVersionRef.current) {
            menuCbRef.current?.({ type: 'version_sync', version: serverVersion });
          }
          lastVersionRef.current = serverVersion;
        }
      } catch {
        // Ignore transient network errors
      }
    }, 15000);

    return () => {
      disposed = true;
      clearInterval(fallbackInterval);
      if (es) es.close();
    };
  }, []);

  return { isLive };
}
