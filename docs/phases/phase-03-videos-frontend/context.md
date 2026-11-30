---
kind: phase
name: phase-03-videos-frontend
sources_mtime:
  docs/project-plan.md: "2026-11-13T19:00:00-03:00"
  docs/decisions/technical-decisions-phase-03-videos-frontend.md: "2026-11-13T19:00:00-03:00"
  docs/decisions/technical-decisions-phase-03-videos.md: "2026-11-09T00:00:00-03:00"
  docs/decisions/technical-decisions-next-frontend-config-base.md: "2026-05-13T15:23:15-03:00"
  docs/decisions/technical-decisions-next-frontend-openapi-typing.md: "2026-05-13T19:51:13-03:00"
  docs/decisions/technical-decisions-next-frontend-msw-foundation.md: "2026-05-14T09:31:19-03:00"
  docs/phases/phase-02-auth-frontend/context.md: "2026-05-14T11:17:59-03:00"
---

# phase-03-videos-frontend — Context

## Scope

**Phase name:** Upload e Processamento de Vídeos (frontend slice)

**Capabilities** (literal, `docs/project-plan.md`, frontend-relevant subset):

- Upload de vídeos com suporte a arquivos de até 10GB sem impacto na performance
- Pré-cadastro automático do vídeo como rascunho ao iniciar o upload
- Processamento automático do vídeo após upload (extração de duração e metadados)
- Reprodução via streaming (sem necessidade de download completo)
- Download do vídeo pelo usuário

**Out of scope:** categorias, edição de metadados/thumbnail, visibilidade público/unlisted, painel do canal, página pública do canal (Fase 04); player completo com sugestões/descrição/views (Fase 05); likes/comentários/inscrições (Fase 06); home/busca (Fase 07).

**Deliverables:** tela de upload (resumível, até 10GB) funcional contra o backend já existente; tela mínima de status/playback (processing → stream + download) provando o round trip completo.

**Affected subprojects:**

- `next-frontend` — upload screen, BFF proxies (tus + status/stream/download), minimal playback screen.
- `nestjs-project` — apenas decorators Swagger aditivos em `VideosController`/`UploadController` (sem mudança de contrato/comportamento).

**Deferred subprojects:** _None._

**Sequencing notes:** Depende de: Fase 01, Fase 02 (auth — a tela de upload exige sessão autenticada), Fase 03 backend (`phase-03-videos`, já concluída).

**Neighbors (for boundary detection only):**

- **Phase 02 (auth-frontend):** Cadastro, login, sessão via cookie iron-session — reutilizado para gate de autenticação da tela de upload.
- **Phase 04 (gerenciamento de vídeos e canal):** edição de metadados, categorias, painel do canal — NÃO construído aqui.
- **Phase 05 (página de visualização do vídeo):** player completo + sugestões — a tela mínima desta fase é deliberadamente um placeholder que a Fase 05 substituirá.

## Decisions Index

| Ref | Source | Scope | Topic | Status | Decision | Libraries |
|-----|--------|-------|-------|--------|----------|-----------|
| phase-03-videos-frontend/TD-01 | phase | Frontend | Upload Proxy Architecture (tus through the BFF) | decided | A (Streaming Route Handler proxy) | — |
| phase-03-videos-frontend/TD-02 | phase | Frontend | Resumable Upload Client Library | decided | A (tus-js-client) | tus-js-client |
| phase-03-videos-frontend/TD-03 | phase | Frontend | Video Processing Status Strategy | decided | A (client-side polling) | — |
| phase-03-videos-frontend/TD-04 | phase | Frontend | Streaming & Download Delivery | decided | A (BFF re-redirects to presigned URL) | — |
| phase-03-videos-frontend/TD-05 | phase | Frontend | Minimal Playback Screen Scope | decided | A (deliberately minimal RSC) | — |

_Source files:_

- phase-03-videos-frontend — `docs/decisions/technical-decisions-phase-03-videos-frontend.md` (scope_type: phase, related_phases: [3])

## Capability Coverage

| Capability (from project-plan.md) | Covered by |
|-----------------------------------|------------|
| Upload de vídeos com suporte a arquivos de até 10GB sem impacto na performance | phase-03-videos-frontend/TD-01, TD-02 |
| Pré-cadastro automático do vídeo como rascunho ao iniciar o upload | phase-03-videos-frontend/TD-01 _(side-effect do endpoint já existente; sem affordance dedicada na UI)_ |
| Processamento automático do vídeo após upload (extração de duração e metadados) | phase-03-videos-frontend/TD-03 |
| Reprodução via streaming (sem necessidade de download completo) | phase-03-videos-frontend/TD-04, TD-05 |
| Download do vídeo pelo usuário | phase-03-videos-frontend/TD-04, TD-05 |

## Decisions Detail

### phase-03-videos-frontend/TD-01

**Recommendation:** Each tus request is bounded (~8MB) by the backend's own `partSize`, so a thin streaming relay is cheap and keeps the single-`API_URL` invariant intact; this is the only option that doesn't reopen `next-frontend-config-base/TD-03` or duplicate backend upload infrastructure that already exists and works.
**Libraries:** —

### phase-03-videos-frontend/TD-02

**Recommendation:** The backend picked `@tus/server` specifically for its protocol guarantees (`phase-03-videos/TD-01`); using the sibling official client is the only choice that doesn't risk protocol drift.
**Libraries:** tus-js-client

### phase-03-videos-frontend/TD-03

**Recommendation:** The existing `GET /videos/:id` is already built and tested; polling is the cheapest correct solution for a single-user "watch my own upload finish" screen, and nothing in `project-plan.md`'s Phase 03 deliverables asks for push-based status.
**Libraries:** —

### phase-03-videos-frontend/TD-04

**Recommendation:** A presigned URL is intentionally safe to hand to the browser once generated; re-proxying the bytes buys nothing and reintroduces the exact scaling problem Object Storage was adopted to avoid.
**Libraries:** —

### phase-03-videos-frontend/TD-05

**Recommendation:** Matches the phase dependency graph in `project-plan.md` exactly: Phase 03 only needs to prove its own capabilities are reachable from the UI, not anticipate Phase 05's page design.
**Libraries:** —

## Inherited Decisions Detail

### next-frontend-config-base/TD-03

**Recommendation:** Strict BFF — Route Handlers / RSC / Server Actions are the only layer that reads `env.API_URL`; the browser only talks to same-origin `/api/...`. No client-exposed backend URL exists or should exist.
**Libraries:** —

### phase-02-auth-frontend/TD-02

**Recommendation:** iron-session encrypted cookie carries `accessToken`/`refreshToken`/minimal user metadata server-side only; reused here to gate the upload screen and inject `Authorization` server-side when proxying to the tus endpoint.
**Libraries:** iron-session

### phase-02-auth-frontend/TD-03

**Recommendation:** Transparent BFF refresh on 401 with single-flight — the upload/status/stream/download proxies reuse the same refresh helper rather than reimplementing 401 handling per-route.
**Libraries:** —

### next-frontend-openapi-typing/TD-01

**Recommendation:** Generated types from `openapi.json` are the single source of truth for wire shapes; `GET /videos/:id`'s response is added to `lib/api/contracts.ts` as a pass-through alias once the backend's Swagger decorators (added alongside this phase) are exported and synced.
**Libraries:** openapi-typescript, openapi-fetch

## Inherited Conventions

- Strict BFF: browser never calls NestJS directly; only Route Handlers/RSC read `env.API_URL`. _(from phase-02-auth-frontend)_
- Session via iron-session encrypted cookie; access/refresh tokens never cross to the browser. _(from phase-02-auth-frontend)_
- Every wire shape is derived from `openapi.json` → `lib/api/types.gen.ts` → named aliases in `lib/api/contracts.ts` — no hand-duplicated DTOs. _(from phase-02-auth-frontend)_
- Server Components by default; `"use client"` only for state/effects/refs/browser APIs. _(from phase-02-auth-frontend)_
- Route Handler is the mutation surface (`app/api/**`); Client Components never fetch the upstream API directly. _(from phase-02-auth-frontend)_

## Inherited Deferred Capabilities

_No inherited deferred capabilities._

## UI Inventory

_Frontend-runtime only — no Figma screen inventory available for this phase (no Figma MCP access in this session, and no Figma frames exist yet for the upload/playback screens). The two screens below are composed directly from existing `components/ui/*` primitives (Button, Card, Input, Label) plus two new business components, without a Figma-sourced component inventory. Run `/screen-inventory` against real Figma frames if/when they are authored, to replace this placeholder with a proper digest._

## Non-UI / Deferred Capabilities

_None._

## Testing Requirements

### next-frontend

| Artifact type | Required layers |
|---------------|-----------------|
| BFF Route Handler (proxy) | Integration (`*.integration.test.ts`, MSW intercepts upstream `fetch`) |
| Client Component (upload form, status poller) | Unit (`*.test.tsx`) — render, props, event handlers, mocked collaborators |
| RSC page (`app/videos/[id]/page.tsx`) | Integration where it calls the BFF; otherwise unit |
| Full upload→status→stream flow | E2E (`*.e2e-spec.ts`, Playwright, server-side MSW faking upstream) |

### nestjs-project

_Backend already fully tested in `phase-03-videos`; this phase's backend-side changes (Swagger decorators only) are covered by the existing `openapi-export.integration-spec.ts` (asserts `/videos/:id` appears with a schema) — no new backend test file required._
