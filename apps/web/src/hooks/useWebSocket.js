import { useEffect, useState } from "react";

// Callers provide stable callbacks so score renders do not restart the socket.
export function useWebSocket({ enabled, getUrl, onFrame, onReset }) {
  const [status, setStatus] = useState("Disconnected");

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let socket, retry, attempt = 0;

    function reconnect() {
      setStatus("Reconnecting");
      const ceiling = Math.min(30000, 500 * 2 ** Math.min(attempt++, 6));
      retry = setTimeout(connect, ceiling * (0.5 + Math.random() * 0.5));
    }

    function connect() {
      try { socket = new WebSocket(getUrl()); }
      catch { reconnect(); return; }
      let accepting = true;
      socket.onmessage = event => {
        if (!active || !accepting) return;
        try {
          const frame = JSON.parse(event.data);
          onFrame(frame);
          if (frame.type === "ready") {
            attempt = 0;
            setStatus("Connected");
          }
        } catch {
          accepting = false;
          setStatus("Reconnecting");
          socket.close(4000, "Resume from contiguous sequence");
        }
      };
      socket.onerror = () => socket.close();
      socket.onclose = event => {
        if (!active) return;
        if (event.code === 4009) {
          setStatus("Disconnected");
          onReset();
        } else reconnect();
      };
    }
    connect();
    return () => {
      active = false;
      clearTimeout(retry);
      if (socket) {
        socket.onclose = socket.onmessage = socket.onerror = null;
        socket.close();
      }
    };
  }, [enabled, getUrl, onFrame, onReset]);
  return enabled ? status : "Disconnected";
}
