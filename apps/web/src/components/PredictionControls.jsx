import { useEffect, useState } from "react";
import AccountForm from "./AccountForm.jsx";
import { buckets, predictionWindow } from "@krikbuzz/shared/predictions.js";
import { requestJson } from "../services/matchApi.js";

const inputStyle = "rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-white";
const buttonStyle = "rounded-lg bg-emerald-300 px-4 py-2 font-semibold text-slate-950 disabled:opacity-50";

export default function PredictionControls({ match, connection, session, setSession, restoreHistory, readyCount }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [selection, setSelection] = useState(null);
  const [submitted, setSubmitted] = useState({});
  const { innings, firstOver } = predictionWindow(match);
  const over = selection?.innings === innings && selection.over >= firstOver ? selection.over : firstOver;
  const key = innings + "/" + over;

  const [records, setRecords] = useState([]);
  const [historyError,setHistoryError] = useState("");
  const [refresh,setRefresh] = useState(0);
  const completedOvers = Math.floor(match.legalBalls/6);
  useEffect(() => {
    if (!restoreHistory || session?.user.role !== "fan") return;
    const controller = new AbortController();
    requestJson("/matches/"+match.matchId+"/predictions", {signal:controller.signal,headers:{Authorization:"Bearer "+session.token}})
      .then(({predictions}) => {if (!controller.signal.aborted) {setRecords(predictions || []); setHistoryError("");}})
      .catch(error => {if (!controller.signal.aborted) setHistoryError(error.message);});
    return () => controller.abort();
  },[restoreHistory,session,match.matchId,innings,firstOver,completedOvers,readyCount,refresh]);
  const existing = submitted[key] || records.some(row => row.innings === innings && row.over === over);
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
      setRefresh(n => n+1);
      setNotice("Saved " + bucket + " runs for innings " + innings + ", over " + over + ".");
    } catch (error) {
      if (error.code === "DUPLICATE_PREDICTION") setSubmitted(previous => ({ ...previous, [key]: true }));
      setNotice(error.message);
    } finally { setBusy(false); }
  }

  return <section className="mt-6 rounded-3xl border border-slate-700 bg-[#10232c] p-6">
    <h2 className="text-lg font-bold">Predict an over</h2>
    <p className="mt-2 text-sm text-slate-300">Pick before the first delivery. An exact bucket earns 10 points, an adjacent bucket earns 3, and a miss earns 0. Incomplete overs are void.</p>
    {!session ? <AccountForm setSession={setSession}/> : <>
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
          <button className={buttonStyle} disabled={busy || existing || connection !== "Connected"}>
            {existing ? "Prediction submitted" : "Submit prediction"}</button>
        </form>}
    </>}
    {records.slice(0,8).map(row => <p className="receipt" key={row.innings+"/"+row.over}>
      Innings {row.innings} · Over {row.over} · {row.bucket} runs · {row.status === "pending" && (row.innings < innings || row.over < firstOver) ? "Locked" : row.status}
      {row.actualRuns != null && " · "+row.actualRuns+" runs scored"}{row.status !== "pending" && " · "+row.points+" points"}
    </p>)}
    {historyError && <p role="alert">{historyError} <button onClick={() => setRefresh(n=>n+1)}>Retry predictions</button></p>}
    {notice && <p role="status" className="mt-3 text-emerald-200">{notice}</p>}
  </section>;
}
