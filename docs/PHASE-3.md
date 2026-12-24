# Phase 3 — Cricket simulator and persistent live score

## Upgrade and launch on Windows

Extract the complete Phase 3 archive into a fresh directory. Preserve Phase 2 .env and .env.local files and copy them privately into the new project. Merge local customizations before replacing existing files.

```powershell
Expand-Archive -LiteralPath .\krikbuzz-live-phase3-react.zip -DestinationPath .\phase3
Set-Location .\phase3\krikbuzz-live
npm ci
notepad .\apps\server\.env
```

Keep the Phase 2 MongoDB URI, JWT secret and admin configuration. If beginning from scratch, copy the example environment files and follow docs/PHASE-2.md to configure Atlas and the initial admin. Add these variables if absent:

```dotenv
SIMULATOR_ENABLED=true
BALL_INTERVAL_MS=2500
OVERS_PER_INNINGS=20
```

Atlas (or the included local replica set) and JWT configuration are required for database-backed functionality. The default is a continuous T20 demo. OVERS_PER_INNINGS is used only when the match is first created; changing it later will not reset existing data. SIMULATOR_ENABLED=false is a diagnostic switch for disabling the automatic loop; manual admin simulation still works. Keep it true for evaluation and deployment.

```powershell
npm test
npm run lint
npm run build
npm run dev
```

In a second terminal:

```powershell
$base = 'http://localhost:5000/api'
Invoke-RestMethod "$base/health"
$m1 = (Invoke-RestMethod "$base/matches").matches[0]
$m1 | ConvertTo-Json -Depth 5
Start-Sleep -Seconds 8
$m2 = (Invoke-RestMethod "$base/matches").matches[0]
$m2.lastSeq - $m1.lastSeq
(Invoke-RestMethod "$base/matches/demo/balls?since=$($m1.lastSeq)").balls | Format-Table seq, innings, over, ball, runs, extras, isLegal, overs, totalRuns, wickets, runRate
```

Expect an increase in sequence numbers (normally 3 or 4 over eight seconds on a healthy database), contiguous stored balls and updated score. Stop the backend with Ctrl+C and restart it, then query again. The new lastSeq will be higher and the previous balls will still exist. A sudden crash may leave an eight-second database lease to expire before automatic delivery resumes.

## Exact API paths and response shapes

No prior payload schemas were specified for the match endpoints, so these are the new Phase 3 response shapes. The Phase 2 auth contracts are unchanged.

- GET /api/matches — HTTP 200 with { matches: [match] }. Match includes matchId, status, innings, gameNumber, inningsInGame, lastSeq, totalRuns, wickets, legalBalls, overs, runRate, overRuns, overStarted, oversPerInnings, freeHit, target, inningsComplete, endReason, createdAt, updatedAt. Internal lease fields and MongoDB internal IDs are omitted.
- GET /api/matches/demo/balls?since=0 — HTTP 200 with { matchId, balls, lastSeq, nextSince, hasMore }. Ball rows include all requested fields, the legal-ball count, calculated overs/runRate, batting runs, the extras category, wicket flag, target, free-hit flags, overRuns, overComplete, inningsComplete, endReason, createdAt and updatedAt.
- Optional limit query parameter can be 1–1000 (default 1000). since is exclusive and nonnegative. Continue with nextSince while hasMore is true. lastSeq represents the committed sequence watermark captured for that HTTP page, which may advance on later pages.
- POST /api/matches/demo/simulate — HTTP 200 with { ball, match }, one additional randomly generated delivery committed immediately. Use Authorization: Bearer ADMIN_TOKEN. It never starts a second timer. Guest receives 401, fan 403. Unrecognized match ID 404, invalid pagination 400, unavailable database 503. No request body is needed.

Example PowerShell admin test (use your existing Phase 2 admin credentials locally):

```powershell
$adminEmail = 'admin@example.com'
$securePassword = Read-Host 'Admin password' -AsSecureString
$adminPassword = [System.Net.NetworkCredential]::new('', $securePassword).Password
$admin = Invoke-RestMethod -Method Post -Uri "$base/auth/login" -ContentType 'application/json' -Body (@{email=$adminEmail;password=$adminPassword} | ConvertTo-Json)
Remove-Variable adminPassword, securePassword
Invoke-RestMethod -Method Post -Uri "$base/matches/demo/simulate" -Headers @{Authorization="Bearer $($admin.token)"} | ConvertTo-Json -Depth 5
```

In Postman, import the Phase 2 authentication collection and the Phase 3 match collection. Copy the admin JWT locally into the Phase 3 collection's adminToken variable and the fan JWT into fanToken. Do not export or share populated tokens.

## Scoring examples

- Runs = batRuns + extras. A four contributes 4 and consumes one legal delivery; a wide contributes at least one extra and consumes no legal delivery.
- No-ball: four bat runs plus one penalty extra normally adds 5, with legal-ball count unchanged. The next ball is a free hit. Another wide or no-ball keeps free hit active. A legal delivery clears it. The simulated ordinary dot-ball wicket cannot occur during a free hit.
- Bye or leg-bye: two extras, zero bat runs and one legal delivery. The simulator assumes the umpire has legally awarded them.
- Wickets: a legal dot-ball wicket adds one to wickets and legalBalls. On the tenth wicket the innings ends.
- Overs are strings: floor(legalBalls / 6) + "." + legalBalls % 6. 17 legal balls = "2.5"; 18 = "3.0". Wides/no-balls do not progress this display.
- The ball's over is 1-based and the ball field is the next legal slot in that over (1 through 6). At five legal deliveries, a wide and the following legal delivery both have over=1 and ball=6. Their seq values differ. The scoreboard advances to "1.0" only after the sixth legal delivery.
- Current run rate = runs * 6 / legalBalls, rounded to 2 decimals. 45 runs in 27 legal balls = 10.00; 25 in 10 = 15.00. The value is 0 when legalBalls is zero, since the ratio is undefined.
- Over runs include every run including extras. The last legal delivery stores the over total and overComplete=true. Match.overRuns then resets to zero and overStarted=false. Any delivery in the new over, including a wide, marks overStarted=true.
- An innings ends on 120 legal deliveries (default 20 overs), 10 wickets or a successful chase. On an odd innings ending at 98, the next innings has target=99. The terminal scoreboard is retained until the next ball and the new innings starts at zero. After the chase innings finishes, the following innings starts a new simulated two-innings game. Global innings and seq continue increasing; the target is cleared.
- Running runs stop when the target is reached; the full allowance for simulated four/six boundaries counts unless a preceding no-ball penalty already wins the game.
- Ties start the next simulated game with no super over. The simulator models aggregate score and ordinary dot-ball dismissals, including wide/no-ball/bye/leg-bye outcomes and free hits. It does not simulate individual player statistics, run-outs/stumpings on illegal deliveries, combined extras categories, DLS, reviews or every special dismissal. These are outside the Phase 3 scope.

## Persistence, coordination and limits

The automatic loop schedules each attempt from the previous attempt's start with a 2.5 s default interval. Each committed delivery increments seq for the match once, inserts Ball, and updates Match using a MongoDB snapshot transaction and majority write concern. The unique matchId + seq index prevents duplicates. Failed transactions roll back both writes. A committed response is returned only after the database confirms commit. No WebSockets or broadcasting are implemented; Phase 4 can consume committed events.

An atomic eight-second lease on the Match record guarantees only the owning process can make automatic commits. The lease and score update share the transaction, and the lease uses MongoDB server time. Repeated starts on the same simulator object do not create extra loops. If two processes try to generate balls, the losing worker keeps polling and does not insert duplicates. Graceful stop drains its active tick and releases only its own lease. Abrupt failure allows a standby or restarted worker to acquire the lease after expiration. Startup upserts demo with insert-only defaults.

Delivery gaps of at most three seconds are the healthy operating target. Database outages, event-loop stalls, backend downtime and lease-expiry failover can interrupt the cadence. It is impossible to commit new balls while the database is unavailable. The simulator retries and resumes from its last committed state. Always-on hosting will be required for production. Do not manually edit sequence counters or delete the match/ball history. Additional admin-triggered deliveries intentionally increase the feed rate.

## Source map

| File | Responsibility |
|---|---|
| apps/server/src/simulator/scoreCalculator.js | Pure score, overs, run rate, innings and free-hit calculations |
| apps/server/src/simulator/ballGenerator.js | Weighted valid delivery outcomes |
| apps/server/src/simulator/simulator.js | Idempotent recurring worker and graceful stop |
| apps/server/src/services/matchService.js | Transaction, lease, serialization, initialization and bounded replay query |
| apps/server/src/controllers/matchController.js | Request validation and HTTP handling |
| apps/server/src/routes/matchRoutes.js | Public GET routes and admin POST route |
| apps/server/src/models/Match.js | Lease, score, target and innings state |
| apps/server/src/models/Ball.js | Delivery slot and complete per-ball snapshot |
| apps/server/src/config/env.js / .env.example | Simulator configuration |
| apps/server/src/app.js / server.js | Mount routes and worker startup/shutdown |
| apps/server/tests/scoreCalculator.test.js | Pure scoring tests |
| apps/server/tests/simulator.test.js | Real replica set, concurrency, API, cadence and reconnect tests |
| apps/server/tests/auth.test.js | Updated model fixture for required ball field |
| apps/server/tests/helpers/simulatorSmoke.js | Two real backend processes, graceful/abrupt restart verification |

## Tests and troubleshooting

Run all tests, or run only Phase 3 tests:

```powershell
npm test
npm exec -w apps/server -- vitest run tests/scoreCalculator.test.js tests/simulator.test.js
```

Stop the app first to free ports 5000 and 5001 before running the isolated process smoke test:

```powershell
npm run test:simulator:smoke
```

Tests use an independent disposable replica set and do not touch Atlas. A supported mongod binary may be downloaded automatically. If needed, set MONGOMS_SYSTEM_BINARY to the path of a compatible local binary. The verification used MongoDB 7.0.14.

- Invalid URI or startup fails: verify Atlas user, network access, URI and JWT secret.
- Health reports database disabled: configure MONGODB_URI and restart.
- No new balls: ensure SIMULATOR_ENABLED=true and MongoDB is healthy; wait for expired lease after forced shutdown.
- EADDRINUSE: stop existing listeners before running the smoke test.
- HTTP 401 / 403: obtain a new JWT or use the existing administrator.
- Transaction error: use an Atlas or local replica set. The local Docker compose setup is documented in README.md.
- npm.ps1 execution policy: substitute npm.cmd for npm.
- Old ball rows from manual experiments without the new required ball field: use a fresh development database or plan a migration before starting; never delete valuable history.

## Verification results

- 38 tests passed (4 files), including all previous authentication tests.
- At the original Phase 3 checkpoint, lint and the previous frontend build passed. The later React/Vite migration has independent verification in REACT-MIGRATION.md.
- Real two-server smoke test stored sequences 1,2,3 with gaps of 2499 ms and 2495 ms.
- Graceful restart persisted sequence 4, and abrupt restart after lease expiry persisted sequence 5.
- Atlas and Windows Postman execution still need local confirmation.
