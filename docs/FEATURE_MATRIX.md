# Feature inventory and readiness matrix

This table distinguishes **source implementation** from **runtime verification**. A UI control and server route existing in source do not establish that real services have been exercised.

Legend: `Implemented` = coded front-to-back; `Partial` = meaningful limitation; `Requires external verification` = code path exists but depends on services/API keys not available during this build; `Not implemented` = absent.

| Feature | Status | Verification or qualification |
| --- | --- | --- |
| Student registration/login/logout | Implemented | Source inspected; live MongoDB flow not tested. |
| Admin-first teacher invitations | Implemented | Requires SMTP for production email; development URL fallback. |
| Rotating refresh sessions | Implemented | Requires browser/session integration test. |
| Forgot/reset password | Implemented | Requires SMTP and live browser test. |
| Email verification | Implemented | Verification endpoint exists; resend workflow not implemented. |
| User preferences/profile | Implemented | UI and secure API; live DB not tested. |
| Data export/account erasure | Partial | Direct-record deletion/anonymization now covers usage, forum likes/reports and teacher invitations; backup/provider retention and non-transactional recovery still require staging/legal review. |
| Verified guardian consent | Partial | Guardian-email token confirmation and admin review; separate, independent school enrollment approval. Email control and manual review do not formally prove legal guardianship. |
| Student dashboard | Implemented | DB aggregations; no fabricated values. |
| Teacher dashboard/assigned students | Implemented | Scoping by assignment and school in backend. |
| Admin schools/users/reports | Implemented | Some views limited to first 50/100 records. |
| Text doubt / async answer | Requires external verification | Queue, worker, Flask, Claude provider; needs live credentials and DB/Redis. |
| Follow-up conversation | Implemented | Persists messages and passes history to model; live AI test missing. |
| Image OCR | Requires external verification | Tesseract processing, detected MIME checks, no fake fallbacks. |
| Microphone + Whisper | Requires external verification | Real MediaRecorder and upload; needs microphone, OpenAI key and actual browser. |
| Regional-language AI replies | Requires external verification | Model instructed to respond in requested language. No automated translation guarantee. |
| Multilingual UI | Partial | Core navigation labels localized; many secondary strings English. |
| On-demand speech audio | Requires external verification | gTTS; actual Tamil/Hindi/Telugu/Malayalam playback not evaluated. |
| PDF/DOCX/PPTX/TXT upload | Implemented, needs staging verification | ZIP structure, archive safety, and fail-closed ClamAV scanner over private TCP inside Docker. Live scanner readiness and false positives not yet tested. |
| Scanned PDF OCR | Requires external verification | PyMuPDF extracts pages with Tesseract fallback. |
| Library browse/search/download | Implemented | Authenticated access control; actual browser preview not tested. |
| Text/section/page citation chunks | Implemented | Actual PDF pages retained; non-PDF uses meaningful section identifiers. |
| MongoDB document retrieval | Implemented | Genuine full-text index; selection quality unbenchmarked. |
| Qdrant vector retrieval | Partial | Optional embedding path coded; external services not tested. |
| Grounded doc assistant | Requires external verification | Sends retrieved excerpts, validates citation IDs; hallucinations still possible. |
| Study summaries/definitions/questions/flashcards | Requires external verification | Hierarchical map/reduce over all indexed chunks; returns an explicit error if the configured AI cost budget is insufficient. Model quality has not been evaluated. |
| AI-generated quiz and server scoring | Implemented | No answer key before submission; a second model pass rejects inconsistent answers but does not guarantee correctness; DB unique index prevents duplicate attempts. |
| Leaderboards/points/streaks | Partial | Server-side and idempotency logic implemented; concurrency tests missing. |
| Forum create/read/reply/like/accept/report | Implemented | Source routes/UI present; E2E test missing. |
| Moderation and teacher pinning | Partial | Reports reviewed, pinning; no automatic content scanning. |
| Notifications/Socket.IO | Implemented | JWT-authenticated socket; browser integration test missing. |
| Offline PWA static shell | Partial | Cache strategy coded; installability and device behavior not browser-tested. |
| Offline text doubt queue | Partial | Encrypted IndexedDB, 10-at-a-time batch draining (25-item unit test), idempotency keys, 30-second retry; no background wake-up guarantee. |
| Offline document cache | Partial | AES-GCM encrypted file AND document metadata; cold module reload tested with an in-memory CacheStorage mock. 12MB/file, 60MB total; real-browser device tests outstanding. |
| Admin curriculum CRUD | Not implemented | Subject and language enums are in source; board, chapter and unit are document metadata. |
| Teacher-authored explanations | Not implemented | Teachers can reply in forum and review assigned students, not overwrite AI answers. |
| Document version history | Not implemented | Metadata update and archive supported; replacement/version history is future work. |
| Push notification/email digests | Not implemented | Real-time in-app notifications only. |
| Automated E2E browser tests | Partial | Public-page Playwright specs exist, but were not run; full authenticated browser E2E scenarios not implemented. In addition, standalone offline/cache/authorization tests pass. |
| Live provider and deployment validation | Not yet verified | See testing limitations in README. |

## What would be required to call this production-ready?

1. Install and run dependencies from clean machines; generate and commit reproducible lockfiles.
2. Exercise all real DB/Redis/queue/Flask/frontend flows and test failure recovery.
3. Perform child-data/privacy, accessibility and security penetration reviews.
4. Verify current Anthropic model availability, TTS language coverage and Whisper audio compatibility.
5. Complete consent verification, abuse moderation, document antivirus scanning, data retention and user recovery.
6. Configure real TLS ingress, backups, secrets manager, metrics, logs and alerts.
7. Test school isolation and data deletion in a staging deployment.
