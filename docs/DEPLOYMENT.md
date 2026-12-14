# Deployment, operations and troubleshooting

## Run modes

- **Local Docker (default):** `docker compose up --build -d` exposes only `127.0.0.1:8080` on the host. MongoDB, Redis, API and Flask remain internal. For local demonstration, TLS is not available.
- **Local developer terminals:** See README. Must launch MongoDB, Redis, Python Flask, Express API, job worker and Vite dev server separately.
- **Optional semantic RAG:** `docker compose --profile semantic up --build -d`, plus `QDRANT_URL=http://qdrant:6333`, `EMBEDDINGS_ENABLED=true` and an embedding provider API key.

## Prerequisites before public hosting

1. Route the frontend through an HTTPS reverse proxy or TLS-managed ingress. Configure `ALLOWED_ORIGINS`, `FRONTEND_URL`, `COOKIE_SECURE=true`; do not expose private services.
2. Configure a production secrets manager, log retention policies and backup/restore strategy for MongoDB and uploads.
3. Set real SMTP details for password recovery, guardian-email confirmation and teacher invitation messages. School enrollment requires a separate real-world verification by administrators.
4. Configure safe administrative bootstrap; do not keep the initial administrator password in environment files afterward.
5. Run current dependency/security audits, backend and Python unit tests, frontend production build and live browser E2E tests.
6. Verify the LLM model ID with your provider, provision quotas/budget alerts and test provider failure scenarios. Test long PDFs (101+ pages) and real DOCX/PPTX/TXT sources.
7. Confirm child-data legal obligations before accepting data from real students. Run clean-file, harmless EICAR-signature and scanner-unavailable upload tests with the private ClamAV container.

## Diagnostics

```powershell
docker compose ps
docker compose logs --tail=150 backend
docker compose logs --tail=150 worker
docker compose logs --tail=150 ai-service
docker compose logs --tail=150 clamav
docker compose exec backend node --version
docker compose run --rm bootstrap-admin
```

The API has `/health` (process liveness) and `/ready` (MongoDB connectivity). Flask exposes separate `/health` and `/ready` endpoints **internally**. The Flask readiness response only reports whether provider configuration exists; it does **not** prove that external requests will succeed.

### Common problems

| Symptom | What to check |
| --- | --- |
| Compose fails before startup | Root `.env` exists; generated secrets are set and not placeholders; Docker Desktop running. |
| AI answer remains queued | Redis and `worker` running; MongoDB reachable; inspect worker logs. |
| AI question fails | Anthropic API key/model availability; provider balance; worker and Flask logs. |
| OCR fails | Actual image content, file size, Tesseract language packs and OCR endpoint logs. |
| Voice transcription fails | Browser microphone permissions/HTTPS and `OPENAI_API_KEY`; actual audio MIME type. |
| Document remains processing | Worker logs; uploaded PDF extraction; large scans may be expensive. |
| Document answer says information is absent | Retrieved excerpts may not contain the requested topic; enable optional semantic retrieval or re-upload shorter chapter documents. |
| Email reset link absent | Configure SMTP and `FRONTEND_URL`; mail transport may be blocked by ISP. |
| Student cannot ask questions | Student's guardian email must be confirmed, admin-reviewed `consentStatus` must be `approved` and school membership separately approved where private-school resources are involved. |
| Teacher cannot see students | School record, verified enrollment and guardian consent must match, and admin must assign students to a verified teacher. |
| Data lost after `docker compose down -v` | `-v` destroys volumes; restore from backup if available. |

## Browser support

Voice recording requires an actual MediaRecorder-capable browser and microphone permissions. HTTPS or localhost is required for microphone access. Offline capabilities vary across browsers, especially on iOS. Test with actual devices and network disconnection, rather than depending on `navigator.onLine` alone.

## Health and operational limitations

This code package deliberately makes no claim of production readiness, legal certification, uptime SLA, cost benchmarking or 50-concurrent-user performance. These require controlled staging tests and observability which are not included here.
