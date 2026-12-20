# HabitFlow Productivity Suite

A personal habit-tracking and productivity dashboard built with React, Vite, Express, Firebase Authentication, Cloud Firestore, and server-side Gemini AI insights.

## Deployment Checklist (Firebase + Vercel / Node)

1. **Firebase Console — Authentication**
   - Enable **Google** sign-in provider.
   - Enable **Email/Password** sign-in provider (required for signup, email verification, and password reset).
   - Under **Authentication → Settings → Authorized domains**, add your production domain (e.g., `your-app.vercel.app`) and preview domain.

2. **Firebase Console — Cloud Firestore**
   - Create/confirm your Firestore database and note its database ID (if not `(default)`).
   - Deploy `firestore.rules` (using `firebase deploy --only firestore:rules` or via AI Studio).
   - Verify that all collections remain strictly scoped under `/users/{userId}/...`.

3. **Environment Variables**
   Copy `.env.example` and configure these variables in your hosting provider (or **Settings → Secrets** in AI Studio):

   **Server-side (never prefix with `VITE_`):**
   - `GEMINI_API_KEY` — Gemini API key used strictly by `/api/gemini/*`.
   - `FIREBASE_PROJECT_ID` — Firebase project ID used to verify Firebase ID tokens on the server.
   - `GEMINI_RATE_LIMIT_PER_MIN` — Optional per-user rate limit (default `10`).
   - `ALLOWED_ORIGINS` — Optional comma-separated list of additional origins permitted by CORS on `/api/*` (for example, `https://your-app.vercel.app,https://app.yourdomain.com`). Same-origin requests are always allowed.
   - `PORT` — Server port (default `3000`).

   **Client-side (Firebase Web SDK config):**
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_DATABASE_ID` (optional — leave blank or `(default)` for the default database, never `default`)

4. **Build & Run**
   - Development: `npm run dev` (runs `tsx server.ts` with Vite middleware)
   - Production build: `npm run build`
   - Production start (standalone Node): `npm start` (runs `node server.ts`, serving `dist/` and `/api/*`)
   - Vercel hosting: `vercel.json` routes `/api/*` to the serverless Express handler in `api/index.ts` and rewrites all non-API paths to `/index.html`.

5. **Security Verification**
   - Confirm `GET /api/health` returns `{"status":"ok"}`.
   - Confirm `POST /api/gemini/motivation` without a Bearer token returns `401`.
   - Confirm an unverified email/password account is blocked from the dashboard and receives `403` from `/api/gemini/*`.
   - Review `firestore.rules` and `security_spec.md` before sharing the app broadly.
