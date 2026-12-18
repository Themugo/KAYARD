# KAYARD

KAYARD is a production automotive marketplace for Kenya. The repository contains the React/Vite frontend, Node.js/Express backend, Supabase/Postgres migrations, deployment configuration, and production validation tooling.

## Runtime contract

- **Node.js:** `>=22.22.2` (see `.nvmrc` and both package manifests)
- **Frontend:** Vite on port `3000`
- **Backend:** Node.js/Express on port `5000` by default
- **Database:** Supabase/Postgres, with schema defined by `supabase/migrations/`
- **Authentication:** KAYARD's application authentication (`users` / `user_auth`). Supabase Auth is not used as the application's identity layer.

## Local development

1. Install frontend dependencies:

   ```bash
   npm install
   ```

2. Configure the frontend environment using `.env.example`.

3. Install backend dependencies:

   ```bash
   cd backend
   npm install
   ```

4. Configure the backend environment using `backend/.env.example`.

5. Start the backend and frontend using the repository's startup scripts or package scripts.

The normal local frontend URL is `http://localhost:3000`.

## Validation

Run these commands from the repository root:

```bash
node scripts/validate-repository-build-contract.mjs
node scripts/validate-frontend-build-contract.mjs
npm run lint
npm run build
```

Run backend tests from the `backend` directory:

```bash
npm test
```

## Production deployment truth

Deployment readiness must never be inferred from a stale template, demo environment, or external service that has not actually been checked. Use the deployment validation scripts and the target hosting provider's environment configuration as the source of deployment state.

Secrets must be supplied through the deployment environment. Do not commit `.env` files or real credentials.

## Canonical production deployment

The authoritative frontend deployment path is the pinned Vercel workflow in `.github/workflows/deploy.yml`.

- **Vercel project:** `kayard-space`
- **Production hostname:** `https://kayard.co.ke`
- **API hostname:** `https://api.kayard.co.ke`
- **Vercel CLI:** `60.1.3`
- **Node.js:** `22.22.2` in CI/local certification
- **Production sequence:** `npm ci` → validation → `npm run build` → `vercel pull` → `vercel build --prod` → `vercel deploy --prebuilt --prod` → `npm run verify:production`

Do not use legacy `vercel --prod` shortcuts or manually mix preview and production project targets. Custom-domain DNS is a separate gate from application deployment; verify it using `vercel domains verify`.

## Documentation and handover

Start with `docs/README.md` for the documentation map and `docs/handover/HANDOVER_GUIDE.md` for the project handover entry point.

Historical phase reports and their original checksum manifests are retained under `docs/archive/phase-records/`. They are audit history, not the live system architecture.