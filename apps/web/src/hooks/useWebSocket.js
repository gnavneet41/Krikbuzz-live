import { useEffect, useState } from "react";

export function useWebSocket({ enabled, getUrl, onFrame, onReset, recover }) {
  const [status, setStatus] = useState("Connecting");
  useEffect(() => {
    if (!enabled) return;
    let active = true, socket, timer, recovery, attempt = 0, gap = false;
    function disconnect() {
      clearTimeout(timer);
      recovery?.abort();
      if (socket) {
        socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
        socket.close();
        socket = null;
      }
    }
    function offline() { disconnect(); setStatus("Offline"); }
    function retry() {
      if (!active) return;
      if (!navigator.onLine) return offline();
      setStatus("Reconnecting");
      clearTimeout(timer);
      const ceiling = Math.min(30000,500 * 2 ** Math.min(attempt++,6));
      timer = setTimeout(connect, ceiling * (0.5 + Math.random() * 0.5));
    }
    async function connect() {
      if (!active || socket) return;
      if (!navigator.onLine) return offline();
      if (gap) {
        setStatus("Catching up");
        const controller = new AbortController();
        recovery = controller;
        try { await recover(controller.signal); }
        catch { /* The WebSocket can also replay from the contiguous cursor. */ }
        if (!active || controller.signal.aborted) return;
        gap = false;
      }
      try { socket = new WebSocket(getUrl()); }
      catch { retry(); return; }
      socket.onopen = () => setStatus("Catching up");
      socket.onmessage = event => {
        try {
          const frame = JSON.parse(event.data);
          onFrame(frame);
          if (frame.type === "ready") { attempt = 0; setStatus("Connected"); }
        } catch {
          gap = true;
          socket.onmessage = null;
          socket.close(4000,"Resume from contiguous sequence");
        }
      };
      socket.onerror = () => socket?.close();
      socket.onclose = event => {
        disconnect();
        if (event.code === 4009) { setStatus("Catching up"); onReset(); }
        else retry();
      };
    }
    function online() { disconnect(); setStatus("Reconnecting"); connect(); }
    connect();
    window.addEventListener("online",online);
    window.addEventListener("offline",offline);
    return () => { active=false; disconnect(); window.removeEventListener("online",online); window.removeEventListener("offline",offline); };
  },[enabled,getUrl,onFrame,onReset,recover]);
  return enabled ? status : !navigator.onLine ? "Offline" : "Connecting";
}
