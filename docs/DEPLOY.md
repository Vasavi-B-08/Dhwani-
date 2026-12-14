# One-service demo deployment (Render)

This deploys the FastAPI service and the built React app together as one
Render Free web service. It is for a hackathon demo, not production use. The
app's demo records are stored in SQLite on the service's local filesystem.
The app opens on the **Centrifugal pump set** manual-input dashboard. Its
separate synthetic API stream is available only under **Simulated time
(advanced)**; manual readings never enter that stream or the ML scorer.

## What the free tier means

Render's current free web-service documentation says a service spins down
after 15 minutes without inbound traffic and takes about a minute to spin back
up after a request. Free services use an ephemeral filesystem: local SQLite
changes are lost when the service spins down, restarts, or redeploys. Free
web services do not support persistent disks. The demo's records therefore
reset on restart; the app displays this caveat in its footer. Render also
documents a workspace allowance of 750 free instance hours per calendar
month, shared across eligible free web services.

These are platform limits, not application guarantees. Re-check Render's
official [free service limits](https://render.com/docs/free) before
deployment. Render documents its preinstalled native-runtime tools, including
Node.js and npm, in [Native Runtimes](https://render.com/docs/native-runtimes).

## Deploy steps

1. Push this repository, including `app/package-lock.json`, to the Git
   provider connected to Render.
2. In Render, choose **New → Web Service**, connect the repository, and select
   the branch to deploy.
3. Set **Root Directory** to the repository root (leave it blank if the
   dashboard defaults to the repo root).
4. Choose the **Python** native runtime and the **Free** instance type.
5. Set the **Build Command** to:

   ```sh
   python -m pip install -r requirements.txt && npm --prefix app ci && npm --prefix app run build
   ```

6. Set the **Start Command** to:

   ```sh
   uvicorn api.main:app --host 0.0.0.0 --port $PORT
   ```

7. Leave the persistent-disk setting off; it is not available on the Free web
   service tier. Do not configure a second static-site service. FastAPI serves
   the generated `app/dist` content at `/` and continues to serve the existing
   `/api/...` routes.
8. Optionally add `LYZR_API_KEY` and `LYZR_AGENT_ID` under the service's
   **Environment → Environment Variables** settings. Treat them as secrets:
   enter them in the host dashboard only, never in the repository or build
   command. If both are absent, the app uses local fixed templates and shows
   `Mode: template`.
9. Create the service and wait for its first deploy to finish. Open the
   assigned HTTPS URL; it should serve the Dhwani app. After the first load,
   test that the same URL responds at `/api/health`.
10. Use the app's **Reset** control before presenting. If the free service has
    been idle and spun down, allow its cold start to finish, then refresh.

## Local production smoke test

Build the frontend and run the existing API; FastAPI serves `app/dist` at the
same origin once that directory exists:

```powershell
Set-Location .\app
npm.cmd ci
npm.cmd run build
Set-Location ..
python -m uvicorn api.main:app --host 127.0.0.1 --port 8000
```

Open `http://127.0.0.1:8000` and `http://127.0.0.1:8000/api/health`.
For local development without a production build, run the API and Vite in
separate terminals as described in the root [README](../README.md).

## Data and safety notes

- Sensor data and alerts are synthetic; this deploy is not real pump
  monitoring or field validation.
- The hosted SQLite database is temporary on Render Free. Do not put
  important records or credentials into the demo.
- Lyzr credentials, if used, are configured only through host secret settings.
- Owner approval creates a database plan record only. No route stops or
  controls a pump.

## Official host references

- [Render free services and limitations](https://render.com/docs/free)
- [Render native runtimes and available build tools](https://render.com/docs/native-runtimes)
- [Render persistent disks](https://render.com/docs/disks)

Tier behavior checked against these official pages on 2026-12-13.
