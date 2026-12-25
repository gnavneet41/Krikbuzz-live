import { useEffect, useState } from "react";
import { requestJson } from "../services/matchApi.js";

export default function Leaderboard({ matchId, board, readyCount }) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    requestJson("/matches/" + matchId + "/leaderboard", { signal: controller.signal })
      .then(data => {
        if (!controller.signal.aborted) { setSnapshot(data); setError(""); }
      })
      .catch(() => { if (!controller.signal.aborted) setError("Could not refresh the leaderboard."); });
    return () => controller.abort();
  }, [matchId, readyCount, retry]);
  const latest = board && (!snapshot || board.seq >= snapshot.seq) ? board : snapshot;
  return <section className="mt-6 rounded-3xl border border-slate-700 bg-[#10232c] p-6">
    <h2 className="text-lg font-bold">Prediction leaderboard</h2>
    {error && <p>{error} <button onClick={() => setRetry(n => n + 1)}>Retry</button></p>}
    {latest?.entries?.length ? <table className="mt-4 w-full text-left">
      <caption className="sr-only">Top 50 fans by total points</caption>
      <thead><tr><th>Rank</th><th>Fan</th><th>Settled</th><th>Points</th></tr></thead>
      <tbody>{latest.entries.map(row => <tr key={row.rank} className="border-t border-slate-700">
        <td>{row.rank}</td><td>{row.name}</td><td>{row.settled}</td><td>{row.points}</td>
      </tr>)}</tbody></table> : <p className="mt-3 text-slate-300">{latest
        ? "Standings appear when the first predicted over is settled." : "Loading standings…"}</p>}
  </section>;
}
