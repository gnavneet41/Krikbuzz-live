import { useState } from "react";
import { buckets, predictionWindow } from "@krikbuzz/shared/predictions.js";
import { requestJson } from "../services/matchApi.js";

const inputStyle = "rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-white";
const buttonStyle = "rounded-lg bg-emerald-300 px-4 py-2 font-semibold text-slate-950 disabled:opacity-50";

export default function PredictionControls({ match, connection, session, setSession }) {
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [selection, setSelection] = useState(null);
  const [submitted, setSubmitted] = useState({});
  const { innings, firstOver } = predictionWindow(match);
  const over = selection?.innings === innings && selection.over >= firstOver ? selection.over : firstOver;
  const key = innings + "/" + over;

  async function signIn(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try {
      const result = await requestJson(signup ? "/auth/signup" : "/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fields)
      });
      setSession(result);
      setNotice("");
    } catch (error) { setNotice(error.message); }
    finally { setBusy(false); }
  }

  async function predict(event) {
    event.preventDefault();
    const bucket = new FormData(event.currentTarget).get("bucket");
    setBusy(true);
    try {
      await requestJson("/matches/" + match.matchId + "/predictions", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.token },
        body: JSON.stringify({ innings, over, bucket })
      });
      setSubmitted(previous => ({ ...previous, [key]: true }));
      setNotice("Saved " + bucket + " runs for innings " + innings + ", over " + over + ".");
    } catch (error) {
      if (error.code === "DUPLICATE_PREDICTION") setSubmitted(previous => ({ ...previous, [key]: true }));
      if (error.status === 401) { setSession(null); setSubmitted({}); }
      setNotice(error.message);
    } finally { setBusy(false); }
  }

  return <section className="mt-6 rounded-3xl border border-slate-700 bg-[#10232c] p-6">
    <h2 className="text-lg font-bold">Predict an over</h2>
    <p className="mt-2 text-sm text-slate-300">Pick before the first delivery. An exact bucket earns 10 points, an adjacent bucket earns 3, and a miss earns 0. Incomplete overs are void.</p>
    {!session ? <form id="fan-sign-in" onSubmit={signIn} className="mt-4 flex flex-wrap items-end gap-3">
      {signup && <label>Name <input className={inputStyle} name="name" autoComplete="name" required maxLength={80} /></label>}
      <label>Email <input className={inputStyle} name="email" autoComplete="email" type="email" required /></label>
      <label>Password <input className={inputStyle} name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={8} /></label>
      <button className={buttonStyle} disabled={busy}>{signup ? "Create account" : "Sign in"}</button>
      <button type="button" className="underline" disabled={busy} onClick={() => { setSignup(!signup); setNotice(""); }}>
        {signup ? "Use existing account" : "Register as a fan"}</button>
    </form> : <>
      <p className="my-3">{session.user.name} · <button className="underline" disabled={busy} onClick={() => {
        setSession(null); setSubmitted({}); setNotice("");
      }}>Sign out</button></p>
      {session.user.role !== "fan" ? <p>Predictions are open to fan accounts.</p>
        : firstOver > match.oversPerInnings ? <p>Predictions reopen at the next innings.</p>
        : <form onSubmit={predict} className="flex flex-wrap items-end gap-3">
          <label>Innings {innings} · Over <select className={inputStyle} value={over} onChange={e => setSelection({ innings, over: Number(e.target.value) })}>
            {Array.from({ length: match.oversPerInnings - firstOver + 1 }, (_, i) =>
              <option key={firstOver + i}>{firstOver + i}</option>)}
          </select></label>
          <label>Runs <select key={key} name="bucket" defaultValue="" required className={inputStyle}>
            <option value="" disabled>Choose a bucket</option>
            {buckets.map(bucket => <option key={bucket}>{bucket}</option>)}
          </select></label>
          <button className={buttonStyle} disabled={busy || submitted[key] || connection !== "Connected"}>
            {submitted[key] ? "Prediction submitted" : "Submit prediction"}</button>
        </form>}
    </>}
    {notice && <p role="status" className="mt-3 text-emerald-200">{notice}</p>}
  </section>;
}
