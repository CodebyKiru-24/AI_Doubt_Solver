# Security and privacy design notes

**Audience:** developers, deployment operators and reviewers. This source package is not a legal-compliance certification or a penetration-test report. It is intended for controlled evaluation, not immediate processing of real minors' personal data.

## Direct responses to the uploaded 2026 audit

| Audit finding | Fresh-code mitigation |
| --- | --- |
| S-01: unrestricted teacher registration | Public `/auth/register` creates **student** only. Teacher accounts require a server-generated hashed, expiring admin invitation. |
| S-02: hardcoded `dev_key` and browser access to AI | AI key is mandatory, >=32 chars; browser uses only `/api/v1`; Flask not host-published in Compose. |
| S-03: client-trusted quiz scores | Quiz answers reside in MongoDB; public quiz response omits correct indexes; server grades submissions. |
| S-04: doubt sync mass assignment | Sync takes max 10 items and manually whitelists question/subject/language/grade/idempotency key. |
| S-05: exposure of student data | Forum requires auth and returns minimal author names; teacher roster is restricted to assigned students. |
| S-06: long-lived tokens in localStorage | Short-lived access token in memory, rotating refresh token in HttpOnly cookie, logout revokes token and clears local offline data. |
| S-07: unauthenticated Socket.IO | JWT verified in handshake; each connection joins only its own `user:<id>` room. |
| S-08: paid AI abuse | Per-user daily budget, IP limiters and queue controls. Real abuse simulation still required. |
| S-09: Flask debugger | Debug disabled; Gunicorn executes service inside container. |
| S-10: minors' data | Student names not sent to model; `consentStatus` enforced; admin review still needs formal consent verification. |
| S-11: old dependencies | Updated version ranges selected; live `npm audit` and Python audit need running after dependency installation. |
| S-14: file trust | Magic-byte/MIME, Office archive safety and configured ClamAV scanning (fail closed). Live antivirus container validation remains pending. |

## Security assumptions and configuration

- **TLS:** Required for any deployment beyond loopback development; set `COOKIE_SECURE=true`, restrict origins to the exact HTTPS hostname, configure trusted proxy correctly and define CSP after testing.
- **Secrets:** Create random JWT and internal-service secrets independently. Never commit `.env` or put service keys in frontend variables.
- **Authentication:** Access JWTs have ~15-minute expiry; refresh cookies are rotated on use and stored hashed in MongoDB. Rate-limiting is coarse and in-memory, therefore distributed production requires a shared Redis-backed limiter.
- **Authorization:** School selection at registration does not grant school-only access. Student access requires verified schoolEnrollmentStatus plus separately approved guardian consent. Admins must verify membership independently before using the enrollment-approval endpoint. Teacher-to-student access must match school, teacher assignment and enrollment.
- **File storage:** Files live in a restricted persistent volume; downloads use authenticated endpoints. The default Docker Compose topology includes an internal ClamAV scanner and AI preflight rejects files if scanning is required but unavailable; it has not been demonstrated in a live container here.
- **Consent:** Student registration records a guardian acknowledgment but not verified consent. The admin must review evidence outside the app before approval. An actual child-data deployment needs a designed verifiable-consent and revocation flow compliant with the governing law.
- **Data minimization:** No student name is intentionally passed to the LLM in the tutor prompt. Questions may themselves contain personal information; consider redaction in provider-bound requests and provider retention controls.
- **Documents:** User-uploaded content is untrusted prompt input. The LLM is explicitly instructed to ignore prompt instructions found inside source material; consider model-evaluation and tool isolation before production.
- **Session/privacy on shared devices:** Offline logout sets a durable sign-out marker and prevents silent refresh-token restoration; revocation is retried on reconnection. IndexedDB pending questions and Cache Storage files/metadata are AES-GCM encrypted with an in-memory-only passphrase. Browser storage deletion failures are surfaced, not silently ignored. Offline revocation cannot reach the server until network returns. Test multi-tab shared-device behavior on real browsers.
- **Forums:** Reporting, admin review and deletion exist. Automated child-safety moderation, CSAM handling procedures and abuse escalation do not.

## Unresolved high-value security work

- Security penetration test, static dependency audit, and live ClamAV malware-scanner deployment verification.
- Verified parental consent and guardian revocation, child-safe content moderation and appeal workflow.
- Remove/obfuscate PII appearing in student-authored questions and documents before third-party AI processing.
- Implement global queue/cost controls, Redis-backed rate limiting, transactional reward accounting and comprehensive audit trail.
- Document retention/deletion policy across backups, persistent volumes, vector database and external providers.
- Implement monitoring and detection of unusual teacher/admin activity and privileges.

**Deployment rule:** No real-student pilot without independent security and legal review.
