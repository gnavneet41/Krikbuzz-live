import { useEffect, useRef, useState } from "react";
import { requestJson } from "../services/matchApi.js";

export default function MatchInsights({ matchId, readyCount, lines, mergeLines }) {
  const [history, setHistory] = useState("Loading commentary…");
  const [pausedLines, setPausedLines] = useState(null);
  const [important,setImportant] = useState(false);
  const [page,setPage] = useState(null);
  const [more,setMore] = useState(true);
  const [loading,setLoading] = useState(false);
  const [retry,setRetry] = useState(0);
  const [pageError,setPageError] = useState("");
  const snapshot = page ?? pausedLines ?? lines;
  const visible = important ? snapshot.filter(line => line.summary || ["4","6","W"].includes(line.badge)) : snapshot;
  const pageRequest = useRef(null);
  useEffect(() => () => pageRequest.current?.abort(), []);
  async function older() {
    if (pageRequest.current) return;
    const controller = new AbortController();
    pageRequest.current = controller;
    setLoading(true);
    try {
      const result = await requestJson(path+"/commentary?before="+snapshot.at(-1).seq,{signal:controller.signal});
      if (controller.signal.aborted) return;
      if (result.lines.length) setPage(result.lines);
      setMore(result.lines.length === 20);
      if (!result.lines.length) setPage(snapshot);
      setPageError("");
    } catch (error) { if (!controller.signal.aborted) setPageError(error.message); }
    finally { pageRequest.current=null; if (!controller.signal.aborted) setLoading(false); }
  }
  const path = "/matches/" + matchId;
  useEffect(() => {
    const controller = new AbortController();
    requestJson(path + "/commentary", { signal: controller.signal }).then(({ lines }) => {
      if (controller.signal.aborted) return;
      mergeLines(lines);
      setHistory("Waiting for the first commentary line.");
    }).catch(() => { if (!controller.signal.aborted) setHistory("Commentary history unavailable."); });
    return () => controller.abort();
  }, [path, readyCount, mergeLines,retry]);
  return <section className="mt-6 rounded-3xl border border-slate-700 bg-[#10232c] p-6">
    <h2 className="text-lg font-bold">Ball commentary</h2>
    <div className="tools"><button aria-pressed={important} onClick={() => setImportant(!important)}>Key events</button>
    {page && <button disabled={loading} onClick={() => {setPage(null);setMore(true);setPausedLines(null);}}>Latest commentary</button>}
    <button disabled={!!page} className="text-sm text-emerald-200 underline" onClick={() => setPausedLines(pausedLines ? null : lines)}>
      {pausedLines ? "Resume live updates" : "Pause timeline"}</button></div>
    <div className="my-3 max-h-[38rem] space-y-2 overflow-auto">{visible.length ? visible.map(line =>
      <article key={line.seq} className="border-b border-slate-700 py-2">
        <div className="flex gap-3 text-xs text-slate-300"><strong>Ball #{line.seq}</strong>{line.over != null && <span>Over {line.over}{line.ball != null && " · ball "+line.ball}</span>}<span>{line.source === "gemini" ? "Gemini commentary" :
          "Factual fallback" + (line.fallbackReason ? " · " + line.fallbackReason : "")}</span></div>
        {line.badge && <span className={"delivery-badge " + (line.badge === "W" ? "text-rose-300" : ["4","6"].includes(line.badge) ? "text-amber-300" : "text-sky-200")}>{line.badge === "0" ? "Dot" : line.badge === "W" ? "Wicket" : line.badge}</span>}
        {line.runs != null && <small className="ml-2">{line.runs} runs · {line.extras ?? 0} extras</small>}
        {line.inningsComplete && <strong> · End of innings {line.innings}</strong>}
        <p className="mt-1">{line.text}</p>
        {line.status === "pending" && <small>Awaiting AI enhancement</small>}
        {line.summary && <div className="mt-2 rounded-lg bg-slate-900 p-3"><b>Over {line.over} · {line.summary.partial ? "Incomplete" : "Complete"}</b>
          <p>{line.summary.analysis}</p><small>{line.summary.runs} runs · {line.summary.wickets} wickets · {line.summary.dots} dots · {line.summary.fours} fours · {line.summary.sixes} sixes · {line.summary.extras} extras</small>
          <p className="text-xs">Run rate {line.summary.currentRate} · Required {line.summary.requiredRate ?? "—"} · Last three {line.summary.last3Rate ?? "—"} · Change from previous over {line.summary.comparison ?? "—"}</p></div>}
        {line.summary?.inningsHighlights?.length > 0 && <div className="mt-2 rounded-lg bg-slate-900 p-3">
          <h3 className="font-bold">Innings {line.innings} highlights</h3>
          <ul className="list-disc pl-5">{line.summary.inningsHighlights.map(highlight => <li key={highlight}>{highlight}</li>)}</ul>
        </div>}
      </article>) : important && snapshot.length ? "No key events on this page." : history}</div>
    {history.includes("unavailable") && <button onClick={() => setRetry(n=>n+1)}>Retry history</button>}
    {more && snapshot.length > 0 && <button disabled={loading} onClick={older}>{loading ? "Loading…" : "Load older commentary"}</button>}
    {pageError && <p role="alert">{pageError}</p>}
  </section>;
}
