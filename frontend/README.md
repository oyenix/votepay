# VotePay Web

Next.js 15 (App Router) + TypeScript + Tailwind frontend for the VotePay API.

## Run

```bash
cp .env.example .env.local   # set NEXT_PUBLIC_API_URL to your FastAPI URL
npm install
npm run dev                  # http://localhost:3000
```

Set the backend's `FRONTEND_URL` to this app's URL. CORS and the Flutterwave redirect
(`/vote/callback?tx_ref=…`) both depend on it.

## Pages

| Path | What it is |
|---|---|
| `/` | Landing |
| `/campaigns` | Explore campaigns (Live / Ended / All, search, load more) |
| `/c/[id]` | Campaign page with candidates and the vote checkout |
| `/c/[id]/results` | Live results (refreshes every 10s) |
| `/vote/callback` | Payment status (polls `/votes/status/{tx_ref}` every 3s, up to 2 min) |
| `/login`, `/register` | Organizer auth |
| `/dashboard` | Organizer's campaigns |
| `/dashboard/new` | Create campaign |
| `/dashboard/campaigns/[id]` | Manage: overview/earnings, positions & candidates, results, settings, go live / pause / end |
| `/dashboard/account` | Account |

## Structure

```
app/            routes ((public), (auth), dashboard)
components/     shared UI (ui.tsx, Navbar, Footer, VoteModal, ResultsView, AuthShell, Toast)
lib/            api client, auth context, hooks, formatting, types
public/logo.png used by the Flutterwave payment page
```

## Notes

- The JWT is stored in `localStorage` (`votepay_token`) and sent on every request.
- `GET /campaigns/{id}` currently rejects visitors without a token. When it does, the campaign
  page falls back to the list and results endpoints, so voting still works. Candidate photos
  and bios only show once the backend allows anonymous access.
- The dashboard lists the organizer's campaigns by filtering `GET /campaigns?limit=200` on `organizer_id`.
- Withdrawals are shown as "coming soon" because the API has no withdrawal endpoint yet.
