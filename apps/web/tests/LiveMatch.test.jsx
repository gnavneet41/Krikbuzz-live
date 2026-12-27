import { openingCard } from "@krikbuzz/shared/playerRecords.js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen
} from "@testing-library/react";

import App from "../src/App.jsx";
import LiveMatch from "../src/components/LiveMatch.jsx";
import AskTheMatch from "../src/components/AskTheMatch.jsx";

const match = (overrides = {}) => ({
  matchId: "demo",
  gameNumber: 1,
  inningsInGame: 1,
  innings: 1,
  totalRuns: 12,
  wickets: 1,
  legalBalls: 6,
  overs: "1.0",
  oversPerInnings: 20,
  runRate: 12,
  lastSeq: 6,
  target: null,
  inningsComplete: false,
  updatedAt: new Date().toISOString(),
  ...overrides
});

const ball = {
  seq: 6,
  innings: 1,
  over: 1,
  ball: 6,
  runs: 4,
  batRuns: 4,
  isLegal: true,
  extraType: "none",
  isWicket: false
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status });

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

let sockets;
beforeEach(() => {
  sockets = [];
  vi.stubGlobal("scrollTo",vi.fn());
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open",""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); };
  vi.stubGlobal("WebSocket", class {
    constructor(url) { this.url = url; sockets.push(this); }
    close(code = 1000) { this.onclose?.({ code }); }
    receive(frame) { this.onmessage?.({ data: JSON.stringify(frame) }); }
  });
});

function stub(matchData, balls = [ball]) {
  return vi.fn(async url => {
    if (url.endsWith("/leaderboard")) return json({ matchId: "demo", seq: 6, entries: [] });
    if (url.endsWith("/chat")) return json({ messages: [] });
    if (url.endsWith("/commentary")) return json({ lines: [] });
    if (url.endsWith("/health?details=1")) {
      return json({
        status: "ok",
        database: "connected"
      });
    }

    if (url.endsWith("/matches")) {
      return json({
        matches: matchData
      });
    }

    return json({ balls });
  });
}

test("reopens the last saved scorecard when the network is unavailable", async () => {
  vi.stubGlobal("fetch", stub([match()]));
  const online = render(<App />);
  await screen.findByText("12/1");
  online.unmount();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Offline")));
  render(<App />);
  await screen.findByText(/Showing the last saved scorecard/);
  expect(screen.getByText("12/1")).toBeTruthy();
  expect(sockets).toHaveLength(1);
});

test("voice input fills an editable question that uses the normal Ask route", async () => {
  let recorder;
  vi.stubGlobal("SpeechRecognition", class {
    start() { recorder = this; }
    abort() {}
  });
  const fetch = vi.fn().mockResolvedValue(json({ answer: "Rohit Sharma has 4 runs." }));
  vi.stubGlobal("fetch", fetch);
  render(<AskTheMatch matchId="demo" />);
  fireEvent.click(screen.getByRole("button", { name: "Use microphone" }));
  act(() => {
    recorder.onresult({ results: [[{ transcript: "Who is the top scorer?" }]] });
    recorder.onend();
  });
  expect(screen.getByRole("textbox", { name: "Match question" }).value).toBe("Who is the top scorer?");
  fireEvent.click(screen.getByRole("button", { name: "Ask" }));
  await screen.findByText("Rohit Sharma has 4 runs.");
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/matches/demo/ask"),
    expect.objectContaining({ body: JSON.stringify({ question: "Who is the top scorer?" }) }));
});

test("homepage renders live scoreboard", async () => {
  vi.stubGlobal("fetch", stub([match()]));

  render(<App />);

  expect(
    screen.getByRole("heading", {
      name: "Match centre"
    })
  ).toBeTruthy();

  await screen.findByText("12/1");

  expect(
    screen.getByText("Latest sequence #6")
  ).toBeTruthy();

  expect(screen.getByText("4", {selector:"li p"})).toBeTruthy();

  await screen.findByText(
    "API online · Database connected"
  );
});

test("renders sequence-linked fallback commentary and the verified answer", async () => {
  const fallback = stub([match()]);
  vi.stubGlobal("fetch", async (url, options) => url.endsWith("/ask")
    ? json({ answer: "The score is 12/1.", seq: 6, innings: 1 }) : fallback(url, options));
  render(<LiveMatch />);
  await screen.findByText("Waiting for the first commentary line.");
  act(() => sockets[0].receive({ type: "commentary", line: {
    matchId: "demo", seq: 6, text: "Dot ball. The score is 12/1.", source: "fallback"
  } }));
  expect(screen.getByText("Factual fallback")).toBeTruthy();
  act(() => sockets[0].receive({ type: "commentary", line: {
    matchId: "demo", seq: 6, text: "Verified line.", source: "gemini", status: "ready"
  } }));
  act(() => sockets[0].receive({ type: "commentary", line: {
    matchId: "demo", seq: 6, text: "Older fallback", source: "fallback", status: "pending"
  } }));
  expect(screen.getAllByText("Ball #6")).toHaveLength(1);
  expect(screen.getByText("Verified line.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:/Ask Krik AI/}));
  fireEvent.change(screen.getByLabelText("Match question"), { target: { value: "What is the score?" } });
  fireEvent.click(screen.getByRole("button", { name: "Ask" }));
  await screen.findByText("The score is 12/1. (Innings 1, sequence #6)");
});

test("chat shares the prediction login, shows a rate limit and merges approved socket duplicates", async () => {
  const fallback = stub([match()]);
  vi.stubGlobal("fetch", async (url, options) => {
    if (url.endsWith("/login")) return json({ token: "test", user: { id: "1", name: "Ada", role: "fan" } });
    if (url.endsWith("/chat") && options.method === "POST") return json({ retryAfter: 2 }, 429);
    return fallback(url, options);
  });
  render(<LiveMatch />);
  await screen.findByText("No messages yet.");
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@example.test" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password1" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  fireEvent.change(await screen.findByLabelText("Message"), { target: { value: "Good over" } });
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
  await screen.findByText(/Message limit reached/);
  expect(screen.getByRole("button", { name: "Send message" }).disabled).toBe(true);
  const frame = { type: "chat", message: { id: "1", matchId: "demo", name: "Ravi", message: "Nice shot", createdAt: new Date().toISOString() } };
  act(() => { sockets[0].receive(frame); sockets[0].receive(frame); });
  expect(screen.getAllByText("Nice shot")).toHaveLength(1);
});

test("applies live and replay frames once and resumes gaps from the contiguous cursor", async () => {
  vi.useFakeTimers();
  const fetchMock = stub([match()]);
  vi.stubGlobal("fetch", fetchMock);
  render(<LiveMatch />);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  const [first] = sockets;
  expect(first.url).toMatch(/ws\?matchId=demo&since=6$/);
  const frame = seq => ({ type: "ball", ball: {
    ...ball, matchId: "demo", seq, totalRuns: seq + 9, wickets: 1,
    legalBalls: seq, overs: "1.1", runRate: 12
  } });
  act(() => {
    first.receive({ type: "ready", since: 6 });
    first.receive(frame(7));
    first.receive(frame(7));
  });
  expect(screen.getByText("Connected")).toBeTruthy();
  expect(screen.getByText("16/1")).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  act(() => { first.receive(frame(9)); });
  expect(screen.getByText("Reconnecting")).toBeTruthy();
  expect(screen.getByText("Latest sequence #7")).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  const second = sockets[1];
  expect(second.url).toMatch(/since=7$/);
  act(() => {
    second.receive(frame(8));
    second.receive(frame(9));
    second.receive({ type: "ready", since: 9 });
  });
  expect(screen.getByText("18/1")).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(4);
  expect(fetchMock.mock.calls.filter(([url]) => !/\/(leaderboard|chat|commentary|intelligence)$/.test(url))).toHaveLength(3);
});

test("consecutive failures back off with jitter and unmount cancels the pending reconnect", async () => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.stubGlobal("fetch", stub([match()]));
  const { unmount } = render(<LiveMatch />);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  for (const [index, delay] of [375, 750, 1500].entries()) {
    act(() => sockets[index].close(1006));
    await act(async () => { await vi.advanceTimersByTimeAsync(delay - 1); });
    expect(sockets).toHaveLength(index + 1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(sockets).toHaveLength(index + 2);
  }
  act(() => sockets.at(-1).close(1006));
  unmount();
  await vi.advanceTimersByTimeAsync(30000);
  expect(sockets).toHaveLength(4);
});

test("empty match is shown explicitly", async () => {
  vi.stubGlobal("fetch", stub([]));

  render(<LiveMatch />);

  await screen.findByText(
    "Waiting for the demo match to start."
  );
});

test("retries a failed initial snapshot and reloads when a cursor is ahead", async () => {
  vi.useFakeTimers();
  const fetchMock = stub([match()]).mockRejectedValueOnce(new Error("offline"));
  vi.stubGlobal("fetch", fetchMock);
  render(<LiveMatch />);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(screen.getByText(/Match feed interrupted/)).toBeTruthy();
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(screen.getByText("12/1")).toBeTruthy();
  await act(async () => { sockets[0].close(4009); });
  expect(sockets).toHaveLength(2);
  expect(fetchMock.mock.calls.filter(([url]) => !/\/(leaderboard|chat|commentary|intelligence)$/.test(url))).toHaveLength(5);
});

test("recent deliveries remain consistent with scoreboard", async () => {
  vi.stubGlobal(
    "fetch",
    stub(
      [match()],
      [
        ball,
        {
          ...ball,
          seq: 7,
          runs: 6,
          batRuns: 6
        }
      ]
    )
  );

  render(<LiveMatch />);

  await screen.findByText("12/1");

  expect(
    screen.queryByText("6", {
      selector: "li p"
    })
  ).toBeNull();
});

test("detects when delivery sequence stops progressing", async () => {
  vi.useFakeTimers();

  vi.stubGlobal("fetch", stub([match()]));

  render(<LiveMatch />);

  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });

  act(() => sockets[0].receive({ type: "ready", since: 6 }));
  expect(screen.getByText("Connected")).toBeTruthy();

  await act(async () => {
    await vi.advanceTimersByTimeAsync(12000);
  });

  expect(
    screen.getByText("Waiting for new deliveries…")
  ).toBeTruthy();
});

test("recovers a missing delivery over REST before opening the next socket", async () => {
  vi.useFakeTimers();
  const fallback = stub([match()]);
  const nextBall = {...ball,matchId:"demo",seq:7,totalRuns:16,wickets:1,legalBalls:7,overs:"1.1",runRate:13};
  vi.stubGlobal("fetch", (url, options) => url.endsWith("since=6&limit=100") ? json({balls:[nextBall]}) : fallback(url,options));
  render(<LiveMatch/>);
  await act(async () => {await vi.advanceTimersByTimeAsync(0);});
  act(() => sockets[0].receive({type:"ball",ball:{...nextBall,seq:8}}));
  await act(async () => {await vi.advanceTimersByTimeAsync(501);});
  expect(sockets.at(-1).url).toMatch(/since=7$/);
  expect(screen.getByText("16/1")).toBeTruthy();
  act(() => window.dispatchEvent(new Event("offline")));
  expect(screen.getByText("Offline")).toBeTruthy();
  act(() => window.dispatchEvent(new Event("online")));
  expect(sockets.at(-1).url).toMatch(/since=7$/);
});

test.each(["admin","fan"])("restores a %s session and shows the appropriate simulator controls", async role => {
  sessionStorage.setItem("krikbuzz.session","fixture");
  const fallback = stub([match()]);
  vi.stubGlobal("fetch",(url,options) => url.endsWith("/me") ? json({user:{id:"test",name:"Test fan",role}}) : fallback(url,options));
  render(<LiveMatch/>);
  await screen.findByRole("button",{name:"Sign out"});
  expect(!!screen.queryByRole("button",{name:"Simulate one delivery"})).toBe(role === "admin");
});

test("signup reports duplicate email and supports password visibility",async () => {
  const fallback=stub([match()]);
  vi.stubGlobal("fetch",(url,options)=>url.endsWith("/signup") ? json({error:"Email already registered"},409) : fallback(url,options));
  render(<LiveMatch/>);
  await screen.findByText("12/1");
  fireEvent.click(screen.getByRole("button",{name:"Register as a fan"}));
  for (const [label,value] of [["Name","Ravi"],["Email","ravi@example.test"],["Password","test-password"]]) {
    fireEvent.change(screen.getByLabelText(label),{target:{value}});
  }
  fireEvent.click(screen.getByRole("button",{name:"Show password"}));
  expect(screen.getByLabelText("Password").type).toBe("text");
  fireEvent.click(screen.getByRole("button",{name:"Create account"}));
  await screen.findByRole("alert",{});
  expect(screen.getByText("Email already registered")).toBeTruthy();
});

test("shows moderation feedback and retains a rejected draft",async () => {
  sessionStorage.setItem("krikbuzz.session","fixture");
  const fallback=stub([match()]);
  vi.stubGlobal("fetch",(url,options)=>url.endsWith("/me") ? json({user:{id:"1",role:"fan",name:"Fan"}}) :
    url.endsWith("/chat") && options.method === "POST" ? json({error:"Moderation blocked"},422) : fallback(url,options));
  render(<LiveMatch/>);
  const composer=await screen.findByLabelText("Message");
  fireEvent.change(composer,{target:{value:"Please review"}});
  fireEvent.click(screen.getByRole("button",{name:"Send message"}));
  await screen.findByText(/Message blocked by moderation/);
  expect(composer.value).toBe("Please review");
  expect(screen.queryByRole("list",{name:"Recent chat messages"})).toBeNull();
});

test("retains unsupported questions for editing and retries",async () => {
  const fallback=stub([match()]);
  vi.stubGlobal("fetch",(url,options)=>url.endsWith("/ask") ? json({error:"Question unsupported"},422) : fallback(url,options));
  render(<LiveMatch/>);
  await screen.findByRole("button",{name:/Ask Krik AI/}).then(button=>fireEvent.click(button));
  const input=await screen.findByLabelText("Match question");
  fireEvent.change(input,{target:{value:"Who is the captain?"}});
  fireEvent.click(screen.getByRole("button",{name:"Ask"}));
  await screen.findByText("Question unsupported");
  expect(input.value).toBe("Who is the captain?");
  expect(screen.getByRole("button",{name:"Retry question"})).toBeTruthy();
});

test("fan can correct a failed login by registering and then sign out",async () => {
  const fallback=stub([match()]);
  vi.stubGlobal("fetch",(url,options)=>{
    if(url.endsWith("/login")) return json({error:"Invalid credentials"},401);
    if(url.endsWith("/signup")) return json({token:"fixture",user:{id:"42",name:"Ravi",role:"fan"}},201);
    return fallback(url,options);
  });
  render(<LiveMatch/>);
  await screen.findByText("12/1");
  fireEvent.change(screen.getByLabelText("Email"),{target:{value:"ravi@example.test"}});
  fireEvent.change(screen.getByLabelText("Password"),{target:{value:"test-password"}});
  fireEvent.click(screen.getByRole("button",{name:"Sign in"}));
  await screen.findByText("Invalid credentials");
  fireEvent.click(screen.getByRole("button",{name:"Register as a fan"}));
  fireEvent.change(screen.getByLabelText("Name"),{target:{value:"Ravi"}});
  fireEvent.click(screen.getByRole("button",{name:"Create account"}));
  fireEvent.click(await screen.findByRole("button",{name:"Sign out"}));
  expect(sessionStorage.getItem("krikbuzz.session")).toBeNull();
});

test("named scorecard applies a committed boundary and survives duplicate replay",async () => {
  const card=openingCard(1);
  vi.stubGlobal("fetch",stub([match({fixtureName:"India vs New Zealand",playerCard:card,lastSeq:0,legalBalls:0,totalRuns:0,wickets:0})],[]));
  render(<LiveMatch/>);
  await screen.findByText("India vs New Zealand");
  const frame={type:"ball",seq:1,ball:{...ball,seq:1,matchId:"demo",striker:"Rohit Sharma",bowler:"Trent Boult",
    totalRuns:4,wickets:0,legalBalls:1,overs:"0.1",runRate:24}};
  act(()=>{sockets[0].receive(frame);sockets[0].receive(frame);});
  fireEvent.click(screen.getByRole("button",{name:"Scorecard & insights"}));
  const row=screen.getByText("Rohit Sharma",{selector:"th"}).closest("tr");
  expect(Array.from(row.querySelectorAll("td"),cell=>cell.textContent)).toEqual(["4","1","400.0","1","0"]);
});

test("opens a dedicated account screen and keeps the match socket alive", async () => {
  vi.stubGlobal("fetch",stub([match()]));
  render(<LiveMatch/>);
  await screen.findByText("12/1");
  const active = sockets[0];
  window.history.replaceState(null,"","#account");
  act(()=>window.dispatchEvent(new HashChangeEvent("hashchange")));
  expect(screen.getByRole("heading",{name:"Fan clubhouse"})).toBeTruthy();
  expect(screen.getByRole("button",{name:"Sign in"})).toBeTruthy();
  expect(sockets).toEqual([active]);
  window.history.replaceState(null,"",window.location.pathname);
});
