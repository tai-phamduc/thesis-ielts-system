# Put Up a Free Personal Demo

This is the easiest low-cost route for someone who is new to this project and
does not own its existing cloud accounts. It uses **your own accounts**, not
the current owner's Google Cloud, database, domain, or production secrets.

The demo has limits: the website and basic API can be online, but it may sleep
when nobody visits. AI grading, speaking/pronunciation analysis, chat, queued
transcription, uploads, and payments are **not included**. They need services or
compute that are not reliably free.

## What you'll get

- A public website address ending in `vercel.app`
- A public API address ending in `onrender.com`
- A separate demo database and cache
- No custom domain, Google Cloud VM, paid database, or AI worker

The free plans and their limits can change. Select only options explicitly
marked **Free**. Do not upgrade or enable pay-as-you-go. This is for a small,
non-commercial demo, not a production service. Do not put real user or payment
data in it.

## Before you start

You need:

- A GitHub account with permission to fork this repository
- An email address
- A Windows computer with Git and Node.js 20 installed

Install Git from <https://git-scm.com/download/win> and Node.js 20 LTS from
<https://nodejs.org/> if they are not already installed. Open PowerShell and
check:

```powershell
git --version
node --version
npm --version
```

If GitHub's or a provider's free tier asks for a payment method, check its
current terms before continuing. For the strictest $0 setup, do not add a
payment method. Render documents that certain over-limit usage can be billed if
a payment method is attached; without one, some overages instead suspend service
or builds. Do not choose a paid plan or turn on automatic upgrades.

## Step 1 — Make your own copy on GitHub

Do not deploy the original project owner's production setup.

1. Open <https://github.com/ThanhSi1008/thesis-ielts-system>.
2. Click **Fork**.
3. Choose your personal GitHub account as the owner and create the fork.
4. Open your fork and confirm its address is
   `https://github.com/YOUR-USERNAME/thesis-ielts-system`.

This gives you a separate copy. Do not push demo changes to the owner's
repository or its `main` branch.

## Step 2 — Create a free demo database

1. Go to <https://supabase.com/> and sign up.
2. Create a new organization if asked, then choose **New project**.
3. Name it `ielts-demo`.
4. Choose the **Free** plan and a region near your app host.
5. Create a strong database password. Save it in a password manager.
6. Wait for the project to finish creating.
7. Open **Connect** and copy the PostgreSQL connection strings. Use the
   connection-string options for Prisma:
   - Runtime / pooled connection for `DATABASE_URL`
   - Session pooler or direct connection for `DIRECT_URL`

Supabase's free database can pause after a period of inactivity and has a
storage limit. If it pauses, sign in to Supabase and resume the project. This
demo's database is separate from the existing project.

## Step 3 — Create a free Redis cache

1. Go to <https://upstash.com/> and sign up.
2. In the console, choose **Redis** → **Create Database**.
3. Name it `ielts-demo`, choose a nearby region, and choose the **Free** plan.
4. In the database's **Connect** panel, select **REST** and copy
   `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. Keep the token
   private; do not select the read-only token.

The free plan has usage limits. Do not select a pay-as-you-go plan for this
demo.

## Step 4 — Add the empty demo database tables

This step uses your computer to create tables in the new, empty demo database.
It does not connect to the owner's production database.

Open PowerShell and replace `YOUR-USERNAME` below with your GitHub username:

```powershell
cd $HOME
git clone https://github.com/YOUR-USERNAME/thesis-ielts-system.git
cd thesis-ielts-system
npm install
```

Create a local environment file for Prisma:

```powershell
notepad backend-core\.env
```

Paste the two connection strings you copied from Supabase, in this format:

```dotenv
DATABASE_URL="paste-the-runtime-pooled-connection-string-here"
DIRECT_URL="paste-the-session-pooler-or-direct-connection-string-here"
```

Save and close Notepad. Do not share this file or commit it to GitHub.

Now create the tables in the empty demo database:

```powershell
cd backend-core
npx prisma generate
npx prisma db push
cd ..
```

This `db push` instruction is only for the **new empty demo database**. Never
run it against the owner's database or any database containing important data.
If Prisma reports an error, stop and ask for help; do not add
`--accept-data-loss`.

## Step 5 — Deploy the API on Render

1. Go to <https://render.com/> and sign up with GitHub.
2. Connect Render to **your fork**, not the original repository.
3. In the Render dashboard choose **New** → **Web Service**.
4. Select your fork and branch `main`.
5. Set:
   - **Name:** `ielts-demo-api`
   - **Root Directory:** `backend-core`
   - **Language/Runtime:** `Node`
   - **Build Command:** `npm install --include=dev && npx prisma generate && npm run build`
   - **Start Command:** `npm run start:prod` (seeds the grammar catalog before starting)
   - **Instance Type:** `Free`
6. Add these environment variables in Render's **Environment** section:

   | Name | Value |
   |---|---|
   | `NODE_VERSION` | `20` |
   | `NODE_ENV` | `production` |
   | `PORT` | `10000` |
   | `API_PREFIX` | `api/v1` |
   | `DATABASE_URL` | The same Supabase pooled URL used in Step 4 |
   | `DIRECT_URL` | The same Supabase session-pooler/direct URL used in Step 4 |
   | `UPSTASH_REDIS_REST_URL` | The Upstash HTTPS URL from Step 3 |
   | `UPSTASH_REDIS_REST_TOKEN` | The Upstash REST token from Step 3 |
   | `JWT_SECRET` | A new random secret; do not reuse another project's secret |
   | `JWT_REFRESH_SECRET` | A different new random secret |
   | `JWT_EXPIRATION` | `7d` |
   | `JWT_REFRESH_EXPIRATION` | `30d` |
   | `PAYMENT_PROVIDER` | `mock` |
   | `BACKEND_AI_HOST` | `127.0.0.1` |
   | `BACKEND_AI_PORT` | `8000` |
   | `CORS_ORIGIN` | `https://example.com` temporarily; replace it in Step 7 |

   To make a random secret, run this twice in PowerShell and use a different
   output each time:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

7. In Render's advanced settings, set the health check path to
   `/api/v1/health`, if the option is available.
8. Click **Create Web Service** and wait for the first deploy to finish.
9. Copy the service address, for example
   `https://ielts-demo-api.onrender.com`.
10. Visit `https://YOUR-API.onrender.com/api/v1/health`. If it does not return
    successfully, open the Render service's **Logs** and stop here.

Render's free web service has only 512 MB of memory and goes to sleep when idle.
The first request after sleep can take about a minute. If the service runs out
of memory, stop rather than upgrading without permission.

## Step 6 — Deploy the website on Vercel

1. Go to <https://vercel.com/> and sign up with GitHub.
2. Choose **Add New** → **Project**.
3. Import **your fork** of `thesis-ielts-system`.
4. Set the **Root Directory** to `frontend-web`.
5. Keep the detected framework as **Next.js** and the default build settings.
6. Add this environment variable before deploying:

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_API_URL` | `https://YOUR-API.onrender.com/api/v1` |

   Replace `YOUR-API` with the exact Render service name from Step 5.
7. Click **Deploy** and wait for the deployment to finish.
8. Open the Vercel website address. It will look like
   `https://YOUR-PROJECT.vercel.app`.

Vercel Hobby is free for personal projects and has usage limits. Check Vercel's
current terms before using it for anything commercial.

## Step 7 — Allow the website to call your API

The backend must allow requests from your new Vercel website.

1. Copy your exact Vercel address, including `https://`.
2. In Render, open your API service → **Environment**.
3. Set `CORS_ORIGIN` to that exact address, for example:

   ```text
   https://your-project.vercel.app
   ```

4. Save the change and let Render redeploy the API.
5. Reload the website and try a basic sign-up or sign-in.

If you later create a different Vercel address, update `CORS_ORIGIN` to match
it exactly.

## Features intentionally left off

This free version does **not** deploy `backend-ai`. Its Whisper model needs much
more memory and processing power than the free API service provides. Therefore:

- AI chat, writing/speaking grading, pronunciation analysis, and queued
  transcription will not work.
- The RabbitMQ worker is not deployed; queue-based tasks will not complete.
- File uploads may not work because this setup does not configure Cloudinary or
  Google Cloud Storage.
- Payment is set to `mock`; do not connect real payment credentials.
- The grammar catalog is seeded automatically when the API starts. Other lesson
  domains are not seeded automatically in this demo deployment.

These are intentional limits of a $0 demo, not instructions to connect to the
original owner's services.

## Avoid deploying to the original owner's cloud

Your fork may contain the original GitHub Actions deployment workflow. It is
for the owner's Google Cloud setup, not this free demo.

In your fork:

1. Open GitHub **Actions**.
2. Open the **Deploy** workflow.
3. Use the workflow menu to disable it.

Vercel and Render will deploy your fork directly. Do not add the original
owner's Google Cloud or VM secrets to your fork.

## If something fails

- **Render deploy fails:** open Render → your API → **Logs**. Check the build
  and startup error. The free 512 MB limit may be too small; do not switch to a
  paid plan unless you choose to spend money.
- **Database connection fails:** verify the two Supabase URLs and password.
  Use the pooler options from Supabase **Connect**. Do not paste the URLs in a
  public issue.
- **Redis connection fails:** verify both Upstash REST variables are present
  and that the token is the write token. The REST URL/token are different from
  the TCP `rediss://` connection string.
- **Website loads but API calls fail:** check `NEXT_PUBLIC_API_URL` in Vercel
  and `CORS_ORIGIN` in Render; redeploy after changing either.
- **The API is slow on the first request:** Render may have spun its free
  service down while idle. Wait for it to start.
- **Prisma says data would be lost:** stop. Confirm that you are using only the
  new empty demo database. Do not force the operation.

## Free-plan information

Check limits before creating resources; providers can change plans:

- [Vercel Hobby pricing](https://vercel.com/pricing)
- [Render free services and limitations](https://render.com/docs/free)
- [Supabase pricing and free-project limits](https://supabase.com/pricing)
- [Upstash Redis pricing](https://upstash.com/pricing/redis)

The previous, more complicated guide for the existing Google Cloud deployment
is now kept separately at [DEPLOY_EXISTING_GCP.md](./DEPLOY_EXISTING_GCP.md).
