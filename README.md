# Jobryt AI

**An autonomous, privacy-first, BYOK (Bring-Your-Own-Key) AI job discovery, resume tailoring, and application tracking studio.**

100% standalone **Node.js 22 + native SQLite** — no external databases, no third-party SaaS lock-in, and zero recurring subscription fees. Run it locally in Docker on your laptop or host it for **$0/month** on Oracle Cloud Always Free.

---

## Key Features

### 1. Global Multi-Board & Direct Employer ATS Discovery
- **21+ Global Job Boards** across **20+ countries** and all professions (Software, Healthcare/Nursing, Finance, Supply Chain, Engineering, Operations, Sales, Design, and more): LinkedIn, Indeed, Adzuna, Canada Job Bank, USAJOBS, SEEK, Reed, Arbeitsagentur, MyCareersFuture, Naukri, Dice, Welcome to the Jungle, Bayt, Daijob, Vagas, Remotive, Himalayas, Jobicy, Arbeitnow, Jobspresso, and VirtualVocations.
- **Direct Employer ATS Watchlist:** Track up to 25 target companies directly on **Workday, Greenhouse, Lever, Ashby, and SmartRecruiters** to catch new roles hours before aggregators index them.
- **First-Applicant Velocity Engine:** Declarative newest-first board queries (`sortBy=DD`, `sort_by=date`, `sort=date`, `SortField=DatePosted`, `sortmode=ListedDate`), granular sub-day freshness windows (`1h`, `2h`, `6h`, `12h`, `24h`, `72h`), **`Early Applicant`** (`< 2h`) / **`Fresh`** (`< 6h`) badges, and **`Newest + Best Fit`** sorting.

### 2. Zero-Fabrication ATS Resume & Cover Letter Engine
- **Master Profile Ingestion:** Upload your `.docx` or `.pdf` resume once; Jobryt parses structured experience, projects, certifications, education, and skills cleanly.
- **Human-in-the-Loop Skill Confirmation:** Highlights exact required vs. missing JD skills and lets you confirm only the skills you genuinely have before tailoring — never fabricating experience.
- **Side-by-Side Diff & Downloads:** Review every tailored bullet before downloading clean ATS-ready **PDF (`.pdf`)** and **Word (`.docx`)** resumes plus role-specific cover letters and Q&A/STAR interview briefs.
- **Multi-LLM BYOK + Free Gemini Key Pool:** Works out of the box with free **Google Gemini API keys** (supports pooling multiple keys with automatic waterfall rotation and cooldown pacing), plus optional **OpenAI, Anthropic Claude, Groq, DeepSeek, or OpenRouter**.

### 3. 6-Pillar Workspace & Eye-Friendly Design
- **Find Jobs:** Desktop **Master-Detail Split View** (compact scrollable match list + sticky full job description, skill match breakdown, and 1-click Apply & Tailor) and responsive mobile/tablet slide-over sheet.
- **Tailor URL:** Paste any external job posting URL (LinkedIn, Workday, Greenhouse, company careers page) for instant SSRF-safe extraction, match scoring, and tailored PDF/DOCX generation.
- **Applications Tracker:** Track every role across stages (`Saved`, `Tailored`, `Applied`, `Interviewing`, `Offer`, `Ghosted`, `Rejected`, `Archived`), keep notes, and export to **Excel (`.xlsx`)** or **CSV (`.csv`)** with formula-injection protection.
- **Referrals & Outreach Studio:** Relational contact ledger linked to companies and applications, quick-pick suggestions from pending matches, and grounded referral/follow-up message drafting.
- **Diffused Light ↔ Dark Theme:** Eye-friendly warm-paper Light mode and precision carbon Dark mode with a slow, diffused ~820ms optical transition (`prefers-reduced-motion` aware).

### 4. Autonomous Schedule Studio & Zero-Setup Scan Alerts
- **3 Intent-Driven Cadences** (auto-detected to your local timezone from your city/country):
  - **First Applicant (Recommended):** Every 30 minutes during weekday hiring hours (`8 AM – 7 PM, Mon–Fri`). Delta-only — skips already-seen job IDs in SQLite so only brand-new postings are scored.
  - **Balanced:** 3× daily (`8:30 AM, 1:00 PM, 5:30 PM` local).
  - **Daily Digest:** 1× daily (`8:30 AM` local) overnight roundup.
- **Zero-Setup Opt-In Scan Alerts:** Optional 1-click **Browser Sound Chime** (built-in Web Audio harmonic bell) and **Native Browser / PWA Notifications** when manual or scheduled scans finish with new matches.

### 5. Security & Privacy Hardening
- **Local-First Privacy:** Your resume, API keys, SQLite database, and tailored PDFs stay exclusively on your own machine or VM.
- **Defense-in-Depth:** Non-root multi-stage Alpine Docker image (`USER node`, `cap_drop: ALL`, `no-new-privileges`), strict SSRF private-IP/redirect blocking, XSS escaping, ZIP-bomb guards, ACID SQLite transactions (`BEGIN IMMEDIATE`), bounded per-IP rate limiting, and optional timing-safe HTTP Basic/Bearer Auth (`APP_ACCESS_KEY`) for cloud deployments.

---

## Architecture

```mermaid
flowchart LR
  UI["Browser PWA / Split-View UI\n(HTML, Tailwind CSS, Vanilla JS)"] <--> API["Express 5 Server\n(Node.js 22, Rate Limit, Auth Gate)"]
  API --> DB[("Native node:sqlite\nWAL + Disk-Backed Temp")]
  API --> SCHED["Cron Schedule Studio\n(Auto-Timezone Delta Sweeps)"]
  API --> BOARDS["21+ Global Job Boards\n& Direct Employer ATS"]
  API --> LLM["Multi-LLM Router\n(Gemini Pool / OpenAI / Claude)"]
  API --> DOCS["ATS Resume & Cover Letter\n(PDFKit / DOCX / Excel)"]
```

---

## Quick Start — Run Locally (Under 2 Minutes)

### Option A: Local Docker (Recommended)

```bash
git clone https://github.com/udaygandra/jobryt-ai.git
cd jobryt-ai
cp .env.example .env
docker compose up -d --build
```

Open **`http://localhost:3000`** in your browser:
1. Upload your resume (`.pdf` or `.docx`) in **Profile**.
2. Add a free Google Gemini API key in **Settings → AI Connection** *(see below)*.
3. Confirm your target roles, country, and city in **Settings → Job & Location**, then click **Run Scan**.

> **Localhost Security:** `docker-compose.yml` binds strictly to `127.0.0.1:3000` with zero login prompt required locally.

### Option B: Run Locally Without Docker (Node.js >= 22.13)

```bash
git clone https://github.com/udaygandra/jobryt-ai.git
cd jobryt-ai
npm install
cp .env.example .env
npm start
```

### Getting a Free Google Gemini API Key ($0 Cost)
1. Open **[aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey)** and sign in with any Google account.
2. Click **Create API key** and copy the key (`AIzaSy...`).
3. Paste it into **Settings → AI Connection** inside the Jobryt AI web UI (or set `GEMINI_API_KEY=` in `.env`).
4. *(Optional)* Add multiple free keys to the **Gemini Key Pool** for faster concurrent scoring, or switch to OpenAI, Claude, Groq, DeepSeek, or OpenRouter.

---

## Free Cloud Hosting — Oracle Cloud Always Free (`VM.Standard.A1.Flex`)

Jobryt AI is natively compatible with **ARM64 (`aarch64`)** and pre-tuned for an Oracle Cloud Always Free VM (**`VM.Standard.A1.Flex` — 1 OCPU, 2 GB RAM, 1 Gbps network, 50 GB Block Storage**):
- **2 GB RAM / 1 OCPU Guardrails:** Node V8 heap capped at `640 MB`, container `mem_limit: 900m`, `UV_THREADPOOL_SIZE=2`, `cpus: 0.90`, plus an automatic **2 GB `/swapfile`** (`vm.swappiness=20`) so background scans never cause UI lag or OOM kills.
- **50 GB Disk-Backed SQLite:** Uses `SQLITE_JOURNAL_MODE=WAL`, `SQLITE_TEMP_STORE=FILE`, `SQLITE_CACHE_KB=-16000` (16 MB RAM cap), and `SQLITE_MMAP_BYTES=67108864` (64 MB mmap) to leverage the 50 GB block volume cleanly.
- **Cloud Access Protection:** Automatically generates a cryptographically random `APP_ACCESS_KEY` (HTTP Basic Auth) in `.env.prod` (`chmod 600`) so your personal data is never exposed to the public internet.

### Step 1: Provision Your Free Oracle Cloud VM
1. Sign in to the **[Oracle Cloud Console](https://cloud.oracle.com/)** (Always Free tier).
2. Go to **Compute → Instances → Create Instance**.
3. **Image & Shape:**
   - **Image:** Canonical **Ubuntu 22.04 or 24.04 LTS (Ampere ARM64)**.
   - **Shape:** Virtual Machine → **`VM.Standard.A1.Flex`** → **1 OCPU**, **2 GB RAM** (or up to 4 OCPU / 24 GB within Always Free limits).
4. **Networking:** Keep the default VCN/subnet and ensure **Assign a public IPv4 address** is checked.
5. **SSH Keys:** Generate and download the private key (`.key`), then click **Create**.

### Step 2: Open Firewall Ports (Only If Exposing Publicly)
- **Option 1 (Recommended — Own Domain + Automatic HTTPS):** In OCI Console → **Networking → Virtual Cloud Networks → Your VCN → Security Lists → Default Security List**, add Ingress Rules for TCP **`80`** and **`443`** from `0.0.0.0/0`.
- **Option 2 (Zero Open Ports — Cloudflare Tunnel or SSH Port Forward):** Skip opening any ports and access securely via `ssh -L 3000:127.0.0.1:3000 ubuntu@<PUBLIC_IP>` or Cloudflare Tunnel.

### Step 3: SSH In & Run the 1-Command Setup

```bash
chmod 600 ~/Downloads/your-oci-key.key
ssh -i ~/Downloads/your-oci-key.key ubuntu@<YOUR_PUBLIC_IP>

git clone -b prod-release https://github.com/udaygandra/jobryt-ai.git
cd jobryt-ai

# Option A: HTTP / SSH Tunnel / Cloudflare Tunnel
bash scripts/deploy/oracle-vm-setup.sh

# Option B: Automatic Let's Encrypt HTTPS via Caddy (set APP_DOMAIN in .env.prod first)
cp .env.prod.example .env.prod && nano .env.prod
bash scripts/deploy/oracle-vm-setup.sh --https
```

Verify your cloud deployment:
```bash
curl -fsS http://127.0.0.1:3000/api/health
docker compose -f docker-compose.prod.yml logs -f web
```

### Helpful Setup Video & Official Guides
- **YouTube Walkthroughs (Oracle Cloud Always Free Ampere A1 Ubuntu VM + Docker):** [Search latest step-by-step video tutorials on YouTube](https://www.youtube.com/results?search_query=Oracle+Cloud+Always+Free+Ampere+A1+Ubuntu+VM+Docker+setup+tutorial)
- **YouTube Walkthroughs (Opening OCI Security List Ports & Caddy HTTPS):** [Search OCI Firewall & Caddy HTTPS setup videos](https://www.youtube.com/results?search_query=Oracle+Cloud+Ubuntu+open+ports+80+443+Caddy+Docker)
- **Official Docs:** [Oracle Cloud Always Free Resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)

---

## Testing & Verification

Jobryt AI includes a fast, self-contained unit, integration, security, and Playwright E2E test suite (see [tests/README.md](tests/README.md)):

| Command | Description |
|---|---|
| `npm start` | Start the Node.js 22 server locally (`http://127.0.0.1:3000`) |
| `npm test` | Run all unit, global 21-board matrix, ATS/scheduler, security/ACID, and cloud-hardening tests |
| `npm run test:e2e` | Run Playwright browser E2E suite (Chromium) |
| `npm run audit:security` | Run the 7-point static security & dependency audit (`npm audit --omit=dev`) |
| `npm run verify:boot` | Fast syntax, asset, and sandboxed Express router boot check |
| `npm run build:css` | Rebuild minified Tailwind CSS (`public/css/tailwind.generated.css`) |

---

## License

Licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE).
