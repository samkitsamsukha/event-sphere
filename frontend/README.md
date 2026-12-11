# EventSphere frontend

The EventSphere frontend is a React application built with Vite. It provides
event discovery and search, personalized recommendations, account and interest
management, and publisher event tools.

## Local development

Install dependencies and start the Vite server:

```powershell
npm install
npm run dev
```

The app uses `http://127.0.0.1:8000/api` by default in development. To point it
at another backend, create a `.env` file from `.env.example` and set
`VITE_API_URL` to a browser-accessible API URL.

Production builds require `VITE_API_URL`; if it is missing, the app fails with a
clear runtime error instead of silently calling localhost. Demo account buttons
are development-only and `VITE_SHOW_DEMO_ACCOUNTS` defaults to `false`. For
Vercel deployment, see [`../DEPLOYMENT.md`](../DEPLOYMENT.md).

## Checks

```powershell
npm test
npm run lint
npm run build
```

Saved events and registrations are stored per user by the backend. The frontend
loads them from `/api/users/me/saved-events` and `/api/users/me/registrations`,
and updates membership through those authenticated endpoints. Switching
accounts clears the in-memory collections and fetches the new user's state.
Existing browser-only saved and interested IDs are intentionally not imported:
they cannot be reliably associated with an account.
