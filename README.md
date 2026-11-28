# Quotex Affiliate Trading Analytics Platform

FastAPI + SQLAlchemy + PostgreSQL with affiliate-only trader analytics, masked daily leaderboard and role-protected admin console.

## Important data/security notes
- Affiliate verification is preserved: trade uploads and personal analytics require the Quotex trader ID to exist in `referred_traders`.
- Public leaderboard shows masked `Trader-XXXX` identities only; it does not return emails or Quotex IDs.
- Leaderboard is based on uploaded CSV records, not a live or independently verified broker feed. Do not market it as verified live P&L.
- Live and demo accounts are separate. Daily P&L is calculated in each trader's configured timezone; default is Asia/Kolkata.
- Never commit `.env`. Rotate any database password/JWT secret that has been shared or committed.

## Local setup
```powershell
py -3.13 -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
# Edit .env with a DEVELOPMENT database URL and a new JWT_SECRET
python -m uvicorn app:create_app --factory --reload
```
Open `http://127.0.0.1:8000`, `/leaderboard`, `/docs`.

## Existing database migration
The app automatically adds `role` and `is_active` columns on startup. The SQL equivalent is in `migrations/001_admin_roles.sql`.

## Create an admin
1. Sign up through the website using an email you control.
2. In Neon SQL Editor, run:
```sql
UPDATE users SET role = 'admin' WHERE email = 'YOUR-ADMIN-EMAIL';
```
3. Log out and log back in. Open `/admin` (or use the login form at `/`; admin login redirects automatically).
4. Keep admin access restricted. Do not promote users based on an email they merely claim.

## Admin functions
- Overview counts and live network P&L.
- Search users by email or Quotex trader ID.
- View account verification status, imported trade count and P&L.
- Suspend/reactivate accounts.
- Add referred trader IDs supplied from the affiliate partner's official report.

## Deployment
- Deploy this directory/repository to Vercel using the Python ASGI entrypoint supported by your existing deployment configuration. Confirm the Vercel build/output configuration before replacing existing deployment files; none were included in the supplied upload.
- Set `DATABASE_URL`, `JWT_SECRET` and optionally `CORS_ORIGINS` in Vercel Environment Variables. Use a separate development/preview database.
- `JWT_SECRET` is mandatory when `VERCEL` is set.
- Run/verify the schema migration against a backup before production deployment.

## API additions
- `GET /api/leaderboard/daily?day=YYYY-MM-DD&account_type=live&currency=INR` (public, masked identities)
- `GET /api/admin/overview` (admin)
- `GET /api/admin/users?q=...` (admin)
- `PATCH /api/admin/users/{id}/status` (admin)
- `POST /api/admin/referred-traders` (admin; optionally also requires `X-Admin-Token` if `ADMIN_TOKEN` is configured)

## Testing
```powershell
python -m pytest -q
```
