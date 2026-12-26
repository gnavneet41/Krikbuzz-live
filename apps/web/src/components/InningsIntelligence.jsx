import PlayerScorecard from "./PlayerScorecard.jsx";
import { useEffect, useState } from "react";
import { requestJson } from "../services/matchApi.js";

export default function InningsIntelligence({ match, lines }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const completedOvers = Math.floor(match.legalBalls / 6);
  useEffect(() => {
    const controller = new AbortController();
    requestJson("/matches/" + match.matchId + "/intelligence", { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) { setData(value); setError(false); } })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [match.matchId, match.innings, completedOvers, match.inningsComplete, retry]);
  const card = "rounded-xl border border-slate-700 p-4";
  const s = data?.innings === match.innings && data?.all ? data : null;
  const completed = s?.overs.filter(over => over.complete) || [];
  const byRuns = completed.slice().sort((a,b)=>a.runs-b.runs);
  const insight = lines.find(line => line.innings === match.innings && line.summary && line.source === "gemini");
  return <section className="mt-6 rounded-3xl border border-slate-700 bg-[#10232c] p-6">
    <h2 className="text-lg font-bold">Player scorecard</h2>
    {match.playerCard && <PlayerScorecard card={match.playerCard} complete={match.inningsComplete}/>}
    {match.fixtureName && !match.playerCard && <p>Player tracking starts with the next innings. Earlier deliveries have team totals only.</p>}
    {match.firstInningsCard && <details><summary>First innings · {match.firstInningsCard.team}</summary>
      <PlayerScorecard card={match.firstInningsCard} complete/></details>}
    {error && <p role="alert">Statistics unavailable. <button onClick={() => setRetry(n => n + 1)}>Retry</button></p>}
    {!s ? !error && <p>Loading innings statistics…</p> : <>
      <p className="my-3">Innings {s.innings} · {s.all.runs}/{s.all.wickets} · Through #{s.seq} · {s.all.legal} legal deliveries · {s.all.rate} runs per over</p>
      <details><summary>Detailed innings statistics</summary><div className="grid gap-4 md:grid-cols-2">
        <div className={card}><h3 className="font-semibold">Runs per over</h3>
          {s.overs.length ? <div className="mt-2 flex items-end gap-1 overflow-x-auto" aria-label="Runs by over">{s.overs.map(o =>
            <div key={o.over} className="min-w-5 flex-1 text-center text-xs" title={"Over " + o.over + ": " + o.runs + " runs"}>
              <span>{o.runs}</span><div className={o.complete ? "bg-emerald-400" : "bg-amber-400"}
                style={{ height: Math.max(1, 80 * o.runs / Math.max(1,...s.overs.map(v => v.runs))) }} />
              <span>{o.over}</span>
            </div>)}</div> : <p>Awaiting the first delivery.</p>}
          <details><summary>Over-by-over figures</summary><dl>{s.overs.map(o => <div key={o.over}><dt>Over {o.over}</dt><dd>{o.runs} runs, {o.wickets} wickets{o.complete ? "" : " (partial)"}</dd></div>)}</dl></details>
          <p className="mt-2">{s.trend}. {s.partialEnd && "Final over incomplete."}</p>
          {insight && <p>Gemini · {insight.summary.analysis}</p>}
        </div>
        <div className={card}><h3 className="font-semibold">Scoring pattern</h3>
          <p>{s.all.fours+s.all.sixes} boundaries · {s.all.extras} extras</p>
          {!!byRuns.length && <p>Most expensive: over {byRuns.at(-1).over} ({byRuns.at(-1).runs} runs). Most economical: over {byRuns[0].over} ({byRuns[0].runs} runs).</p>}
          <p>Dots {s.all.dotPct}% of legal balls · Boundaries {s.all.boundaryPct}% of deliveries · Wickets {s.all.wicketPct}% of deliveries</p>
          {[3,5].map(n => <p key={n}>Last {n} completed overs · {s.completed < n ? "Awaiting " + n + " overs" : s["last" + n].runs + " runs at " + s["last" + n].rate + " per over"}</p>)}
        </div>
        {s.chase && <div className={card}><h3 className="font-semibold">Chase equation</h3>
          <p>Target {s.chase.target} · {s.chase.needed} needed · {s.chase.remaining} unused legal balls</p>
          <p>Current {s.chase.current} · Required {s.chase.required ?? "—"} · {s.chase.position}</p>
        </div>}
        <div className={card}><h3 className="font-semibold">Key moments</h3>
          <div className="max-h-36 overflow-auto">{s.moments.length ? s.moments.slice().reverse().map(m =>
            <p key={m.seq + m.text}>#{m.seq} · {m.text}</p>) : "No key moments yet."}</div>
        </div>
      </div></details>
    </>}
  </section>;
}
