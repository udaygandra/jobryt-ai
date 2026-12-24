<div align="center">

<img src="public/favicon.svg" alt="Jobryt AI Logo" width="64" height="64" />

# Jobryt AI

**Self-hosted, privacy-first AI job discovery, zero-fabrication ATS resume tailoring, and application tracking studio.**

100% native **Node.js 22 + SQLite** — zero recurring subscriptions, zero external databases, and ready to run locally in Docker or for **$0/month on Oracle Cloud Always Free**.

[![Version](https://img.shields.io/badge/version-2.0.0-D9A441?style=flat-square)](VERSION)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Docker](https://img.shields.io/badge/Docker-ARM64%20%26%20x64-2496ED?style=flat-square&logo=docker&logoColor=white)](Dockerfile)
[![SQLite](https://img.shields.io/badge/SQLite-Native%20WAL-0F766E?style=flat-square&logo=sqlite&logoColor=white)](scripts/core/jobs-db.js)
[![Cost](https://img.shields.io/badge/Hosting-%240%2Fmo%20Oracle%20Free%20Tier-B45309?style=flat-square)](#-host-free-on-oracle-cloud-vmstandarda1flex)
[![License](https://img.shields.io/badge/License-PolyForm%20Noncommercial-5A6472?style=flat-square)](LICENSE)

[**Highlights**](#-highlights) · [**Screenshots**](#-product-tour) · [**Run Locally**](#-run-locally-under-2-minutes) · [**Oracle Free Cloud**](#-host-free-on-oracle-cloud-vmstandarda1flex) · [**Video Guides**](#-setup-video-guides) · [**Tests**](#-testing--commands)

</div>

<br />

<p align="center">
  <img src="docs/screenshots/find-jobs-split-dark.png" alt="Jobryt AI — Find Jobs Master-Detail Split View (Dark Mode)" width="100%" />
</p>

---

## ✨ Highlights

| Capability | What You Get |
|---|---|
| **Global 21+ Board & Direct ATS Discovery** | Searches **21+ global job boards** across **20+ countries** and all professions (Software, Nursing, Finance, Supply Chain, Engineering, Design) **plus** a **Direct Employer ATS Watchlist** (Workday, Greenhouse, Lever, Ashby, SmartRecruiters) to catch roles hours before aggregators index them. |
| **First-Applicant Velocity Engine** | Declarative newest-first board sorting (`sortBy=DD`, `sort_by=date`, `SortField=DatePosted`), sub-day freshness windows (`1h`, `2h`, `6h`, `12h`), **`Early Applicant`** (`< 2h`) badges, and **`Newest + Best Fit`** ranking. |
| **Zero-Fabrication ATS Tailoring** | Parses your `.docx` / `.pdf` resume once, highlights matched vs. missing JD skills with **human-in-the-loop skill confirmation**, shows side-by-side bullet diffs, and generates clean **PDF & DOCX** resumes, cover letters, and STAR interview briefs. |
| **Multi-LLM BYOK ($0 Free Tier)** | Works out of the box with free **Google Gemini API keys** (supports multi-key pooling & automatic model waterfall), plus optional **OpenAI, Claude, Groq, DeepSeek, or OpenRouter**. |
| **Schedule Studio & Opt-In Scan Alerts** | **First Applicant** (every 30 min Mon–Fri 8 AM–7 PM, delta-only), **Balanced** (3×/day), or **Daily Digest** (1×/day) in your auto-detected local timezone — with optional 1-click **Sound Chime** and **Browser/PWA Notifications**. |
| **Applications & Referrals Studio** | Track every stage (`Saved` → `Applied` → `Interviewing` → `Offer`), export to **Excel (`.xlsx`) / CSV**, and maintain a relational recruiter/referral contact ledger with grounded outreach drafts. |
| **Hardened for Local & Cloud** | Non-root multi-stage Alpine Docker (`USER node`, `cap_drop: ALL`), SSRF/XSS/ACID SQLite guards, diffused 820ms Light ↔ Dark theme, and optional timing-safe **Cloud Basic/Bearer Auth (`APP_ACCESS_KEY`)**. |

---

## 🖼️ Product Tour

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/find-jobs-split-light.png" alt="Find Jobs Split View — Light Mode" />
      <p align="center"><sub><b>Warm Editorial Light Mode</b> — Diffused 820ms Light ↔ Dark transition & Master-Detail Split View</sub></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/schedule-studio-dark.png" alt="Schedule Studio & Opt-In Scan Alerts" />
      <p align="center"><sub><b>Schedule Studio & Scan Alerts</b> — 30-min weekday delta sweeps + zero-setup chime & browser alerts</sub></p>
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <img src="docs/screenshots/applications-tracker.png" alt="Applications Tracker & Pipeline" />
      <p align="center"><sub><b>Applications Tracker</b> — Pinned active interviews & offers, stage tracking, match rings, and 1-click Excel/CSV export</sub></p>
    </td>
  </tr>
</table>

---

## 💻 Run Locally (Under 2 Minutes)

### Option A: Local Docker (Recommended)

```bash
git clone https://github.com/udaygandra/jobryt-ai.git
cd jobryt-ai
cp .env.example .env
docker compose up -d --build
```

Open **`http://localhost:3000`** in your browser:
1. Upload your resume (`.pdf` or `.docx`) in **Profile**.
2. Add a free **Google Gemini API key** in **Settings → AI Connection** *(get one in 30 seconds at [aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey))*.
3. Confirm your target roles, country, and city in **Settings → Job & Location**, then click **Run Scan**.

> **Localhost Security:** `docker-compose.yml` binds strictly to `127.0.0.1:3000` with zero login friction locally.

### Option B: Native Node.js (`>= 22.13`)

```bash
git clone https://github.com/udaygandra/jobryt-ai.git
cd jobryt-ai
npm install
cp .env.example .env
npm start
```

---

## ☁️ Host Free on Oracle Cloud (`VM.Standard.A1.Flex`)

Jobryt AI is natively compatible with **ARM64 (`aarch64`)** and pre-tuned for an **Oracle Cloud Always Free** VM (**`VM.Standard.A1.Flex` — 1 OCPU, 2 GB RAM, 1 Gbps, 50 GB Block Storage**):

- **2 GB RAM / 1 OCPU Anti-Lag Guardrails:** V8 heap capped at `640 MB`, container `mem_limit: 900m`, `UV_THREADPOOL_SIZE=2`, `cpus: 0.90`, plus automatic **2 GB `/swapfile`** (`vm.swappiness=20`).
- **50 GB Disk-Backed SQLite:** `SQLITE_JOURNAL_MODE=WAL`, `SQLITE_TEMP_STORE=FILE`, `SQLITE_CACHE_KB=-16000` (16 MB RAM cap), `SQLITE_MMAP_BYTES=67108864` (64 MB mmap).
- **Cloud Access Gate:** Automatically generates a strong random `APP_ACCESS_KEY` (HTTP Basic Auth) in `.env.prod` (`chmod 600`) so your personal resume, API keys, and applications stay private.

### Step 1 — Create Your Always Free Oracle VM
1. Sign in to **[cloud.oracle.com](https://cloud.oracle.com/)** → **Compute → Instances → Create Instance**.
2. **Image:** Canonical **Ubuntu 22.04 or 24.04 LTS (Ampere ARM64)**.
3. **Shape:** Virtual Machine → **`VM.Standard.A1.Flex`** → **1 OCPU**, **2 GB RAM** *(or up to 4 OCPU / 24 GB within Always Free limits)*.
4. **Networking:** Keep default VCN/subnet with **Assign a public IPv4 address** checked.
5. **SSH Keys:** Download your private key (`.key`), then click **Create**.

### Step 2 — Firewall / Access Mode
- **Automatic HTTPS with your own domain (Caddy):** In OCI Console → **Networking → VCN → Default Security List**, add Ingress Rules for TCP **`80`** and **`443`** (`0.0.0.0/0`).
- **Zero Open Ports (SSH Tunnel or Cloudflare Tunnel):** Leave all ports closed and access privately via `ssh -L 3000:127.0.0.1:3000 ubuntu@<PUBLIC_IP>` or Cloudflare Tunnel.

### Step 3 — SSH In & Run the 1-Command Deploy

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

Verify health:
```bash
curl -fsS http://127.0.0.1:3000/api/health
```

---

## 🎥 Setup Video Guides

Step-by-step video walkthroughs for every prerequisite so you can go from zero to live in minutes:

| Step | Topic | Resource |
|---|---|---|
| **1** | **Install Docker Desktop** (Windows / macOS / Linux) | [![Watch on YouTube](https://img.shields.io/badge/YouTube-Docker%20Desktop%20Setup-FF0000?style=flat-square&logo=youtube&logoColor=white)](https://www.youtube.com/results?search_query=install+docker+desktop+windows+mac+tutorial) |
| **2** | **Get a Free Google Gemini API Key** ($0 AI Studio) | [![Watch on YouTube](https://img.shields.io/badge/YouTube-Free%20Gemini%20API%20Key-FF0000?style=flat-square&logo=youtube&logoColor=white)](https://www.youtube.com/results?search_query=Google+AI+Studio+free+Gemini+API+key+tutorial) |
| **3** | **Create Oracle Cloud Always Free Ampere A1 Ubuntu VM** | [![Watch on YouTube](https://img.shields.io/badge/YouTube-Oracle%20Cloud%20Free%20VM%20Setup-FF0000?style=flat-square&logo=youtube&logoColor=white)](https://www.youtube.com/results?search_query=Oracle+Cloud+Always+Free+Ampere+A1+Ubuntu+VM+Docker+tutorial) |
| **4** | **Open OCI Ports 80/443 or Use Cloudflare Tunnel** | [![Watch on YouTube](https://img.shields.io/badge/YouTube-OCI%20Firewall%20%26%20Cloudflare%20Tunnel-FF0000?style=flat-square&logo=youtube&logoColor=white)](https://www.youtube.com/results?search_query=Oracle+Cloud+Ubuntu+open+ports+80+443+Docker+Cloudflare+Tunnel) |
| **Docs** | **Oracle Cloud Always Free Official Specification** | [![Official Docs](https://img.shields.io/badge/Oracle%20Docs-Always%20Free%20Tier-C74634?style=flat-square&logo=oracle&logoColor=white)](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) |

---

## 🏗️ Architecture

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

## 🧪 Testing & Commands

See [tests/README.md](tests/README.md) for the full test pyramid (global 21-board matrix, security/ACID, ATS/scheduler, cloud hardening, and Playwright E2E):

| Command | Description |
|---|---|
| `npm start` | Start Node.js 22 server locally (`http://127.0.0.1:3000`) |
| `npm test` | Run unit, global board matrix, ATS/scheduler, security/ACID, and cloud-hardening suites |
| `npm run test:e2e` | Run Playwright Chromium end-to-end suite |
| `npm run audit:security` | Run the 7-point static security & dependency audit (`npm audit --omit=dev`) |
| `npm run verify:boot` | Fast syntax, asset, and sandboxed Express router preflight gate |
| `npm run build:css` | Rebuild minified Tailwind CSS |

---

## 📄 License

Licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE).
