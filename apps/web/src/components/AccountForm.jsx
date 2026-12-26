import { useState } from "react";
import { requestJson } from "../services/matchApi.js";

const inputStyle = "rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-white";
const buttonStyle = "rounded-lg bg-emerald-300 px-4 py-2 font-semibold text-slate-950 disabled:opacity-50";

export default function AccountForm({setSession}) {
  const [signup,setSignup] = useState(false);
  const [visible,setVisible] = useState(false);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");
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

  return <><form id="fan-sign-in" onSubmit={signIn} className="mt-4 flex flex-wrap items-end gap-3">
      {signup && <label>Name <input className={inputStyle} name="name" autoComplete="name" required maxLength={80} /></label>}
      <label>Email <input className={inputStyle} name="email" autoComplete="email" type="email" required /></label>
      <label>Password <input className={inputStyle} name="password" type={visible ? "text" : "password"} autoComplete={signup ? "new-password" : "current-password"} required minLength={8} /></label>
      <button type="button" aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? "Hide password" : "Show password"}</button>
      <button className={buttonStyle} disabled={busy}>{busy ? "Signing in…" : signup ? "Create account" : "Sign in"}</button>
      <button type="button" className="underline" disabled={busy} onClick={() => { setSignup(!signup); setNotice(""); }}>
        {signup ? "Use existing account" : "Register as a fan"}</button>
    </form>{notice && <p role="alert">{notice}</p>}</>;
}
