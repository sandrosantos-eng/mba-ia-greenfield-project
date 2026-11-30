---
scope_type: phase
related_phases: [3]
status: decided
date: 2026-11-13
scope_description: "Frontend side of Phase 03 — upload screen (resumable, up to 10GB) and a minimal post-upload status/playback screen (processing state, stream player, download) that exercise the backend endpoints already shipped in `phase-03-videos` (tus upload, status, stream, download). The full video-viewing page (sugestões, descrição expansível, contagem de views) is Phase 05 scope and is NOT built here — this phase only needs enough UI to prove the upload→processing→playback round trip end-to-end."
---

# Technical Decisions — Phase 03 Frontend (Upload & Minimal Playback)

_Subprojects in scope:_

- `next-frontend/` — primary subproject. Owns the upload screen (`app/(app)/upload/page.tsx`), the minimal video status/playback screen (`app/videos/[id]/page.tsx`), the BFF proxy for the tus upload protocol (`app/api/videos/upload/[[...path]]/route.ts`), the BFF proxy for status/stream/download (`app/api/videos/[id]/**`), and the video contract aliases in `lib/api/contracts.ts`.
- `nestjs-project/` — **no open decision in this document.** Backend is settled in `phase-03-videos/TD-01..TD-08` (tus + `@tus/s3-store`, pg-boss, MinIO, FFmpeg worker). Two additive, non-breaking changes land alongside this frontend work: Swagger decorators on `VideosController` (so `GET /videos/:id` has a typed OpenAPI response for codegen) and `@ApiExcludeController()` on `UploadController` (tus's raw-verb protocol does not map to OpenAPI schemas). No existing backend route, contract, or test changes.

> Cross-doc anchors (already decided — do NOT reopen):
> - **Strict BFF — single server-only `API_URL`:** `next-frontend-config-base/TD-03`. TD-01 below is this phase's specific application of that rule to a protocol (tus) that is unusual to proxy.
> - **OpenAPI contract chain:** `next-frontend-openapi-typing/TD-01..TD-05`. `GET /videos/:id`'s response shape comes from `paths` in `lib/api/types.gen.ts` once regenerated from the updated `openapi.json`.
> - **Session cookie / `getSession()`:** `phase-02-auth-frontend/TD-01`, `TD-02`. The upload screen is the first authenticated-only screen outside of `(auth)/*` — it reuses the existing session helper to gate access and to attach `Authorization: Bearer <accessToken>` when proxying to the upload endpoint.
> - **10GB upload requirement + resumability:** `phase-03-videos/TD-01` (tus chosen backend-side specifically for this). The frontend TDs below choose the client library and the proxy shape that preserve that resumability end-to-end instead of silently dropping it at the BFF boundary.

---

## TD-01: Upload Proxy Architecture (tus through the BFF)

**Scope:** Frontend

**Capability:** "Upload de vídeos com suporte a arquivos de até 10GB sem impacto na performance"

**Context:** The strict-BFF rule (`next-frontend-config-base/TD-03`) says the browser never calls NestJS directly — but tus is a raw-HTTP-verb protocol (`POST`/`PATCH`/`HEAD`/`OPTIONS` with `Upload-*` headers), not a JSON REST endpoint, so "just proxy it like every other route" needs a concrete shape. The backend's tus server already chunks the upload into bounded pieces (`@tus/s3-store`'s `partSize: 8MB`, `nestjs-project/src/videos/upload.controller.ts`) — each individual HTTP request a tus client makes carries at most ~8MB, not the full 10GB file, which is the key fact that makes proxying tractable.

**Options:**

### Option A: Streaming Route Handler proxy (`app/api/videos/upload/[[...path]]/route.ts`)
- One catch-all Route Handler exporting `POST`, `PATCH`, `HEAD`, `OPTIONS`, `DELETE` that forwards method, headers (allowlisted: `Upload-*`, `Tus-Resumable`, `Content-Type`, `Authorization` injected server-side from the session), and body to `${env.API_URL}/videos/upload/...`, then mirrors the upstream status/headers/body back to the browser.
- **Pros:** Zero exception to the strict-BFF rule — `API_URL` never leaves the server; reuses the existing `upstream`-adjacent pattern (raw `fetch`, not `openapi-fetch`, since tus isn't a typed JSON endpoint). Because each tus request is already chunk-bounded (~8MB), the proxy never buffers a multi-GB body in Node memory.
- **Cons:** One more hand-rolled `fetch` relay to maintain outside the `openapi-fetch` client; must remember to inject `Authorization` server-side (the browser's tus client never holds the token).

### Option B: Expose a public (`NEXT_PUBLIC_*`) API URL, browser talks to NestJS directly for uploads only
- **Pros:** No proxy code; `tus-js-client` points straight at the real tus endpoint.
- **Cons:** Directly contradicts `next-frontend-config-base/TD-03`'s explicit "there must not be a client-exposed backend URL" — would also require a second, browser-safe auth mechanism (the session's access token is server-only by design), reopening a settled decision for one endpoint's convenience.

### Option C: Presigned multipart upload direct to MinIO from the browser (abandon tus client-side)
- **Pros:** Removes the proxy entirely; bytes never touch the Next.js server.
- **Cons:** Backend already committed to tus + `@tus/s3-store` (`phase-03-videos/TD-01`) specifically for its resumability semantics; building a second, presigned-multipart upload path on the frontend means re-deriving resume/retry logic that `tus-js-client` already provides for free, and the two upload mechanisms (backend's tus server, frontend's presigned multipart) would not even talk to each other — the backend endpoint this phase must exercise is the one that already exists.

**Recommendation:** **Option A.** Each tus request is bounded (~8MB) by the backend's own `partSize`, so a thin streaming relay is cheap and keeps the single-`API_URL` invariant intact; this is the only option that doesn't reopen `next-frontend-config-base/TD-03` or duplicate backend upload infrastructure that already exists and works (confirmed end-to-end in `phase-03-videos`'s e2e suite).
**Decision:** Option A
**Libraries:** —

---

## TD-02: Resumable Upload Client Library

**Scope:** Frontend

**Capability:** "Upload de vídeos com suporte a arquivos de até 10GB sem impacto na performance"

**Context:** The browser needs a tus *client* to drive the chunked upload against the TD-01 proxy: compute the file fingerprint, send `POST`/`PATCH` chunks with the right `Upload-Offset`/`Upload-Length` headers, and resume from the last acknowledged offset after a reload or dropped connection.

**Options:**

### Option A: `tus-js-client` (official tus-protocol JS client)
- **Pros:** Maintained by the same tus project as the backend's `@tus/server`, so header/semantics compatibility is guaranteed; built-in resume via its default `urlStorage` (persists upload URL + fingerprint so a page reload can resume); configurable `chunkSize` matches the backend's 8MB `partSize`.
- **Cons:** One more dependency; callback-based API (not Promise-native) needs a small wrapper for the React-friendly surface used in SI-03.9's upload hook.

### Option B: Hand-rolled chunked `fetch` loop reimplementing tus semantics
- **Pros:** Zero new dependency.
- **Cons:** Reimplements a protocol (offset negotiation, `Tus-Resumable` header, conflict handling) that `@tus/server` already implements correctly on the backend — any subtle mismatch breaks resumability silently; strictly worse than Option A on every axis that matters for this capability.

**Recommendation:** **Option A** — the backend picked `@tus/server` specifically for its protocol guarantees (`phase-03-videos/TD-01`); using the sibling official client is the only choice that doesn't risk protocol drift.
**Decision:** Option A
**Libraries:** tus-js-client

---

## TD-03: Video Processing Status Strategy

**Scope:** Frontend

**Capability:** "Processamento automático do vídeo após upload (extração de duração e metadados)"

**Context:** After the upload finishes, the backend enqueues `process-video` asynchronously (`phase-03-videos/TD-02`, `TD-08`) — the video's status transitions `draft → processing → ready|failed` on its own timeline (seconds for the tiny files used in dev/demo, longer for real 10GB files). The post-upload screen needs to reflect this without the user refreshing the page.

**Options:**

### Option A: Client-side interval polling of `GET /api/videos/[id]` (BFF-proxied `GET /videos/:id`)
- **Pros:** Reuses the already-typed, already-public `GET /videos/:id` endpoint as-is (per `phase-03-videos/TD-06`) with zero new backend surface; a 2s `setInterval` stopped on a terminal status (`ready`/`failed`) is a ~20-line Client Component hook.
- **Cons:** Polling overhead (bounded: one small JSON request every 2s, only while status is non-terminal, only for the one user watching their own upload complete — not a listing page).

### Option B: WebSocket/SSE push from the worker
- **Pros:** No polling overhead; instant status update.
- **Cons:** No push channel exists anywhere in the stack yet (no WS gateway, no SSE route) — introducing one is new backend infrastructure out of `phase-03-videos`'s already-closed scope, for a UX gain (seconds of latency saved) that doesn't justify reopening a shipped, tested phase.

**Recommendation:** **Option A** — the existing `GET /videos/:id` is already built and tested; polling is the cheapest correct solution for a single-user "watch my own upload finish" screen, and nothing in `project-plan.md`'s Phase 03 deliverables asks for push-based status.
**Decision:** Option A
**Libraries:** —

---

## TD-04: Streaming & Download Delivery

**Scope:** Frontend

**Capability:** "Reprodução via streaming (sem necessidade de download completo)", "Download do vídeo pelo usuário"

**Context:** The backend's `GET /videos/:id/stream` and `GET /videos/:id/download` both respond `302` to a time-limited presigned MinIO URL (`phase-03-videos/TD-06`). The frontend needs to decide whether the BFF should hide that redirect target (proxy the actual bytes through Next.js) or pass it through to the browser.

**Options:**

### Option A: BFF Route Handler follows the upstream `302` and re-issues its own redirect to the presigned URL (`NextResponse.redirect(location)`)
- **Pros:** Keeps the strict-BFF entry point (`/api/videos/[id]/stream`) as the only thing the browser's `<video src>`/download `<a href>` ever references directly; the browser's *next* hop goes straight to MinIO's signed URL (as designed — presigned URLs are meant to be handed to the final consumer, not re-proxied through another server, which would defeat the whole point of offloading bytes to object storage) without the Next.js server ever touching the video bytes.
- **Cons:** None material — this is exactly what a presigned URL is for.

### Option B: BFF proxies the actual video bytes through Next.js (fully hides the storage layer)
- **Pros:** The real storage origin is never visible to the browser, even for the single hop.
- **Cons:** Routes multi-GB video bytes through the Next.js server for every playback/download, which is the exact anti-pattern presigned URLs exist to avoid (`phase-03-videos/TD-02`'s "Pontos de Atenção" on storage/streaming cost) — turns a stateless redirect into a heavyweight, memory/bandwidth-bound proxy for no security benefit (the URL is already time-limited and unguessable).

**Recommendation:** **Option A** — a presigned URL is intentionally safe to hand to the browser once generated; re-proxying the bytes buys nothing and reintroduces the exact scaling problem Object Storage was adopted to avoid.
**Decision:** Option A
**Libraries:** —

---

## TD-05: Minimal Playback Screen Scope (Phase 03 vs Phase 05 boundary)

**Scope:** Frontend

**Capability:** "Reprodução via streaming (sem necessidade de download completo)"

**Context:** `project-plan.md`'s Phase 03 deliverables explicitly include "streaming funcionando" and "download do vídeo pelo usuário", but the full video-viewing experience (player controls, sugestões sidebar, description, view count) is scoped to Phase 05 ("Página de Visualização do Vídeo"). This TD draws the boundary so Phase 03's screen doesn't duplicate work Phase 05 will do properly.

**Options:**

### Option A: Build `app/videos/[id]/page.tsx` as a deliberately minimal RSC — status badge, native `<video controls src>` once `ready`, a download `<a>`, nothing else (no sidebar, no categories, no comments affordance)
- **Pros:** Proves the full upload→processing→stream→download round trip (this phase's actual deliverable) without building UI Phase 04/05 will own and restyle; native `<video>` needs no new dependency.
- **Cons:** Visually bare — acceptable since it is explicitly a placeholder page, not a deliverable screen per the design system.

### Option B: Build the full Phase 05 video page now (sugestões, descrição, views) to avoid "wasted" work later
- **Pros:** Looks "more complete" today.
- **Cons:** Phase 05 depends on Phase 04 (categories, published video metadata, view counts) which doesn't exist yet — building the full page now means building it twice (once with fake/missing data, once for real in Phase 05) or blocking Phase 03 on Phase 04/05 scope, which contradicts `project-plan.md`'s own phase dependency graph (Phase 05 depends on Phase 03 AND Phase 04, not the other way around).

**Recommendation:** **Option A** — matches the phase dependency graph in `project-plan.md` exactly: Phase 03 only needs to prove its own capabilities are reachable from the UI, not anticipate Phase 05's page design.
**Decision:** Option A
**Libraries:** —
