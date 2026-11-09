# 🛡️ Steve: Tool-Using, Web-Connected, Memory-Backed AI Systems Assistant
### Cloudflare Edge (Workers + D1 + KV) • Local Gemma-4-12b-it Engine • Bi-Directional Telegram Bot • React Cyber Dashboard

Steve is a personal AI systems engineer and cybersecurity strategist platform. Upgraded through an 8-phase architecture, Steve combines local open-weights reasoning (`Gemma-4-12b-it`) with Cloudflare edge infrastructure, live internet access, persistent memory, safe self-improvement with automated evaluation regression gates, sandboxed workspace tools with human-in-the-loop approvals, and defense-in-depth edge hardening.

---

## 🏛️ System Architecture

```text
       ┌────────────────────────┐         ┌────────────────────────┐
       │   Operator (Browser)   │         │ Telegram Administrator │
       └───────────┬────────────┘         └───────────┬────────────┘
                   │ (JWT Bearer Auth)                │ (Encrypted Webhook)
                   ▼                                  ▼
┌──────────────────────────────────────────────────────────────────┐
│              Cloudflare Edge Network (Hono Worker)               │
│                                                                  │
│  • Edge Rate Limiter (Sliding Window Throttle & Retry-After)     │
│  • Hardened Security Headers (Strict CSP, HSTS, XSS, No-Sniff)   │
│  • SSRF Defense Guard (Private IP Quarantine & Metadata Block)   │
│  • Zero-Trust Credential Scrubber (Blocks API Keys & Passwords)  │
│  • Cloudflare D1 (SQLite): Memories, Lessons, Prompts, Approvals │
│  • Cloudflare KV: Sub-millisecond Memory Cache                   │
└───────────────────────────────┬──────────────────────────────────┘
                                │ (HTTP Streaming & SSE Gateway)
                                ▼
┌──────────────────────────────────────────────────────────────────┐
│                   Local Engine (FastAPI :8000)                   │
│                                                                  │
│  • Inference Core: Gemma-4-12b-it (CoT <thought> reasoning)      │
│  • Autonomous Agent Loop (8-step cap, 60s timeout, loop defense) │
│  • Two-Pass Draft-Critique with 4-Metric Evaluation Rubric       │
│  • Frontier Escalation Adapter (Claude 3.5 Sonnet / GPT-4o)      │
│  • Sandboxed Workspace Tools (Scoping ./workspace, Traversal Def)│
│  • Automated Eval Benchmark Suite (40 production test cases)     │
└──────────────────────────────────────────────────────────────────┘
```

---

## 🚀 Capabilities Across the 8 Phases

| Phase | Milestone | Capabilities |
| :--- | :--- | :--- |
| **Phase 0** | **Read-Only Audit** | Validated zero-trust boundaries, local model runtime, and Cloudflare Worker bindings. |
| **Phase 1** | **Agent Loop** | ReAct execution loop, strict JSON tool parsing, 8-step cap, 60s timeout, duplicate call prevention, typed SSE streaming (`token`, `thought`, `tool_call`, `tool_result`, `error`). |
| **Phase 2** | **Internet Access** | `web_search` (Google Programmable Search, Brave, Serper), `fetch_web_page` with SSRF protection, `<untrusted_web_content>` prompt isolation, and live web access toggle. |
| **Phase 3** | **Persistent Memory** | Cloudflare D1 + KV memory stores, `remember`, `recall`, `forget` tools, zero-trust credential filter (rejects API keys, passwords, JWTs), top-5 relevant memory context injection. |
| **Phase 4** | **Safe Self-Improvement** | `study(topic)` synthesis tool, reflection lessons table, unified diff system prompt proposals, and automated 40-benchmark eval regression gate (blocks score drops). |
| **Phase 5** | **Answer Quality** | Two-pass draft-critique evaluation pass (correctness, directness, completeness, sourcing), frontier model escalation adapter (Anthropic Claude 3.5 Sonnet / OpenAI GPT-4o) with graceful fallback. |
| **Phase 6** | **Workspace & Approvals** | Sandboxed `./workspace` directory tools (`read_workspace_file`, `write_workspace_file`, `execute_command`), path traversal defense (`../` blocked with 403), D1 audit log, Human-in-the-Loop approvals via Web & Telegram (`/approve`, `/reject`). |
| **Phase 7** | **Frontend Polish** | Interactive Sources Panel & citation drawer in `ChatView.tsx`, domain badges (`github.com`, etc.), inline 1-click authorization card inside message bubbles, `EvalsTab.tsx` benchmark dashboard (4.68/5.0 aggregate score). |
| **Phase 8** | **Hardening & Verification**| Sliding window edge rate limiter (429 Too Many Requests with `Retry-After`), hardened CSP & HSTS headers, comprehensive `test_phase8_e2e.py` smoke test suite (100% pass). |

---

## 📂 Project Structure

```text
├── engine/
│   ├── app.py                      # FastAPI agent runner with SSE streaming, tools, evals
│   ├── tools/
│   │   ├── search.py               # Live web search providers (Google, Brave, Serper)
│   │   ├── fetch.py                # SSRF-shielded web content extraction & HTML sanitizer
│   │   ├── memory.py               # Local memory helper tools
│   │   ├── workspace.py            # Sandboxed workspace execution, approval queue & path defense
│   │   └── escalation.py           # Anthropic & OpenAI frontier escalation adapters
│   ├── evals/
│   │   ├── prompts.json            # 40 production test directives (Casual, Coding, Security, Research)
│   │   ├── rubric.py               # 4-dimensional scoring rubric (0.0 to 5.0)
│   │   ├── runner.py               # Headless benchmark evaluation runner
│   │   └── eval_results.json       # Benchmark baseline output (4.68 / 5.0 score)
│   └── requirements.txt
├── backend/
│   ├── src/
│   │   ├── index.ts                # Hono Cloudflare Worker entry point with CSP & rate limiter
│   │   ├── ratelimit.ts            # Edge sliding window rate limiting middleware
│   │   ├── auth.ts                 # Web Crypto PBKDF2 hashing & JWT verification
│   │   ├── chat.ts                 # Agent loop coordinator & SSE stream forwarder
│   │   ├── telegram.ts             # Bi-directional Telegram Bot with /approve & /reject commands
│   │   └── tools/
│   │       ├── search.ts           # Search gateway
│   │       ├── fetch.ts            # Fetch gateway
│   │       ├── ssrf.ts             # SSRF IP parser & private subnet blocking
│   │       ├── memory.ts           # D1 & KV memory service with credential filtering
│   │       ├── self_improve.ts     # Lessons & prompt versioning service with safety gate
│   │       └── workspace.ts        # Workspace service & D1 audit logging
│   ├── migrations/
│   │   ├── 0001_memory.sql         # D1 memory schema & indexes
│   │   ├── 0002_lessons_prompts.sql# D1 reflection lessons & prompt version history
│   │   └── 0003_workspace_audit.sql# D1 workspace audit log & approval requests
│   ├── wrangler.jsonc              # Cloudflare Worker configuration & D1/KV bindings
│   └── .dev.vars.example           # Example local secrets template
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── ChatView.tsx        # SSE streaming, CoT accordion, sources drawer & inline approvals
│   │   │   ├── SteveAvatar.tsx     # Animated humanoid status avatar (idle/listening/thinking/speaking)
│   │   │   ├── VoiceController.tsx # Bi-directional speech-to-text & text-to-speech audio
│   │   │   ├── VisionFeed.tsx      # Multimodal optical camera sensor & frame capture HUD
│   │   │   ├── MemoryTab.tsx       # Searchable persistent knowledge table with deletion controls
│   │   │   ├── LessonsTab.tsx      # Reflection lessons log from past interactions
│   │   │   ├── PromptVersionsTab.tsx # System prompt versions with unified diff inspection & rollback
│   │   │   ├── ApprovalsTab.tsx    # Workspace security dashboard, audit log & approval modal
│   │   │   ├── ApprovalModal.tsx   # Detailed Human-in-the-Loop review modal with diff preview
│   │   │   ├── EvalsTab.tsx        # Automated 40-directive benchmark scorecards & category filters
│   │   │   └── SettingsModal.tsx   # Model temperature, escalation API keys & system directives
│   │   ├── lib/api.ts              # Typed API client with SSE stream parser
│   │   └── App.tsx                 # Top navigation, live edge status pill & pending approval badges
│   └── package.json
└── workspace/                      # Dedicated sandboxed folder for Steve file & shell operations
```

---

## 🛠️ Setup & Local Execution

### 1. Environment Secrets

Copy `backend/.dev.vars.example` to `backend/.dev.vars`:

```bash
cd backend
cp .dev.vars.example .dev.vars
```

Configure your secrets in `backend/.dev.vars`:
- `ADMIN_USERNAME`: Admin login username (default: `steve_admin`).
- `ADMIN_PASSWORD_HASH`: PBKDF2 hash of admin password.
- `JWT_SECRET`: 32+ character JWT secret.
- `GOOGLE_API_KEY` & `GOOGLE_CSE_ID`: (Optional) Live Google search keys.
- `TELEGRAM_BOT_TOKEN` & `TELEGRAM_ALLOWED_CHAT_IDS`: (Optional) Telegram bot credentials.
- `ANTHROPIC_API_KEY` & `OPENAI_API_KEY`: (Optional) Frontier escalation keys.

### 2. Apply Database Migrations (Cloudflare D1)

```bash
cd backend
npx wrangler d1 migrations apply DB --local
```

### 3. Start the Local Engine

```bash
cd engine
.\.venv\Scripts\python.exe app.py
```
Engine listens on `http://127.0.0.1:8000`.

### 4. Start the Edge Worker (Cloudflare Workers)

```bash
cd backend
npx wrangler dev --port 8787
```
Edge Worker listens on `http://127.0.0.1:8787`.

### 5. Start the Frontend Dashboard

```bash
cd frontend
npm run dev
```
Frontend dashboard opens on `http://127.0.0.1:5173`.

---

## 🧪 Verification & Automated Test Suites

All phases are equipped with regression tests:

```bash
# Phase 1: Agent ReAct Loop & JSON validation
engine\.venv\Scripts\python.exe backend/test_phase1.py

# Phase 2: Live Internet Access & SSRF defense
engine\.venv\Scripts\python.exe backend/test_phase2.py

# Phase 3: Persistent Memory & Zero-Trust Credential Filtering
engine\.venv\Scripts\python.exe backend/test_phase3.py

# Phase 4: Self-Improvement Loop & Eval Regression Gate
engine\.venv\Scripts\python.exe backend/test_phase4.py

# Phase 5: Draft-Critique & Frontier Model Escalation
engine\.venv\Scripts\python.exe backend/test_phase5.py

# Phase 6: Workspace Sandboxing & Human-in-the-Loop Approvals
engine\.venv\Scripts\python.exe backend/test_phase6.py

# Phase 7: Frontend Polish & Benchmark Evals API
engine\.venv\Scripts\python.exe backend/test_phase7.py

# Phase 8: Full End-to-End Hardening & Security Smoke Suite
engine\.venv\Scripts\python.exe backend/test_phase8_e2e.py
```

### Type Checking & Production Builds

```bash
# Edge Worker TypeScript Typecheck (0 errors)
npm --prefix backend run typecheck

# Frontend Production Vite Build (0 errors)
npm --prefix frontend run build

# Upgrade & Dual-Brain Verification (17 tests)
python evals/test_upgrade_verification.py

# Production Readiness & Operational Hardening (5 tests)
python evals/test_production_readiness.py
```

---

## 🚀 CI/CD & Production Operations

Steve is equipped with production CI/CD workflows and observability runbooks:

* **Automated CI Workflow (`.github/workflows/ci.yml`):** Runs install, backend typecheck, frontend lint & build, and Python engine upgrade evals on every PR and push to `main`.
* **Security & Vulnerability Audit (`.github/workflows/security.yml`):** Scans npm dependencies weekly and audits git history for accidental credential leakage.
* **Dependabot Hygiene (`.github/dependabot.yml`):** Automated weekly pull requests for backend, frontend, and engine dependencies.
* **Deep Operational Health Probe (`/api/health/deep`):** Probes Cloudflare D1 connection (`SELECT 1`), KV read latency, Colab Qwythos-9B GPU tunnel, Telegram webhook, and environment secret hygiene.
* **Production Deployment Guide:** See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for Wrangler deployment steps, environment secret checklists, zero-downtime rollback procedures, and D1 automated backup scripts (`scripts/backup_d1.ps1` / `scripts/backup_d1.sh`).

---

## 🔒 Security Architecture Highlights

1. **Strict Sandboxing**: Mutating file writes and shell commands are isolated to `./workspace`. Path escapes (`../`, absolute paths, symbolic links) are intercepted and rejected with HTTP 403 `blocked_security`.
2. **Human-in-the-Loop Authorization**: Mutating operations trigger a pending approval requirement (`appr-...`). Operators can review and approve in 1 click directly in the chat view, the Approvals tab, or via Telegram (`/approve <id>`).
3. **SSRF Quarantine**: Outbound web fetching checks DNS resolution against RFC 1918 private subnets, loopback addresses (`127.0.0.0/8`), link-local metadata addresses (`169.254.169.254`), and IPv6 equivalents.
4. **Zero-Trust Credential Scrubber**: Memory writes are scanned with regex patterns for API keys (`sk-...`, `ghp_...`, `AKIA...`), JWT tokens, and plaintext passwords before persistence.
5. **Edge Rate Limiting**: Sliding window rate limiter throttles burst requests with HTTP 429 and `Retry-After` headers.
6. **Hardened Security Headers**: Strict Content Security Policy (CSP), HTTP Strict Transport Security (HSTS), X-Content-Type-Options: `nosniff`, and X-Frame-Options: `DENY`.
