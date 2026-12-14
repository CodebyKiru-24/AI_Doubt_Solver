# Insight AI — Independent Code Review (CodeRabbit-style)

**Reviewed:** `Insight_AI_Updated.zip` (the exact ZIP shared in the conversation)  
**Review date:** 14 December 2026  
**Scope:** React/Vite frontend, Express/Mongoose backend, Flask AI service, asynchronous workers, offline PWA, Docker configuration, security paths and automated tests.  
**Important attribution:** This is an **independent source review**, not an official CodeRabbit analysis. No CodeRabbit review action was available in this chat. The ZIP was **not changed**.

## Executive verdict

**Not ready for real student deployment.** The code is significantly more coherent than the original prototype and contains real modules for authentication, AI, documents, quizzes and offline support. However, important authorization, child-data privacy, document-grounding and offline-reliability issues remain. The highest-risk finding lets a newly registered, unapproved account claim an arbitrary school and access that school's school-only documents.

**Total findings: 16** — **1 Critical**, **7 High**, **7 Medium**, **1 Low**. These counts are for this review, *not* an official CodeRabbit count. Source-supported defects are labeled `[CODE]`; specific behavior exercised without an external service is `[RUN]`; systems that need a real staging environment are `[NOT E2E TESTED]`.

### Critical

#### C-01 — School affiliation is self-declared, bypassing school-only document access controls

**Severity:** Critical · **Evidence:** [CODE] · **Files:**
- `backend/src/routes/admin.js:8-10`
- `backend/src/routes/auth.js:15,31-48`
- `backend/src/services/access.js:3-12`
- `backend/src/routes/documents.js:18-26,64-84`

**Why it matters.** `GET /api/v1/admin/schools` exposes active school records without authentication. Public student registration accepts `schoolId` chosen by the registrant and issues an access token immediately, even while `consentStatus` remains `pending`. Document list, detail, and file routes require `auth` but **not** a verified school membership or `approvedStudent`. For a `visibility: 'school'` document, `canSeeDocument` authorizes access solely because `doc.schoolId` matches the student's self-selected `schoolId`.

**Reproduction scenario (source-supported, not executed against MongoDB):** Register a student for any school ID returned by the public schools endpoint; use the newly issued access token to list and download that school's school-restricted material before administrator enrollment or consent approval.

**Fix:** Model verified school enrollment separately from the student's registration preference. Do not grant school privileges until an administrator/school authority approves enrollment. Apply verified enrollment and consent policies to all school-restricted library, leaderboard, analytics and community endpoints. Test with students from two schools, an unapproved registrant, and a withdrawn enrollment.

### High

#### H-01 — Document RAG fails open when the model does not follow the JSON contract

**Severity:** High · **Evidence:** [CODE + controlled RUN] · **File:** `ai-service/services/llm.py:98-112`

`answer()` tries to parse JSON but, on failure, simply returns the unvalidated raw model response as `answer`, including in `documentMode`. It also sets `deliveredLanguage` to the **requested** language without detecting the language actually produced. A controlled mock of the model call returned an unsupported English answer with zero sources, while the endpoint reported success and `deliveredLanguage: 'ta'`.

**Fix:** In document mode, return an explicit insufficient-evidence outcome when retrieval supplies no usable excerpts. Reject or retry malformed model output rather than displaying it as grounded; schema-validate the response and source IDs. Record requested and delivered language separately, with an honest fallback/error state. Evaluate citation support on a test dataset.

#### H-02 — Saved offline documents are not reliably reopenable after a page reload

**Severity:** High · **Evidence:** [CODE] · **Files:** `frontend/src/pages/Documents.jsx:25-44`, `frontend/src/offline/store.js:43-70`

The encrypted document blob is cached, but the detail screen always starts by requesting `/documents/:id` online to populate `doc`. After a reload without a network connection, `doc` remains `null`; the component stays on its loading branch and the encrypted cached file cannot be opened even if it was previously saved. The offline cache does not preserve a loadable, access-scoped document metadata record for reconstruction.

**Fix:** Store encrypted, user-scoped minimal offline document metadata with the blob; load metadata locally when the API is unavailable and render a dedicated offline document view. Cover cold reload, browser restart, wrong passphrase, revocation and logout in browser tests.

#### H-03 — More than 10 pending offline questions can remain unsynchronized indefinitely

**Severity:** High · **Evidence:** [CODE] · **File:** `frontend/src/components/Shell.jsx:27-40`

The reconnect effect fetches the queue, sends only `pending.slice(0,10)`, removes successes and exits. It has no loop or scheduled continuation. If a student accumulates 11+ offline questions and the network stays online, the remaining questions are not processed until another triggering state change or remount.

**Fix:** Drain the queue in repeated bounded batches, with idempotency keys, retry/backoff, per-item errors, and an explicit progress indicator. Include a 25-question reconnection regression test.

#### H-04 — Logging out while offline can restore the supposedly signed-out session

**Severity:** High · **Evidence:** [CODE] · **Files:** `frontend/src/context/AuthContext.jsx:27-30`, `backend/src/routes/auth.js:64-69`, `frontend/src/api/client.js:8-16`

The UI ignores logout network errors and clears only client state. Because the refresh cookie is `HttpOnly`, the browser cannot revoke or remove it locally. If logout happens with no network, the server session and browser cookie can remain valid. On the next online page load, `/auth/refresh` can restore the account — especially concerning on shared school computers.

**Fix:** Design an offline sign-out protocol that prevents automatic restoration, maintains a pending server-side revocation, and handles cookie clearing on reconnection; explain any unavoidable offline limitation to the user. Test logout/reconnect and multi-tab behavior. Do not claim revocation succeeded if the server was unreachable.

#### H-05 — Account deletion omits records containing the deleted user's identity

**Severity:** High · **Evidence:** [CODE] · **Files:** `backend/src/routes/users.js:37-49`, `backend/src/models/index.js:101-112`

The deletion flow omits `AiUsage`, `ForumLike`, `Report.reporter`, `TeacherInvite.invitedBy` and some relationship clean-up. It also does not address how remaining school/teacher records refer to a deleted user. Thus the 'account data deleted' response overstates what was erased, and children-related records remain in MongoDB.

**Fix:** Define a retention/deletion inventory for every collection, attachments, embeddings, queue entries and backups. Either delete or explicitly and irreversibly anonymize each record; state legally required retention separately. Add an automated test that searches every collection for references to a deleted student.

#### H-06 — Malware scanning is not active in the shipped Docker deployment

**Severity:** High · **Evidence:** [CODE] · **Files:** `ai-service/services/documents.py:47-67`, `ai-service/Dockerfile:4-8`, `docker-compose.yml:29-45`

Office archive structural preflight checks exist (good), but ClamAV scanning runs **only** with `CLAMAV_SCAN_ENABLED=true`. The shipped Compose AI service does not pass this setting, and the Python Docker image does not install the `clamscan` binary. Hence the default deployed upload pipeline performs no malware scan, despite accepting teacher/admin-provided Office/PDF files.

**Fix:** Add an actual scanner service or binary, pass settings through Compose, and fail closed when production scanning is required. Verify that clean documents pass, a harmless EICAR test file is rejected, and scanner outages reject uploads without losing error visibility.

#### H-07 — Docker imposes a 100-page PDF ceiling, blocking large textbooks

**Severity:** High for the intended educational-library use case · **Evidence:** [CODE] · **Files:** `docker-compose.yml:39`, `ai-service/services/documents.py:89-108,137-159`

The previous silent 250-page/450-chunk truncation problem has been improved, but Compose now forces `MAX_DOCUMENT_PAGES: 100`. PDFs with 101+ pages yield a truncation error and are rejected by extraction rather than being fully indexed. This limit should be explicit in the upload UI and docs, or large textbook support must be implemented.

**Fix:** Support safe page-batched extraction/indexing for complete books (with bounded resource use), or state the 100-page limit prominently and provide an automatic chapter-splitting workflow.

### Medium

#### M-01 — No reproducible npm lockfiles

**Severity:** Medium · **Evidence:** [CODE] · **Files:** `frontend/package.json`, `backend/package.json`, `.github/workflows/ci.yml:16,29`, both Node Dockerfiles.

Neither `frontend/` nor `backend/` has a `package-lock.json` (or another committed lockfile). CI and Docker use `npm install`, so dependencies can drift even between runs and there is no reproducible `npm ci` build. **Fix:** Commit reviewed lockfiles, switch CI/Docker to `npm ci`, and run dependency audits.

#### M-02 — Teacher invite acceptance accidentally runs student guardian-confirmation logic

**Severity:** Medium · **Evidence:** [CODE] · **File:** `backend/src/routes/auth.js:102-116`

After creating a verified teacher, the route generates a `guardianTokenHash` on that teacher and attempts `send(guardianEmail, ...)`, but `guardianEmail` is not defined in this function. The reference error is caught and logged, hiding the mistake; the stray guardian token remains. **Fix:** Remove the copied lines 109-115; retain teacher email verification as a separate workflow. Add a teacher-invitation integration test with SMTP enabled.

#### M-03 — Offline doubt text is unencrypted, and data-wipe errors are suppressed

**Severity:** Medium · **Evidence:** [CODE] · **File:** `frontend/src/offline/store.js:7-29`.

The new AES-GCM protection covers downloaded documents, **not** pending question text saved in IndexedDB. `clearPrivateOffline()` swallows failures deleting the database (including `onblocked`, possible with multiple tabs) and then reports logout as successful. **Fix:** Encrypt or minimize sensitive pending questions, isolate records by account, and surface incomplete erasure on shared devices. Test multiple tabs and storage failure conditions.

#### M-04 — 'Summarize this document' processes only the opening excerpts

**Severity:** Medium · **Evidence:** [CODE] · **File:** `backend/src/routes/documents.js:101-113`.

All study actions retrieve the **first 12** chunks and trim their joined text to 14,000 characters. For long materials, summaries or important questions largely reflect the opening pages, not the complete document. **Fix:** Use a hierarchical or map-reduce summarization pipeline, or label results as 'Summary of the first excerpts'; persist coverage/page ranges.

#### M-05 — AI worker finalizes the answer before completing follow-up bookkeeping

**Severity:** Medium · **Evidence:** [CODE] · **File:** `backend/src/workers/worker.js:52-80`.

`d.status='answered'; await d.save()` occurs **before** `ChatMessage.create`, points/streak updates, and notification writes. If any later operation fails, BullMQ retries the job, but `answerDoubt()` returns immediately on `status==='answered'`; missing chat messages or points may never be repaired. **Fix:** Track idempotent completion steps, use transactions where appropriate, or create an outbox/reconciliation worker. Simulate failures after each write in tests.

#### M-06 — Browser tests cover only public pages; real journeys are untested

**Severity:** Medium · **Evidence:** [CODE] · **Files:** `frontend/e2e/public.spec.js:1-15`, `.github/workflows/ci.yml`.

The three Playwright tests only assert login branding, registration copy, and the missing-token screen. There are no verified tests for registration/login, real audio/image upload, document ingestion/RAG, school isolation, quiz scoring, offline reconnect, or account deletion; CI does not run Playwright. **Fix:** Add DB-backed integration tests and a seeded browser E2E suite with appropriate provider mocks. Run it in CI and a staging environment.

#### M-07 — Offline queue is bypassed when the browser thinks it is online but the API is unreachable

**Severity:** Medium · **Evidence:** [CODE] · **File:** `frontend/src/pages/Doubts.jsx:49-57`.

The question is saved locally only when `navigator.onLine` is `false`. On an unstable rural connection, `navigator.onLine` may remain `true` while the backend times out. The catch branch only displays an error; it does not offer to save the question for later sync. **Fix:** Offer local queueing on confirmed network failures, distinguish server validation failures, and ensure user consent and deduplication.

### Low

#### L-01 — Branding still appears in deployment defaults

**Severity:** Low · **Evidence:** [CODE] · **File:** `docker-compose.yml:1,52,67`.

The UI is named **Insight AI**, but Compose still uses `name: vidya-learning`, database name `ai_doubt_solver`, and an SMTP sender default beginning `AI Doubt Solver`. **Fix:** Update non-disruptive identifiers and mail branding; do not casually rename an existing production database without a migration.

---

## Follow-up on the previous nine reported issues

| Previous issue | Current status | Notes |
| --- | --- | --- |
| Missing npm lockfiles | **Open** | Neither Node subproject includes a lockfile. |
| Document indexing limited to 250 pages/450 chunks | **Partially addressed** | No silent 450-chunk cap; Docker now hard-fails PDFs above 100 pages. |
| Incomplete DOCX/PPTX upload validation | **Partially addressed** | Added ZIP structure checks and optional scanner, but scanner is not configured in the shipped Docker image. |
| Quiz correctness unchecked | **Improved, not provable** | Second LLM pass added; it cannot guarantee factual correctness. |
| Duplicate quiz submissions | **Addressed in code** | Unique `{student,quizId}` index and 11000 handling; concurrency test missing. |
| Offline document encryption/quota | **Implemented in code, usability bug remains** | AES-GCM with passphrase and caps; cold offline reload is broken and question queue remains plaintext. |
| Guardian consent verification | **Partially addressed** | Guardian email token + admin approval; legal identity/authority is not independently verified. |
| Browser E2E tests missing | **Partially addressed** | Public-page Playwright tests added but not run; no full journeys. |
| Python cache artifacts in ZIP | **Addressed** | No `__pycache__`, `*.pyc`, `.pytest_cache`, `dist/` or bundled `node_modules` observed in the 114-file ZIP. |

## What I verified directly

| Check | Result |
| --- | --- |
| ZIP archive CRC/integrity | **PASS** |
| Backend JavaScript syntax (all source/test/script files) | **PASS — 26 files** |
| Python AST parse | **PASS — 9 files** |
| Backend utility tests | **PASS — 3/3** |
| Python unit tests | **PASS — 13/13** |
| Controlled mock of document-RAG malformed response | **CONFIRMED fail-open behavior** |
| Frontend Vite production build | **NOT RUN** — dependencies unavailable |
| Real MongoDB, Redis, Docker, OpenAI, Anthropic end-to-end | **NOT RUN** |
| npm registry/version validation | **BLOCKED** — `EAI_AGAIN` DNS resolution failure |
| Live child-data penetration review/legal compliance | **NOT PERFORMED** |

Passing helper tests and syntax checks is **not** evidence that the full app works in production.

## Recommended engineering order

1. **Fix C-01 first:** remove self-asserted school privileges and add verified school enrollment before deploying with real data.
2. **Fix offline privacy and reliability:** H-02/H-03/H-04 and M-03/M-07. These affect the core use case and shared-device safety.
3. **Make the document assistant evidence-safe:** H-01, then improve long-document extraction and summaries (H-07/M-04).
4. **Complete account erasure and deployment scanning:** H-05/H-06 before processing minors' records or untrusted uploads.
5. **Repair teacher onboarding copied code and worker reliability:** M-02/M-05.
6. **Establish reproducible builds and actual E2E tests:** M-01/M-06. Verify with MongoDB, Redis, Docker, microphone/OCR samples and live provider credentials.

### Suggested regression/acceptance scenarios

- A newly registered student selects school A and is **denied** all school-A-only documents and leaderboards until enrollment and consent are approved; after approval, still cannot access school B.
- After saving a PDF offline and reloading with no network, the learner can unlock it and read it.
- A batch of 25 offline questions all sync exactly once, or show distinct recoverable errors.
- Offline logout cannot silently restore an account on reconnect; the UI accurately communicates revocation status.
- Account deletion leaves no recoverable direct references in collections that should be erased.
- PDF with 101 pages is either completely indexed or explicitly rejected at upload with a clear documented limit.
- The document QA provider returning malformed JSON or no valid sources **cannot** produce an apparently grounded answer.
- Real ClamAV scan fails closed when the scanner is unavailable and rejects the official harmless antivirus test signature.
- Teacher invitation acceptance with a configured SMTP transport creates a teacher, sends only teacher-related emails, and creates no guardian-consent token.
- A crash after answer persistence but before rewards/notifications is recoverable without duplicate points or missing conversation history.

**Final assessment:** Promising development build; **not suitable for a real-student pilot** until the critical school-membership flaw is addressed and the other high-risk issues are validated in staging.
