import { useEffect, useState } from "react";
import { requestJson } from "../services/matchApi.js";

export default function MatchInsights({ matchId, readyCount, lines, mergeLines }) {
  const [history, setHistory] = useState("Loading commentary…");
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState("");
  const [asking, setAsking] = useState(false);
  const [pausedLines, setPausedLines] = useState(null);
  const visible = pausedLines ?? lines;
  const path = "/matches/" + matchId;
  useEffect(() => {
    const controller = new AbortController();
    requestJson(path + "/commentary", { signal: controller.signal }).then(({ lines }) => {
      if (controller.signal.aborted) return;
      mergeLines(lines);
      setHistory("Waiting for the first commentary line.");
    }).catch(() => { if (!controller.signal.aborted) setHistory("Commentary history unavailable."); });
    return () => controller.abort();
  }, [path, readyCount, mergeLines]);
  async function ask(event) {
    event.preventDefault();
    setAsking(true);
    setReply("");
    try {
      const result = await requestJson(path + "/ask", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }) });
      setReply(result.answer + " (Innings " + result.innings + ", sequence #" + result.seq + ")");
    } catch (error) { setReply(error.message); }
    finally { setAsking(false); }
  }
  return <section className="mt-6 rounded-3xl border border-slate-700 bg-[#10232c] p-6">
    <h2 className="text-lg font-bold">Ball commentary</h2>
    <button className="text-sm text-emerald-200 underline" onClick={() => setPausedLines(pausedLines ? null : lines)}>
      {pausedLines ? "Resume live updates" : "Pause timeline"}</button>
    <div className="my-3 max-h-60 space-y-2 overflow-auto">{visible.length ? visible.map(line =>
      <article key={line.seq} className="border-b border-slate-700 py-2">
        <div className="flex gap-3 text-xs text-slate-300"><strong>Ball #{line.seq}</strong><span>{line.source === "gemini" ? "Gemini commentary" :
          "Factual fallback" + (line.fallbackReason ? " · " + line.fallbackReason : "")}</span></div>
        {line.badge && <span className={line.badge === "W" ? "text-rose-300" : ["4","6"].includes(line.badge) ? "text-amber-300" : "text-sky-200"}>{line.badge}</span>}
        <p className="mt-1">{line.text}</p>
        {line.status === "pending" && <small>Awaiting AI enhancement</small>}
        {line.summary && <div className="mt-2 rounded-lg bg-slate-900 p-3"><b>Over {line.over} · {line.summary.partial ? "Incomplete" : "Complete"}</b>
          <p>{line.summary.analysis}</p><small>{line.summary.runs} runs · {line.summary.wickets} wickets · {line.summary.dots} dots · {line.summary.fours} fours · {line.summary.sixes} sixes · {line.summary.extras} extras</small>
          <p className="text-xs">Run rate {line.summary.currentRate} · Required {line.summary.requiredRate ?? "—"} · Last three {line.summary.last3Rate ?? "—"} · Change from previous over {line.summary.comparison ?? "—"}</p></div>}
      </article>) : history}</div>
    <h2 className="mt-5 text-lg font-bold">Ask the Match</h2>
    <div className="my-2 flex flex-wrap gap-2">{["Match summary","Last three overs","Runs needed","Most expensive over","Recent wickets","Momentum"].map(q =>
      <button className="rounded-full border border-slate-600 px-3 py-1 text-sm" key={q} onClick={() => setQuestion(q)}>{q}</button>)}</div>
    <form onSubmit={ask} className="mt-2 flex flex-wrap gap-2">
      <label className="grow">Match question
        <input className="block w-full rounded-lg bg-slate-900 p-2" value={question} maxLength={300}
          placeholder="What is the current score?" onChange={e => setQuestion(e.target.value)} /></label>
      <button className="self-end rounded-lg bg-emerald-300 px-4 py-2 text-slate-950" disabled={asking || !question.trim()}>
        {asking ? "Checking…" : "Ask"}</button>
    </form><p aria-live="polite">{reply}</p>
  </section>;
}
