# Steve AI Assistant — Production Deployment Guide & Operational Runbook

Comprehensive guide for deploying, configuring, maintaining, and recovering the **Steve Agent Platform** across Cloudflare Workers, Cloudflare Pages, Cloudflare D1/KV, and local/Colab GPU inference engines.

---

## 🏗️ Architecture Overview

* **Edge Backend (Cloudflare Workers):**
  * Entry point: `backend/src/index.ts`
  * Hono router with Web Crypto authentication, sliding-window rate limiting, and Private Network Access (PNA).
  * Dual-Brain cooperative inference router (`backend/src/chat.ts`).
* **Web & Voice Studio (Cloudflare Pages):**
  * React 19 + TypeScript + Vite frontend (`frontend/`).
  * Live at `https://steve-ai-assistant.pages.dev`.
* **Database & State:**
  * Cloudflare D1: Relational persistent memory (`steve-ai-assistant`).
  * Cloudflare KV: Fast runtime configuration & dynamic tunnel URLs (`KV_MEMORY`).
* **Inference Engines:**
  * Primary Local Engine: Gemma-4-12b-it (17GB) on local PC or via Cloudflare Tunnel.
  * Primary Cloud GPU Brain: Google Colab running `empero-ai/Qwythos-9B-Claude-Mythos-5-1M`.
  * Instant Cloud Fallback: Google Gemini Flash (`gemini-2.5-flash`) & Cloudflare Workers AI.

---

## 📋 Environment Secrets Checklist

Configure these variables before running in production. Never commit `.dev.vars` or `.env` files to git.

| Secret Name | Required | Description | Production Command |
| :--- | :---: | :--- | :--- |
| `ADMIN_USERNAME` | **Yes** | Web dashboard login username | `npx wrangler secret put ADMIN_USERNAME` |
| `ADMIN_PASSWORD_HASH` | **Yes** | PBKDF2 hash (`salt:iterations:hash`) | `npx wrangler secret put ADMIN_PASSWORD_HASH` |
| `JWT_SECRET` | **Yes** | 32+ char cryptographic secret | `npx wrangler secret put JWT_SECRET` |
| `GEMINI_API_KEY` | **Yes** | Google Cloud API key for fast cloud fallback | `npx wrangler secret put GEMINI_API_KEY` |
| `COLAB_QWYTHOS_API_URL` | Optional | Live Cloudflare Tunnel to Colab GPU | Set in `wrangler.jsonc` or via Web UI |
| `TELEGRAM_BOT_TOKEN` | Optional | Telegram Bot Father token | `npx wrangler secret put TELEGRAM_BOT_TOKEN` |
| `TELEGRAM_ALLOWED_CHAT_IDS` | Optional | Authorized Telegram Chat IDs | `npx wrangler secret put TELEGRAM_ALLOWED_CHAT_IDS` |
| `TELEGRAM_SECRET_TOKEN` | Optional | Webhook verification header | `npx wrangler secret put TELEGRAM_SECRET_TOKEN` |
| `ANTHROPIC_API_KEY` | Optional | Claude 3.5 Sonnet escalation key | `npx wrangler secret put ANTHROPIC_API_KEY` |
| `OPENAI_API_KEY` | Optional | GPT-4o escalation key | `npx wrangler secret put OPENAI_API_KEY` |

---

## 🚀 Step-by-Step Production Deployment

### 1. Database Setup (Cloudflare D1)

1. Create the D1 database:
   ```bash
   cd backend
   npx wrangler d1 create steve-ai-assistant
   ```
2. Copy the resulting `database_id` into `backend/wrangler.jsonc`:
   ```json
   "d1_databases": [
     {
       "binding": "DB",
       "database_name": "steve-ai-assistant",
       "database_id": "<YOUR_D1_DATABASE_ID>",
       "migrations_dir": "migrations"
     }
   ]
   ```
3. Apply schema migrations safely:
   ```bash
   npx wrangler d1 migrations apply steve-ai-assistant --remote
   ```

### 2. KV Namespace Setup

1. Create the KV namespace for configuration and memories:
   ```bash
   npx wrangler kv namespace create KV_MEMORY
   ```
2. Put the resulting `id` into `backend/wrangler.jsonc`:
   ```json
   "kv_namespaces": [
     {
       "binding": "KV_MEMORY",
       "id": "<YOUR_KV_NAMESPACE_ID>"
     }
   ]
   ```

### 3. Deploy Cloudflare Worker (Backend)

```bash
cd backend
npm run typecheck
npx wrangler deploy
```

Verify backend health immediately after deployment:
```bash
curl https://steve-ai-assistant.<your-subdomain>.workers.dev/api/health
curl https://steve-ai-assistant.<your-subdomain>.workers.dev/api/health/deep
```

### 4. Deploy Frontend (Cloudflare Pages)

```bash
cd frontend
npm run build
npx wrangler pages deploy dist --project-name steve-ai-assistant
```

Or connect your GitHub repository in the **Cloudflare Dashboard > Workers & Pages > Create application > Pages**:
* **Framework preset:** None (Vite)
* **Build command:** `npm --prefix frontend run build`
* **Build output directory:** `frontend/dist`

---

## 🔄 Zero-Downtime Rollback Plan

If an unexpected regression occurs in production, execute immediate rollback:

### Rollback Worker (Backend)
Cloudflare Workers maintains instant version history. List recent deployments:
```bash
cd backend
npx wrangler deployments list
```
Rollback to the previous stable deployment version:
```bash
npx wrangler rollback <DEPLOYMENT_ID>
```

### Rollback Pages (Frontend)
1. In Cloudflare Dashboard, navigate to **Compute > Workers & Pages > steve-ai-assistant**.
2. Select the **Deployments** tab.
3. Locate the previous green deployment and click **Rollback to this deployment**. It activates globally in under 1 second without a rebuild.

---

## 💾 D1 Memory Backup & Restore Strategy

### Automated Backup Script
Run the automated backup script to create a timestamped SQL dump:
* **PowerShell (Windows):**
  ```powershell
  .\scripts\backup_d1.ps1
  ```
* **Bash (Linux/macOS):**
  ```bash
  ./scripts/backup_d1.sh
  ```

### Manual Backup via Wrangler
```bash
cd backend
npx wrangler d1 export steve-ai-assistant --remote --output=./backups/d1_backup_$(date +%Y%m%d).sql
```

### Disaster Recovery Restore
To restore memory and system config from a backup file:
```bash
npx wrangler d1 execute steve-ai-assistant --remote --file=./backups/d1_backup_YYYYMMDD.sql
```

---

## 🔍 Monitoring & Incident Response

* **Deep Health Check:** Inspect `GET /api/health/deep` for real-time status of D1, KV, Colab, Telegram, and Workers AI.
* **Live Worker Logs:** Tail real-time production traffic:
  ```bash
  cd backend
  npx wrangler tail
  ```
* **Secret Scrubbing Guarantee:** All logs emitted by Steve's edge backend pass through `scrubSecrets` to guarantee no JWTs, API keys, or passwords leak into Cloudflare observability logs.

