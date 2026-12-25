import { useState } from "react";
import FanChat from "./FanChat.jsx";
import MatchInsights from "./MatchInsights.jsx";
import InningsIntelligence from "./InningsIntelligence.jsx";
import { useLiveMatch } from "../hooks/useLiveMatch.js";
import PredictionControls from "./PredictionControls.jsx";
import Leaderboard from "./Leaderboard.jsx";

function ballLabel(ball) {
  if (ball.isWicket) return "W";
  if (ball.extraType === "wide") return "Wd " + ball.runs;
  if (ball.extraType === "no-ball") return "Nb " + ball.runs;
  if (ball.extraType === "bye") return "B " + ball.runs;
  if (ball.extraType === "leg-bye") return "Lb " + ball.runs;

  return String(ball.runs);
}

function ballColor(ball) {
  if (ball.isWicket) {
    return "bg-rose-400/15 text-rose-200 border-rose-400/30";
  }

  if (!ball.isLegal) {
    return "bg-amber-400/10 text-amber-200 border-amber-400/25";
  }

  if (ball.batRuns === 4 || ball.batRuns === 6) {
    return "bg-emerald-300/15 text-emerald-200 border-emerald-300/35";
  }

  return "bg-slate-800/60 text-slate-200 border-slate-700";
}

export default function LiveMatch() {
  const { match, balls, status, waiting, connection, board, readyCount, messages, mergeChat, lines, mergeLines } = useLiveMatch();
  const [session, setSession] = useState(null);

  const message =
    status === "loading"
      ? "Loading match…"
      : status === "error"
        ? "Match feed interrupted. Retrying automatically."
        : status === "empty"
          ? "Waiting for the demo match to start."
          : waiting
            ? "Waiting for new deliveries…"
            : connection;

  return (
    <>
    <section
      aria-labelledby="live-score-heading"
      className="mt-6 overflow-hidden rounded-3xl border border-slate-700 bg-[#10232c]"
    >
      {/* Scoreboard heading */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700/70 px-6 py-4">
        <h2
          id="live-score-heading"
          className="text-lg font-bold"
        >
          Live scoreboard
        </h2>

        <p
          role="status"
          className="text-sm font-semibold text-emerald-200"
        >
          {message}
          {message !== connection && <span className="ml-2">{connection}</span>}
        </p>
      </div>

      {!match ? (
        <div className="px-6 py-12 text-center text-slate-300">
          {status === "error"
            ? "Unable to load the match. Check that the simulator and database are running."
            : "The score will appear as soon as the match is available."}
        </div>
      ) : (
        <div className="p-6 sm:p-8">

          {/* Match score */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-emerald-300">
                Demo match · Game {match.gameNumber} ·
                Innings {match.inningsInGame}
              </p>

              <div className="mt-3 flex flex-wrap items-baseline gap-4">
                <p className="text-6xl font-black tracking-tight tabular-nums sm:text-7xl">
                  {match.totalRuns}/{match.wickets}
                </p>

                <p className="text-lg text-slate-300">
                  {match.overs} / {match.oversPerInnings} overs
                </p>
              </div>

              {/* Run chase information */}
              {match.target != null && (
                <p className="mt-2 text-sm text-slate-200">
                  Target {match.target} ·{" "}
                  {Math.max(
                    0,
                    match.target - match.totalRuns
                  )}{" "}
                  runs needed
                </p>
              )}

              {/* Innings completion */}
              {match.inningsComplete && (
                <p className="mt-2 text-sm font-semibold text-emerald-200">
                  Innings complete ·{" "}
                  {match.endReason?.replaceAll("-", " ")}
                </p>
              )}

              {/* Free-hit indicator */}
              {match.freeHit && !match.inningsComplete && (
                <p className="mt-2 text-sm font-semibold text-amber-200">
                  Next delivery: free hit
                </p>
              )}
            </div>

            {/* Match statistics */}
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-700 bg-[#0b1b24] px-5 py-4 text-sm">
              <div>
                <div className="text-slate-400">
                  Run rate
                </div>

                <div className="mt-1 text-xl font-semibold tabular-nums">
                  {Number(match.runRate).toFixed(2)}
                </div>
              </div>

              <div>
                <div className="text-slate-400">
                  Legal balls
                </div>

                <div className="mt-1 text-xl font-semibold tabular-nums">
                  {match.legalBalls}
                </div>
              </div>
            </div>
          </div>

          {/* Recent deliveries */}
          <div className="mt-7 border-t border-slate-700/70 pt-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold">
                Recent deliveries
              </h3>

              <p className="text-xs text-slate-400">
                Latest sequence #{match.lastSeq}
              </p>
            </div>

            {balls.length === 0 ? (
              <p className="text-sm text-slate-300">
                No deliveries recorded yet.
              </p>
            ) : (
              <ul
                className="flex flex-wrap gap-3"
                aria-label="Recent ball outcomes"
              >
                {balls.map(ball => (
                  <li
                    key={ball.seq}
                    className={
                      "min-w-16 rounded-xl border px-3 py-2 text-center " +
                      ballColor(ball)
                    }
                  >
                    <p className="font-bold">
                      {ballLabel(ball)}
                    </p>

                    <p className="mt-1 text-[10px] opacity-80">
                      I{ball.innings} · {ball.over}.{ball.ball}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {status === "error" && (
            <p className="mt-4 text-xs text-amber-200">
              Showing the last successfully loaded score.
            </p>
          )}
        </div>
      )}
    </section>
    {match && <>
      <InningsIntelligence match={match} lines={lines} />
      <MatchInsights matchId={match.matchId} readyCount={readyCount} lines={lines} mergeLines={mergeLines} />
      <PredictionControls key={session?.user.id ?? "guest"} match={match} connection={connection} session={session} setSession={setSession} />
      <Leaderboard matchId={match.matchId} board={board} readyCount={readyCount} />
      <FanChat key={session?.user.id ?? "guest-chat"} matchId={match.matchId} readyCount={readyCount}
        messages={messages} mergeChat={mergeChat} session={session} setSession={setSession} />
    </>}
    </>
  );
}
