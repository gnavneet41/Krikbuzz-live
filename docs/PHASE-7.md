# Enhanced Phase 7 · Cricket match intelligence

## Completion checklist

- [x] Stored, sequence-bounded context for each commentary job
- [x] Immediate factual commentary and an in-place AI update for the same delivery
- [x] Persistent over summaries, including a distinct partial-innings finish
- [x] Current innings chart, recent scoring windows, chase equation and key moments
- [x] Suggested Ask questions, verified answers and explicit unavailable-statistic responses
- [x] Durable jobs, atomic claims, reclaimable leases, bounded retry and quota cooldown
- [x] Mocked Gemini tests, regression suite, frontend build and local smoke checks
- [ ] Individual player tracking and AI spotlight require separate match-engine approval

## Implementation and contracts

The existing simulator already persisted each ball and scoreboard update together, used a MongoDB lease for automatic writers, and broadcast committed deliveries. The original Phase 7 worker produced one final commentary line asynchronously. The enhanced transaction creates a pending factual line alongside the ball. At over and innings boundaries it also persists the summary. The simulator performs no network calls to Gemini.

The original unique index on (matchId, seq) provides one job and one summary slot per ball. The commentary worker claims up to twelve jobs using a token and an expiry. It processes one batch at a time per process. Each write checks the token. On a crash an expired lease permits another worker to resume; a provider call interrupted before its result was stored may be repeated. Recent jobs and the oldest eligible job are both considered. Startup scans stored balls in pages, seeds missing records, and adds verified over metadata to older records. The scan preserves previously published commentary text.

For each claimed sequence the server reads the same innings up to that sequence, including the delivery itself. Gemini selects outcome, context and optional over-analysis indices in one structured batch. The server validates each index against that delivery and renders the statistical values. An invalid selection keeps the factual line. The default maximum is three attempts. Temporary errors use increasing delays. HTTP 429 honors the provider retry hint, and repeated temporary failures pause the worker. Missing credentials still permit factual commentary and statistics.

- `POST /api/matches/:id/ask` retains `{ question }` and `{ answer, innings, seq }`. Questions are limited to supported phrasing and classified by Gemini. Only a matching allowlisted intent reaches server-controlled statistics. Unanswerable questions or insufficient observations return 422; an unavailable classifier returns 503.
- `GET /api/matches/:id/intelligence` returns the current innings snapshot, sequence, over series, three- and five-over windows, chase equation, recent outcomes and key moments.
- `GET /api/matches/:id/commentary` returns the most recent 20 factual or enhanced lines. It includes sequence, innings, over, badge, processing status, source and any over summary.
- Existing `ball`, `ready` and `commentary` socket frames remain in use. The client merges lines by sequence, refreshes on reconnect, and preserves completed rows if an older pending snapshot arrives. Pause timeline freezes the visible list for reading. Socket fan-out retains the single-backend deployment boundary from Phase 4.

## Statistical definitions

The chart includes the current partial over. Completed-over comparisons exclude that partial over. A legal delivery with zero runs counts as a dot, including a scoreless wicket. Boundary frequency counts fours and sixes off the bat per delivery. Wicket frequency uses the same all-deliveries denominator. Dot percentage uses legal deliveries. Extras include wides, no-balls, byes and leg-byes. A wide or no-ball contributes runs without using a legal delivery.

Three- and five-over questions require that many completed overs. The UI labels shorter windows as awaiting data. Tied most expensive or economical completed overs are all reported. Recent wickets use the last six delivery events. An over of 15 or more runs is marked expensive; a dot streak is marked on its third successive delivery and a boundary streak on its second. Milestones are recorded by detecting the first crossing of 50, 100, 150 and 200 within the innings. Timelines are derived from immutable deliveries, so reloading does not add duplicate events.

Chase rate uses runs needed times six divided by unused legal deliveries. A successful chase has zero required rate. When an unsuccessful innings ends, required rate is unavailable. The chase panel explicitly labels unused legal balls, including balls left unused at an early finish.

## Windows verification

Use Node 24 and run these commands from PowerShell:

```powershell
Set-Location 'E:\Accio\react\krikbuzz-live'
node --version
npm.cmd test
npm.cmd run lint
npm.cmd run build
$env:SIMULATOR_SMOKE_PORT = '35762'
npm.cmd run test:simulator:smoke
```

The test databases are temporary MongoDB replica sets. To run the tests with an already installed MongoDB binary, set `$env:MONGOMS_SYSTEM_BINARY = (Get-Command mongod).Source` before running the suite.

For interactive verification, run `npm.cmd run dev` from the same directory, or use the already-running app. Open http://localhost:3000. Watch a new sequence appear immediately and update once Gemini completes. Pause and resume the timeline. On a completed over, compare its chart bar with the summary card. During a chase, compare the target and remaining runs with the scoreboard. Refresh or reconnect and check that each sequence appears once.

```powershell
$api = 'http://localhost:5000/api/matches/demo'
Invoke-RestMethod "$api/intelligence" | ConvertTo-Json -Depth 5
(Invoke-RestMethod "$api/commentary").lines | Select-Object -First 5 seq,status,source,fallbackReason,text
Invoke-RestMethod "$api/ask" -Method Post -ContentType 'application/json' -Body '{"question":"Match summary"}'
```

Other supported examples include “How many runs are needed?”, “Remaining balls”, “Last five overs”, “Most economical over”, “Total boundaries”, “Recent wickets” and “Dot-ball streak”. Try a player question to verify the 422 refusal.

## Backend settings

Keep `GEMINI_API_KEY` in the server environment. `GEMINI_MATCH_MODEL` retains its existing default of `gemini-3.1-flash-lite`. The new optional `GEMINI_MATCH_TIMEOUT_MS` defaults to 12000 and accepts 500–60000. These settings apply to match intelligence. Chat moderation retains its existing settings.

## File inventory for this enhancement

| Area | Files |
|---|---|
| New statistics and tests | `apps/server/src/services/inningsStats.js`, `apps/server/tests/inningsStats.test.js` |
| Persistence and worker | `apps/server/src/models/Commentary.js`, `apps/server/src/services/matchService.js`, `apps/server/src/services/commentaryWorker.js` |
| AI, API and configuration | `apps/server/src/services/matchAi.js`, `apps/server/src/routes/matchRoutes.js`, `apps/server/src/config/env.js`, `apps/server/.env.example` |
| New frontend panel | `apps/web/src/components/InningsIntelligence.jsx` |
| Frontend integration | `apps/web/src/components/LiveMatch.jsx`, `apps/web/src/components/MatchInsights.jsx`, `apps/web/src/hooks/useLiveMatch.js`, `apps/web/eslint.config.mjs` |
| Regression and smoke coverage | `apps/server/tests/predictions.test.js`, `apps/server/tests/simulator.test.js`, `apps/server/tests/helpers/simulatorSmoke.js`, `apps/web/tests/LiveMatch.test.jsx` |
| Delivery notes | `docs/PHASE-7.md` |

## Verification record

The final Node 24 regression run passed 64 server and 15 frontend tests (79 total). ESLint and the Vite production build passed. The standalone two-process smoke test measured delivery intervals of 2490 and 2518 milliseconds and resumed through sequences 4 and 5 after graceful and abrupt restarts. Local HTTP checks reached the frontend and intelligence API. At sequence 11806 the chart bars summed to 117, matching the innings total. The live provider reported a commentary quota limit and Ask returned AI_UNAVAILABLE. Successful AI processing, quota recovery and validated answers were verified with mocked Gemini responses.

## Player tracking approval

### December 25 verification

All 79 tests passed again (64 server, 15 web), along with lint and the production build. The isolated two-process smoke test recorded intervals of 2478 and 2507 milliseconds and recovered after graceful and abrupt restarts. After starting the local API, the chart total matched the stored 129 runs at sequence 13159. The live Ask endpoint successfully classified “Match summary” and returned innings 108 at 129/4 after 10.4 overs, sequence 13160.

### Proposed engine extension

The stored balls carry innings totals, wickets and extras. There are no batter, non-striker or bowler identities, dismissal types or partnership records. Player tracking would require roster and lineup data, persistent striker and non-striker state, bowler selection and over changes, dismissal attribution, batting-order progression and delivery-level player references written atomically with each score. A versioned rollout could start at a new innings and leave earlier deliveries explicitly unattributed. Implementation requires approval.
