import { fixture } from "@krikbuzz/shared/playerRecords.js";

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

export default function LiveScoreboard({ match, balls, status, waiting, connection }) {
  const teams = match?.fixtureName ? fixture(match.innings) : null;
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

    <section
      aria-labelledby="live-score-heading"
      id="live" className="scoreboard overflow-hidden rounded-3xl border border-slate-700 bg-[#10232c]"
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
          {message === "Connected" ? <><span className="signal"/>Live · <span>Connected</span></> : message}
          {message !== connection && <span className="ml-2">{connection}</span>}
        </p>
      </div>

      {!match ? (
        <div aria-busy={status === "loading"} className="px-6 py-12 text-center text-slate-300">
          {status === "error"
            ? "Unable to load the match. Check that the simulator and database are running."
            : "The score will appear as soon as the match is available."}
        </div>
      ) : (
        <div className="p-6 sm:p-8">

          {/* Match score */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 grow">
              <p className="text-xs font-semibold uppercase tracking-widest text-emerald-300">
                {match.fixtureName ? "Simulated match" : "Demo match"} · Game {match.gameNumber} ·
                Innings {match.inningsInGame}
              </p>

              <div className="score-duel">
                <div>
                  {teams && <p>{teams.batting.name} · Batting</p>}
                  <strong key={match.lastSeq} className="score-value">{match.totalRuns}/{match.wickets}</strong>
                  <span>{match.overs} / {match.oversPerInnings} ov</span>
                </div>
                {teams && <>
                  <small className="versus">VS</small>
                  <div>
                    <p>{teams.fielding.name}</p>
                    {match.target == null ? <span>Yet to bat</span> : <>
                      <strong>{match.target - 1}</strong>
                      <span>First innings</span>
                    </>}
                  </div>
                </>}
              </div>

              {/* Run chase information */}
              {match.target != null && (
                <p className="chase-strip">
                  Target {match.target} ·{" "}
                  {Math.max(
                    0,
                    match.target - match.totalRuns
                  )}{" "}
                  runs needed · {match.inningsComplete ? 0 : Math.max(0, match.oversPerInnings * 6 - match.legalBalls)} balls remaining
                  {!match.inningsComplete && match.legalBalls < match.oversPerInnings * 6 && <> · Required rate {((match.target - match.totalRuns) * 6 / (match.oversPerInnings * 6 - match.legalBalls)).toFixed(2)}</>}
                </p>
              )}

              {/* Innings completion */}
              {match.inningsComplete && (
                <p className="mt-2 text-sm font-semibold text-emerald-200">
                  Innings complete ·{" "}
                  {match.endReason?.replaceAll("-", " ")}
                  {match.target != null && (match.totalRuns >= match.target ? " · " + (match.fixtureName ? fixture(match.innings).batting.name : "Chasing side") + " wins" : match.totalRuns === match.target - 1 ? " · Match tied" : " · " + (match.fixtureName ? fixture(match.innings).fielding.name : "Defending side") + " wins")}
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

          {match.fixtureName && <div className="mt-4 border-t border-slate-700 pt-3">
            <h3 className="font-bold">Players at the crease</h3>
            {match.playerCard && !match.inningsComplete ? <>
              {[match.playerCard.striker, match.playerCard.partner].map((index,i) => {
                const row = match.playerCard.batters[index];
                return <p key={index}><strong>{row.name}</strong> · {i ? "Non-striker" : "On strike"} · {row.runs} runs ({row.legalBalls} legal balls) · SR {row.legalBalls ? (row.runs*100/row.legalBalls).toFixed(1) : "—"}</p>;
              })}
              {(() => {
                const b = match.playerCard.bowlers[Math.floor(match.legalBalls/6)%match.playerCard.bowlers.length];
                return <p><strong>{b.name}</strong> · Bowling · {b.wickets}/{b.runs} · Economy {b.legalBalls ? (6*b.runs/b.legalBalls).toFixed(2) : "—"}</p>;
              })()}
            </> : <p>{match.inningsComplete ? "Innings complete." : "Player figures begin next innings. This innings started before player tracking."}</p>}
            <details><summary>Playing XIs</summary>{[fixture(match.innings).batting, fixture(match.innings).fielding].map(team =>
              <p key={team.name}><strong>{team.name}</strong> · {team.xi.join(", ")}</p>)}</details>
          </div>}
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

          {(status === "error" || connection !== "Connected") && (
            <p className="mt-4 text-xs text-amber-200">
              Showing the last successfully loaded score.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
