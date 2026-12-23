# Krikbuzz Live quick start

1. Install Node.js 24 and start Docker.
2. Run `npm ci` and `docker compose up -d --wait` from the repository root.
3. Copy `apps/server/.env.example` to `apps/server/.env` and `apps/web/.env.local.example` to `apps/web/.env.local`.
4. Set `MONGODB_URI=mongodb://localhost:27017/krikbuzz?replicaSet=rs0` and a unique random `JWT_SECRET` in the server environment file.
5. Run `npm run dev` and open [localhost:3000](http://localhost:3000). The demo simulator starts with the API.

The [project README](../../README.md) covers test accounts, Gemini configuration and deployment.
