import { useEffect, useRef, useState } from "react";
import { requestJson } from "../services/matchApi.js";

export default function AskTheMatch({ matchId, compact }) {
  const [question,setQuestion] = useState("");
  const [asking,setAsking] = useState(false);
  const [error,setError] = useState("");
  const [turns,setTurns] = useState([]);
  const [listening, setListening] = useState(false);
  const active = useRef(null);
  const microphone = useRef(null);
  const panel = useRef(null);
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  useEffect(() => {
    const dialog = panel.current?.closest("dialog");
    const stop = () => microphone.current?.abort();
    dialog?.addEventListener("close", stop);
    return () => {
      dialog?.removeEventListener("close", stop);
      const recorder = microphone.current;
      microphone.current = null;
      recorder?.abort();
      active.current?.abort();
    };
  }, []);
  function dictate() {
    if (microphone.current || active.current) return;
    const recorder = new SpeechRecognition();
    recorder.lang = navigator.language || "en-IN";
    recorder.onresult = event => {
      if (microphone.current === recorder) setQuestion(event.results[0][0].transcript.trim().slice(0, 300));
    };
    recorder.onerror = event => {
      if (event.error !== "aborted" && microphone.current === recorder) {
        setError("Voice input was unavailable. You can type your question.");
      }
    };
    recorder.onend = () => {
      if (microphone.current !== recorder) return;
      microphone.current = null;
      setListening(false);
    };
    setError("");
    microphone.current = recorder;
    try {
      recorder.start();
      setListening(true);
    } catch {
      microphone.current = null;
      setError("Voice input could not start. You can type your question.");
    }
  }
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
  return <section className="panel" ref={panel}>
    {!compact && <h2 className="mt-5 text-lg font-bold">Ask the Match</h2>}
    <div className="my-2 flex flex-wrap gap-2">{["What is the current score?","Who is the top scorer?","Match summary","Runs needed","Required run rate","Most expensive over","Boundaries","Momentum"].map(q =>
      <button className="rounded-full border border-slate-600 px-3 py-1 text-sm" key={q} disabled={asking} onClick={() => {setError(""); setQuestion(q);}}>{q}</button>)}</div>
    <div className="assistant-history" role="log">{turns.map((turn, i) => <article key={i} className="exchange"><strong>{turn.question}</strong><p>{turn.answer}</p></article>)}</div>
    <form onSubmit={ask} className="mt-2 flex flex-wrap gap-2">
      <label className="grow">Match question
        <input className="block w-full rounded-lg bg-slate-900 p-2" disabled={asking} value={question} maxLength={300}
          placeholder="What is the current score?" onChange={e => setQuestion(e.target.value)} /></label>
      {SpeechRecognition && <button type="button" className="match-cta self-end" disabled={asking}
        onClick={() => listening ? microphone.current?.stop() : dictate()}>{listening ? "Stop recording" : "Use microphone"}</button>}
      <button className="self-end rounded-lg bg-emerald-300 px-4 py-2 text-slate-950" disabled={asking || listening || !question.trim()}>
        {asking ? "Checking…" : error ? "Retry question" : "Ask"}</button>
    </form><p aria-live="polite">{error}</p>
  </section>;
}
