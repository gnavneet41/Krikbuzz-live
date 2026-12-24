
import { useEffect, useState } from "react";

const base = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export default function Connection() {
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let active = true;
    async function check() {
      try {
        const res = await fetch(base + "/health", { signal: controller.signal, cache: "no-store" });
        const data = await res.json();
        if (active) {
          if (res.status === 503) setMessage("API online · Database disconnected");
          else if (res.ok && data.status === "ok") setMessage("API online · Database " + data.database);
          else throw new Error("Unexpected health response");
        }
      } catch {
        if (active) setMessage("API unavailable. Check the server and try again.");
      } finally {
        clearTimeout(timer);
      }
    }
    check();
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);

  return (
    <section className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-700 p-6">
      <div>
        <h2 className="font-bold">Connection status</h2>
        <p role="status" className="mt-1 text-sm text-slate-300">{message || "Checking API…"}</p>
      </div>
      <button disabled={!message} onClick={() => { setMessage(""); setAttempt(n => n + 1); }}
        className="rounded-lg bg-emerald-300 px-5 py-3 font-bold text-slate-950 hover:bg-emerald-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white disabled:opacity-50">
        Check again
      </button>
    </section>
  );
}
