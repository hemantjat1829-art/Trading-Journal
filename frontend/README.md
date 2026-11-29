# RRTradingJournal — React frontend

A responsive graphite-and-gold trading journal frontend built with React, Vite, React Router, Recharts and Lucide icons. It integrates with the uploaded FastAPI backend for authentication, Quotex CSV import, summary stats, daily stats and pair stats.

## Requirements
- Node.js 20+
- The FastAPI backend running and reachable from the browser

## Preview without a backend

Run the app and choose **Explore demo dashboard** on the login screen. Demo mode uses clearly labelled illustrative sample data for the overview, analytics and trade history. CSV uploads are disabled in demo mode. Use the profile button in the sidebar to exit demo mode. Demo mode does not create or modify backend records.

## Run locally

```bash
npm install
cp .env.example .env
# Set VITE_API_BASE_URL to your FastAPI base URL in .env
npm run dev
```

Open the Vite URL printed in the terminal (normally http://localhost:5173).

## Build

```bash
npm run build
npm run preview
```

## Backend integration currently used

| Frontend feature | FastAPI endpoint |
|---|---|
| Sign up | `POST /api/signup` |
| Sign in | `POST /api/login` |
| Current user | `GET /api/me` |
| Upload Quotex CSV | `POST /api/uploads` |
| Summary cards | `GET /api/stats/summary` |
| Daily P&L | `GET /api/stats/daily` |
| Pair analytics | `GET /api/stats/pairs` |

All protected requests send `Authorization: Bearer <token>`. The token is stored in localStorage for this initial version.

## Important backend gaps identified

The provided `app.py` calls `check_filters()` in upload and statistics handlers, but the uploaded source does not define that function. Those handlers will fail until the helper is added. The frontend expects account type values `live` or `demo` and currency values such as `INR` or `USD`.

The current backend does not expose a trade-list endpoint, manual trade creation, leaderboard, or user settings endpoints. Trade History therefore displays an explicit API requirement instead of fabricated data. These can be added in the next integration pass.

The backend also requires `DATABASE_URL` when `create_app()` runs. Configure it on the backend host. Set `CORS_ORIGINS` to the frontend origin (for local Vite, `http://localhost:5173`).

## Security notes

- Never put `JWT_SECRET`, `ADMIN_TOKEN`, or database credentials in the frontend `.env`.
- `VITE_*` values are bundled into client code and are public.
- Use HTTPS for deployed frontend and API.
- Consider moving auth tokens to secure, HttpOnly cookies before production if the backend is updated to support them.
