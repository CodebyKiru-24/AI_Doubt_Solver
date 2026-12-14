# AI_Doubt_Solver — AI Learning Platform for Rural Students

**Fresh, modular rebuild** from the uploaded `ai-doubt-solver (2).zip` and the 45-page *AI Doubt Solver for Rural Students — Technical Audit Report* (28 November 2026). The original archive is **not** modified or incorporated as live code. See [Baseline analysis](docs/BASELINE_ANALYSIS.md) for the comparison. A copy of the uploaded audit is included at [docs/reference/Technical_Audit_Report_Original.pdf](docs/reference/Technical_Audit_Report_Original.pdf). The next review is included as [Independent Code Review](docs/reference/Previous_Independent_Code_Review.md) (not an official CodeRabbit report).

> **Readiness:** This repository contains a substantial end-to-end implementation, not a verified production release. Local source checks and Python/unit tests passed during authoring. Live AI calls, browser flows, MongoDB/Redis integration, `npm install`, and Docker startup require testing on a machine with internet, credentials and Docker. Do not onboard real children until privacy, security, accessibility, and operational reviews are complete.

## What the rebuilt platform includes

| Area | Current source implementation |
| --- | --- |
| Authentication | Student registration with separately verified school enrollment; admin-issued teacher invitations; separate admin bootstrap; sign in/out; short-lived access tokens, rotating refresh cookies, reset and email verification endpoints; account export/deletion. |
| Student app | Dashboard based on actual MongoDB data; question history, answer bookmarks, ratings, profile and subject activity. |
| AI doubt solving | Text entry; real image OCR; microphone recording and Whisper transcription; asynchronous answer jobs, status tracking, follow-up conversation threads, on-demand TTS. |
| Multilingual | English, Tamil, Hindi, Telugu, Malayalam selectable for AI responses, partial UI localization, corresponding OCR/TTS configuration. |
| Study library | Controlled PDF/DOCX/PPTX/TXT upload, browsing, search, indexing status, authenticated preview/download, archive, AES-GCM encrypted offline saving with passphrase. |
| Document AI | Text extraction and scanned-PDF OCR; page- or section-aware chunks; lexical retrieval; optional Qdrant semantic retrieval; answers from selected materials with validated source identifiers; AI summaries, definitions, important Q&As and flashcards. |
| Quizzes | AI-generated MCQs saved in the database; answers hidden until submission; server-evaluated scores, second-pass question review, duplicate-attempt database constraint; history and school leaderboards. |
| Community | Posts, replies, likes, accepted answers, teacher pinning, reports and admin moderation. |
| Teacher | School-and-assignment-scoped student insights, weak topics and teaching-resource upload. |
| Admin | Schools, teacher invitations, account management, student assignment, guardian email confirmation, consent review and independent school-enrollment approval, forum reports. |
| Offline | PWA app shell; cached assets, AES-GCM encrypted document+metadata cache and encrypted IndexedDB queue of pending *text* doubts; batched reconnect synchronization. Offline signout is persisted and server revocation is retried on reconnect. No offline AI generation. |
| Infrastructure | React/Vite, Express/Mongoose, Flask, MongoDB, Redis/BullMQ, optional Qdrant, Nginx, Docker Compose, test suites. |

### Architecture

```text
Browser (React/Vite PWA)
     | HTTPS, same-origin /api/v1 and /socket.io
     v
Nginx reverse proxy --> Node/Express API --> MongoDB (application records)
                                   |             \
                                   |              Redis (BullMQ jobs)
                                   |                |
                                   +----< worker <-+
                                            |
                             private Python/Flask AI service
                                |          |         |
                              Claude    Tesseract  Whisper / gTTS
                                |
                       Document context retrieval
                        |                    |
                     MongoDB text       Qdrant + embeddings
                       (default)          (optional)
```

The browser **never** calls Flask or the LLM APIs directly. Backend, database, queue, and AI ports are internal to the Compose network by default.

## Quick start — recommended Docker setup

**Prerequisites:** Docker Desktop with Compose, an Anthropic API key and a supported Anthropic model ID. For voice transcription, also an OpenAI key. A current browser and network access are needed for AI services.

1. Copy `.env.example` to `.env` at the **repository root**.
2. Replace the root Mongo password and both independent secrets with random values. From PowerShell:

   ```powershell
   python -c "import secrets; print(secrets.token_hex(40))"
   ```

   Run it **three separate times**, assigning different values to `MONGO_ROOT_PASSWORD`, `JWT_SECRET`, and `AI_SERVICE_KEY`. Do not use the literal sample placeholders. Store the real `.env` locally, never in Git.

3. Set `ANTHROPIC_API_KEY`. Configure `ANTHROPIC_MODEL` to a **currently available model in your Anthropic account** (an example appears in `.env.example`, not guaranteed for every account). Set `OPENAI_API_KEY` for actual voice transcription; leave unset if voice will not be used.
4. From the repo root:

   ```powershell
   docker compose up --build -d
   docker compose ps
   docker compose logs -f backend worker ai-service
   ```

5. Create the **first admin**. In `.env`, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (a strong, unique password), then:

   ```powershell
   docker compose run --rm bootstrap-admin
   ```

   Remove `ADMIN_PASSWORD` from `.env` again after bootstrapping. This command is intentional and cannot create an admin through public registration.

6. Open **http://localhost:8080**. The frontend is bound to `127.0.0.1:8080` for safe local development. Do not treat the default HTTP deployment as production HTTPS.

7. In the admin interface, create a school. A student may select a school during registration, but **this does not verify membership and grants no school-private document access**. Confirm guardian email control, independently check guardian permission and approve consent, then separately verify school enrollment via Admin → Users → **Verify school enrollment**. Both approvals are required for school-private materials and the related student experience. Invite a teacher via an administrator-issued invitation. Upload your legally authorized teaching notes through the teacher/admin portal.

**Stop:** `docker compose down`. **Reset data (destructive):** `docker compose down -v` (removes users, documents, MongoDB and queue volumes).

### Optional semantic search

The default document assistant uses genuine MongoDB full-text retrieval over extracted document chunks. It requires no embedding credentials. For semantic similarity search, set `EMBEDDINGS_ENABLED=true`, `QDRANT_URL=http://qdrant:6333` and `OPENAI_API_KEY` in root `.env`, then start `docker compose --profile semantic up --build -d`. Qdrant runs only inside the internal Compose network. Embedding models are independently configurable in the AI-service environment, defaulting to `text-embedding-3-small`.

If Qdrant or embeddings are unavailable, lexical retrieval is the fallback. Document mode rejects malformed answers and citations referencing unknown source IDs, and reports insufficient evidence when retrieval is empty. **Valid source IDs alone do not prove that a generated statement is factually supported by the passage.** Verify scientific and mathematical answers against primary sources.

## Teaching notes, textbooks and document AI

**No school textbooks, course notes or licensed reference books are bundled in this ZIP.** The `docs/reference/` directory contains only the *old software audit*, not curriculum content. Upload your own authorized PDF, DOCX, PPTX or UTF-8 TXT through the document library after setting up an administrator and teacher. A teacher can publish materials to a verified school; an administrator can publish public materials.

PDF extraction is paginated (20 pages per worker request), with a **configurable 1,500-page safety ceiling**, rather than silently indexing only the first 100 pages. Office presentations, Word documents and text files use meaningful logical sections. Image-only PDFs use OCR as available; charts and complicated handwriting may require manually prepared text or a more capable multimodal model. A protected ClamAV service scans uploads in the Docker deployment and **rejects them if the scanner is missing or unready**. Test the antivirus setup and Tesseract packs before using the platform with real student work.

Students can ask questions from a selected indexed document. The LLM receives retrieved passages and must use citation markers such as `[S1]`; unsupported or malformed provider responses are rejected or identified as insufficient evidence. AI summaries/flashcards use hierarchical passes over indexed chunks, not just the first pages, but very large sources may exceed a configurable cost/token budget and return an explicit error rather than a misleading partial summary. **Live LLM access requires your real Anthropic key, network connectivity and a model authorized for your account.**

For the detailed eight-issue remediation report, tests, and remaining limitations, read **[Final Review and Verification](docs/FINAL_REVIEW_AND_TESTS.md)**.

## Local development without Docker

**Prerequisites:** Node.js 22.12+, Python 3.11+, MongoDB 7, Redis 7, Tesseract OCR (install `eng`, `tam`, `hin`, `tel`, `mal` language packs). This workflow requires a local MongoDB and Redis instance, not just the frontend.

1. `Copy-Item backend/.env.example backend/.env` and set `MONGODB_URI`, `JWT_SECRET`, `AI_SERVICE_KEY`, `REDIS_URL`, `AI_SERVICE_URL=http://127.0.0.1:8000`, `UPLOAD_DIR` (existing writable folder), `ALLOWED_ORIGINS=http://localhost:5173`, `FRONTEND_URL=http://localhost:5173`. Use the **same** internal `AI_SERVICE_KEY` in the Python service.
2. `Copy-Item ai-service/.env.example ai-service/.env` and set `AI_SERVICE_KEY`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, optionally `OPENAI_API_KEY`.
3. Install Python packages and start Flask from an **AI service terminal**:

   ```powershell
   cd ai-service
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   python app.py
   ```

4. From a **backend terminal**:

   ```powershell
   cd backend
   npm install
   npm run dev
   ```

5. From a **worker terminal**:

   ```powershell
   cd backend
   npm run worker
   ```

6. From a **frontend terminal**:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

7. Open `http://localhost:5173`; Vite proxies `/api/v1` and Socket.IO requests to Express. For admin bootstrap use `cd backend; $env:ADMIN_EMAIL='admin@example.test'; $env:ADMIN_PASSWORD='<strong password>'; npm run bootstrap:admin` and clear those variables afterward.

> For Linux/macOS replace the PowerShell `Copy-Item`/activation commands with `cp` and `source .venv/bin/activate`. Python dependency installation and model requests require internet; real OCR needs the Tesseract executable and trained data installed on the host.

## Environment variables

See `.env.example`, `backend/.env.example`, and `ai-service/.env.example`. Secrets must be randomly generated, never included in browser code or checked into the repository. An SMTP server is required for password-reset emails, verification emails, and production teacher invitation emails. In local development only, teacher invitation URLs can be displayed in the admin UI when SMTP is absent. Use HTTPS, secure cookies, TLS-terminated reverse proxy, production hostnames and stricter CSP before a public deployment.

## Testing

```powershell
cd backend
npm install
npm test
npm run check
cd ../frontend
npm install
npm run build
cd ../ai-service
python -m pip install -r requirements.txt
python -m pytest -q tests
```

Docker integration tests and browser E2E tests are **not included as passing tests** in this release. External Anthropic/Whisper/TTS behaviour is unverified until real credentials and network are available. See [Feature matrix](docs/FEATURE_MATRIX.md).

## Documentation

- [Baseline analysis and original ZIP comparison](docs/BASELINE_ANALYSIS.md)
- [Feature inventory and known gaps](docs/FEATURE_MATRIX.md)
- [REST API reference](docs/API.md)
- [Security and privacy checklist](docs/SECURITY.md)
- [Deployment and troubleshooting](docs/DEPLOYMENT.md)
- [Handover and verification report](docs/HANDOVER.md)

## Safety and limitations

- Student accounts are created with `consentStatus=pending`; an admin can only approve after independently verifying appropriate consent. This is an **administrative gate, not a complete guardian-consent/legal-compliance system**. Obtain professional legal and child-safety review before a real student pilot.
- LLM answers can be wrong. Calculations, scanned handwriting, equations and language-specific voice quality require real-world evaluation.
- The document index intentionally caps how much of very large documents is processed; partial indexing is indicated. It is better to upload textbook chapters as separate resources.
- Offline questions synchronize only after the browser is open and a successful authenticated connection is restored. Private offline resources are cleared on explicit logout and are not encryption-at-rest protected against device compromise.
- Some UI copy remains English. The regional-language AI response prompts are implemented; native-language output is **not formally quality-validated**.
- This build has no full activity auditing, legal retention workflow, file malware scanning, comprehensive E2E suite, CI deployment to a cloud provider, or demonstrated load testing.

**Project naming:** *AI_Doubt_Solver for Rural Students* is the application purpose; **AI_Doubt_Solver** is the learner-facing tutor and visual identity.

## December 2026 review fixes (AI_Doubt_Solver)

The nine review findings were **3 High, 5 Medium, and 1 Low**. Changes in this revision:

- **Branding:** The website UI, PWA manifest, and package names now use **AI_Doubt_Solver**. The historical audit PDF retains its original title.
- **Large-document indexing:** Removed the silent 250-page/450-chunk drop. All extracted pages are indexed in batches; if the configurable PDF/text/10,000-chunk safety limits are exceeded, indexing fails clearly rather than reporting a partial index as ready. Configure `MAX_DOCUMENT_PAGES` (default 500) and `MAX_EXTRACTED_CHARS` (default 2,000,000) for your environment. Split documents that exceed limits.
- **Upload safety:** Every document goes through Python preflight before it is saved: PDF validation, Office ZIP entry inspection, traversal/encryption/macro/embedded-object/external-relationship checks, compression limits, and optional ClamAV. **Antivirus is not active unless `CLAMAV_SCAN_ENABLED=true` and `clamscan` is available.** Do not deploy untrusted uploads without a maintained malware-scanning process.
- **Quiz correctness:** A separate model pass independently checks candidate MCQs and rejects disagreement, ambiguity/unknown facts, invalid options and empty explanations. AI review reduces risk but **cannot guarantee academic correctness**; staff should review high-stakes quizzes. Extra model calls increase cost.
- **Quiz attempts:** A MongoDB unique index `(student, quizId)` was already present; the submit route now also catches duplicate-key races and returns HTTP 409. Verify unique-index creation on your production database.
- **Offline documents:** Opt-in PDFs/files are now encrypted with AES-256-GCM in Cache Storage using a user-provided passphrase and per-document random salt/IV; 12MB per file and 60MB total limits, quota checks and a Remove Offline Copy control added. Loss of the passphrase means loss of access to encrypted cached copies. This does not encrypt the separate pending-doubt IndexedDB queue.
- **Guardian consent:** Guardian email confirmation token added before an administrator may approve a student, with review timestamps and reviewer stored. **Email control is not formal guardian identity proof.** Administrators must verify the guardian's identity/authority independently, and obtain legal/privacy review. Configure SMTP or student accounts will remain pending.
- **Browser tests:** Added a Playwright config and public/auth browser smoke suites. Install dependencies and browsers, then run `cd frontend && npm run test:e2e` while the app is available. These suites have not yet run in this environment.
- **Archive hygiene:** Removed generated `__pycache__`, `.pytest_cache`, `.pyc` and `.pyo` files from the ZIP.

### Outstanding dependency reproducibility issue

**The two npm lockfiles could not be generated here:** npm registry access was unavailable. No invented/invalid lockfiles were included. On a machine with internet, run:

```powershell
cd backend
npm install --package-lock-only
cd ../frontend
npm install --package-lock-only
cd ..
```

Commit both generated `package-lock.json` files. After that, switch Docker/CI installation commands to `npm ci` and verify fresh installations. The existing `npm install` lines remain until genuine lockfiles are present. This item is **not yet resolved**.

### Verification boundary

Local checks: 13 Python unit tests and 3 Node.js utility tests passed; JSX parsing succeeded for 21 frontend JS/JSX/config/test files. Real database integration, Docker/Compose, live AI, OCR on uploaded documents, ClamAV, npm dependency installation and Playwright browser E2E were not verified. A production rollout requires all of those checks.
