# LifeLink 2.0 Deployment Guide (Main Website + Mobile PWA + Render Backend)

This repository contains two separate frontend apps sharing a single Render backend and Supabase project:

- **Backend API & Socket.IO**: `backend/`
- **Main Website (All Portals)**: `frontend/`
- **Mobile-First PWA (Patient & Driver)**: `mobile-pwa/`

---

## 1. Deployment Order

1. **Supabase** (already provisioned): confirm database migrations are up to date (do not reset or destructively migrate production data).
2. **Render Backend (`backend/`)**: deploy first so you have the live HTTPS API/Socket.IO URL.
3. **Vercel Main Website (`frontend/`)**: deploy as Vercel Project #1 pointing to the Render backend URL.
4. **Vercel Mobile PWA (`mobile-pwa/`)**: deploy as Vercel Project #2 pointing to the same Render backend URL.
5. **Update Render `CORS_ORIGIN`**: add both Vercel origins (comma-separated, no trailing slashes) on Render and redeploy/restart the backend.

---

## 2. Render Backend Configuration

- **Root Directory**: `backend` (see `render.yaml`)
- **Build Command**: `npm install && npx prisma generate && npm run build`
- **Start Command**: `node dist/server.js`
- **Health Check Path**: `/api/v1/health`

### Required Render Environment Variable Names
- `NODE_ENV` = `production` (never use `development` on a public server)
- `PORT` = `10000` (Render default)
- `USE_IN_MEMORY_DB` = `false`
- `DATABASE_URL` = Supabase PostgreSQL connection pooler URI (`postgresql://postgres.<ref>:<password>@<host>:5432/postgres` or `:6543/postgres?pgbouncer=true`)
- `CORS_ORIGIN` = comma-separated allowed frontend origins, e.g. `https://lifelink-web.vercel.app,https://lifelink-mobile.vercel.app`
- `JWT_SECRET`
- `JWT_REFRESH_SECRET`
- `SUPER_ADMIN_TOTP_SECRET`
- `SUPABASE_URL` = `https://<project-ref>.supabase.co`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `DEMO_MODE` = `true` (set **only** in a designated client-demo environment; leave `false` or unset in strict production)

---

## 3. Vercel Frontend Projects (2 Separate Projects)

### Project 1: Main Website (`frontend/`)
- **Vercel Root Directory**: `frontend` (or `life link/frontend` if Git root is the parent folder)
- **Framework Preset**: `Vite`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`

### Project 2: Mobile PWA (`mobile-pwa/`)
- **Vercel Root Directory**: `mobile-pwa` (or `life link/mobile-pwa` if Git root is the parent folder)
- **Framework Preset**: `Vite`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`

### Required Vercel Environment Variable Names (Both Projects)
- `VITE_API_URL` = Render backend base HTTPS URL (e.g. `https://lifelink-backend.onrender.com`)
- `VITE_WS_URL` = Render backend Socket.IO HTTPS URL (same origin as `VITE_API_URL`)
- `VITE_SUPABASE_URL` = `https://<project-ref>.supabase.co`
- `VITE_SUPABASE_ANON_KEY` = Supabase project anon/publishable key

---

## 4. Health Checks to Run After Deployment

1. Backend liveness: `GET https://<render-backend>/api/v1/health` -> expects `200 OK`
2. Backend database readiness: `GET https://<render-backend>/api/v1/health/ready` -> expects `200 OK`
3. Demo status (when `DEMO_MODE=true`): `GET https://<render-backend>/api/auth/demo/status` -> expects `demoModeEnabled: true`
4. Open both Vercel URLs and verify:
   - Main website `/` renders all portal cards (Patient, Driver, Hospital Admin, Doctor, Super Admin).
   - Mobile PWA `/` installs on iPhone Safari / Android Chrome, opens `/patient` and `/driver`, acquires real GPS, and completes a live Socket.IO SOS dispatch.
