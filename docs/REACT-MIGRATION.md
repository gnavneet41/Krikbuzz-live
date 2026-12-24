# React frontend migration after Phase 3

The frontend now uses React 19, Vite, JavaScript JSX and the existing Tailwind CSS 4 stylesheet. Express, MongoDB Atlas, authentication, simulation and existing API endpoints remain unchanged. WebSockets will be implemented in Phase 4. Routing and full dashboard integration are scheduled for Phase 8.

## Upgrade on Windows

Extract the complete archive to a fresh folder. Preserve local modifications and private settings, including the backend .env. Existing MongoDB data and administrator/fan accounts are preserved because the backend and database contracts are unchanged.

```powershell
Set-Location "$HOME\Downloads"
Expand-Archive -LiteralPath .\krikbuzz-live-phase3-react.zip -DestinationPath "$HOME\Projects\phase3-react"
Set-Location "$HOME\Projects\phase3-react\krikbuzz-live"
npm ci
```

Copy your existing backend .env to apps/server/.env. If this is a fresh project, follow README.md and docs/PHASE-2.md before registering an account.

Create the public frontend environment file if missing:

```powershell
Copy-Item .\apps\web\.env.local.example .\apps\web\.env.local
```

For an existing frontend .env.local, rename NEXT_PUBLIC_API_URL to VITE_API_URL and preserve its value. The local default is:

```dotenv
VITE_API_URL=http://localhost:5000/api
```

In Vite source, use import.meta.env.VITE_API_URL. Only public configuration belongs in VITE_ variables. MongoDB, JWT and future Gemini secrets still belong exclusively in apps/server/.env.

## Run and test

```powershell
npm run dev
```

The frontend stays at http://localhost:3000 and the API stays at http://localhost:5000. CORS remains configured via CLIENT_ORIGIN=http://localhost:3000.

```powershell
Start-Process "http://localhost:3000"
Invoke-RestMethod -Uri "http://localhost:5000/api/health"
```

The homepage preserves its design and connection status display. It includes loading, unavailable API, disconnected database, connected database and retry states.

From the root, stop development first and run:

```powershell
npm test
npm run test:web
npm run lint
npm run build
npm run start:web
```

The final command runs Vite's local preview server. For production, serve the static output in apps/web/dist. For Vercel use the Vite preset, apps/web project root, npm run build and dist output directory. Set VITE_API_URL to the deployed Render API base before building. Set backend CLIENT_ORIGIN to the exact deployed Vercel origin. A deeper routing setup will be introduced with the future screens.

## Changed files

| File | Change |
|---|---|
| apps/web/index.html | HTML root and metadata |
| apps/web/src/main.jsx | React DOM entry |
| apps/web/src/App.jsx | Migrated existing homepage |
| apps/web/src/index.css | Existing Tailwind CSS and styles |
| apps/web/src/components/Connection.jsx | Read public Vite environment variable |
| apps/web/vite.config.js | React plugin, development and preview port, test environment |
| apps/web/eslint.config.mjs | React JSX and hooks lint settings |
| apps/web/tests/App.test.jsx | Four component tests |
| apps/web/.env.local.example | VITE_API_URL |
| apps/web/package.json | Vite scripts and dependencies |
| package.json / package-lock.json | Updated workspace scripts and lockfile |
| .gitignore | Ignore static dist build |
| README.md / docs | Updated instructions |

The Next.js dependency, App Router files and Next-specific lint config were removed. No TypeScript application source was introduced.

## Troubleshooting

- Port 3000 busy: stop the application already using it. Vite has strictPort enabled to keep CORS predictable.
- API unavailable: check server status and VITE_API_URL, and restart the frontend when .env.local changes.
- Unstyled page: ensure npm ci completed and run npm run build; Tailwind uses the existing PostCSS configuration.
- Missing MongoDB test binary: check the download connection or use MONGOMS_SYSTEM_BINARY with a compatible local mongod as described in Phase 2/3.
- PowerShell blocks npm.ps1: use npm.cmd instead.

## Verification

38 backend tests and four React component tests passed. ESLint and the Vite production build passed. Backend tests used a real isolated MongoDB replica set. The frontend tests run in jsdom with mocked HTTP calls, and the live HTTP smoke test checks the actual development server and production assets. Atlas and visual browser testing on Windows remain local verification steps.
