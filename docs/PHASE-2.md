# Phase 2 — Models and authentication

The six domain models are implemented. The internal RegistrationState collection contains a persistent registration counter for one-time admin bootstrap. Authentication is available through the original signup and login paths. Two GET endpoints are added for authenticated profile and admin role verification. The frontend remains the Phase 1 homepage, and no matches or balls are generated.

## Upgrade from Phase 1

Extract the Phase 2 archive to a **new directory**. It contains the entire updated project and lockfile. If you have local modifications, merge them before replacing files. Copy your Phase 1 backend .env and frontend .env.local into the new project, keeping them private. If starting fresh:

```powershell
Expand-Archive -LiteralPath .\krikbuzz-live-phase2.zip -DestinationPath .\phase2
Set-Location .\phase2\krikbuzz-live
npm ci
Copy-Item .\apps\server\.env.example .\apps\server\.env
Copy-Item .\apps\web\.env.local.example .\apps\web\.env.local
```

Skip the Copy-Item commands when you have already copied your own environment files. Node 24 LTS is required. Atlas must be configured with a database user and your public IP in the access list. The signup transaction requires a MongoDB replica set (Atlas or the included local Docker replica set).

Generate two separate random secrets in PowerShell:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
notepad .\apps\server\.env
```

Keep MONGODB_URI and CLIENT_ORIGIN from Phase 1. Add:

```dotenv
JWT_SECRET=YOUR_FIRST_GENERATED_SECRET
JWT_TTL_SECONDS=3600
BCRYPT_ROUNDS=12
ADMIN_BOOTSTRAP_ENABLED=true
ADMIN_BOOTSTRAP_EMAIL=admin@example.com
ADMIN_BOOTSTRAP_TOKEN=YOUR_SECOND_GENERATED_SECRET
```

Replace both placeholder values with generated values. Before any signup, enable bootstrap and choose a private administrator email. When enabled on a fresh database the first signup must match that email and supply the token via X-Admin-Bootstrap-Token. Other signup requests receive 403 until bootstrap succeeds. Concurrent signup operations are serialized in a transaction; failed attempts do not consume bootstrap. After success, set ADMIN_BOOTSTRAP_ENABLED=false and remove ADMIN_BOOTSTRAP_TOKEN and ADMIN_BOOTSTRAP_EMAIL, then restart. Never put the bootstrap token in the public frontend. If bootstrap is disabled on a fresh database all users are fans; enabling it after a successful signup does not create an admin. Do not reset RegistrationState or delete user records to regain admin privileges. Keep configuration consistent across backend instances.

```powershell
npm test
npm run lint
npm run build
npm run dev
```

Automated tests use a disposable MongoDB replica set, with a MongoDB binary downloaded on the first run. They never use your Atlas URI. If the binary download fails, check access to fastdl.mongodb.org or set MONGOMS_SYSTEM_BINARY to a compatible local mongod executable. The automated tests were exercised on MongoDB 7.0.14 with that override. Local Docker may be used for the app, but the test suite uses its own database.

## Postman

Import docs/Krikbuzz-Phase2.postman_collection.json. In collection Variables, set baseUrl to http://localhost:5000/api and put your private bootstrap token and strong admin password into the bootstrapToken and adminPassword values locally (do not sync or export secrets). Run bootstrap signup first against a fresh database. The collection stores admin and fan JWTs from successful responses. Use unique email addresses when repeating fan signup.

| Request | Expected |
|---|---|
| POST /api/auth/signup (bootstrap header, configured admin email) | 201, token and user with admin role |
| POST /api/auth/signup (normal fan) | 201, token and user with fan role |
| POST /api/auth/login (valid fan) | 200, token and user |
| GET /api/auth/me with Bearer fan token | 200, user |
| GET /api/auth/admin-check with Bearer fan token | 403 |
| GET /api/auth/admin-check with Bearer admin token | 200 |
| Signup a duplicate email | 409 EMAIL_EXISTS |
| Login wrong password | 401 INVALID_CREDENTIALS |
| Missing token on protected route | 401 UNAUTHORIZED |
| Invalid input or unexpected role field | 400 INVALID_INPUT |

Successful signup and login return exactly token and user (id, email, name, role). No password hashes are included. Passwords must be at least eight characters and at most 72 UTF-8 bytes because bcrypt otherwise truncates. Use a strong password for admin. JWTs expire in 30 minutes by default. The verification middleware reads the current role from the database so deletion or demotion takes effect on the next request. Errors have error and code fields, including 429 for exceeding 30 signup/login attempts per IP in 15 minutes. Rate limiting is local to the backend instance. Production proxy configuration and cross-instance limiting will be addressed at deployment.

## Source map

| Path | Function |
|---|---|
| apps/server/src/models/User.js | Email unique index, password hash excluded by default, role |
| apps/server/src/models/Match.js | Match state and persistent sequence counter |
| apps/server/src/models/Ball.js | Delivery and score snapshot, unique match and sequence |
| apps/server/src/models/Prediction.js | Unique user/match/innings/over, points and status |
| apps/server/src/models/ChatMessage.js | Approved message persistence model |
| apps/server/src/models/Commentary.js | Separate per-ball commentary, unique match and sequence |
| apps/server/src/models/fields.js | Model field validators |
| apps/server/src/models/RegistrationState.js | Atomic first registration tracking |
| apps/server/src/models/index.js | Initialize indexes and registration state before listener |
| apps/server/src/config/env.js | Server-side authentication config |
| apps/server/src/config/database.js | Connect and initialize models |
| apps/server/src/utils/jwt.js | Signed HS256 tokens and strict claim checks |
| apps/server/src/utils/ApiError.js | Safe typed HTTP errors |
| apps/server/src/middleware/validate.js | Zod body validation |
| apps/server/src/middleware/authenticate.js | Require valid bearer token and existing user |
| apps/server/src/middleware/authorize.js | Check current server-side role |
| apps/server/src/middleware/errorHandler.js | JSON error responses |
| apps/server/src/services/authService.js | Transactional registration and bcrypt login |
| apps/server/src/controllers/authController.js | HTTP response serialization |
| apps/server/src/routes/authRoutes.js | Routes, schemas, rate limit |
| apps/server/src/app.js | Mount auth routes and centralized errors |
| apps/server/tests/auth.test.js | Real replica set integration tests |
| apps/server/tests/health.test.js | Existing checks plus unavailable storage |
| apps/server/.env.example | Safe example settings |

Innings and over identifiers start at 1; legalBalls starts at 0. Match.lastSeq starts at 0; Ball.seq starts at 1. Score calculations, over transitions, legal dismissal combinations and ball persistence transactions will be implemented in Phase 3. The schema checks delivery consistency but does not implement cricket rules. Prediction settlement/leaderboard, chat moderation and commentary processing will be added in their relevant phases.

## Troubleshooting

- Startup fails at configuration: check JWT_SECRET and bootstrap email/token; use separate random secrets.
- First signup returns 403: check enabled bootstrap, matching email and correct header. A fan cannot take the first slot while enabled.
- Transaction errors: use Atlas or a replica set rather than standalone MongoDB. Check replica set primary is elected.
- Duplicate email: use another email or login instead. Email is normalized before storage.
- 401: confirm Bearer header, token expiry, secret consistency, and account existence.
- 403: role enforcement is working; only the admin receives 200 on admin-check.
- 503: database must be configured and connected before authentication.
- 429: wait for the 15-minute authentication window to pass.
- npm execution policy: substitute npm.cmd for npm.

## Verified implementation results

- 18 automated tests passed across two files (health and authentication).
- Test suite used a disposable, real MongoDB 7.0.14 replica set.
- Live Express startup returned HTTP 200 with database connected. HTTP bootstrap signup, fan signup, login and admin/fan role checks passed.
- ESLint and the Next.js production build passed.
- No custom TypeScript source or secrets are included.
- Atlas credentials and your Windows Postman execution still require local verification.
