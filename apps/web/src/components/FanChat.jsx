import { useEffect, useRef, useState } from "react";
import { requestJson } from "../services/matchApi.js";

export default function FanChat({ matchId, readyCount, messages, mergeChat, session }) {
  const [history, setHistory] = useState("loading");
  const [retry, setRetry] = useState(0);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const list = useRef(null);
  const following = useRef(true);
  const [unread,setUnread] = useState(false);
  const newest = messages.at(-1)?.id;
  useEffect(() => {
    if (!list.current) return;
    if (following.current) list.current.scrollTop = list.current.scrollHeight;
    else setUnread(true);
  },[newest]);
  const path = "/matches/" + matchId + "/chat";
  useEffect(() => {
    const controller = new AbortController();
    requestJson(path, { signal: controller.signal }).then(({ messages: rows }) => {
      if (controller.signal.aborted) return;
      if (!Array.isArray(rows)) throw new Error("Invalid chat history");
      mergeChat(rows);
      setHistory("ready");
    }).catch(() => { if (!controller.signal.aborted) setHistory("error"); });
    return () => controller.abort();
  }, [path, readyCount, retry, mergeChat]);

  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(0), Math.max(0, cooldown - Date.now()));
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function send(event) {
    event.preventDefault();
    if (sending || cooldown || !draft.trim()) return;
    setSending(true);
    setError("");
    try {
      const { message } = await requestJson(path, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.token },
        body: JSON.stringify({ text: draft.trim() })
      });
      mergeChat([message]);
      setDraft("");
    } catch (failure) {
      if (failure.status === 429) setCooldown(Date.now() + 1000 * (failure.retryAfter || 10));
      else setError(failure.status === 422 ? "Message blocked by moderation. Edit it and try again." : failure.message);
    } finally { setSending(false); }
  }

  return <section aria-labelledby="fan-chat-heading" className="mt-6 rounded-3xl border border-slate-700 bg-[#10232c] p-6">
    <h2 id="fan-chat-heading" className="text-lg font-bold">Fan chat</h2>
    {history === "loading" && <p role="status">Loading chat…</p>}
    {history === "error" && <p role="alert">Could not load chat. <button className="underline" onClick={() => {
      setHistory("loading"); setRetry(n => n + 1);
    }}>Retry chat</button></p>}
    {history === "ready" && !messages.length && <p className="my-3 text-slate-300">No messages yet.</p>}
    {!!messages.length && <ol ref={list} onScroll={e => {const el=e.currentTarget; following.current=el.scrollHeight-el.clientHeight-el.scrollTop < 40; if (following.current) setUnread(false);}} aria-label="Recent chat messages" className="my-4 max-h-80 space-y-2 overflow-y-auto">
      {messages.map(row => <li key={row.id} className="break-words">
        <strong className="text-emerald-200">{row.name}</strong>{" "}
        <time dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</time><br/><span className="whitespace-pre-wrap">{row.message}</span>
      </li>)}
    </ol>}
    {unread && <button onClick={() => {list.current.scrollTop=list.current.scrollHeight; following.current=true; setUnread(false);}}>New messages ↓</button>}
    {session ? <form onSubmit={send} className="mt-4 grid gap-2">
      <label htmlFor="chat-message">Message</label>
      <textarea id="chat-message" value={draft} maxLength={300} rows={2} disabled={sending}
        onKeyDown={event => {if(event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing){event.preventDefault(); event.currentTarget.form.requestSubmit();}}}
        onChange={event => setDraft(event.target.value)} className="rounded-lg border border-slate-600 bg-slate-900 p-2" />
      <div className="chat-emoji" aria-label="Add emoji">{[["🔥","Fire"],["👏","Applause"],["🙌","Celebrate"]].map(([emoji,label]) =>
        <button key={emoji} type="button" aria-label={label} disabled={sending || draft.length+emoji.length>300}
          onClick={()=>setDraft(previous=>previous+emoji)}>{emoji}</button>)}</div>
      <div className="flex items-center justify-between"><small>{draft.length}/300</small>
        <button className="rounded-lg bg-emerald-300 px-4 py-2 font-semibold text-slate-950 disabled:opacity-50"
          disabled={sending || !!cooldown || !draft.trim()}>{sending ? "Checking message…" : "Send message"}</button>
      </div>
    </form> : <a className="mt-3 inline-block text-emerald-200 underline" href="#fan-sign-in">Sign in to chat</a>}
    {cooldown > 0 && <p role="status">Message limit reached. Five messages per ten seconds. Sending will reopen shortly.</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
