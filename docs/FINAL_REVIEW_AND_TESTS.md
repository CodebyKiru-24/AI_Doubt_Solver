# AI_Doubt_Solver - Security Fixes and Verification Report

**Date:** 14 December 2026  
**Baseline:** `Insight_AI_Updated.zip`, reviewed in `Insight_AI_Independent_Code_Review.md` and the supplied paste.  
**Purpose:** Record what was changed, what was actually tested, and which risks still prevent a guarantee of production readiness.

## Executive status

**All eight high-priority findings have been addressed in source code**, but it would be incorrect to say the platform has zero bugs, that every classroom document has been ingested, or that all live AI features work perfectly. The repository requires a real MongoDB + Redis + Docker + ClamAV + browser + provider-credential staging run. Tests executed here cover real parsing and synthetic regression paths; live external calls have **not** been made.

## Eight reported issues: exact remediation

| Finding | Implementation changes | Verification available here | Status |
| --- | --- | --- | --- |
| 1. Critical: self-declared school enrollment | `backend/src/models/index.js` adds independent school enrollment status; `backend/src/services/access.js` requires approved enrollment, approved guardian consent and guardian confirmation; admin reviews enrollment separately. Teacher/student analytics, leaderboards and forum school-only filtering respect verified membership. | 5 backend policy tests, including two-school isolation and teacher scoping. No DB integration test. | Source fix + mock-level tests |
| 2. Document assistant accepts unsupported model outputs | `ai-service/services/llm.py` checks JSON structure, expected IDs, inline citation list and explicit insufficient-evidence output. `backend/src/workers/worker.js` rejects non-grounded document responses. | Mocked model-output tests for malformed, invented, missing or mismatched citations, plus empty retrieval. No live model QA. | Fail-closed source fix; quality not guaranteed |
| 3. Offline documents cannot reopen after reload | `frontend/src/offline/store.js` saves encrypted file **and** encrypted per-account metadata, plus a listing API; `Documents.jsx` loads cached metadata/file when offline. | AES-GCM/cache tests simulate module reload, wrong passphrase, other account, and cache deletion. Real browser cold-start requires testing. | Source fix + simulated browser tests |
| 4. Only 10 pending doubts synchronize | `frontend/src/offline/sync.mjs` drains repeatedly in bounded batches with idempotency keys. Shell retries every 30 seconds while online, reports progress/errors. | 25-question test checks exact `10+10+5`, partial failures and replay behavior. | Source fix + unit tests |
| 5. Offline logout can restore previous session | `frontend/src/api/client.js` persists a sign-out marker; all automatic refreshes fail locally until a new explicit login. Pending server logout retries on reconnect. `AuthContext.jsx` handles other tabs and clears local data. | Simulated offline/reconnect tests ensure no refresh while signed out. Server revocation **cannot** complete until connectivity returns. | Source fix + mocked tests; real multi-tab/browser pending |
| 6. Account deletion leaves related records | `backend/src/services/accountErasure.js` inventories and deletes or anonymizes forum likes, reports, AI usage, invitations, assignments, uploaded files, chunks/vector entries, sessions and content. User record is deleted last. | Backend dependency-stub test checks collection operations. MongoDB transactional failure recovery and backup/provider retention still require operational design. | Source fix + mock-level tests |
| 7. ClamAV inactive in Compose | `docker-compose.yml` includes an internal scanner service. `ai-service/services/documents.py` uses `clamd` INSTREAM; production scanner cannot be disabled and upload fails closed if scanner is offline. | Controlled socket mock tests test clean, EICAR, scanner offline and production bypass attempts. Real image and signature database not run. | Source fix + mock tests; container staging pending |
| 8. 100-page PDF ceiling | `ai-service/services/documents.py` extracts in 20-page windows; default Compose safety cap is now 1,500 pages. Worker indexes all returned windows, with page metadata; unreadable OCR pages get a visible warning. | Synthetic 101-page PDF extraction plus a worker test indexing all 101 pages in 6 batches. Real large textbooks/handwriting not yet tested. | Source fix + synthetic tests |

## Additional reliability work

- Branding changed from **Insight AI** to **AI_Doubt_Solver** in frontend UI, title, PWA manifest, SMTP defaults, documentation and deployment identifiers. Some legacy cache names remain **only** in the cleanup list to remove data created by the previous version.
- Pending offline question text is encrypted with AES-256-GCM in IndexedDB; downloaded document files **and metadata** also use AES-GCM, with per-owner scoping, a user-entered passphrase and device quota limits.
- The document study helper now uses a hierarchical strategy across all indexed chunks rather than the first 12 excerpts; when the call budget is too small it fails visibly. It does **not** guarantee perfect comprehensive summaries.
- The worker can reconcile answers whose final persistence finished before rewards/notifications. Notification event keys and reward transactions are idempotent; complete crash/transaction recovery still needs real database tests.
- Repaired a teacher invitation bug that used an undefined guardian email. Repaired an accidental teacher progress 403 caused by not selecting `role` in the school authorization query.
- Teacher-uploaded Office archives are checked for malformed structure, zip bombs, external relationships and embedded active content before storage. An antivirus system is an additional line of defense, not a guarantee of safety.

## Tests actually executed

From repository root:

```powershell
cd ai-service
python -m pytest tests -q
# 31 passed (Python)

cd ../backend
npm test
# 10 passed (Node/backend, no external dependencies used)

cd ../frontend
npm run test:unit
# 11 passed (Node/browser logic simulations)
```

**Results at packaging:** 31 Python tests + 10 backend tests + 11 frontend tests = **52 tests passing**. JavaScript source syntax checked; React/JSX files parsed via Babel; Python files parsed; Compose YAML loaded successfully; ZIP archive integrity checked.

Included non-production tests cover:

- PDF text extraction, 101-page PDF batches, TXT / DOCX / PPTX extraction and intentionally OCR-dependent pages.
- RAG model-output validation and source ID contract.
- ClamAV scanning protocol with simulated socket responses.
- Verified school access, encrypted offline file reload, offline queue sizes and offline logout behavior.
- Account deletion coverage and worker window indexing.

## Services NOT verified in this environment

1. **Real Claude/Anthropic:** the configured `claude-sonnet-5-5` model ID is listed as active in Anthropic's model documentation as of 14 December 2026, but no API key was supplied, so no live model response, cost, latency, tutoring quality or actual permission was tested. Run the opt-in smoke command after configuring a valid key:

   ```powershell
   cd ai-service
   python -m scripts.live_provider_smoke
   ```

   This performs two **paid** API calls using synthetic educational questions; inspect factual correctness yourself. It is **not** a guarantee that all document answers are correct.
2. **Real school notes / textbooks:** none were provided in this upload. Only an old software audit PDF is bundled at `docs/reference/`. Supply your own licensed notes using the Teacher/Admin document upload; verify its extract/index status and citations. The app starts with **no educational content preloaded**.
3. **Docker + MongoDB + Redis + ClamAV:** Docker wasn't available to execute the full Compose deployment, index its volumes or test scanner readiness. A valid YAML file is not proof of operational readiness.
4. **Frontend `npm install`, Vite production build, npm audit and full Playwright tests:** npm registry resolution failed in this environment. Real `package-lock.json` files could not be created; do **not** invent them. On a connected development machine, run `npm install --package-lock-only` once in each Node subproject, commit both generated locks, then run `npm ci`, builds, audits and tests. This remains an outstanding dependency-reproducibility issue.
5. **OpenAI Whisper / microphone / Tesseract language quality / gTTS / Qdrant:** integrations exist in code but were not validated with real browser hardware, language samples, provider accounts, or a vector database.
6. **Security/legal readiness:** no full penetration test, formal guardian-identity verification, child-data compliance review, backup purging protocol or external provider erasure proof. This is a development build, **not** a child-data production deployment certificate.

## Staging acceptance checklist (execute before any real-user rollout)

1. Confirm a self-registered student cannot download any school-only material before **both** guardian consent and independent school membership approval, even if they know the school's ID.
2. Verify schools A and B cannot view each other's private notes, rosters, question history or leaderboard entries; test teacher assignment and teacher deactivation.
3. Upload a **clean 101-page PDF**, a scanned PDF, valid DOCX, PPTX and TXT; verify all available chapters/pages are searchable. Test EICAR signature and scanner-down cases fail closed.
4. With a real Claude key and allowed model, ask text and document-grounded questions, verify citation-page alignment and factual accuracy; test when no passage supports the question.
5. Verify real microphone recording (Chrome/Firefox/Safari), OCR in all advertised scripts, real multilingual output and TTS playback.
6. Save a PDF and 25 questions offline, reload without internet, unlock the file, reconnect and confirm each question syncs once.
7. Sign out while offline, reopen the browser, reconnect and confirm no silent session restoration; test a second tab and local wipe failures.
8. Delete a test account, search each collection and attachments for residual direct references, inspect backups/third-party retention policy, then test retries after failure injection.
9. Run real browser E2E, dependency scans, `npm ci`, `npm run build`, load tests and a security audit in staging.

## Limitations and correctness language

- The app has been updated to address the eight enumerated findings, but **"zero bugs" and "AI always works perfectly" cannot be verified or promised**. Source tests are necessary but insufficient.
- If offline, external LLM inference does not occur. Saved resources and queued questions can work locally; inference resumes only once connected.
- If a document has little extractable text, unreadable pages/diagrams, a retrieval miss, or model failure, users should receive honest warnings rather than fabricated citations.
- Actual content licensing, curriculum alignment, multilingual accuracy and tutoring quality remain responsibilities of a reviewed deployment.
