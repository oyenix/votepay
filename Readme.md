# VotePay 🗳️💸

**Pay to vote. Count every naira. Trust every result.**

VotePay is a Nigerian platform for running **paid voting contests** and **award sales**: pageants, award nights, school and SUG elections, talent shows, "Face of the Faculty", class awards, and anything else where people pay to vote or to win.

Organizers create a campaign, add candidates (or awards), and share the link. Voters pay with **Bachs** (card or bank transfer). **A vote only counts after the payment is confirmed**, so the leaderboard can always be trusted. Organizers withdraw their money straight to their Nigerian bank account.

---

## Contents

1. [The problem VotePay solves](#1-the-problem-votepay-solves)
2. [How it works (plain English)](#2-how-it-works-plain-english)
3. [Who uses it](#3-who-uses-it)
4. [Features](#4-features)
5. [How the money works](#5-how-the-money-works)
6. [What the 10% platform fee pays for](#6-what-the-10-platform-fee-pays-for)
7. [Tech stack](#7-tech-stack)
8. [Project structure](#8-project-structure)
9. [Running it on your computer](#9-running-it-on-your-computer)
10. [Environment variables](#10-environment-variables)
11. [API reference](#11-api-reference)
12. [Database and migrations](#12-database-and-migrations)
13. [The payment flow, step by step](#13-the-payment-flow-step-by-step)
14. [Security](#14-security)
15. [Deployment](#15-deployment)
16. [Testing payments (Bachs sandbox)](#16-testing-payments-bachs-sandbox)
17. [Troubleshooting](#17-troubleshooting)
18. [Roadmap](#18-roadmap)
19. [Glossary](#19-glossary)

---

## 1. The problem VotePay solves

Most paid contests in Nigeria today run like this:

- Voters send money to the organizer's bank account.
- They screenshot the receipt and send it on WhatsApp.
- Someone counts the screenshots in a spreadsheet.

That's slow, easy to fake (edited receipts), hard to audit, and it starts arguments about the final count.

VotePay replaces all of that. Payments go through Bachs, VotePay checks every payment directly with Bachs, and votes are added automatically. Anyone can watch the live results, and organizers can see every naira that came in.

---

## 2. How it works (plain English)

```
 ORGANIZER                          VOTER
 ─────────                          ─────
 1. Signs up on VotePay
 2. Creates a campaign
    (e.g. "Campus Queen 2026",
     ₦100 per vote, cover image)
 3. Adds positions + candidates
    (with photos)
 4. Clicks "Go live"
 5. Shares the campaign link  ───►  6. Opens the link (sees the cover
    or a candidate's own link          or the candidate's photo in the
                                       WhatsApp/X preview)
                                    7. Taps "Vote for Adaeze"
                                    8. Picks how many votes
                                    9. Pays on the Bachs checkout
                                   10. Comes back to VotePay
                                       → "Your votes are in! 🎉"
11. Gets a notification for each
    vote, watches earnings grow
12. Withdraws to their bank  ◄────  Live results page (anyone can view)
```

Voters **don't need an account**. Only organizers (and their team) sign up.

**Award sales** work the same way, except each award ("Tallest Guy in Class", "Best Dressed") has a fixed price, and **the first person to pay wins it**. The buyer types the name of the winner.

---

## 3. Who uses it

| Person | What they do |
|---|---|
| **Organizer** (campaign creator) | Creates campaigns, adds candidates or awards, goes live, invites admins, sees earnings, **withdraws money**. |
| **Campaign admin** | Invited by email. Helps run the campaign (candidates, awards, settings, status). **Can't see or withdraw money.** |
| **Voter / buyer** | Opens a link, pays, and sees their vote counted or the award won. No account needed. |
| **Platform owner** | Runs VotePay. Sees VotePay's total earnings and withdraws the platform fees from the **Platform earnings** page. |
| **Anyone** | Can browse live campaigns and watch real-time results. |

---

## 4. Features

### For voters and buyers
- Browse live and ended campaigns, with search
- Campaign page with a cover image, every position and candidate, ranked by votes
- **Candidate share links** (`/c/<campaign>?vote=<candidate>`) open the checkout for that candidate straight away
- **Link previews**: shared links show the campaign cover, or the candidate's photo, on WhatsApp, X, Facebook and Telegram
- Buy several votes in one payment (minimum payment ₦100)
- Pay with card or bank transfer on the Bachs checkout
- A confirmation page after payment (it keeps checking with Bachs until the payment is confirmed)
- Live results that refresh automatically, as a list or a chart
- **Award sales**: buy an award for someone. It's reserved for you for 15 minutes while you pay, and the first person to pay wins it. If two people pay at the same moment, the late one is refunded automatically.

### For organizers
- Sign up and log in
- Two campaign types: **Voting** (price per vote, minimum ₦50) and **Award sales** (a price per award, minimum ₦100)
- **Cover image** for each campaign (upload or paste a link); shown on the page and in link previews
- Add positions and candidates, with **photo upload** (JPG, PNG, WebP or GIF, up to 5 MB) or a photo link
- Change status: **Draft → Live → Paused → Ended**
- **Team**: invite admins by email. They get a pop-up to accept or decline the moment they sign up or log in.
- **Notifications** (bell icon): every vote and its amount, award sales, status changes, team changes, withdrawals, and when a campaign ends
- **Earnings**: total collected, your 90%, the 10% platform fee, and what you can withdraw
- **Withdrawals**: pick your bank, enter your account number (the account name is checked with the bank), choose an amount and send. A history list shows each withdrawal's status: **Pending → Processing → Paid** (or **Failed**, with the reason; failed money goes back to your balance).

### For the platform owner
- **Platform earnings** page (`/dashboard/platform`), visible only to emails in `PLATFORM_ADMIN_EMAILS`
- See total money collected, platform fees earned, estimated Bachs fees, what has been withdrawn, and what's still owed to organizers
- Withdraw VotePay's earnings to a bank account, with a history and status for each payout

### Campaign statuses

| Status | Meaning | Can people pay? |
|---|---|---|
| `draft` | Being set up, not public yet | ❌ |
| `active` (shown as **LIVE**) | Open | ✅ |
| `paused` | Temporarily stopped | ❌ |
| `ended` | Closed for good; results are final | ❌ |

---

## 5. How the money works

- The **organizer sets the price** per vote (minimum ₦50) or per award (minimum ₦100).
- **Bachs only accepts payments of ₦100 or more**, so at ₦50 per vote a voter needs to buy at least 2 votes. The app tells them so.
- The **server calculates every amount** (price × votes). The voter's browser never decides what's charged.
- Each payment is split automatically:
  - **90% to the organizer**
  - **10% to VotePay**, the platform fee (`PLATFORM_FEE_PERCENT`)
- **Bachs' processing fee (about 1.5%) is paid out of VotePay's 10%**, never from the organizer's 90%.

**Example:** 5 votes at ₦100 = **₦500** paid.

| Who | Amount |
|---|---|
| Organizer (90%) | **₦450.00**, all of it withdrawable |
| VotePay fee (10%) | ₦50.00 |
| Bachs processing fee (~1.5% of ₦500) | −₦7.50, paid from VotePay's ₦50 |
| What VotePay actually keeps | **≈ ₦42.50** |

Money is stored in **kobo** (₦1 = 100 kobo) as whole numbers, so there are no rounding errors.

### Where the money sits
All payments land in the VotePay **Bachs balance**. Inside that balance:
- **Organizer money** = everything organizers have earned minus what they've withdrawn. Only the campaign creator can withdraw it, only up to their own available amount.
- **Platform money** = platform fees − Bachs fees − platform withdrawals. Only the platform owner can withdraw it, from the Platform earnings page.

The two never mix: the platform page refuses to withdraw more than the platform's share, so organizers' money is always there for them.

---

## 6. What the 10% platform fee pays for

The 10% isn't profit on top. It's what keeps VotePay running for every organizer and voter. It covers:

| Cost | Why it exists |
|---|---|
| **Payment processing** | Bachs charges about 1.5% on every payment. VotePay pays it out of the 10%, so organizers always get a clean 90%. |
| **Payout fees** | Every withdrawal to a bank account carries a transfer fee from Bachs. |
| **Refunds** | Late award payments are refunded automatically, and refunds can carry fees too. |
| **Servers and hosting** | The website and API (Vercel), running 24/7 so voting never stops in the middle of a contest. |
| **Database and storage** | Supabase hosts the database, plus every candidate photo and cover image, and the bandwidth to show them to thousands of voters. |
| **Security** | Webhook signature checks, payment re-verification, encrypted connections, backups and monitoring, so nobody can fake a vote or a payment. |
| **Fraud and dispute handling** | Investigating suspicious payments, chargebacks and disputes, and keeping an audit trail of every transaction. |
| **Customer support** | Helping voters whose bank debited them, organizers with payouts, and everyone in between. |
| **Development and maintenance** | New features (award sales, team admins, notifications, link previews…), bug fixes, and keeping up with bank and payment-provider changes. |
| **Notifications and messaging** | In-app notifications today; email and SMS alerts later. |
| **Domain, compliance and admin** | Domain names, business registration, KYC with the payment provider, and accounting. |
| **Growth** | Marketing that brings more voters to every campaign, which means more money for organizers. |

Compared with collecting money by bank transfer and counting screenshots, organizers get instant checkout, automatic counting, live results, fraud protection and payouts, all for 10%, with no setup cost and nothing to pay if nobody votes.

---

## 7. Tech stack

| Layer | Technology |
|---|---|
| Frontend | **Next.js 15** (App Router), **React 19**, **TypeScript**, **Tailwind CSS 3**, lucide-react icons |
| Backend | **FastAPI** (Python 3.12), **asyncpg**, Pydantic v2 |
| Database | **PostgreSQL** on **Supabase** (with triggers that keep vote counts and money totals in sync) |
| File storage | **Supabase Storage** (candidate photos and cover images) |
| Auth | **JWT** (python-jose) + **bcrypt** password hashing (passlib) |
| Payments and payouts | **Bachs** (hosted checkout, refunds, bank payouts, signed webhooks) |
| Hosting | **Vercel** (frontend and backend), Docker image available for Render, Railway or Fly |

---

## 8. Project structure

```
votepay/
├── backend/                        ← FastAPI API
│   ├── app/
│   │   ├── main.py                 ← App entry: CORS, routers, /health
│   │   ├── config.py               ← Settings read from env vars
│   │   ├── database.py             ← Connection pool; runs migrations on startup
│   │   ├── dependencies.py         ← DB connection + current-user helpers
│   │   ├── permissions.py          ← owner / admin role checks
│   │   ├── activity.py             ← Writes notifications (campaign activity)
│   │   ├── routers/
│   │   │   ├── auth.py             ← /auth/register, /login, /me
│   │   │   ├── campaigns.py        ← Campaigns, positions, candidates, results
│   │   │   ├── team.py             ← /campaigns/mine, admins, invites
│   │   │   ├── votes.py            ← Start a vote payment, check its status
│   │   │   ├── awards.py           ← Award sales (15-min hold, first to pay wins)
│   │   │   ├── withdrawals.py      ← Banks, account lookup, organizer payouts
│   │   │   ├── platform.py         ← Platform owner earnings + payouts
│   │   │   ├── uploads.py          ← Image uploads
│   │   │   ├── notifications.py    ← Notification bell
│   │   │   └── webhooks.py         ← /webhooks/bachs
│   │   ├── schemas/                ← Request/response shapes (Pydantic)
│   │   └── services/
│   │       ├── bachs.py            ← Checkout, verify, refunds, payouts, webhook signatures
│   │       ├── storage.py          ← Supabase Storage uploads
│   │       └── campaign_service.py ← Live results
│   ├── migrations/                 ← 001…005, applied automatically on startup
│   ├── schema.sql                  ← Base database (run once on a new database)
│   ├── check_db.py                 ← Shows which DB you're on and what's missing
│   ├── Dockerfile, docker-compose.yml
│   ├── requirements.txt
│   └── .env.example
│
└── frontend/                       ← Next.js website
    ├── app/
    │   ├── (public)/               ← Landing, explore, campaign pages, payment callbacks
    │   │   ├── c/[campaignId]/     ← Campaign page (page.tsx builds link previews,
    │   │   │                          CampaignView.tsx is the page) + results/
    │   │   ├── vote/callback/      ← After a vote payment
    │   │   └── award/callback/     ← After an award payment
    │   ├── (auth)/                 ← /login and /register
    │   └── dashboard/              ← Organizer area (login required)
    │       ├── page.tsx            ← Your campaigns
    │       ├── new/                ← Create a campaign
    │       ├── campaigns/[id]/     ← Manage (tabs) + withdraw/
    │       ├── platform/           ← Platform earnings (platform owner only)
    │       └── account/
    ├── components/                 ← UI kit, VoteModal, BuyAwardModal, Notifications, ImagePicker…
    ├── lib/                        ← API client, auth, hooks, formatting, types
    └── public/logo.png, logo.svg
```

---

## 9. Running it on your computer

### What you need
- **Python 3.12** and **Node.js 20+**
- A free **Supabase** project
- A **Bachs** account (the sandbox is enough for development)

### Step 1: Database
1. Create a project on [supabase.com](https://supabase.com).
2. In the **SQL Editor**, run the whole of `backend/schema.sql` once.
3. Copy the **Session pooler** connection string (Connect → Session pooler). That's your `DATABASE_URL`. URL-encode special characters in the password (`@` → `%40`, `&` → `%26`).

The migrations in `backend/migrations/` run by themselves every time the backend starts.

### Step 2: Backend
```bash
cd backend
python3.12 -m venv venv
source venv/bin/activate              # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                  # fill in the values (section 10)
python check_db.py                    # optional: shows which DB you're on
uvicorn app.main:app --reload --port 8000
```
- http://localhost:8000/health should return `{"status":"ok"}`
- http://localhost:8000/docs has interactive API docs (development only)

Or with Docker: `docker compose up --build`.

### Step 3: Frontend
```bash
cd frontend
cp .env.example .env.local            # NEXT_PUBLIC_API_URL=http://localhost:8000
npm install                           # or pnpm install
npm run dev                           # http://localhost:3000
```

### Step 4: Try it
Register, create a campaign, add a candidate, go live, then open the public link and vote using the Bachs sandbox (section 16). Bachs can't reach `localhost`, so for webhooks expose your backend with `ngrok http 8000`. The confirmation page also checks with Bachs directly, so payments still confirm without a webhook.

---

## 10. Environment variables

### Backend (`backend/.env`, or the Vercel project settings)

| Variable | What it is | Example |
|---|---|---|
| `DATABASE_URL` | Supabase Postgres connection string (Session or Transaction pooler) | `postgresql://postgres.xxx:pass@aws-0-…pooler.supabase.com:5432/postgres` |
| `SUPABASE_URL` | Supabase project URL (for image storage) | `https://xxx.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase secret key (`sb_secret_…`) | — |
| `JWT_SECRET` | Long random string used to sign logins | `openssl rand -hex 32` |
| `BACHS_SECRET_KEY` | Bachs API key. `sk_sandbox_…` uses the sandbox automatically. | `sk_sandbox_…` / `sk_live_…` |
| `BACHS_WEBHOOK_SECRET` | Signing secret of your Bachs webhook endpoint | — |
| `APP_ENV` | `development` or `production` (production hides `/docs`) | `production` |
| `BASE_URL` | Where the API lives | `https://votepay-backend.vercel.app` |
| `FRONTEND_URL` | Where the website lives (CORS + payment return page). No trailing `/`. | `https://votepay.vercel.app` |
| `PLATFORM_FEE_PERCENT` | VotePay's share of each payment | `10` |
| `PAYMENT_FEE_PERCENT` | Bachs' processing fee, subtracted from the platform share | `1.5` |
| `PLATFORM_ADMIN_EMAILS` | Who can open the Platform earnings page (comma-separated) | `you@gmail.com` |

### Frontend (`frontend/.env.local`, or the Vercel project settings)

| Variable | What it is | Example |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | The backend address | `https://votepay-backend.vercel.app` |
| `NEXT_PUBLIC_SITE_URL` | The website address (for link previews) | `https://votepay.vercel.app` |

> 🔒 Never commit `.env` files. They're in `.gitignore`.

---

## 11. API reference

All bodies are JSON. 🔒 = needs `Authorization: Bearer <token>`. Errors come back as `{"detail": "message"}`.

### Auth
| Method | Path | What it does |
|---|---|---|
| `POST` | `/auth/register` | Create an account (`full_name, email, password, phone?`) |
| `POST` | `/auth/login` | Log in, returns a token |
| `GET` 🔒 | `/auth/me` | Your profile, including `is_platform_admin` |

### Campaigns, positions, candidates
| Method | Path | What it does |
|---|---|---|
| `GET` | `/campaigns?status=active` | List campaigns |
| `GET` 🔒 | `/campaigns/mine` | Campaigns you created or help run |
| `POST` 🔒 | `/campaigns` | Create (`title, description?, campaign_type, vote_price_naira?, cover_image_url?, starts_at?, ends_at?`) |
| `GET` | `/campaigns/{id}` | Full campaign. Owners also get `earnings`; `my_role` says owner/admin. |
| `PUT` 🔒 | `/campaigns/{id}` | Update title, description, status, dates, cover (owner or admin) |
| `POST` 🔒 | `/campaigns/{id}/posts` | Add a position |
| `POST` 🔒 | `/posts/{postId}/candidates` | Add a candidate (`name, bio?, image_url?`) |
| `GET` | `/campaigns/{id}/results` | Live results |
| `POST` 🔒 | `/uploads/image` | Upload an image (form field `file`), returns `{url}` |

### Team and notifications
| Method | Path | What it does |
|---|---|---|
| `GET` 🔒 | `/campaigns/{id}/admins` | Owner and admins |
| `POST` 🔒 | `/campaigns/{id}/admins` | Invite by email (owner) |
| `DELETE` 🔒 | `/campaigns/{id}/admins/{adminId}` | Remove, cancel an invite, or leave |
| `GET` 🔒 | `/invites` | Your pending invites |
| `POST` 🔒 | `/invites/{id}/accept`, `/invites/{id}/decline` | Respond to an invite |
| `GET` 🔒 | `/notifications` | Latest activity on your campaigns |
| `POST` 🔒 | `/notifications/read` | Mark all as read |

### Votes and awards
| Method | Path | What it does |
|---|---|---|
| `POST` | `/votes/initiate` | Start a vote payment, returns `tx_ref` + Bachs `payment_link` |
| `GET` | `/votes/status/{tx_ref}` | `pending`, `successful`, `failed` (also double-checks with Bachs if still pending) |
| `POST` 🔒 | `/campaigns/{id}/awards` | Add an award for sale |
| `POST` | `/awards/{id}/buy` | Reserve for 15 minutes and get a payment link |
| `GET` | `/awards/status/{tx_ref}` | Purchase status |

### Money out
| Method | Path | What it does |
|---|---|---|
| `GET` 🔒 | `/banks` | Nigerian banks |
| `POST` 🔒 | `/banks/resolve` | Account holder's name |
| `GET` 🔒 | `/campaigns/{id}/withdrawals` | Organizer withdrawal history |
| `POST` 🔒 | `/campaigns/{id}/withdrawals` | Organizer withdrawal (campaign creator only) |
| `GET` 🔒 | `/platform/summary` | Platform earnings (platform owner) |
| `GET` 🔒 | `/platform/withdrawals` | Platform payout history |
| `POST` 🔒 | `/platform/withdrawals` | Withdraw platform earnings |

### Webhooks and health
| Method | Path | What it does |
|---|---|---|
| `POST` | `/webhooks/bachs` | Bachs events: `collection.succeeded`, `payout.paid`, `payout.failed` |
| `GET` | `/health` | `{"status":"ok"}` |

---

## 12. Database and migrations

| Table | What it stores |
|---|---|
| `users` | Accounts (organizers, admins, platform owner) |
| `campaigns` | Each contest: type, price, status, dates, cover image, money totals |
| `posts`, `candidates` | Positions and candidates (with `vote_count`) |
| `vote_transactions` | Every vote payment: voter, amount, fee split, status |
| `awards`, `award_purchases` | Award sales and every attempt to buy one |
| `campaign_admins` | Team invites (`pending`, `accepted`, `declined`) |
| `campaign_activity` | Notifications |
| `withdrawals` | Organizer payouts |
| `platform_withdrawals` | Platform owner payouts |

**Triggers:** when a payment is marked successful, database triggers add the votes to the candidate and the money to the campaign totals in the same transaction, so counts and money can never drift apart.

**Migrations** (`backend/migrations/001` → `005`) run automatically when the backend starts, and are safe to run again. To apply them by hand: `python check_db.py --migrate`.

Note: the columns `flw_transaction_id` and `flw_transfer_id` keep their old names from the Flutterwave days. They now hold Bachs charge and payout IDs.

---

## 13. The payment flow, step by step

```
Voter's browser          VotePay API                 Bachs                 Database
───────────────          ───────────                 ─────                 ────────
Click "Pay ₦500"
   │ POST /votes/initiate
   ├──────────────────────► check campaign is live
   │                        amount = price × qty (min ₦100)
   │                        save as "pending" ───────────────────────────► vote_transactions
   │                        create checkout session ──► (reference = tx_ref)
   │ ◄──────────────────── payment_link
   ├── redirect ──────────────────────────────────────► voter pays
   │                                                        │
   │                        POST /webhooks/bachs ◄──────────┘ collection.succeeded
   │                        check HMAC signature
   │                        re-fetch payment from Bachs
   │                        (status, currency, amount, reference)
   │                        mark "successful" ───────────────────────────► triggers add votes
   │ ◄── back to /vote/callback?tx_ref=…                                   + earnings
   │ GET /votes/status/{tx_ref} (polls; if still pending,
   │ the API asks Bachs about the checkout directly)
   ▼
"Your votes are in! 🎉"
```

- Votes are added only after VotePay has verified the payment with Bachs itself.
- Repeated webhooks are ignored, so nothing is counted twice, even if the webhook and the status page confirm at the same moment.
- If the amount is short, the payment is marked `failed` and no votes are added.
- **Payouts** (organizer and platform) follow the same idea: the money is reserved first, the Bachs payout starts, and `payout.paid` or `payout.failed` finishes it. A failed payout gives the money back.

---

## 14. Security

- Passwords hashed with bcrypt; logins use expiring JWTs.
- Prices are calculated on the server only.
- Webhooks are checked with Bachs' HMAC-SHA256 signature (with a 5-minute replay window), and every payment or payout is re-fetched from Bachs before anything changes.
- Role checks: only the creator sees money and withdraws; admins manage content only; only `PLATFORM_ADMIN_EMAILS` can touch platform money.
- Withdrawals lock the balance while they're created, so two clicks can't withdraw the same money twice.
- Account names are confirmed with the bank before any payout.
- Uploads are limited to real image files of 5 MB or less.
- CORS only allows `FRONTEND_URL`; `/docs` is off in production.

---

## 15. Deployment

| Part | Host | Notes |
|---|---|---|
| Frontend | **Vercel** | Root directory `frontend`. Set `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SITE_URL`. Keep Next.js on a patched version; Vercel blocks vulnerable ones. |
| Backend | **Vercel** (or Render/Railway/Fly with the Dockerfile) | Root directory `backend`. Vercel finds `app/main.py`. Set every backend env var. |
| Database | **Supabase** | Use the pooler connection string. |

After deploying:
1. Set `FRONTEND_URL` on the backend to the exact frontend URL (no trailing `/`), or browsers get CORS errors.
2. In the Bachs dashboard, add a webhook endpoint `https://<your-api>/webhooks/bachs` with the events `collection.succeeded`, `payout.paid` and `payout.failed`, and put its signing secret in `BACHS_WEBHOOK_SECRET`.
3. Add your email to `PLATFORM_ADMIN_EMAILS`.
4. When you're ready for real money: verify your business on Bachs, then switch to the live key and a **live** webhook endpoint.

---

## 16. Testing payments (Bachs sandbox)

1. Switch the Bachs dashboard to **Sandbox**, use the `sk_sandbox_…` key, and add a sandbox webhook endpoint.
2. Vote on a live campaign and pay with any card number, e.g. `4242 4242 4242 4242` (any future expiry and any CVV).
3. Failure cards: `4000000000000002` (declined) and `4000000000009995` (insufficient funds).
4. Check: the callback page shows success, the vote count goes up, a notification appears, and earnings increase.
5. Withdraw from the campaign, and from the Platform earnings page. No real money moves in the sandbox.
6. If something doesn't update, look at **Developer Portal → Events** in Bachs (status codes, **Retry**) and your backend logs.

---

## 17. Troubleshooting

| Problem | Fix |
|---|---|
| `prepared statement … does not exist / already exists` | The Supabase pooler needs `statement_cache_size=0` (already set in `database.py`). Restart the server fully. |
| `column … does not exist` | Migrations haven't run on this database. Run `python check_db.py --migrate`. |
| CORS error in the browser | `FRONTEND_URL` on the backend doesn't exactly match the site URL. Redeploy after changing it. |
| `password cannot be longer than 72 bytes` | `bcrypt` isn't pinned. Keep `bcrypt==4.0.1` in `requirements.txt`. |
| `email-validator is not installed` | Use `pydantic[email]` in `requirements.txt`. |
| "Confirming your payment…" forever | The Bachs webhook isn't reaching the API. Check the endpoint URL, events and secret in Bachs. |
| `amount must be at least 100.00 NGN` | Bachs' ₦100 minimum. Buy more votes, or raise the price. |
| Vercel "Vulnerable version of Next.js" | Upgrade Next.js (`pnpm add next@<patched>`) and push the lockfile. |

---

## 18. Roadmap

| Item | Status |
|---|---|
| Edit or delete positions, candidates and awards | 🔜 Planned |
| Email and SMS alerts (votes, invites, payouts) | 🔜 Planned |
| Automatic start and end by date | 🔜 Planned |
| Password reset | 🔜 Planned |
| Exact Bachs fees per payment (instead of the 1.5% estimate) | 🔜 Planned |
| Change price after creation | ❌ Not allowed, to keep it fair for people who already voted |

---

## 19. Glossary

| Word | Meaning |
|---|---|
| **Campaign** | One contest, e.g. "Campus Queen 2026" |
| **Position / Post** | A category in a campaign, e.g. "Most Beautiful Girl" |
| **Candidate** | Someone you can vote for |
| **Award sale** | A campaign where each award has a price and the first to pay wins |
| **Platform fee** | VotePay's 10% share of each payment (see section 6) |
| **Kobo** | 1/100 of a naira; all money is stored in kobo |
| **tx_ref** | VotePay's payment reference (`VPAY-…` for votes, `VPAW-…` for awards) |
| **Webhook** | A message Bachs sends to VotePay when a payment or payout finishes |
| **Payout** | Money sent from the Bachs balance to a bank account (`VPW-…` organizer, `VPP-…` platform) |

---

Made in Nigeria 🇳🇬 · Payments secured by Bachs