import { useEffect, useRef, useState } from "react";
import { useLiveMatch } from "../hooks/useLiveMatch.js";
import LiveScoreboard from "./LiveScoreboard.jsx";
import FanChat from "./FanChat.jsx";
import MatchInsights from "./MatchInsights.jsx";
import InningsIntelligence from "./InningsIntelligence.jsx";
import PredictionControls from "./PredictionControls.jsx";
import Leaderboard from "./Leaderboard.jsx";
import AccountForm from "./AccountForm.jsx";
import AdminControls from "./AdminControls.jsx";
import { requestJson } from "../services/matchApi.js";
import AskTheMatch from "./AskTheMatch.jsx";
import WicketAlerts from "./WicketAlerts.jsx";

const destinations = [["live","Live"],["predict","Predict"],["standings","Leaderboard"],["chat","Chat"],["ask","Ask"]];
export default function LiveMatch() {
  const feed = useLiveMatch();
  const { match, balls, connection, board, readyCount, messages, mergeChat, lines, mergeLines } = feed;
  const [session, setSession] = useState(null);
  const [savedToken] = useState(() => sessionStorage.getItem("krikbuzz.session"));
  useEffect(() => {
    if (!savedToken) return;
    const controller = new AbortController();
    requestJson("/auth/me", {signal:controller.signal, headers:{Authorization:"Bearer "+savedToken}})
      .then(({user}) => { if (user?.id && !controller.signal.aborted && sessionStorage.getItem("krikbuzz.session") === savedToken) setSession({token:savedToken,user}); })
      .catch(error => { if (error.status === 401 && sessionStorage.getItem("krikbuzz.session") === savedToken) sessionStorage.removeItem("krikbuzz.session"); });
    return () => controller.abort();
  },[savedToken]);
  function changeSession(next) {
    setNotification(next ? "Signed in as "+next.user.name+"." : "Signed out.");
    if (next) sessionStorage.setItem("krikbuzz.session",next.token);
    else sessionStorage.removeItem("krikbuzz.session");
    setSession(next);
  }
  const [notification,setNotification] = useState("");
  useEffect(() => {
    const expired = event => {
      if (sessionStorage.getItem("krikbuzz.session") !== event.detail) return;
      sessionStorage.removeItem("krikbuzz.session");
      setSession(null);
      setNotification("Your session expired. Sign in again to continue.");
    };
    window.addEventListener("krikbuzz:expired",expired);
    return () => window.removeEventListener("krikbuzz:expired",expired);
  },[]);
  const readView = () => {
    const hash = window.location.hash.slice(1);
    if (hash === "fan-sign-in") return "account";
    return ["predict","standings","chat","ask","scorecard","live","account"].includes(hash) ? hash : "overview";
  };
  const assistant = useRef(null);
  const assistantTrigger = useRef(null);
  const [view,setView] = useState(readView);
  useEffect(() => {
    const navigate = () => {setView(readView()); window.scrollTo?.({top:0});};
    window.addEventListener("hashchange",navigate);
    return () => window.removeEventListener("hashchange",navigate);
  },[]);
  const labels = {overview:"Overview",live:"Live match centre",scorecard:"Scorecard",predict:"Predictions",standings:"Leaderboard",chat:"Fan chat",ask:"Ask the Match",account:session ? "My profile" : "Sign in"};
  const [tab, setTab] = useState("Commentary");
  return <>
    <a className="skip" href="#live">Skip to scoreboard</a>
    <header className="mast"><div className="shell mast-inner">
      <a href="#overview" aria-label="Krikbuzz Live home" className="brand"><i aria-hidden="true">ϟ</i> Krikbuzz <em>Live</em></a>
      <nav aria-label="Match navigation">{[["Matchday",["overview","live","scorecard"]],["Fan zone",["predict","standings","chat","account"]]].map(([group,ids]) =>
        <div className="rail-group" key={group}><span>{group}</span>{ids.map(id =>
          <a key={id} aria-current={view===id ? "page" : undefined} href={"#"+id}>{labels[id]}</a>)}</div>)}</nav>
      <span className="header-feed" aria-label="Match connection">{connection === "Connected" ? "● Live feed" : connection+" feed"}</span>
      <a className="profile" href="#account">{session?.user.name || "Fan sign in"}</a>
    </div></header>
    <main className="shell matchday" data-view={view}>
      <div className={"page-title fixture-banner" + (view === "overview" && match?.fixtureName ? " fixture-feature" : "")}><div><span>Matchday / {labels[view]}</span><h1>{view==="overview" ? <>{match?.fixtureName || "Match centre"}</> : labels[view]}</h1>
        {match && <p>{view === "overview" ? "Simulated match" : match.fixtureName || "Demo match"} · Game {match.gameNumber} · Innings {match.inningsInGame}</p>}
        {view === "overview" && match?.fixtureName && <a className="match-cta" href="#live">Open match centre →</a>}</div></div>
      {!match && view !== "account" && <LiveScoreboard {...feed} />}
      {notification && <div role="status" className="toast">{notification}<button aria-label="Dismiss notification" onClick={()=>setNotification("")}>×</button></div>}
      {feed.status === "offline" && <p role="status">Showing the last saved scorecard. Reconnecting…</p>}
      {view === "account" && <section className="panel account-screen" aria-labelledby="account-title">
        <h2 id="account-title">{session ? session.user.name : "Fan clubhouse"}</h2>
        {session ? <>
          <p className="capitalize">{session.user.role} account</p>
          <button className="match-cta" onClick={()=>changeSession(null)}>Sign out</button>
          <WicketAlerts key={session.user.id} token={session.token} />
          {match && session.user.role === "admin" && <AdminControls matchId={match.matchId} session={session} setSession={changeSession}/>}
        </> : <AccountForm setSession={changeSession}/>}
      </section>}
      {match && <div className="dashboard" hidden={view === "account"}>
        <div className="coverage"><LiveScoreboard {...feed}/><div className="section-switch" aria-label="Match content">{["Commentary","Scorecard & insights"].map(name =>
          <button key={name} aria-pressed={tab===name} onClick={() => setTab(name)}>{name}</button>)}</div>
          {view === "overview" && balls.length > 0 && <section className="panel momentum">
            <h2>Recent scoring momentum</h2>
            <div className="momentum-bars" role="group" aria-label="Runs from recent deliveries">
              {balls.filter(ball=>ball.innings===match.innings).map(ball=>
                <div key={ball.seq} aria-label={ball.runs+" runs on delivery "+ball.seq}>
                  <b>{ball.isWicket ? "W" : ball.runs}</b>
                  <span data-wicket={ball.isWicket} aria-hidden="true" style={{height:Math.max(4,Math.min(ball.runs,8)*8)}}/>
                  <small>{ball.over}.{ball.ball}</small>
                </div>)}
            </div>
          </section>}
          <div className="timeline" hidden={view==="scorecard" || tab !== "Commentary"}><MatchInsights matchId={match.matchId} readyCount={readyCount} lines={lines} mergeLines={mergeLines} /></div>
          {(view==="scorecard" || tab !== "Commentary") && <InningsIntelligence match={match} lines={lines} />}
          {view === "ask" && <div id="ask"><AskTheMatch matchId={match.matchId} /></div>}
        </div>
        <aside>
          <div id="predict"><PredictionControls key={session?.user.id ?? "guest"} restoreHistory readyCount={readyCount} match={match} connection={connection} session={session} setSession={changeSession} /></div>
          <div id="standings"><Leaderboard matchId={match.matchId} board={board} readyCount={readyCount} user={session?.user} /></div>
          <div id="chat"><FanChat key={session?.token ?? "guest"} matchId={match.matchId} readyCount={readyCount}
            messages={messages} mergeChat={mergeChat} session={session} setSession={changeSession} /></div>
          {session?.user.role === "admin" && <AdminControls matchId={match.matchId} session={session} setSession={changeSession} />}
        </aside>
      </div>}
    </main>
    {match && <>
      {view !== "ask" && <button ref={assistantTrigger} className="ask-shortcut match-cta" onClick={()=>assistant.current.showModal()}>✦ Ask Krik AI</button>}
      <dialog ref={assistant} className="ask-dialog" aria-labelledby="assistant-heading"
        onClose={()=>assistantTrigger.current?.focus()}>
        <div className="assistant-heading"><h2 id="assistant-heading">✦ Ask Krik AI</h2>
          <button type="button" aria-label="Close assistant" onClick={()=>assistant.current.close()}>×</button>
        </div>
        <AskTheMatch matchId={match.matchId} compact/>
      </dialog>
    </>}
    <nav className="mobile-nav" aria-label="Mobile match navigation">{destinations.map(([id,label]) =>
      <a key={id} href={"#"+id}>{label}</a>)}</nav>
  </>;
}
