# Phase 8 · Match centre

The original frontend placed an introductory hero above a scoreboard and a single column of match tools. It already supported live balls, JWT login, predictions, chat, commentary and an innings chart. The new dashboard puts the score first, groups commentary and scorecard into switchable views, and places fan tools alongside the match on wide screens. Five mobile navigation links jump directly to their sections.

## Implementation inventory

| Area | Created | Updated |
| --- | --- | --- |
| Web composition | | `apps/web/src/App.jsx`, `apps/web/src/index.css` |
| Components under `apps/web/src/components/` | `LiveScoreboard.jsx`, `AccountForm.jsx`, `AskTheMatch.jsx`, `AdminControls.jsx` | `LiveMatch.jsx`, `Connection.jsx`, `MatchInsights.jsx`, `InningsIntelligence.jsx`, `PredictionControls.jsx`, `Leaderboard.jsx`, `FanChat.jsx` |
| Network and state | | `apps/web/src/hooks/useLiveMatch.js`, `apps/web/src/hooks/useWebSocket.js`, `apps/web/src/services/matchApi.js` |
| Server integration | | `apps/server/src/routes/matchRoutes.js`, `apps/server/src/services/predictionService.js` |
| Verification | | `apps/web/tests/LiveMatch.test.jsx`, `apps/server/tests/predictions.test.js`, `apps/web/eslint.config.mjs` |
| Handoff | `docs/PHASE-8.md` | |

## Data flow and acceptance matrix

| Requirement | Implementation and verification |
| --- | --- |
| M1 · Accounts | Signup/login use the existing bearer contract. The tab stores the token in session storage and restores identity through `/auth/me`. The server checks the role on protected actions. UI tests cover account creation, login errors, password visibility, logout and restored fan/admin sessions. |
| M2 · Score and scorecard | The scoreboard uses the match snapshot followed by committed ball fields. Chase calculations use legal deliveries. The innings statistics view refreshes on completed overs and innings changes, displays its sequence, and offers a text breakdown of the chart. |
| M3 · Live feed | A single socket belongs to the match view. Hydration bounds recent balls to the snapshot sequence. Duplicate frames are ignored. A gap triggers a bounded REST catch-up followed by socket replay. The server ready marker gates connected status. Offline events cancel pending work. Tests exercise reconnect, cleanup, handoff and 50 server clients. |
| M4 · Predictions and standings | Authenticated prediction history returns up to 40 personal records. The UI shows recent receipts, actual over totals, settlement points and locked targets. Leaderboard pages hold 50 rows and use server ranks and IDs to identify the signed-in fan. Server tests check authenticated result isolation and settlement. |
| M5 · Chat | The client merges recent REST history and socket messages by ID, follows the latest messages when the reader is near the bottom and offers a new-message control otherwise. Blocked drafts stay editable. Rate limiting, moderation feedback and duplicate events have automated coverage. |
| M6 · AI | The scoreboard updates independently of AI. Commentary merges by sequence, supports pause, key-event filtering and exclusive-cursor history pages. Ask keeps 20 local turns, sends only the current question and displays the verified answer or server refusal. Tests use mocked Gemini. |
| M7 · Accessibility and layout | Semantic sections, labeled controls, a skip link, visible keyboard focus, touch navigation, text feed status and reduced motion. Browser checks covered 320, 375, 768, 1024 and 1440 CSS pixels. |

## API additions

- `GET /api/matches/:id/predictions` requires a fan bearer token and scopes the response to that user. Completed-over totals come from committed balls.
- `GET /api/matches/:id/commentary?before=<seq>` returns up to 20 older lines with stored ball coordinates. Omitting the cursor returns recent lines.
- Leaderboard entries include a user ID so fans with identical display names can be distinguished. Existing routes and WebSocket frame types remain available.

## Run locally in PowerShell

Use Node.js 24 or later and the project's existing backend environment. From a fresh checkout, install the locked dependencies with `npm.cmd ci`. On this machine the cached Node 24 binary can be selected for the current shell if the global version is older.

```powershell
Set-Location 'E:\Accio\react\krikbuzz-live'
$node24 = "$env:LOCALAPPDATA\npm-cache\_npx\387698761821791d\node_modules\node\bin"
if (Test-Path "$node24\node.exe") { $env:Path = "$node24;$env:Path" }
node --version
npm.cmd run dev
```

Open the match centre at `http://localhost:3000`. Express listens on port 5000. To run verification in a second shell with Node 24 selected:

```powershell
$env:MONGOMS_SYSTEM_BINARY = (Get-Command mongod).Source
npm.cmd test
npm.cmd run lint
npm.cmd run build
```

The MongoDB test suites start isolated replica sets. `MONGOMS_SYSTEM_BINARY` selects the installed MongoDB executable. The frontend uses the existing public `VITE_API_URL` variable. For separate Vercel and Render origins, set it to the HTTPS backend URL ending in `/api` before building and allow the exact frontend origin on the server. The socket URL uses the API host and switches to WSS for HTTPS. No new secrets or environment variables are required.

## Verification and limitations

- Headless Edge rendered the score at all five widths with no document-level horizontal overflow. Bottom navigation appeared at 320 and 375 pixels. The scorecard chart and its text alternative loaded against the real Express server and an isolated MongoDB replica set.
- An earlier live-server smoke check observed the score sequence advance and received an Ask response containing an answer, innings and sequence. Authenticated writes and moderation were exercised with isolated accounts and mocked provider responses.
- The demo uses fixed India and New Zealand simulation XIs. Committed deliveries record the striker, non-striker and bowler. The match snapshot includes batting and bowling figures for the current innings and retains the first innings during the chase. An innings already under way at upgrade keeps its aggregate score and starts player tracking at the next innings boundary. Career totals, partnerships and a count of exact predictions are unavailable. The leaderboard identifies the current fan on their loaded page. Prediction receipts show the latest eight rows from the bounded history. The AI panel has no server-side conversation memory.
- The simulator and broadcasts continue to use the existing single-server architecture. Multi-instance event distribution, production deployment and assistive-technology device testing were outside this verification run.

## Completion checklist

- [x] Public live scoreboard, scoreboard recovery and source-labeled commentary
- [x] Fan account, predictions, standings, persistent chat and grounded questions
- [x] Role-gated manual delivery control
- [x] Browser checks across all five requested sizes
- [x] Backend and frontend regression suites, lint and production build
