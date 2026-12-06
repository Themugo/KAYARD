Authenticated browser tests for the Registration Applications workspace. DISPOSABLE LOCAL STACK ONLY.
1. Start PostgreSQL + PostgREST + backend (see ../lib.mjs) and `VITE_DEV_API_TARGET=http://127.0.0.1:5055 npx vite --port 5173 --host 127.0.0.1`.
2. `node seed.mjs > creds.json`  (re-seed before every run: the test performs real decisions)
3. `node applications.e2e.cjs`  (needs `playwright`; writes screenshots/results next to it)
