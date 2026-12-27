import { openingCard, recordDelivery } from "@krikbuzz/shared/playerRecords.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { useWebSocket } from "./useWebSocket.js";
import { API_BASE, requestJson } from "../services/matchApi.js";

const RECENT_LIMIT = 8;
const SCORECARD_KEY = "krikbuzz.demo.scorecard.v1";

export function useLiveMatch() {
  const cursor = useRef(0);
  const [generation, setGeneration] = useState(0);
  const [state, setState] = useState({ match: null, balls: [], status: "loading" });
  useEffect(() => {
    if (state.status !== "ready" || !state.match) return;
    try {
      localStorage.setItem(SCORECARD_KEY, JSON.stringify({ match: state.match, balls: state.balls }));
    } catch { /* Storage may be disabled or full. */ }
  }, [state]);
  const [idleAtSeq, setIdleAtSeq] = useState(null);
  const [board, setBoard] = useState(null);
  const [readyCount, setReadyCount] = useState(0);
  const [messages, setMessages] = useState([]);
  const [lines, setLines] = useState([]);
  const mergeLines = useCallback(incoming => {
    setLines(previous => {
      const unique = new Map(previous.map(line => [line.seq, line]));
      for (const line of incoming) {
        const old = unique.get(line.seq);
        if (old?.status === "ready" && line.status === "pending") continue;
        unique.set(line.seq, { ...old, ...line });
      }
      return [...unique.values()].sort((a, b) => b.seq - a.seq).slice(0, 20);
    });
  }, []);
  const mergeChat = useCallback(incoming => {
    setMessages(previous => {
      const unique = new Map(previous.map(row => [row.id, row]));
      for (const row of incoming) unique.set(row.id, row);
      return [...unique.values()].sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)).slice(-50);
    });
  }, []);

  useEffect(() => {
    let active = true, timer, controller;
    async function load() {
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const { matches } = await requestJson("/matches", { signal: controller.signal });
        const match = matches.find(item => item.matchId === "demo");
        if (!active) return;
        if (!match) {
          setState({ match: null, balls: [], status: "empty" });
          timer = setTimeout(load, 2000);
          return;
        }
        const since = Math.max(0, match.lastSeq - RECENT_LIMIT);
        const { balls } = await requestJson("/matches/demo/balls?since=" + since + "&limit=" + RECENT_LIMIT, { signal: controller.signal });
        if (!active) return;
        cursor.current = match.lastSeq;
        setState({ match, balls: balls.filter(ball => ball.seq <= match.lastSeq), status: "ready" });
      } catch {
        if (active) {
          let saved;
          try { saved = JSON.parse(localStorage.getItem(SCORECARD_KEY)); } catch { /* No saved scorecard. */ }
          setState(previous => {
            if (previous.match) return { ...previous, status: "offline" };
            if (saved?.match?.matchId === "demo" && Array.isArray(saved.balls)) {
              return { ...saved, status: "offline" };
            }
            return { ...previous, status: "error" };
          });
          timer = setTimeout(load, 2000);
        }
      } finally { clearTimeout(timeout); }
    }
    load();
    return () => { active = false; clearTimeout(timer); controller?.abort(); };
  }, [generation]);

  const getUrl = useCallback(() => {
    const url = new URL("/ws", new URL(API_BASE, window.location.href));
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.search = new URLSearchParams({ matchId: "demo", since: cursor.current });
    return url.href;
  }, []);

  const onFrame = useCallback(frame => {
    if (frame.type === "commentary" && frame.line?.matchId === "demo") {
      mergeLines([frame.line]);
      return;
    }
    if (frame.type === "chat" && frame.message?.matchId === "demo") {
      mergeChat([frame.message]);
      return;
    }
    if (frame.type === "ready" && frame.since === cursor.current) {
      setReadyCount(value => value + 1);
      return;
    }
    if (frame.type === "leaderboard" && frame.matchId === "demo" && Number.isSafeInteger(frame.seq) && Array.isArray(frame.entries)) {
      setBoard(previous => previous && previous.seq > frame.seq ? previous : frame);
      return;
    }
    const ball = frame.ball;
    if (frame.type !== "ball" || ball?.matchId !== "demo" || !Number.isSafeInteger(ball.seq) || ball.seq < 1) {
      throw new Error("Invalid feed frame");
    }
    if (frame.seq != null && frame.seq !== ball.seq) throw new Error("Delivery sequence mismatch");
    if (ball.seq <= cursor.current) return;
    if (ball.seq !== cursor.current + 1) throw new Error("Missing delivery");
    cursor.current = ball.seq;
    const badge = ball.isWicket ? "W" : ball.extraType !== "none" ? ball.extraType : String(ball.runs);
    mergeLines([{ matchId: ball.matchId, innings: ball.innings, over: ball.over, ball:ball.ball, runs:ball.runs, extras:ball.extras, inningsComplete:ball.inningsComplete, seq: ball.seq, badge,
      status: "pending", source: "fallback", text: (ball.isWicket ? "Wicket" : ball.runs === 0 ? "Dot ball" : ball.runs + (ball.runs === 1 ? " run" : " runs")) +
        (ball.extraType && ball.extraType !== "none" ? " (" + ball.extraType + ")" : "") +
        ". The score is " + ball.totalRuns + "/" + ball.wickets + "." }]);
    setState(previous => {
      const newInnings = ball.innings !== previous.match.innings;
      const card = newInnings ? openingCard(ball.innings) : previous.match.playerCard;
      const playerCard = ball.striker && card ? recordDelivery(card, ball) : null;
      const firstInningsCard = newInnings ? (ball.innings % 2 ? null : previous.match.playerCard) : previous.match.firstInningsCard;
      return {
      ...previous,
      match: { ...previous.match, playerCard, firstInningsCard, lastSeq: ball.seq, innings: ball.innings,
        inningsInGame: (ball.innings - 1) % 2 + 1, gameNumber: Math.ceil(ball.innings / 2),
        totalRuns: ball.totalRuns, wickets: ball.wickets, legalBalls: ball.legalBalls,
        overs: ball.overs, runRate: ball.runRate, target: ball.target, freeHit: ball.nextFreeHit,
        inningsComplete: ball.inningsComplete, endReason: ball.endReason,
        overRuns: ball.overComplete ? 0 : ball.overRuns, overStarted: !ball.overComplete,
        updatedAt: ball.updatedAt },
      balls: [...previous.balls, ball].slice(-RECENT_LIMIT)
    };
    });
  }, [mergeChat, mergeLines]);

  const onReset = useCallback(() => {
    setBoard(null);
    setLines([]);
    setMessages([]);
    setState(previous => ({ ...previous, status: "loading" }));
    setGeneration(previous => previous + 1);
  }, []);
  const recover = useCallback(async signal => {
    const data = await requestJson("/matches/demo/balls?since="+cursor.current+"&limit=100", {signal: AbortSignal.any([signal, AbortSignal.timeout(8000)])});
    if (!signal.aborted) for (const ball of data.balls) onFrame({type:"ball",ball});
  },[onFrame]);
  const connection = useWebSocket({ enabled: state.status === "ready", getUrl, onFrame, onReset, recover });
  const seq = state.match?.lastSeq;
  useEffect(() => {
    if (seq == null) return;
    const timer = setTimeout(() => setIdleAtSeq(seq), 10000);
    return () => clearTimeout(timer);
  }, [seq]);
  return { ...state, connection, board, readyCount, messages, mergeChat, lines, mergeLines, waiting: seq === 0 || seq === idleAtSeq };
}
