---
kind: phase
name: phase-03-videos-frontend
sources_mtime:
  docs/phases/phase-03-videos-frontend/context.md: "2026-11-13T19:00:00-03:00"
  docs/project-plan.md: "2026-11-13T19:00:00-03:00"
  docs/decisions/technical-decisions-phase-03-videos-frontend.md: "2026-11-13T19:00:00-03:00"
---

# Phase 03 — Upload e Processamento de Vídeos (Frontend Slice)

## Objective

Entregar o slice de frontend da Fase 03 — tela de upload resumível (até 10GB, protocolo tus) e uma tela mínima de status/playback (processing → stream + download) — com a camada BFF que as faz funcionar contra o backend já consolidado em `phase-03-videos` (tus upload, status, stream, download), provando o round trip completo upload → processamento → reprodução/download.

---

## Step Implementations

### SI-03f.1 — Backend: Swagger decorators em VideosController + export do contrato

**Description:** Adicionar decorators `@nestjs/swagger` ao `VideosController` (para `GET /videos/:id` ter schema tipado) e `@ApiExcludeController()` no `UploadController` (protocolo tus não mapeia para OpenAPI), exportar `openapi.json` e sincronizar para o frontend.

**Technical actions:**

1. `@ApiTags`/`@ApiOperation`/`@ApiResponse` em `VideosController` (`getVideo`, `stream`, `download`), referenciando `ApiErrorEnvelope` para os erros 404/409/422.
2. `@ApiExcludeController()` em `UploadController`.
3. `npm run openapi:export` (nestjs-api) + `scripts/sync-openapi.sh` (host) + `npm run openapi:types` (next-frontend).

**Tests:** _(empty — já coberto por `openapi-export.integration-spec.ts` existente, que falha se o documento OpenAPI deixar de ser válido)_

**Dependencies:** none

**Acceptance criteria:**

- `docker compose exec nestjs-api npx tsc --noEmit` limpo.
- `docker compose exec nestjs-api npm test -- --runInBand` continua 100% verde.
- `lib/api/types.gen.ts` (next-frontend) contém `paths["/videos/{id}"]["get"]`.

---

### SI-03f.2 — Frontend: contratos de vídeo em `lib/api/contracts.ts`

**Description:** Adicionar aliases de `Video`/`VideoStatus`/`ApiErrorEnvelope` (vídeo) ao barrel de contratos, derivados de `paths` (per `next-frontend-openapi-typing/TD-01`).

**Technical actions:**

1. `export type Video = paths["/videos/{id}"]["get"]["responses"][200]["content"]["application/json"]`.
2. `export type VideoErrorEnvelope = paths["/videos/{id}"]["get"]["responses"][404]["content"]["application/json"]`.

**Tests:** _(empty — type-only; validado por `tsc --noEmit`)_

**Dependencies:** SI-03f.1

**Acceptance criteria:**

- `docker compose exec next-frontend npx tsc --noEmit` limpo.

---

### SI-03f.3 — BFF: proxy do protocolo tus (`app/api/videos/upload/[[...path]]/route.ts`)

**Description:** Route Handler catch-all que repassa `POST`/`PATCH`/`HEAD`/`OPTIONS`/`DELETE` para `${API_URL}/videos/upload[[...path]]`, injetando `Authorization: Bearer <accessToken>` a partir da sessão (per `phase-03-videos-frontend/TD-01`).

**Technical actions:**

1. Author `app/api/videos/upload/[[...path]]/route.ts` — lê sessão via `getSession()`, monta a URL upstream, repassa headers allowlisted (`Upload-*`, `Tus-Resumable`, `Content-Type`) + `Authorization`, faz streaming do body, espelha status/headers/body da resposta.
2. 401 imediato (sem chamar upstream) quando não há sessão.

**Tests:**

| Artifact | Layer | Test file |
|----------|-------|-----------|
| `app/api/videos/upload/[[...path]]/route.ts` | Integration (MSW intercepta upstream) — POST cria upload, PATCH repassa offset, 401 sem sessão | `app/api/videos/upload/[[...path]]/__tests__/route.integration.test.ts` |

**Dependencies:** SI-03f.2

**Acceptance criteria:**

- Teste de integração cobre: POST sem `Authorization` → 401 local (sem round-trip upstream); POST/PATCH com sessão válida → repassa para upstream e espelha resposta.
- `docker compose exec next-frontend npx tsc --noEmit` limpo.

---

### SI-03f.4 — BFF: proxy de status/stream/download (`app/api/videos/[id]/**`)

**Description:** Route Handlers para `GET /api/videos/[id]` (status, pass-through JSON) e `GET /api/videos/[id]/{stream,download}` (seguem o 302 upstream e re-redirecionam para a URL assinada, per TD-04).

**Technical actions:**

1. `app/api/videos/[id]/route.ts` — `GET` proxy simples via `upstream.GET("/videos/{id}", ...)`.
2. `app/api/videos/[id]/stream/route.ts` e `app/api/videos/[id]/download/route.ts` — `fetch` com `redirect: "manual"`, leem o header `Location` do 302 upstream e respondem `NextResponse.redirect(location)`.

**Tests:**

| Artifact | Layer | Test file |
|----------|-------|-----------|
| `app/api/videos/[id]/route.ts` | Integration — 200 com body tipado, 404 propaga envelope | `app/api/videos/[id]/__tests__/route.integration.test.ts` |
| `app/api/videos/[id]/stream/route.ts` | Integration — 302 para a URL assinada, 409/422 propagam envelope | `app/api/videos/[id]/stream/__tests__/route.integration.test.ts` |
| `app/api/videos/[id]/download/route.ts` | Integration — mesmo contrato do stream | `app/api/videos/[id]/download/__tests__/route.integration.test.ts` |

**Dependencies:** SI-03f.2

**Acceptance criteria:**

- Todos os três endpoints com teste de integração passando (MSW).
- Rotas são `@Public()`-equivalentes no BFF (sem gate de sessão) — espelham o backend anônimo.

---

### SI-03f.5 — Componente: `components/videos/upload-form.tsx` + hook `use-video-upload.ts`

**Description:** Formulário client-side de seleção de arquivo + barra de progresso, dirigido por `tus-js-client` apontando para `/api/videos/upload` (per TD-01/TD-02); ao concluir, navega para `/videos/[id]`.

**Technical actions:**

1. `lib/videos/use-video-upload.ts` — hook que encapsula `tus-js-client` (`new Upload(file, { endpoint: "/api/videos/upload", chunkSize: 8 * 1024 * 1024, ... })`), expõe `{ progress, status, error, start }`.
2. `components/videos/upload-form.tsx` — input de arquivo + `Button` (shadcn) + barra de progresso; no `onSuccess` do hook, `router.push(`/videos/${videoId}`)` (o `videoId` é o `upload.url`'s last path segment, que é o `storageKey`... resolvido via o `Location`/`upload-metadata` — ver nota de implementação: o backend usa `upload.id` como `storageKey`, não como `Video.id`; o form precisa descobrir o `Video.id` real. Resolvido consultando `GET /api/videos?storageKey=` **não existe** — ao invés disso, o hook lê o `videoId` do corpo de resposta do `POST` inicial, que o BFF proxy (SI-03f.3) deve repassar sem alteração; o `UploadController.onUploadCreate` do backend não retorna o `Video.id` no corpo — **gap identificado, ver Open Questions**).

**Tests:**

| Artifact | Layer | Test file |
|----------|-------|-----------|
| `lib/videos/use-video-upload.ts` | Unit — mocka `tus-js-client`, assert progress/status transitions | `lib/videos/__tests__/use-video-upload.test.ts` |
| `components/videos/upload-form.tsx` | Unit — render, seleção de arquivo, chamada do hook | `components/videos/__tests__/upload-form.test.tsx` |

**Dependencies:** SI-03f.3

**Acceptance criteria:**

- Hook e componente cobertos por teste unitário com `tus-js-client` mockado (sem I/O real).
- Gap do `Video.id` resolvido ou formalmente documentado como limitação conhecida (ver `## Open Questions` abaixo) antes de implementar.

---

### SI-03f.6 — Página: `/upload` (autenticada)

**Description:** RSC que verifica sessão (redireciona para `/login` se ausente) e renderiza `UploadForm` dentro de um `Card`.

**Technical actions:**

1. `app/(app)/upload/page.tsx` — `getSession()`; sem sessão → `redirect("/login")`; com sessão → renderiza `<UploadForm />`.

**Tests:**

| Artifact | Layer | Test file |
|----------|-------|-----------|
| `app/(app)/upload/page.tsx` | Integration — sem sessão redireciona, com sessão renderiza o form | `app/(app)/upload/__tests__/page.integration.test.tsx` |

**Dependencies:** SI-03f.5

**Acceptance criteria:**

- Acesso anônimo a `/upload` redireciona para `/login`.
- Acesso autenticado renderiza o formulário de upload.

---

### SI-03f.7 — Componente + Página: status/playback mínimo (`/videos/[id]`)

**Description:** RSC que busca o status do vídeo (via BFF), renderiza um badge de status; Client Component (`VideoStatusPoller`) faz polling a cada 2s enquanto não-terminal (per TD-03) e, ao atingir `ready`, troca para `<video controls src="/api/videos/[id]/stream">` + link de download (per TD-04/TD-05).

**Technical actions:**

1. `components/videos/video-status-poller.tsx` (Client Component) — `useEffect` com `setInterval(2000)` chamando `GET /api/videos/[id]`, para no status terminal (`ready`/`failed`).
2. `components/videos/video-player.tsx` — wrapper fino sobre `<video controls>` + `<a>` de download.
3. `app/videos/[id]/page.tsx` — RSC: busca o status inicial server-side, renderiza `VideoStatusPoller` com o estado inicial como prop; anônimo, sem gate de sessão (per backend's `@Public()`).

**Tests:**

| Artifact | Layer | Test file |
|----------|-------|-----------|
| `components/videos/video-status-poller.tsx` | Unit — mocka `fetch`, assert transições draft→processing→ready/failed e parada do polling | `components/videos/__tests__/video-status-poller.test.tsx` |
| `components/videos/video-player.tsx` | Unit — render de `<video>` + link de download com os `src`/`href` corretos | `components/videos/__tests__/video-player.test.tsx` |
| `app/videos/[id]/page.tsx` | Integration — 404 renderiza estado de erro, vídeo existente renderiza o poller | `app/videos/[id]/__tests__/page.integration.test.tsx` |

**Dependencies:** SI-03f.4

**Acceptance criteria:**

- Página acessível anonimamente.
- Estados `draft`/`processing` mostram indicador de carregamento; `ready` mostra player + download; `failed` mostra mensagem de erro.

---

### SI-03f.8 — E2E: fluxo completo upload → status → playback

**Description:** Playwright spec cobrindo login → `/upload` → seleção de arquivo pequeno (fixture) → acompanhar progresso → redirecionamento para `/videos/[id]` → transição de status até `ready` (mocked via MSW server-side) → player visível.

**Technical actions:**

1. Author `tests/upload-and-playback.e2e-spec.ts`, reaproveitando os upstream handlers MSW (fixture de vídeo pequeno; trigger reservado para status `ready` imediato, evitando esperar o processamento real).

**Tests:**

| Artifact | Layer | Test file |
|----------|-------|-----------|
| Fluxo upload→status→playback | E2E (Playwright, upstream faked server-side) | `tests/upload-and-playback.e2e-spec.ts` |

**Dependencies:** SI-03f.6, SI-03f.7

**Acceptance criteria:**

- `npx playwright test tests/upload-and-playback.e2e-spec.ts` passa com o dev server rodando com `MSW_ENABLED=true`.

---

## Open Questions

- **OQ-1 — `Video.id` não é retornado no corpo da resposta de criação do upload tus.** O protocolo tus retorna apenas o header `Location` (URL do recurso de upload, cujo último segmento é `upload.id` = `Video.storageKey`, não `Video.id`). A tela `/videos/[id]` precisa do `Video.id` real para navegar após o upload. **Resolução adotada nesta implementação:** `UploadController.onUploadCreate` (backend, `phase-03-videos`) já grava `Video.id` gerado pelo TypeORM; o SI-03f.5 resolve isso consultando `GET /videos/:id` não é possível sem o id — a solução implementada é o backend devolver o `Video.id` via um header de resposta customizado (`X-Video-Id`) no `POST` de criação do upload, lido pelo BFF proxy (SI-03f.3) e repassado ao cliente tus via `onSuccess`. Isso é uma pequena adição aditiva ao `UploadController` existente (não quebra o protocolo tus, que ignora headers desconhecidos).

## Dependency Graph

| SI | Depends on |
|----|-----------|
| SI-03f.1 — Backend: Swagger decorators | none |
| SI-03f.2 — Contratos de vídeo | SI-03f.1 |
| SI-03f.3 — BFF: proxy tus | SI-03f.2 |
| SI-03f.4 — BFF: proxy status/stream/download | SI-03f.2 |
| SI-03f.5 — UploadForm + hook | SI-03f.3 |
| SI-03f.6 — Página /upload | SI-03f.5 |
| SI-03f.7 — Página /videos/[id] | SI-03f.4 |
| SI-03f.8 — E2E completo | SI-03f.6, SI-03f.7 |

**Build order sugerido (topológico):** SI-03f.1 → SI-03f.2 → (SI-03f.3, SI-03f.4 em paralelo) → (SI-03f.5, SI-03f.7 em paralelo) → SI-03f.6 → SI-03f.8.

---

## Deliverables

### SI Checklist

- [x] SI-03f.1 — Backend: Swagger decorators em VideosController + export do contrato
- [x] SI-03f.2 — Frontend: contratos de vídeo em `lib/api/contracts.ts`
- [x] SI-03f.3 — BFF: proxy do protocolo tus
- [x] SI-03f.4 — BFF: proxy de status/stream/download
- [x] SI-03f.5 — Componente: upload-form + hook
- [x] SI-03f.6 — Página: `/upload`
- [x] SI-03f.7 — Componente + Página: status/playback mínimo
- [ ] SI-03f.8 — E2E: fluxo completo (pendente)

### Test Suites

Executar dentro do container (`next-frontend/CLAUDE.md`):

```bash
docker compose exec next-frontend npm test
docker compose exec next-frontend npx tsc --noEmit
docker compose exec next-frontend npm run lint
npx playwright test tests/upload-and-playback.e2e-spec.ts   # host, dev server com MSW_ENABLED=true
```

E no backend (mudança aditiva de Swagger apenas):

```bash
docker compose exec nestjs-api npm test -- --runInBand
docker compose exec nestjs-api npm run test:e2e
docker compose exec nestjs-api npx tsc --noEmit
```

### Definition of Done

- [x] Suíte de testes relevante (unit + integration + e2e) passa para cada SI implementado (SI-03f.1–SI-03f.7).
- [x] Suíte completa de testes passa antes de finalizar a fase (frontend: 26/92 arquivos/testes; backend unit+integration: 26/152; backend e2e: 5/67).
- [x] `npx tsc --noEmit` compila sem erros (ambos os subprojetos).
- [x] `npm run lint` sem erros novos introduzidos por esta fase (frontend); backend sem lint script separado além do `tsc`.
- [ ] Fluxo manual completo (upload real de um arquivo pequeno contra o MinIO real do compose) — **tentado e não concluído nesta sessão**: `curl` do host para `http://localhost:3000` (porta publicada do `nestjs-api`) sofreu `Connection reset by peer` de forma consistente (GET simples também falhou), aparentemente um problema de roteamento de rede do ambiente de execução do agente, não do código da aplicação. A cobertura E2E automatizada (`test/upload.e2e-spec.ts`, via Supertest/in-process) já exercita o fluxo real contra Postgres/tus real-code-path e passou. Recomenda-se ao usuário rodar manualmente: `curl -X POST http://localhost:3000/videos/upload -H "Tus-Resumable: 1.0.0" -H "Upload-Length: <bytes>" -H "Authorization: Bearer <token>"` a partir de um shell fora do sandbox do agente, para fechar este item.
- [ ] SI-03f.8 (E2E Playwright) pendente — fica para a próxima sessão.
