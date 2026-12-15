# Put Obhoy v2 online

The online version uses three free services:

| Part | Service | Where it runs |
|---|---|---|
| Database, staff sign-in, live updates | Supabase (Free plan) | Asia-Pacific; Supabase placed it in Tokyo |
| AI service (`ai/`) | A second Vercel project, Python (Hobby plan) | Tokyo (`hnd1`, set in `ai/vercel.json`) |
| Website (`web/`) | Vercel (Hobby plan) | Tokyo (`hnd1`), next to the database, set in `web/vercel.json` |

Keys go only into the Vercel dashboard and your own terminal. Never commit them or paste them anywhere else.

## 1. Supabase: database and logins

1. **Create the project.** At supabase.com/dashboard, click **New project**:
   - Name: `obhoy`.
   - Database password: **Generate a password**, and save it in your password manager.
   - Region: **Asia-Pacific**. Plan: **Free**. Supabase picks the exact place (ours went to Tokyo). Keep the website in the same place: `regions` in `web/vercel.json` is `hnd1` for Tokyo, `sin1` for Singapore, `bom1` for Mumbai.
2. **Set up the database.** Make the setup file with `npm run sql:bundle` in `web/`. It writes `supabase/deploy/obhoy-setup.sql`, which holds every migration and the fictional demo data.
   - In Supabase, open **SQL Editor**, then **New query**.
   - Paste the whole file and click **Run**. Expected result: *Success. No rows returned*.
   - The script runs as one transaction, so if anything fails, nothing is kept.
3. **Check it (optional).** In a new query, paste `supabase/tests/obhoy_checks.sql` and click **Run**.
   - *Success* means all the checks passed, and they left no trace.
   - A problem shows as `CHECK FAILED: …`.
4. **Copy what the website needs.**
   - The **Project URL** (`https://<ref>.supabase.co`), from the project's **Connect** button or **Project Settings → Data API**.
   - From **Project Settings → API Keys**, the **publishable key** (`sb_publishable_…`) and the **secret key** (`sb_secret_…`).
   - Older projects show `anon` and `service_role` keys instead. They work too, under the names `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`.
5. **Create the Triage and Radar logins.** In PowerShell, in the `web` folder, run:
   ```powershell
   $env:SUPABASE_URL = "https://<ref>.supabase.co"
   $env:SUPABASE_SECRET_KEY = "<the secret key>"
   node scripts/create-accounts.mjs
   ```
   - It prints one login per hospital plus the Radar login, each with a new random password. Save them in your password manager, because they're shown only once.
   - **If Supabase refuses the made-up `@obhoy.test` addresses,** run it again with an address you own:
     ```powershell
     node scripts/create-accounts.mjs --email-base you@gmail.com
     ```
     The logins become `you+nilachal@gmail.com`, `you+radar@gmail.com` and so on, and the staff table is updated to match. No email is sent to them.
   - Close the PowerShell window afterwards, so the key doesn't stay in it.

## 2. AI service on Vercel

The AI service runs as its own small Vercel project, a Python function.
- `ai/pyproject.toml` tells Vercel where the app is (`app.main:app`), and to train the three models while it builds (`python train.py`).
- `ai/vercel.json` puts it in Tokyo, next to the website and the database.
- `ai/.vercelignore` keeps local environments and models out of the upload.

(Hugging Face Docker Spaces need a paid plan now. `ai/Dockerfile` still works on Hugging Face or any other host that runs containers.)

Do all of this in PowerShell, in the `ai` folder:

1. **Make the project.** Run `vercel link` and answer its questions:
   - set up: **yes**
   - scope: **your account**
   - link to an existing project: **no**
   - name: `obhoy-ai`
   - code directory: `./`
   - change the settings: **no**
2. **Deploy.** Run `vercel deploy --prod`.
   - The build installs scikit-learn and trains the models, which takes about 2 minutes.
   - It prints the production address, for example `https://obhoy-ai.vercel.app`.
3. **Check it.** Open that address. It should answer `{"ok":true,"service":"obhoy-ai",…}`.
   - After a quiet spell, the first request takes a couple of seconds while Vercel starts the function. During that time, the website uses its own estimates and says so on screen.
   - Open the AI address once before a demo.

## 3. Website on Vercel

Do all of this in PowerShell, in the `web` folder. You need the Vercel command-line tool, installed with `npm install -g vercel`, and to be signed in with `vercel login`.

1. **Make the Vercel project.** Run `vercel link` and answer its questions:
   - set up: **yes**
   - scope: **your account**
   - link to an existing project: **no**
   - name: `obhoy`
   - code directory: `./`
   - change the settings: **no**
2. **Add the settings.** In the Vercel dashboard, open the `obhoy` project, then **Settings → Environment Variables**. Add these five, each for **Production**:

   | Name | Value | Sensitive |
   |---|---|---|
   | `SUPABASE_URL` | the Project URL | no |
   | `SUPABASE_SECRET_KEY` | the secret key | yes |
   | `SUPABASE_PUBLISHABLE_KEY` | the publishable key | no |
   | `OBHOY_SESSION_SECRET` | random text; make it with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` | yes |
   | `OBHOY_AI_URL` | the AI's address from step 2, for example `https://obhoy-ai.vercel.app` (no slash at the end) | no |

3. **Deploy.** Run `vercel deploy --prod`.
   - It uploads the folder (`.vercelignore` leaves out `node_modules`, `.next`, `.offline-db` and any `.env` file).
   - Vercel builds it in about 2 minutes, then prints the production address, for example `https://obhoy.vercel.app`.

## 4. Check it
- `https://<site>/api/health` should answer `{"ok":true,"mode":"online","db":true,"ai":true,"realtime":true}`.
- **The full loop:**
  1. On a phone, open `https://<site>/en` (Bangla: `/bn`) and report a case with your own mobile number.
  2. On a laptop, sign in at `https://<site>/en/triage` with the hospital the case went to, and accept it.
  3. The phone should show "accepted" within a few seconds.
- **Radar:** `https://<site>/en/radar`, with the Radar login.

## Later
- **New code:** in `web`, run `vercel deploy --prod` again.
- **A new migration:** paste just that file into the SQL Editor.
- **AI changes:** in `ai`, run `vercel deploy --prod` again.
- **Supabase Free** pauses a project after a week without use. Open the site every few days until Demo Day.
- **Demo mode** (20-second rounds) is on in the demo data. Radar can switch it off, back to 3-minute rounds.
