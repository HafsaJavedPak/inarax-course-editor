# Production environment: the editor and inara-next

Last updated: 2026-11-10 (protocol 2.7).

Everything that has to be set to run the course editor in production against inara-next's production,
in the order to do it. Two systems are involved:

| System | Hosted on | Its production branch | Variables documented in |
|---|---|---|---|
| Course editor (this repo) | Render (`render.yaml`: app, collaboration gateway, AI worker, Postgres) | `release/inara-v1` | this page, `.env.example` |
| inara-next | Vercel (Production environment) | `main` | inara-next `docs/environment.md`, `env.example` |
| inara (Alembic, the database schema) | runs migrations against the production database | `main` | inara PR #128 |

In the examples below, `https://editor.example.com` is the editor's public address and
`https://app.example.com` is inara-next's production address. Use the real ones.

---

## How the two sides trust each other (read first)

Each side has its **own** Ed25519 key pair and publishes only the public half. **No secret is shared
between them, and no key is copied from one side to the other.**

| | Private key (secret, set as an env var) | Public keys (served automatically) | The other side finds them from |
|---|---|---|---|
| Editor | `EDITOR_PRIVATE_KEYS` | `https://editor.example.com/.well-known/jwks.json` | inara-next's `COURSE_EDITOR_URL` |
| inara-next | `COURSE_EDITOR_PRIVATE_KEYS` | `https://app.example.com/api/integrations/course-editor/v1/jwks` | the editor's `PLATFORM_URL` |

So the two settings that connect them are just the two addresses: the editor's `PLATFORM_URL` points at
inara-next, and inara-next's `COURSE_EDITOR_URL` points at the editor. Keys are fetched when a request
needs them (and cached for about a minute), so it doesn't matter which side is deployed first.

---

## 1. Course editor (Render)

Create the services with **New + → Blueprint** on this repo (`render.yaml`). It makes four things:
the app (`inara-course-editor`), the collaboration gateway (`inara-course-editor-collab`), the AI
worker (`inara-course-editor-ai`) and the database (`inara-course-editor-db`). Variables marked
`sync: false` in the blueprint are filled in on the Render dashboard.

The app's `preDeployCommand` runs `npm run db:migrate` before each version starts, so the editor's
migrations (including `0022_removal_requests`) run on their own. Only the app migrates; the gateway and
the worker share its database.

### 1a. App service (`inara-course-editor`): required

| Variable | Value for production | Notes |
|---|---|---|
| `NODE_VERSION` | `22` | Set by the blueprint. |
| `EDITOR_DATABASE_URL` | from the Render database | Set by the blueprint (`fromDatabase`). Must **not** be a Postgres superuser: superusers skip row-level security, which keeps workspaces apart. Render's default database user is fine. |
| `PLATFORM_ADAPTER` | `protocol` | Set by the blueprint. Turns publishing and sign-in through the platform on. |
| `PLATFORM_URL` | `https://app.example.com/api/integrations/course-editor` | inara-next's protocol address. No trailing slash. |
| `EDITOR_PRIVATE_KEYS` | output of `npm run keys:generate` | **Secret.** A JSON list of JWKs, active key first, e.g. `[{"kty":"OKP","crv":"Ed25519",…}]`. Generate it once on a trusted machine and paste the `EDITOR_PRIVATE_KEYS=…` value (without the outer quotes) into Render. Never commit it. |
| `EDITOR_PUBLIC_URL` | `https://editor.example.com` | The editor's own public address. Builds full image URLs and the redirects after sign-in (behind Render's proxy the request's own address isn't reliable). **Always set it in production.** |
| `DATA_DIR` | `/var/data` | Set by the blueprint (the persistent disk). Holds uploads when Firebase isn't configured. |

Do **not** set `PLATFORM` (the named profiles in `config/platforms.json` point at localhost) or
`PLATFORM_PUBLISHING=off` (local testing only).

### 1b. App service: recommended

| Variable | Value | Notes |
|---|---|---|
| `FIREBASE_PROJECT_ID` | same project as inara-next | Uploaded and AI-generated images go to private Firebase Storage objects instead of the Render disk. All four must be set, or none. The same values inara-next uses are fine. |
| `FIREBASE_CLIENT_EMAIL` | service account email | |
| `FIREBASE_PRIVATE_KEY` | service account key | **Secret.** Keep the literal `\n` sequences. |
| `FIREBASE_STORAGE_BUCKET` | bucket name | |

### 1c. App service: optional

| Variable | Default | When to set it |
|---|---|---|
| `PLATFORM_JWKS_URL` | `<PLATFORM_URL>/v1/jwks` | Only if inara-next serves its keys somewhere else. Not needed for inara-next. |
| `PLATFORM_HOME_URL` | the origin of `PLATFORM_URL` | Where "Back to platform" goes. Not needed when inara-next's site and API share an address. |
| `EDITOR_DATABASE_POOL_SIZE` | `10` | Larger plans. |
| `INVITE_DELIVERY` | `link` | Invitations are shared as links (email delivery comes later). |
| Live co-editing: `COLLAB_PUBLIC_URL`, `COLLAB_INTERNAL_URL`, `COLLAB_TICKET_SECRET`, `COLLAB_INTERNAL_SECRET` | off | Turns live co-editing on. `COLLAB_PUBLIC_URL` is the gateway's `wss://…` address, `COLLAB_INTERNAL_URL` its private Render address. Both secrets at least 32 characters (`openssl rand -hex 32`, run once per secret), the **same values on the gateway**. Set all four or none. |
| AI: `AI_ENABLED=1`, `AI_DEFAULT_PROVIDER` (`openai`), `AI_MONTHLY_BUDGET`, `AI_CONCURRENCY` | off; no monthly cap; 4 jobs | Turns AI generation on. The worker picks jobs up from the database (it checks every second), so the app needs no address or secret for it. `AI_WORKER_URL` and `AI_WORKER_SECRET` are read but not used yet (reserved for an app → worker wake/estimate call); leave them unset, or set the secret (`openssl rand -hex 32`) to the same value on the app and the worker. |

### 1d. Collaboration gateway (`inara-course-editor-collab`): only with live co-editing

| Variable | Value |
|---|---|
| `NODE_VERSION` | `22` (blueprint) |
| `EDITOR_DATABASE_URL` | from the Render database (blueprint) |
| `PLATFORM_ADAPTER` | `protocol` (blueprint) |
| `EDITOR_PUBLIC_URL` | `https://editor.example.com` (the only browser origin it accepts) |
| `COLLAB_TICKET_SECRET`, `COLLAB_INTERNAL_SECRET` | the same values as the app |

Render sets `PORT`. Run one instance only: it holds open documents in memory.

### 1e. AI worker (`inara-course-editor-ai`): only with AI on

| Variable | Value |
|---|---|
| `NODE_VERSION`, `EDITOR_DATABASE_URL` | blueprint |
| `AI_DEFAULT_PROVIDER` | `openai` (the same as the app) |
| `OPENAI_API_KEY` | **Secret.** Read by the worker only, never the app. |
| `OPENAI_MODEL` | e.g. `gpt-4o-mini` |
| `OPENAI_BASE_URL` | optional, for an OpenAI-compatible gateway |
| `OPENAI_MEDIA_API_KEY`, `OPENAI_IMAGE_MODEL`, `OPENAI_VIDEO_MODEL`, `OPENAI_MEDIA_BASE_URL`, `AI_MEDIA_PROVIDER` | optional: images and video |
| `FIREBASE_*` (all four) | the same as the app, when the app uses Firebase |

### 1f. Not for production

`AI_EMBEDDED`, `COLLAB_EMBEDDED` (local PGlite work), `EDITOR_URL` (the `dev:launch` script),
`INARA_NEXT_DIR` (the `sync:inara-player` script), `PLATFORM_ACTOR_ID` (the `verify-host` script, see
step 4), `PLATFORM_PUBLISHING=off`, and `EDITOR_DATABASE_URL=pglite:…`.

---

## 2. inara (database migrations): before inara-next deploys

inara-next's release reads columns that only the course-editor migrations add (`users.is_platform_admin`,
`organizations.review_trusted`, departments, …). Run them on the production database **before**
inara-next's release is deployed, or its pages fail. They are in inara PR #128. That PR must first be
re-chained onto `main`'s latest migration (main gained five migrations on 2026-11-05/06), and the
rehearsal repeated on a fresh copy of the production schema. Never run a downgrade past them on
production (see the PR).

---

## 3. inara-next (Vercel, Production environment)

Vercel applies variable changes to the **next** deployment, so set these **before** merging PR #483
into `main`. Set them for the **Production** environment only (staging, `dev`, has its own values and
its own editor).

### 3a. New variables: required

| Variable | Value | Notes |
|---|---|---|
| `COURSE_EDITOR_PRIVATE_KEYS` | output of `npm run course-editor:keys` (in inara-next) | **Secret.** inara-next's own key: a JSON list of JWKs, active first. Generate a **new** one for production; don't reuse staging's or the editor's. Unset = the integration is off and its endpoints answer 404. |
| `COURSE_EDITOR_URL` | `https://editor.example.com` | The editor's address. Shows the Course editor tab to creators and admins, is where sign-in sends people, and is where inara-next reads the editor's public keys (`/.well-known/jwks.json`). |

### 3b. New variables: optional

| Variable | Default | When to set it |
|---|---|---|
| `COURSE_EDITOR_JWKS_URL` | `<COURSE_EDITOR_URL>/.well-known/jwks.json` | Only if the editor serves its keys elsewhere. |
| `COURSE_EDITOR_ORGANIZATION_ID` | the `inaraX` organization | Organization a new personal-workspace course goes to. Leave unset unless that should be another organization (a positive integer, `organizations.id`). |

### 3c. Existing variables the integration relies on (check they're set)

| Variable | Why |
|---|---|
| `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_STORAGE_BUCKET` | Images in published courses are copied into inara-next's own storage (the manifest's `assets`). Without `FIREBASE_STORAGE_BUCKET` learners can't load editor images, since the editor's uploads are private. |
| `NEXT_PUBLIC_APP_URL` | inara-next's own address: the `admin_url` the editor links to and the launch flow's redirects. |
| `DATABASE_URL`, `DIRECT_URL`, Clerk keys | as today. |

### 3d. Remove after the switch

| Variable | Why |
|---|---|
| `COURSE_EDITOR_KEYS` | The old integration's shared HMAC secrets (`keyId:secret`). Today's `main` reads it; the release doesn't. An editor that still signs with it stops working once the release is live. Remove it after the release is deployed. |

---

## 4. Order of the switch and checks

1. **Editor:** create the Render services, set section 1, deploy. Check
   `https://editor.example.com/health` and `https://editor.example.com/.well-known/jwks.json` (it lists
   one key).
2. **inara:** run the course-editor migrations on production (section 2).
3. **inara-next:** set section 3a/3b in Vercel Production, then merge PR #483 into `main`. Check
   `https://app.example.com/api/integrations/course-editor/v1/jwks` (it lists one key).
4. **Protocol check** from a trusted machine with this repo:
   `PLATFORM_URL=https://app.example.com/api/integrations/course-editor EDITOR_PRIVATE_KEYS='[…]' PLATFORM_ACTOR_ID=<users.uuid of a platform admin> npm run verify-host`.
   It signs requests as the editor and checks every endpoint. Use the editor's production key, then
   clear it from your shell history.
5. **By hand:** sign in to inara-next as a platform admin → Course editor tab → the editor opens signed
   in. Create a draft, publish it, open it in inara-next's admin, then remove it from the editor
   (it is archived on the platform, not deleted).
6. Remove `COURSE_EDITOR_KEYS` from Vercel (section 3d).

### Rotating keys later

- **Editor:** `npm run keys:generate`, put the new key **first** in `EDITOR_PRIVATE_KEYS` with the old
  one second, deploy, wait a minute (inara-next's key cache), remove the old key, deploy again.
- **inara-next:** `npm run course-editor:keys`, put the new key first, remove the old one, deploy.
  Editor sessions started with the old key end within about a minute and people sign in again.

### Troubleshooting

| Symptom | Likely cause |
|---|---|
| No Course editor tab in inara-next | `COURSE_EDITOR_PRIVATE_KEYS` or `COURSE_EDITOR_URL` not set in Production, or not redeployed since. |
| inara-next's integration endpoints answer 404 | `COURSE_EDITOR_PRIVATE_KEYS` unset in that deployment. |
| Publishing answers 401 `unauthenticated` | inara-next can't read the editor's keys: wrong `COURSE_EDITOR_URL`/`COURSE_EDITOR_JWKS_URL`, or the editor is down. Or the server clocks differ by more than a few minutes. |
| Opening the editor from inara-next ends on the editor's signed-out page | The editor can't read inara-next's keys (wrong `PLATFORM_URL`/`PLATFORM_JWKS_URL`), or the clocks differ. |
| Images missing for learners | `FIREBASE_STORAGE_BUCKET` unset on inara-next. |
| inara-next pages fail with an unknown column such as `is_platform_admin` | The migrations (section 2) didn't run before inara-next's deploy. |
