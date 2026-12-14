# API reference (source-level contract)

The Express API base path is `/api/v1`. Successful JSON responses have shape `{"success":true,"data":...}`. Errors use `{"success":false,"code":"...","message":"...","requestId":"..."}`. Authenticated routes require `Authorization: Bearer <15-minute access token>`; refresh sessions are stored in an HttpOnly `ads_refresh` cookie scoped to `/api/v1/auth`.

> This is a manually prepared reference to the **implemented source**, not a server-generated OpenAPI specification and not a claim of completed live integration testing.

## Authentication (`/auth`)

| Method and path | Access | Purpose |
| --- | --- | --- |
| POST `/register` | Public | Student-only registration; guardian acknowledgment required; consent approval pending. |
| POST `/login` | Public | Sign in; access token + refresh cookie. |
| POST `/refresh` | Cookie | Rotate refresh cookie, issue new access token. |
| POST `/logout` | Cookie | Revoke current refresh token. |
| POST `/logout-all` | JWT | Revoke all active refresh sessions. |
| POST `/forgot-password` | Public | Issue reset email if account exists and SMTP configured. |
| POST `/reset-password` | Reset token | Change password and revoke refresh tokens. |
| POST `/verify-email` | Verification token | Mark email verified. |
| POST `/teacher/accept` | Invitation token | Create verified teacher account using admin-issued invitation. |
| GET `/me` | JWT | Return current safe user profile. |

Example student registration request:

```json
{"name":"Example Learner","email":"learner@example.test","password":"use-a-long-private-password","grade":9,"schoolId":null,"preferredLanguage":"ta","guardianAcknowledged":true}
```

The client must display the `pending` consent state. Registration does **not** authorize AI or forum posting without admin-verified approval.

## Users (`/users`)

| Method and path | Access | Purpose |
| --- | --- | --- |
| GET `/me` | JWT | View profile. |
| PATCH `/me` | JWT | Edit allowlisted name, bio, language, district fields. |
| PATCH `/me/password` | JWT | Change password; revoke refresh sessions. |
| GET `/me/export` | JWT | JSON export of certain account and learning records. |
| DELETE `/me` | JWT non-admin | Delete account and associated records; anonymize retained forum replies. |

## Admin (`/admin`)

| Method and path | Access | Purpose |
| --- | --- | --- |
| GET `/schools` | Public | List approved schools for registration. |
| POST `/schools` | Admin | Create school with unique code. |
| GET `/users` | Admin | Filtered, paginated accounts. |
| POST `/teacher-invites` | Admin | Generate 7-day verified teacher invitation. |
| PATCH `/users/:id/active` | Admin | Activate/deactivate account. |
| PATCH `/users/:id/consent` | Admin | Record pending/approved student consent status. |
| POST `/assign` | Admin | Assign school-matched student to verified teacher. |
| GET `/reports` | Admin | List open forum reports. |
| PATCH `/reports/:id` | Admin | Mark report reviewed/dismissed. |

## Dashboards (`/dashboard`)

| Method and path | Access | Purpose |
| --- | --- | --- |
| GET `/student` | Student | Doubt count, bookmarks, quiz average, points, recent activity and subjects. |
| GET `/teacher` | Teacher/admin | Scoped learner activity, weak topics, quiz averages. |
| GET `/teacher/students` | Teacher/admin | Assigned student roster (admin sees all). |
| GET `/teacher/students/:id` | Teacher/admin | Authorization-checked individual student activity. |
| GET `/admin` | Admin | Platform statistics. |

## AI doubts and follow-up chat (`/doubts`)

| Method and path | Access | Purpose |
| --- | --- | --- |
| POST `/` | Approved student | Queue a question; returns 202 with doubt ID and status. |
| POST `/sync` | Approved student | Sync up to 10 offline text questions, whitelist fields and idempotency IDs. |
| GET `/` | JWT | Paginated own doubt history; subject/status/bookmarked filters. |
| GET `/threads` | JWT | List own conversation threads. |
| GET `/threads/:id` | JWT | Read thread and its messages. |
| GET `/:id` | Owner or authorized teacher/admin | Read question, status, answer and sources. |
| PATCH `/:id/bookmark` | Owner | Toggle bookmark. |
| PATCH `/:id/rate` | Owner | 1–5 helpfulness rating. |
| DELETE `/:id` | Owner | Delete question. |
| GET `/:id/audio` | Owner | Generate and stream MP3 audio for answered question. |

Example question submission:

```json
{"question":"Explain how evaporation differs from boiling","subject":"Science","grade":8,"language":"en","inputType":"text","idempotencyKey":"client-generated-uuid"}
```

`POST /doubts` is **asynchronous**. Poll `GET /doubts/:id` until status is `answered` or `failed`. Optional `documentId` restricts answering to an authorized indexed document. Optional `threadId` continues an existing student-owned thread.

## Uploads (`/upload`)

| Method and path | Access | Purpose |
| --- | --- | --- |
| POST `/image` | Approved student | Multipart image upload + real OCR (JPG/PNG/WebP). |
| POST `/audio` | Approved student | Multipart audio upload + real Whisper transcription. |

Each request expects multipart field `file` plus optional `language` (e.g. `ta`). The student reviews or corrects returned text before asking AI.

## Study library and RAG (`/documents`)

| Method and path | Access | Purpose |
| --- | --- | --- |
| GET `/` | JWT | Browse/search documents visible to user, paginated. |
| POST `/upload` | Verified teacher/admin | Multipart PDF/DOCX/PPTX/TXT upload and asynchronous indexing. |
| GET `/:id` | Authorized reader | Document metadata, extraction status, page count. |
| GET `/:id/file` | Authorized reader | Authenticated original-file download; PDF `?preview=1` renders inline. |
| PATCH `/:id` | Uploader teacher/admin | Update metadata, subject to visibility rules. |
| DELETE `/:id` | Uploader teacher/admin | Archive document (no longer in lists). |
| POST `/:id/study` | Approved student | Generate source-grounded `summary`, `definitions`, `questions`, `flashcards`. |
| GET `/:id/citations` | Authorized reader | Page/section-aware excerpt snippets. |

Index states: `queued`, `processing`, `ready`, `failed`. Documents are indexed by worker. Lexical search is always available after successful extraction; vector similarity search is optional.

## Quizzes (`/quizzes`)

| Method and path | Access | Purpose |
| --- | --- | --- |
| POST `/generate` | Approved student | AI generate/persist quiz; correct indexes omitted from response. |
| GET `/history` | JWT | Quiz attempts for current user. |
| GET `/leaderboard` | JWT | Real school-scoped ranked points. |
| GET `/:id` | Quiz creator | Resume saved quiz without correct answers. |
| POST `/:id/submit` | Quiz creator | Server scores selections, saves result, awards idempotent points. |

## Community (`/forum`)

| Method and path | Access | Purpose |
| --- | --- | --- |
| GET `/` | JWT | Filtered paginated posts. |
| POST `/` | Approved student or authorized teacher/admin | Create discussion post. |
| GET `/:id` | JWT | Post, replies, current user's like state. |
| POST `/:id/replies` | Approved student or authorized teacher/admin | Post reply; notifications. |
| PATCH `/:id/like` | JWT | Toggle like. |
| PATCH `/:id/accept/:replyId` | Post author, authorized teacher/admin | Mark accepted answer. |
| PATCH `/:id/pin` | Authorized teacher/admin | Toggle pinned state. |
| POST `/:id/report` | JWT | Report discussion. |
| DELETE `/:id` | Author/admin | Delete post and replies. |

## Notifications (`/notifications`)

| Method and path | Access | Purpose |
| --- | --- | --- |
| GET `/` | JWT | Paginated personal notification feed + unread count. |
| PATCH `/read-all` | JWT | Mark own notifications read. |
| PATCH `/:id/read` | JWT | Mark one personal notification read. |

Socket.IO uses same-origin path `/socket.io`, JWT `auth.token` at handshake, and sends `notification` events only to the authenticated account's room.

## Internal Python service

The Python AI service listens on port 8000 **inside the Docker network**. All methods other than health/readiness require server-side header `X-Service-Key`, a 32+ character shared secret. It must not be published to browsers.

| Method and path | Purpose |
| --- | --- |
| GET `/health`, GET `/ready` | Internal liveness and configuration readiness. |
| POST `/api/answer` | Grade-aware multilingual Claude explanation using optional supplied excerpts and chat history. |
| POST `/api/quiz` | Structured AI MCQ generation. |
| POST `/api/study` | Source-grounded study aids. |
| POST `/api/ocr` | Image OCR with Tesseract. |
| POST `/api/stt` | Whisper speech transcription. |
| POST `/api/tts` | gTTS MP3 response. |
| POST `/api/documents/extract` | PDF/DOCX/PPTX/TXT extraction; scanned PDF OCR. |
| POST `/api/embeddings` | Optional OpenAI embeddings for Qdrant vector search. |

## Errors, limits and caveats

- General pagination defaults to 12 items per page and a maximum of 50 items.
- Document uploads: 15 MB maximum. Question image/audio uploads: 10 MB maximum.
- API JSON body limit: 256 KB; uploads use multipart.
- Per-user AI daily budget defaults to 20; adjust using `AI_DAILY_LIMIT`.
- OCR, voice and LLM require real providers. No hardcoded successful outputs are present.
- Source/page citations are based on extracted text and validated source IDs; they are not a guarantee of universal answer correctness.
