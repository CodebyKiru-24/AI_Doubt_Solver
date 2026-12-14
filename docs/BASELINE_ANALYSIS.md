# Comparison with the uploaded project and technical audit

## Source materials

- User-uploaded `ai-doubt-solver (2).zip` (the November 2026 React/Express/Flask prototype).
- User-uploaded `AI Doubt Solver for Rural Students — Technical Audit Report.pdf` (45 pages, prepared 28 November 2026).

The ZIP contained about 12,239 entries (mostly bundled Windows `node_modules`), 69 non-generated source/config files and duplicates at the ZIP root. Inspection confirmed the live React entry was the root `ai-doubt-solver.jsx`, live API code under `backend/src`, and live Flask code under `ai-service`.

## Audit-supported problems motivating the rebuild

| Existing prototype | Evidence in audit | Response in fresh code |
| --- | --- | --- |
| Retired Claude model, incompatible Python SDK HTTP stack | Pages 1-2, 17-18, 30-31 | Anthropic model configured through environment; current-version SDK ranges; clients created at call time, after `.env` loading. |
| Browser called Python service with hardcoded shared key | Pages 2, 4, 11-12, 24 | No browser call to Python; internal service key >=32 characters; internal Docker networking. |
| Self-selected teacher roles exposed student data | Pages 2, 13-15, 23-24 | Students can only self-register as `student`; teachers join via admin-issued invitation; teacher analytics limited to assigned students. |
| Mock dashboards / leaderboard / voice | Pages 6-11 | Dashboard data comes from MongoDB; quiz leaderboard from server-side rewards; MediaRecorder uploads real audio. |
| Fabricated OCR fallbacks | Pages 7, 11, 31 | OCR errors shown honestly; extracted text shown for student correction. |
| Incomplete quiz UI and client-side scores | Pages 8, 15, 24 | AI quiz generation stored server-side; correct answers withheld until submission; server calculates score. |
| Translation not displayed; TTS truncated | Pages 7, 11-12, 19 | LLM asked to answer directly in selected language; language is recorded; TTS requested on demand for full answer. |
| Hardcoded `localhost`, incomplete compose | Pages 2, 12, 29-30 | Same-origin `/api/v1` proxy, Nginx frontend image, private Mongo/Redis/AI services. |
| No actual offline queue | Pages 7-8, 12, 32 | Service worker app-shell caching; IndexedDB pending text questions with idempotency IDs; reconnect synchronization. |
| No document-based learning | Not included in the 52-feature inventory | PDF/DOCX/PPTX/TXT library, extraction, scanned-PDF OCR, page/section-aware chunks, lexical RAG, optional semantic vector search, grounded study aids. |

## Intentional architecture decisions

The new application starts from a clean directory, rather than copying duplicate old files or Windows `node_modules`. It **retains** the previous high-level choices: React/Vite, Node/Express/MongoDB and Python Flask. The implementation splits the frontend into pages/components and the backend into routes/services/worker and adds Redis for long-running jobs. Optional Qdrant+OpenAI embeddings enable semantic retrieval; lexical search over real document chunks works without embeddings. Both modes use the retrieved content and validate citation IDs.

## Security requirements before a real school pilot

This repository is a technical implementation, **not a certified child-data compliance solution**. Student self-registration records `consentStatus=pending`. AI processing, voice/image uploads, document-grounded study generation, and forum contributions are gated until an administrator records verified approval after following a real guardian-consent procedure. This approval mechanism is administrative; it does not itself establish a legally sufficient consent mechanism. Obtain a legal/privacy review and implement a formally verified guardian flow for the deployment jurisdiction before admitting real minors.

External LLM, Whisper, SMTP, embeddings, and selected TTS languages require credentials, networking and live testing. Do not claim those integrations have been verified simply because code paths exist.
