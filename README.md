# Event Ticket Booking System

## Run the landing page

From `frontend/`, use Node.js 24 and run `npm ci` followed by `npm run dev`. The public landing page works independently of FastAPI. Build it with `npm run build` and inspect the output with `npm run preview`.

For browser tests, install Chromium once with `npx playwright install chromium`, then run `npm test`. To use an installed Microsoft Edge browser in PowerShell, set `$env:PLAYWRIGHT_CHANNEL = 'msedge'` before running the suite.

Create an account at `/register`. The dev server proxies `/api` to `http://127.0.0.1:8000`, so start FastAPI on that port, or set `VITE_API_PROXY` to another target. Set `VITE_API_BASE_URL` at build time to call an API on a different origin.

## Create an admin account

From `backend/`, activate the backend virtual environment. Configure `DATABASE_URL` for the intended application database and set `JWT_SECRET_KEY` in the environment or in `backend/.env`. Apply the Alembic migrations before provisioning an account.

Run the command in an interactive terminal with authorized database access:

```sh
python -m app.scripts.create_admin
```

Enter the admin's name, email, and a strong, unique password when prompted. Password entry is hidden. The command takes no arguments and exits if hidden input is unavailable. An existing email causes the command to exit without changing the account or its role.

After creation, sign in through the normal login endpoint. Public registration creates customer accounts only.
