import { useEffect, useRef, useState } from "react";
import { requestJson } from "../services/matchApi.js";

export default function AskTheMatch({ matchId, compact }) {
  const [question,setQuestion] = useState("");
  const [asking,setAsking] = useState(false);
  const [error,setError] = useState("");
  const [turns,setTurns] = useState([]);
  const active = useRef(null);
  useEffect(() => () => active.current?.abort(), []);
  async function ask(event) {
    event.preventDefault();
    if (active.current || !question.trim()) return;
    const controller = new AbortController();
    active.current = controller;
    setAsking(true);
    setError("");
    try {
      const result = await requestJson("/matches/"+matchId+"/ask", {method:"POST",signal:controller.signal,
        headers:{"Content-Type":"application/json"},body:JSON.stringify({question})});
      const freshness = result.seq == null ? "" : " (Innings " + result.innings + ", sequence #" + result.seq + ")";
      if (!controller.signal.aborted) {
        setTurns(rows => [...rows.slice(-19), {question, answer:result.answer+freshness}]);
        setQuestion("");
      }
    } catch (failure) { if (!controller.signal.aborted) setError(failure.message); }
    finally { active.current=null; if (!controller.signal.aborted) setAsking(false); }
  }
  return <section className="panel">
    {!compact && <h2 className="mt-5 text-lg font-bold">Ask the Match</h2>}
    <div className="my-2 flex flex-wrap gap-2">{["What is the current score?","Match summary","Runs needed","Required run rate","Most expensive over","Boundaries","Momentum"].map(q =>
      <button className="rounded-full border border-slate-600 px-3 py-1 text-sm" key={q} disabled={asking} onClick={() => {setError(""); setQuestion(q);}}>{q}</button>)}</div>
    <div className="assistant-history" role="log">{turns.map((turn, i) => <article key={i} className="exchange"><strong>{turn.question}</strong><p>{turn.answer}</p></article>)}</div>
    <form onSubmit={ask} className="mt-2 flex flex-wrap gap-2">
      <label className="grow">Match question
        <input className="block w-full rounded-lg bg-slate-900 p-2" disabled={asking} value={question} maxLength={300}
          placeholder="What is the current score?" onChange={e => setQuestion(e.target.value)} /></label>
      <button className="self-end rounded-lg bg-emerald-300 px-4 py-2 text-slate-950" disabled={asking || !question.trim()}>
        {asking ? "Checking…" : error ? "Retry question" : "Ask"}</button>
    </form><p aria-live="polite">{error}</p>
  </section>;
}
