import { useEffect, useState } from "react";
import { requestJson } from "../services/matchApi.js";

export default function Leaderboard({ matchId, board, readyCount, user }) {
  const [offset,setOffset] = useState(0);
  const pageVersion = offset ? board?.seq : null;
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    requestJson("/matches/" + matchId + "/leaderboard"+(offset ? "?offset="+offset : ""), { signal: controller.signal })
      .then(data => {
        if (!controller.signal.aborted) { setSnapshot({...data,offset}); setError(""); }
      })
      .catch(() => { if (!controller.signal.aborted) setError("Could not refresh the leaderboard."); });
    return () => controller.abort();
  }, [matchId, readyCount, retry, offset, pageVersion]);
  const latest = !offset && board && (!snapshot || board.seq >= snapshot.seq) ? board : snapshot?.offset === offset ? snapshot : null;
  return <section className="mt-6 rounded-3xl border border-slate-700 bg-[#10232c] p-6">
    <h2 className="text-lg font-bold">Prediction leaderboard</h2>
    {error && <p>{error} <button onClick={() => setRetry(n => n + 1)}>Retry</button></p>}
    {latest?.entries?.length ? <table className="mt-4 w-full text-left">
      <caption className="sr-only">Top 50 fans by total points</caption>
      <thead><tr><th>Rank</th><th>Fan</th><th>Settled</th><th>Points</th></tr></thead>
      <tbody>{latest.entries.map(row => <tr key={row.rank} className="border-t border-slate-700">
        <td>{row.rank}</td><td><span className="fan-avatar" aria-hidden="true">{row.name.slice(0,1).toUpperCase()}</span>{row.name}{user?.id && row.userId === user.id && <strong> (you)</strong>}</td><td>{row.settled}</td><td>{row.points}</td>
      </tr>)}</tbody></table> : <p className="mt-3 text-slate-300">{latest
        ? "Standings appear when the first predicted over is settled." : "Loading standings…"}</p>}
    {(offset > 0 || latest?.hasMore) && <div className="tools"><button disabled={!offset} onClick={()=>setOffset(n=>n-50)}>Previous 50</button>
      <button disabled={!latest?.hasMore} onClick={()=>setOffset(n=>n+50)}>Next 50</button></div>}
  </section>;
}
