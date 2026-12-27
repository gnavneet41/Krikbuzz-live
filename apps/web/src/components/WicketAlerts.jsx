import { useEffect, useState } from "react";
import { requestJson } from "../services/matchApi.js";

export default function WicketAlerts({ token }) {
  const [setup, setSetup] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const supported = import.meta.env.PROD && "serviceWorker" in navigator &&
    "PushManager" in window && "Notification" in window;

  useEffect(() => {
    if (!supported) return;
    const controller = new AbortController();
    async function load() {
      try {
        const [registration, { publicKey }] = await Promise.all([
          navigator.serviceWorker.ready,
          requestJson("/push/key", { signal: controller.signal })
        ]);
        const subscription = await registration.pushManager.getSubscription();
        if (!controller.signal.aborted) setSetup({ registration, publicKey, subscription });
      } catch {
        if (!controller.signal.aborted) setMessage("Could not check wicket alerts.");
      }
    }
    void load();
    return () => controller.abort();
  }, [supported]);

  async function toggle() {
    setBusy(true);
    setMessage("");
    const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
    try {
      if (setup.subscription) {
        await requestJson("/push/subscriptions", { method: "DELETE", headers,
          body: JSON.stringify({ endpoint: setup.subscription.endpoint }) });
        await setup.subscription.unsubscribe();
        setSetup({ ...setup, subscription: null });
        setMessage("Wicket alerts disabled for this browser.");
      } else {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") throw new Error("Notification permission was not granted.");
        const subscription = await setup.registration.pushManager.subscribe({
          userVisibleOnly: true, applicationServerKey: setup.publicKey
        });
        try {
          const { endpoint, keys } = subscription.toJSON();
          await requestJson("/push/subscriptions", { method: "POST", headers, body: JSON.stringify({ endpoint, keys }) });
        } catch (error) {
          await subscription.unsubscribe().catch(() => {});
          throw error;
        }
        setSetup({ ...setup, subscription });
        setMessage("Wicket alerts enabled for this browser.");
      }
    } catch (error) {
      setMessage(error.message || "Could not update wicket alerts.");
    } finally {
      setBusy(false);
    }
  }

  if (!supported) return null;
  return <div>
    {setup && (setup.publicKey || setup.subscription) && <button className="match-cta" onClick={toggle} disabled={busy}>
      {setup.subscription ? "Disable wicket alerts" : "Enable wicket alerts"}
    </button>}
    <p role="status">{message || (setup && !setup.publicKey ? "Wicket alerts are unavailable." : "")}</p>
  </div>;
}
