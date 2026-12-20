# HabitFlow

A personal productivity, habit-tracking, and time-blocking suite built with React, Vite, Express, Firebase, and Gemini AI.

## Features

- **Dashboard & Protocols** — Track daily streaks and timed protocols with computed duration, XP rewards, and live conflict detection that suggests the nearest open time slots.
- **Priorities (Eisenhower Matrix)** — Organize tasks across urgent/important quadrants with stable list ordering during toggles and deletes to prevent misclicks.
- **Schedule & Time Blocking** — Plan daily itineraries and recurring routines linked to protocols or tasks, with inline conflict warnings and clickable nearest-slot suggestions.
- **Reports & Analytics** — Visualize effectiveness trends and schedule alignment with responsive charts across desktop and mobile viewports.
- **AI Briefings & Insights** — Authenticated Gemini AI endpoints for motivation and productivity insights.
- **Guest Mode** — Try the workspace locally with browser storage (up to 5 actions) before signing in with Firebase Auth.
- **Backup & Restore** — Export and import validated JSON backups with schema checks and prototype-pollution protection.

## Tech Stack

- **Frontend:** React, Vite, TypeScript, Tailwind CSS (bundled via `@tailwindcss/vite`), Recharts
- **Backend / API:** Express (`server.ts`) adapted for Vercel serverless functions via `api/index.ts` and `vercel.json`
- **Auth & Database:** Firebase Authentication & Cloud Firestore (`firestore.rules`)
- **AI:** Google Gemini API (`GEMINI_API_KEY`, server-side only)

## Local Development

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and fill in your values:

```env
VITE_FIREBASE_PROJECT_ID=your-firebase-project-id
FIREBASE_PROJECT_ID=your-firebase-project-id
VITE_FIREBASE_DATABASE_ID=(default)
GEMINI_API_KEY=your-gemini-api-key
ALLOWED_ORIGINS=http://localhost:5173,http://localhost:3000
```

### 3. Run the app
```bash
npm run dev
```

### 4. Type-check and build
```bash
npx tsc --noEmit
npm run build
```

## Vercel Deployment

1. Import **`AdiLAsLaM581/HabitFlow`** into Vercel (framework preset: **Vite**, root directory: `./`).
2. Add the environment variables above in **Vercel → Project Settings → Environment Variables**.
   - Set `ALLOWED_ORIGINS` to your live Vercel URL (e.g., `https://habitflow.vercel.app`) with **no trailing slash**.
   - Do **not** set `NODE_ENV=development` or `PORT=3000` in Vercel production.
3. Deploy the project. `vercel.json` automatically routes `/api/*` to the serverless Express handler (`api/index.ts`) and all other routes to `index.html`.
4. Add your live Vercel domain (without `https://`) to **Firebase Console → Authentication → Settings → Authorized domains**.
5. Redeploy if you updated `ALLOWED_ORIGINS` after receiving your final Vercel URL.

## Security Highlights

- **Owner-only Firestore rules:** Strict verified-owner access with default-deny and field validation.
- **Authenticated AI routes:** All `/api/gemini/*` endpoints require a valid Firebase ID token (`Authorization: Bearer <token>`) and enforce CORS allowlists, request validation, IP rate limits, and per-UID caps.
- **Account-switch isolation:** In-flight workspace loads and AI requests are cancelled on auth changes, and local caches are cleared on sign-out or account deletion.
- **Strict CSP:** Local Tailwind bundling with strict `script-src 'self'` in production (`vercel.json` and `server.ts`); Vite HMR allowances apply only when `NODE_ENV !== 'production'`.