# BuildersFrame 🛠️🌿

> **Credible Challenges & Hackathon Navigator for Students**  
> *From Real-World Ground-Truth to Verified Prototypes.*

BuildersFrame is an intelligent developer discovery platform engineered specifically for collegiate engineers and hackathon builders. Instead of scrolling through overwhelming lists of unverified challenges, BuildersFrame curates verified problem statements from premier collegiate competitions (such as **Smart India Hackathon**, **TNSI**, **Flipkart GRiD**, and **Major League Hacking**), pairs them with personalized tech-stack matching, and equips builders with actionable project dossiers.

---

## ✨ Key Features

- **🎯 Dedicated Minimalist Home & Central Search**: Instant search with keyboard navigation (`/`), real-time challenge suggestions, and trending challenge pills.
- **⚡ Interactive Quick Match Finder**: Live filtering by technical domain (Web, AI/ML, Embedded/IoT, Mobile, Blockchain) and experience level (Beginner, Intermediate, Advanced) with instant match count calculation.
- **📜 F-Pattern Problem Discovery Stream**: High-readability challenge cards with ground-truth facts, difficulty ratings, required skills, and previous prototype prior-art warnings.
- **🧭 Collegiate Hackathon Radar**: Live tracking of legitimate collegiate hackathons with registration deadlines, prize pools, formats (In-person, Online, Hybrid), and direct application links.
- **🧠 Personalization Match Engine**: Calculates custom affinity scores between student tech stacks and problem statement requirements.
- **🤖 Built-in AI Research Assistant**: Interactive drawer agent that conducts deep-dive technical feasibility assessments, architectural reviews, and risk analyses.
- **📋 One-Click Project Brief Export**: Generates clean, ready-to-share project blueprints for hackathon team alignment and submissions.

---

## 🎨 Design System: Sage, Sand, Cream & Ivory

BuildersFrame features a calm, luxurious, and accessible palette designed around the **60-30-10 rule**:

| Color Role | Hex Code | Visual Application |
|---|---|---|
| **Warm Ivory Cream (60%)** | `#FAF9EF` | Page canvas & background wash |
| **Muted Sage Green (30%)** | `#A3B19C` | Signature accent, pill chips, focus rings, particle nodes |
| **Warm Sand Linen (10%)** | `#DDD0C1` | Subtle card borders, badge accents, warm ambient glows |
| **Pale Mist Surface** | `#EFEFEF` | Clean card surfaces, input wells, and secondary tags |
| **Deep Forest Pine (CTA)** | `#16241B` | High-contrast primary action buttons (**14.8:1 WCAG AAA**) |

### Interactive Motion & Micro-Interactions
- **Constellation Mesh Canvas**: Floating organic particle canvas with cursor proximity line connections.
- **Hover-Reveal Details**: Minimalist card presentation at rest that smoothly expands to reveal deep technical specs on hover.
- **Celebratory Confetti**: Interactive physics-based particle celebration on bookmarking or hackathon tracking.
- **Motion Primitives Spotlight**: Dynamic radial gradient follow-cursor spotlight on featured surfaces.

---

## 📁 Repository Structure

```text
Builders_Frame/
├── backend/
│   ├── ai_engine.py       # Personalization matching & AI research agent logic
│   ├── database.py        # SQLite schema initialization, migrations & seeding
│   ├── fetcher.py         # Automated hackathon feed sync & validation
│   ├── mailer.py          # Environment-driven SMTP mailer & reviewer notifications
│   └── server.py          # Asynchronous Tornado HTTP API server & static host
├── data/
│   ├── seed_hackathons.json  # Curated collegiate hackathon datasets
│   └── seed_problems.json    # Government & corporate verified problem statements
├── static/
│   ├── app.js             # Client-side routing, canvas, and UI interactivity
│   ├── index.html         # Single Page Application (SPA) structure
│   ├── login.html         # Responsive auth, OTP verification & reviewer sign-in
│   ├── review.html        # Protected Admin Review Console (/review)
│   ├── submit.html        # Public "Submit a Real-World Problem" form (/submit)
│   └── style.css          # Design system, CSS tokens, animations & responsive layout
├── tests/                 # Automated pytest API, DB & AI engine test suites
├── .env.example           # Template for SMTP & reviewer environment variables
├── PDFs/                  # Project documentation & reference assets
├── buildersframe.db       # Local SQLite database (auto-seeded on launch)
├── .gitignore             # Standard ignore rules for macOS, Python & .env secrets
└── README.md              # Project documentation
```

---

## 🚀 Getting Started

### Prerequisites
- Python 3.9+
- Standard libraries (`sqlite3`, `json`, `os`, `sys`)
- [Tornado](https://www.tornadoweb.org/) (`pip install tornado`)

### Running the Server

1. **Clone or navigate to the repository**:
   ```bash
   cd Builders_Frame
   ```

2. **Start the asynchronous Tornado server**:
   ```bash
   python3 backend/server.py
   ```

3. **Open in your browser**:
   Navigate to [http://localhost:8000](http://localhost:8000)

---

## 📧 SMTP & Email Notification Setup

BuildersFrame uses `backend/mailer.py` (Python standard library `smtplib`) to send **6-digit login/sign-up OTP emails** and reviewer alerts when a real-world problem is submitted. **No SMTP credentials are ever hard-coded or sent to the browser.**

1. **Interactive Setup Wizard (Recommended)**:
   ```bash
   python3 backend/setup_smtp.py
   ```
   This prompts for your SMTP host/port/user/app-password and `REVIEWER_EMAIL`, tests delivery live, and writes `.env` (`chmod 600`, ignored by git).

   Or copy `.env.example` to `.env` manually:
   ```bash
   cp .env.example .env
   ```
2. Fill in your environment variables in `.env` (or export them in your shell):

| Variable | Description | Example / Default |
|---|---|---|
| `SMTP_HOST` | Outgoing SMTP server hostname | `smtp.gmail.com`, `smtp.resend.com` |
| `SMTP_PORT` | SMTP port (`587` STARTTLS or `465` SSL) | `587` |
| `SMTP_USER` | SMTP login username / account | `noreply@yourdomain.com` |
| `SMTP_PASS` | SMTP app password or API token | *(keep secret on server only)* |
| `SMTP_FROM` | Visible `From:` email header | `BuildersFrame <noreply@yourdomain.com>` |
| `SMTP_USE_TLS` | Enable `STARTTLS` upgrade (`true` / `false`) | `true` (default for non-465) |
| `SMTP_USE_SSL` | Enable implicit SSL (`true` / `false`) | `true` when port `465`, else `false` |
| `REVIEWER_EMAIL` | Destination inbox notified on new submissions (comma-separated allowed) | `reviewer@yourdomain.com` |
| `SITE_BASE_URL` | Base URL used for links inside reviewer emails | `http://localhost:8000` |
| `BUILDERSFRAME_DEV_KEY` | Optional fallback reviewer API header/key | `BF-DEV-2026` |

If `SMTP_HOST` or `REVIEWER_EMAIL` is unset locally, submissions still save cleanly to SQLite as `pending` (and OTP login displays a local preview code banner instead of failing).

---

## 📝 "Submit a Real-World Problem" & Protected Admin Review Flow

1. **Public Submission Form (`/submit`)**:
   - Accessible at [http://localhost:8000/submit](http://localhost:8000/submit) or via **+ Submit a Problem** / **Submit Problem** buttons.
   - Server-side validation in `backend/server.py` enforces field types, HTML tag stripping, length limits (`title`: 8–200 chars, `description`: 25–4000 chars), `http://`/`https://` link validation, optional email format validation, honeypot (`company_website`), form timing checks, duplicate title checks, and per-IP rate limiting (`5` submissions per 10 minutes).
   - Every accepted submission is stored in `buildersframe.db` (`problems` table) with `moderation_status = 'pending'`.
   - When configured, `backend/mailer.py` emails `REVIEWER_EMAIL` a concise alert with Reference Code, Category, UTC timestamp, and a link to `${SITE_BASE_URL}/review`, keeping full details and optional submitter contact info private inside the admin area.

2. **Protected Admin Review Console (`/review`)**:
   - Accessible at [http://localhost:8000/review](http://localhost:8000/review) (or `/admin/review`).
   - Protected on both page load and REST APIs (`/api/admin/submissions`, `/api/admin/submissions/<id>`, `/api/admin/submissions/review`, `/api/admin/email-status`, `/api/admin/test-email`): unauthenticated requests redirect to `/login?next=/review` or return `401`; non-reviewer accounts receive `403`.
   - **Seeded Authorized Reviewer Account**:
     - Email: `dev@buildersframe.local`
     - Password: the value of `BF_DEV_PASSWORD` (set it in `.env`; no default account is created)
     - Or sign in directly via the **Dev Account** button on `/login`.
   - Reviewers can filter by `pending`, `needs_changes`, `approved`, `rejected`, or `all`, inspect full submission details + submitter email, **Edit Details**, **Approve & Publish**, mark **Needs Changes**, **Reject**, inspect masked SMTP diagnostics, and trigger **Send Test Email**.
   - Public endpoints (`/api/problems`, `/api/problems/<id>`, `/api/recommendations`) return **only approved/published** submissions and omit `submitter_email`.

---

## 🧪 Testing the Flow End-to-End

1. **Run Automated `pytest` Suites**:
   ```bash
   python3 -m pytest -v
   cd antigravity-studio && python3 -m pytest -v
   ```
2. **Manual Browser Walkthrough**:
   - Submit a problem at `http://localhost:8000/submit` and note the generated Reference Code (e.g. `BF...`).
   - Verify it does **not** appear on [http://localhost:8000](http://localhost:8000) under Challenges, and verify `/api/admin/submissions` returns `401` while signed out.
   - Sign in as `dev@buildersframe.local` with your `BF_DEV_PASSWORD` at `/login?next=/review`.
   - On `/review`, test **Edit Details**, **Needs Changes** (confirm still hidden publicly), then **Approve & Publish**, and confirm it now appears in the public Challenge catalog.
   - Optional local SMTP inbox test (with [Mailpit](https://mailpit.axllent.org/) or Python debug SMTP server `python3 -m smtpd -n -c DebuggingServer localhost:1025` with `SMTP_HOST=localhost SMTP_PORT=1025 SMTP_USE_TLS=false REVIEWER_EMAIL=reviewer@local.test`).

---

## 🛡️ License & Attribution

Developed for collegiate builders to navigate hackathons with clarity and evidence. All challenge sources and organizers (AICTE, MoE, Flipkart, MLH) retain copyright for their respective problem statements.
