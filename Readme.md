# VotePay 🗳️💸

**Pay to vote. Count every naira. Trust every result.**

VotePay is a Nigerian platform for running **paid voting contests**: pageants, award nights, school and SUG elections, talent shows, "Face of the Faculty", and anything else where people vote by paying.

Organizers create a campaign and add the positions and candidates. Voters pick a candidate, choose how many votes to buy, and pay with Flutterwave (card, bank transfer, USSD or bank account). **A vote only counts after the payment is confirmed**, so the leaderboard can always be trusted.

---

## Contents

1. [The problem VotePay solves](#1-the-problem-votepay-solves)
2. [How it works (plain English)](#2-how-it-works-plain-english)
3. [Who uses it](#3-who-uses-it)
4. [Features](#4-features)
5. [How the money works](#5-how-the-money-works)
6. [Tech stack](#6-tech-stack)
7. [Project structure](#7-project-structure)
8. [Running it on your computer](#8-running-it-on-your-computer)
9. [Environment variables](#9-environment-variables)
10. [API reference](#10-api-reference)
11. [Database](#11-database)
12. [The payment flow, step by step](#12-the-payment-flow-step-by-step)
13. [Security](#13-security)
14. [Deployment](#14-deployment)
15. [Known limitations & roadmap](#15-known-limitations--roadmap)
16. [Glossary](#16-glossary)

---

## 1. The problem VotePay solves

Most paid contests in Nigeria today run like this:

- Voters send money to the organizer's bank account.
- They screenshot the receipt and send it on WhatsApp.
- Someone counts the screenshots in a spreadsheet.

That process is slow, easy to fake (edited receipts), hard to audit, and it starts arguments about the final count.

VotePay replaces all of that. Payments go through Flutterwave, VotePay checks each one directly with Flutterwave, and votes are added to the count automatically. Anyone can watch the live results.

---

## 2. How it works (plain English)

```
 ORGANIZER                          VOTER
 ─────────                          ─────
 1. Signs up on VotePay
 2. Creates a campaign
    (e.g. "Campus Queen 2026",
     ₦100 per vote)
 3. Adds positions
    (e.g. "Most Beautiful Girl")
 4. Adds candidates to each
 5. Clicks "Go live"
 6. Shares the link  ───────────►  7. Opens the link
                                    8. Taps "Vote for Adaeze"
                                    9. Picks how many votes (1–100)
                                   10. Enters name + email
                                   11. Pays on Flutterwave
                                   12. Comes back to VotePay
                                       → "Your votes are in! 🎉"
 13. Watches votes and earnings
     update live on the dashboard  ◄── Live results page
                                       (anyone can view)
```

Voters **don't need an account**. Only organizers sign up.

---

## 3. Who uses it

| Person | What they do |
|---|---|
| **Organizer** | Creates and manages campaigns, adds positions and candidates, goes live, pauses or ends voting, and tracks earnings. |
| **Voter** | Opens a campaign link, picks a candidate, pays, and sees their votes counted. |
| **Anyone** | Can browse live campaigns and watch real-time results. |

---

## 4. Features

### For voters
- Browse live and ended campaigns, with search
- A campaign page with every position and candidate, ranked by votes
- Buy 1 to 100 votes in a single payment
- Pay with card, bank transfer, USSD or bank account through Flutterwave
- A confirmation screen after payment showing the amount, number of votes and payment reference
- Live results that refresh every 10 seconds, with a list view and a chart view

### For organizers
- Sign up and log in
- Create a campaign with a title, description, price per vote (minimum ₦10) and optional start and end dates
- Add **positions** (e.g. "Best Dressed", "Head Boy") and **candidates** (name, bio and photo link)
- Change a campaign's status: **Draft → Live → Paused → Ended**
- A dashboard showing total collected, your earnings (90%), the platform fee (10%) and the amount available to withdraw
- A shareable public link with one-tap copy

### Campaign statuses

| Status | Meaning | Can people vote? |
|---|---|---|
| `draft` | Being set up and not public yet | ❌ |
| `active` (shown as **LIVE**) | Voting is open | ✅ |
| `paused` | Temporarily stopped by the organizer | ❌ |
| `ended` | Closed for good; the results are final | ❌ |

---

## 5. How the money works

- The **organizer sets the price per vote** (minimum ₦10.00).
- The **server calculates the total**: price × number of votes. The voter's browser never decides the amount.
- Each payment is split automatically:
  - **90%** to the organizer
  - **10%** to VotePay (the platform fee, set by `PLATFORM_FEE_PERCENT`)

**Example:** 5 votes at ₦100 = **₦500**. The organizer earns **₦450** and VotePay keeps **₦50**.

All money is stored in **kobo** (₦1 = 100 kobo) as whole numbers, so there are no rounding errors.

> ⚠️ Withdrawals (paying organizers out to their bank account) are not built yet. The database table exists, but there is no API endpoint for it. See the [roadmap](#15-known-limitations--roadmap).

---

## 6. Tech stack

| Layer | Technology | Why |
|---|---|---|
| Frontend | **Next.js 15** (App Router), **React 19**, **TypeScript** | Fast, modern React framework |
| Styling | **Tailwind CSS 3** | Utility-first CSS with a custom Gen Z / neo-brutalist theme |
| Icons | **lucide-react** | Clean, consistent icons |
| Backend | **FastAPI** (Python 3.12) | Fast async API with automatic docs |
| Database | **PostgreSQL** on **Supabase** | Reliable SQL database with triggers |
| DB driver | **asyncpg** | Async PostgreSQL access |
| Auth | **JWT** (python-jose) + **bcrypt** (passlib) | Stateless login tokens and safe password hashing |
| Payments | **Flutterwave** | Nigeria's main payment gateway (card, transfer, USSD) |
| HTTP client | **httpx** | Calls the Flutterwave API |

---

## 7. Project structure

```
votepay/
├── backend/                     ← FastAPI API
│   ├── app/
│   │   ├── main.py              ← App entry: CORS, routers, /health
│   │   ├── config.py            ← Settings read from .env
│   │   ├── database.py          ← PostgreSQL connection pool
│   │   ├── dependencies.py      ← DB connection + "current user" helpers
│   │   ├── routers/
│   │   │   ├── auth.py          ← /auth/register, /auth/login, /auth/me
│   │   │   ├── campaigns.py     ← Campaigns, positions, candidates, results
│   │   │   ├── votes.py         ← /votes/initiate, /votes/status/{tx_ref}
│   │   │   └── webhooks.py      ← /webhooks/flutterwave
│   │   ├── schemas/             ← Request/response shapes (Pydantic)
│   │   └── services/
│   │       ├── flutterwave.py   ← Create payment links, verify payments
│   │       └── campaign_service.py ← Builds live results
│   ├── schema.sql               ← Full database setup (run once)
│   ├── requirements.txt
│   └── .env.example
│
└── frontend/                    ← Next.js website
    ├── app/
    │   ├── (public)/            ← Pages with the public navbar + footer
    │   │   ├── page.tsx         ← Landing page  (/)
    │   │   ├── campaigns/       ← Explore       (/campaigns)
    │   │   ├── c/[campaignId]/  ← Campaign + vote  (/c/:id)
    │   │   │   └── results/     ← Live results  (/c/:id/results)
    │   │   └── vote/callback/   ← After payment (/vote/callback)
    │   ├── (auth)/              ← /login and /register
    │   ├── dashboard/           ← Organizer area (login required)
    │   │   ├── page.tsx         ← Your campaigns
    │   │   ├── new/             ← Create campaign
    │   │   ├── campaigns/[id]/  ← Manage campaign (4 tabs)
    │   │   └── account/         ← Your account
    │   ├── layout.tsx           ← Fonts, auth + toast providers
    │   └── globals.css          ← Design system (buttons, cards, inputs…)
    ├── components/              ← Navbar, Footer, VoteModal, ResultsView, UI kit
    ├── lib/
    │   ├── api.ts               ← Talks to the backend
    │   ├── auth.tsx             ← Login state
    │   ├── format.ts            ← ₦ money, dates, initials
    │   ├── hooks.ts             ← Data loading + polling
    │   └── types.ts             ← TypeScript types matching the API
    ├── public/logo.png          ← Shown on the Flutterwave payment page
    ├── tailwind.config.ts       ← Colours, fonts, shadows
    └── .env.example
```

---

## 8. Running it on your computer

### What you need
- **Python 3.12**
- **Node.js 20+** and npm
- A free **Supabase** project (for PostgreSQL)
- A **Flutterwave** account (test mode keys are fine for development)

### Step 1: Set up the database
1. Create a project on [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste the whole of `backend/schema.sql`, and click **Run**.
3. Go to **Project Settings → Database** and copy the connection string. That's your `DATABASE_URL`.

### Step 2: Run the backend
```bash
cd backend
python3.12 -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env              # then fill in the values (section 9)
uvicorn app.main:app --reload --port 8000
```
Check that it works:
- http://localhost:8000/health should return `{"status":"ok"}`
- http://localhost:8000/docs has interactive API docs (development mode only)

> On Ubuntu, if `venv` fails with "ensurepip is not available", run `sudo apt install python3.12-venv` first.

### Step 3: Run the frontend
```bash
cd frontend
cp .env.example .env.local        # NEXT_PUBLIC_API_URL=http://localhost:8000
npm install
npm run dev
```
Open **http://localhost:3000** 🎉

### Step 4: Try the full flow
1. Click **Start a campaign** and register.
2. Create a campaign, add a position and a candidate, then click **Go live**.
3. Open the public link, vote, and pay with a [Flutterwave test card](https://developer.flutterwave.com/docs/integration-guides/testing-helpers).
4. For payments to be confirmed on your laptop, Flutterwave must be able to reach your webhook. Expose your backend with a tunnel such as `ngrok http 8000`, then set the webhook URL in the Flutterwave dashboard to `https://<your-tunnel>/webhooks/flutterwave`.

---

## 9. Environment variables

### Backend: `backend/.env`

| Variable | What it is | Example |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://postgres:…@db.xxx.supabase.co:5432/postgres` |
| `SUPABASE_URL` | Your Supabase project URL | `https://xxx.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service key (keep secret) | `eyJ…` |
| `JWT_SECRET` | Secret used to sign login tokens. Use a long random string. | `openssl rand -hex 32` |
| `JWT_ALGORITHM` | Token signing algorithm | `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | How long a login lasts | `60` |
| `FLUTTERWAVE_PUBLIC_KEY` | From the Flutterwave dashboard | `FLWPUBK-…` |
| `FLUTTERWAVE_SECRET_KEY` | From the Flutterwave dashboard (keep secret) | `FLWSECK-…` |
| `FLUTTERWAVE_ENCRYPTION_KEY` | From the Flutterwave dashboard | `…` |
| `FLUTTERWAVE_WEBHOOK_SECRET` | The "secret hash" you set in Flutterwave's webhook settings | `my-webhook-hash` |
| `APP_ENV` | `development` or `production`. Production hides `/docs`. | `development` |
| `BASE_URL` | Where the API lives | `https://api.votepay.ng` |
| `FRONTEND_URL` | Where the website lives. Used for CORS and the payment return link. | `https://votepay.ng` |
| `PLATFORM_FEE_PERCENT` | VotePay's cut of each payment | `10` |

### Frontend: `frontend/.env.local`

| Variable | What it is | Example |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | The backend's address | `http://localhost:8000` |

> 🔒 Never commit `.env` or `.env.local` to Git. Both are listed in `.gitignore`.

---

## 10. API reference

Base URL: your backend (e.g. `http://localhost:8000`). All bodies are JSON.
🔒 = requires the header `Authorization: Bearer <token>`.

### Auth
| Method | Path | What it does |
|---|---|---|
| `POST` | `/auth/register` | Create an organizer account. Body: `full_name, email, password, phone?`. Returns a token. |
| `POST` | `/auth/login` | Log in. Body: `email, password`. Returns a token. |
| `GET` 🔒 | `/auth/me` | Your profile |

### Campaigns
| Method | Path | What it does |
|---|---|---|
| `GET` | `/campaigns?status=active&limit=50&offset=0` | List campaigns (filter by `draft`, `active`, `paused` or `ended`) |
| `POST` 🔒 | `/campaigns` | Create a campaign. Body: `title, description?, vote_price_naira, starts_at?, ends_at?` |
| `GET` | `/campaigns/{id}` | One campaign with all positions and candidates. The organizer also gets `earnings`. |
| `PUT` 🔒 | `/campaigns/{id}` | Update `title`, `description`, `status`, `starts_at` or `ends_at` (organizer only) |
| `POST` 🔒 | `/campaigns/{id}/posts` | Add a position. Body: `title, description?, sort_order` |
| `POST` 🔒 | `/posts/{postId}/candidates` | Add a candidate. Body: `name, bio?, image_url?` |
| `GET` | `/campaigns/{id}/results` | Live vote counts and percentages per position |

### Votes
| Method | Path | What it does |
|---|---|---|
| `POST` | `/votes/initiate` | Start a vote purchase. Body: `campaign_id, candidate_id, vote_quantity (1–100), voter_name, voter_email, voter_phone?`. Returns `tx_ref` and a Flutterwave `payment_link`. |
| `GET` | `/votes/status/{tx_ref}` | Check a payment's status: `pending`, `successful`, `failed` or `refunded` |

### Webhooks and health
| Method | Path | What it does |
|---|---|---|
| `POST` | `/webhooks/flutterwave` | Flutterwave calls this when a payment completes. Not for browsers. |
| `GET` | `/health` | Returns `{"status":"ok"}` |

Errors come back as `{"detail": "message"}`.

---

## 11. Database

Six tables in PostgreSQL:

| Table | What it stores |
|---|---|
| `users` | Organizers: email, name, phone, hashed password |
| `campaigns` | Each contest: title, price (kobo), status, dates, and running money totals |
| `posts` | Positions inside a campaign (e.g. "Most Beautiful Girl") |
| `candidates` | People in each position, plus their `vote_count` |
| `vote_transactions` | Every vote purchase: voter details, amount, fee split, status |
| `withdrawals` | Organizer payouts (table only; not used yet) |

```
users ──< campaigns ──< posts ──< candidates
                │                     │
                └──< vote_transactions >┘
                └──< withdrawals
```

### The automatic parts (database triggers)
When a payment is marked **successful**, two triggers run inside the same database transaction:
- **`trg_sync_candidate_votes`** adds the votes to `candidates.vote_count`.
- **`trg_sync_campaign_earnings`** adds the money to the campaign's totals (collected, platform earned, organizer earned).

Because both happen in one transaction, the vote count and the money can never get out of sync.

---

## 12. The payment flow, step by step

```
Voter's browser          VotePay API              Flutterwave            Database
───────────────          ───────────              ───────────            ────────
Click "Pay ₦500"
   │  POST /votes/initiate
   ├──────────────────────►  check campaign is live
   │                         check candidate exists
   │                         amount = price × qty
   │                         split 90% / 10%
   │                         save as "pending" ─────────────────────────► vote_transactions
   │                         ask for payment link ──► create checkout
   │  ◄────────────────────  payment_link + tx_ref ◄──
   │
   ├── redirect to Flutterwave ───────────────────► voter pays
   │                                                     │
   │                         POST /webhooks/flutterwave ◄┘
   │                         check secret hash
   │                         re-verify with Flutterwave API
   │                         (amount + currency must match)
   │                         mark "successful" ─────────────────────────► triggers add votes
   │                                                                       + earnings
   │  ◄── Flutterwave sends voter back to /vote/callback?tx_ref=…
   │
   │  GET /votes/status/{tx_ref}  (every 3s, for up to 2 minutes)
   ├──────────────────────►
   │  ◄──────── "successful"
   ▼
"Your votes are in! 🎉"
```

Key points:
- A vote is added **only** from the webhook, after VotePay has checked the payment with Flutterwave itself. Visiting the callback page on its own does nothing.
- If Flutterwave sends the same webhook twice, the second one is ignored, so votes are never double-counted.
- If the amount doesn't match, the payment is marked `failed` and no votes are added.

---

## 13. Security

- **Passwords** are hashed with bcrypt and never stored in plain text.
- **Login** uses signed JWT tokens that expire (60 minutes by default).
- **Prices are set on the server**, so voters can't change what they pay.
- **Webhooks are verified** with Flutterwave's `verif-hash` header, and every payment is then re-checked against Flutterwave's API.
- **Organizer-only actions** (editing campaigns, adding candidates, seeing earnings) check that you own the campaign.
- **CORS** only allows the configured `FRONTEND_URL`.
- **API docs** (`/docs`) are switched off when `APP_ENV=production`.

---

## 14. Deployment

| Part | Suggested host | Notes |
|---|---|---|
| Frontend | **Vercel** | Set `NEXT_PUBLIC_API_URL` to the live API. |
| Backend | **Render**, **Railway** or **Fly.io** | Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Set every backend env var and `APP_ENV=production`. |
| Database | **Supabase** | Already hosted. |

After deploying:
1. Set `FRONTEND_URL` in the backend to the Vercel URL, otherwise browsers will get CORS errors.
2. In the Flutterwave dashboard, set the webhook URL to `https://<your-api>/webhooks/flutterwave` and the secret hash to match `FLUTTERWAVE_WEBHOOK_SECRET`.
3. Switch Flutterwave from **test** to **live** keys when you're ready for real money.

---

## 15. Known limitations & roadmap

| Item | Status | Notes |
|---|---|---|
| Public campaign page needs no login | ⚠️ Backend fix needed | `GET /campaigns/{id}` currently rejects visitors with no token. The frontend works around this by rebuilding the page from the list and results endpoints, but candidate photos and bios are missing until the backend allows anonymous access. |
| "My campaigns" endpoint | 🔜 Planned | The dashboard currently loads up to 200 campaigns and filters for yours. |
| Withdrawals | 🔜 Planned | The table exists; the API endpoint and Flutterwave payout are still to build. |
| Edit or delete positions and candidates | 🔜 Planned | They can only be added for now. |
| Change price after creation | ❌ Not allowed | Keeps things fair for people who have already voted. |
| Photo upload | 🔜 Planned | Candidates use an image link for now. |
| Password reset | 🔜 Planned | |
| Automatic start/end by date | 🔜 Planned | Dates are shown, but status is changed by hand for now. |

---

## 16. Glossary

| Word | Meaning |
|---|---|
| **Campaign** | One contest, e.g. "Campus Queen 2026" |
| **Position / Post** | A category inside a campaign, e.g. "Most Beautiful Girl". (The code calls these `posts`.) |
| **Candidate** | A person you can vote for in a position |
| **Kobo** | 1/100 of a naira. All money is stored in kobo. |
| **tx_ref** | VotePay's unique payment reference, e.g. `VPAY-3F9A…` |
| **Webhook** | A message Flutterwave's servers send to VotePay when a payment finishes |
| **JWT** | The login token the website keeps after you sign in |
| **Platform fee** | VotePay's 10% share of each payment |

---

Made in Nigeria 🇳🇬 · Payments secured by Flutterwave