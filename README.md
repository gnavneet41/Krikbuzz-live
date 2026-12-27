# Krikbuzz Live

Krikbuzz Live is a mobile-first cricket match centre. The simulated `demo` match loops between innings and publishes a delivery every 2.5 seconds under normal operation. Guests can follow the score and leaderboard. Fans can sign up to chat and predict the next over.

[Open the live match centre](https://krikbuzz-live-oem7.onrender.com)

## Local setup

Use Node.js 24, npm and Docker Compose. MongoDB must run as a replica set because the API uses transactions.

1. Run `npm ci` and `docker compose up -d --wait`.
2. Copy `apps/server/.env.example` to `apps/server/.env` and `apps/web/.env.local.example` to `apps/web/.env.local`.
3. Set `MONGODB_URI=mongodb://localhost:27017/krikbuzz?replicaSet=rs0` in the server environment file. Generate a value for `JWT_SECRET` with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
4. Set `GEMINI_API_KEY` in the server environment file to enable provider-backed commentary, chat moderation and Ask the match.
5. Run `npm run dev` and open [localhost:3000](http://localhost:3000). The API listens on port 5000.

### Test accounts

For a local fan login, sign up as `fan@example.test` with a password of your choice, then log in with those credentials. For an admin login, follow [the bootstrap procedure](docs/PHASE-2.md) before creating any accounts on a fresh local database. Disable bootstrap after creating the admin. The public scoreboard does not require a login.

## API contract

| Method and path | Input or behavior |
| --- | --- |
| `GET /api/health` | Returns service status |
| `POST /api/auth/signup` | `{email,password,name}` |
| `POST /api/auth/login` | `{email,password}` |
| `GET /api/matches` | Lists matches and score snapshots |
| `GET /api/matches/:id/balls?since=<seq>` | Returns every delivery after the exclusive cursor. Optional `limit` enables pagination |
| `/ws?matchId=<id>&since=<seq>` | WebSocket replay followed by live events. Each delivery has `type: "ball"` and `seq` |
| `POST /api/matches/:id/predictions` | Fan Bearer token and `{innings,over,bucket}`. Buckets are `0-5`, `6-10` and `11+` |
| `GET /api/matches/:id/leaderboard` | Returns prediction standings |
| `POST /api/matches/:id/chat` | Bearer token and `{text}`. Rejected abuse returns 422 |
| `POST /api/matches/:id/ask` | `{question}`. Supported questions return an `answer` |
| `POST /api/matches/:id/simulate` | Admin Bearer token |

## Verification and feature status

Run `npm test`, `npm run lint` and `npm run build`. The server tests include a local 50-client WebSocket test and reconnect replay. Stop the app before running `npm run test:simulator:smoke`. The script starts its own disposable replica set to check delivery cadence and restart recovery. See the [smoke test prerequisites](docs/PHASE-3.md).

Auth, scorekeeping, replay, predictions, leaderboard, chat and the responsive React UI are implemented. Render deployment configuration is in `render.yaml`. The production fan-out latency and provider quota require verification on the deployed instance.

Innings summaries, cross-instance Redis pub/sub, wicket Web Push, offline scorecards and voice questions are implemented. Voice input uses the browser's speech recognition when available and lets the fan edit the transcript before submitting.

### Deployment setup

- Set `MONGODB_URI`, `JWT_SECRET` and `GEMINI_API_KEY` on Render. Use an always-on instance for a continuous demo and set `CLIENT_ORIGIN` to the public HTTPS origin if Render does not provide it automatically.
- For two API instances, use the same MongoDB replica set and `REDIS_URL` on both. For local Redis, run `docker compose --profile scale up -d --wait` and use `redis://127.0.0.1:6379`. Connect a WebSocket to each instance and compare delivery sequences. The simulator lease elects one writer.
- Generate a Web Push key pair locally with `npm exec -w apps/server -- web-push generate-vapid-keys`. Store the keys as `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` in the deployment environment and set `VAPID_SUBJECT` to a contact URI such as `mailto:ops@example.com`. Fans enable wicket alerts from their account on a supported HTTPS browser. On iOS, open the installed Home Screen app. Keep the VAPID key pair stable across deployments.
- To verify offline use, load the production build online until a score appears and the service worker is active. Go offline and reopen the scorecard. The saved score, recent balls and available batting and bowling cards remain readable.

## AI usage log

| Feature | Inputs sent to Gemini | Server behavior |
| --- | --- | --- |
| Delivery commentary | Verified delivery facts and available innings context | A background worker validates the selected phrases and persists the line. Provider failures can produce deterministic fallback commentary. |
| Innings summary | Fact options calculated from stored deliveries | The server validates selected highlight references. |
| Ask the match | The fan's question and supported intent choices | The server checks the returned intent and formats the answer from stored statistics, including tied top scorers. Unsupported questions are refused. |
| Chat moderation | Submitted chat text | A structured safety verdict gates storage and broadcast. The API returns 503 when moderation is unavailable. |

See [ARCHITECTURE.md](ARCHITECTURE.md) for the data model and walkthrough.
