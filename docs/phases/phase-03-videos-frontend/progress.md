# phase-03-videos-frontend — Progress

**Status:** in progress
**SIs:** 7/8 completed (SI-03f.8, E2E Playwright, pendente)

### SI-03f.1 — Backend: Swagger decorators em VideosController + export do contrato
- **Status:** completed
- **Tests:** backend unit+integration 26/152 passing; e2e 5/67 passing (full suite re-run)
- **Observations:**
  - Adicionados `@ApiTags`/`@ApiOperation`/`@ApiResponse` em `getVideo`/`stream`/`download`, referenciando `ApiErrorEnvelope` para 404/409/422.
  - **Ajuste além do plano original:** o schema inline de `getVideo` precisou de um array `required: [...]` explícito — sem ele, `openapi-typescript` marca todas as propriedades do corpo como opcionais (nenhuma listada como `required` por padrão em JSON Schema), o que propagava `Video.status: VideoStatus | undefined` para o frontend e quebrava `tsc --noEmit` em `video-status-poller.tsx` (índice de objeto por chave potencialmente `undefined`). Corrigido no backend em vez de contornar no frontend.
  - `@ApiExcludeController()` aplicado ao `UploadController` (protocolo tus não mapeia para OpenAPI).

### SI-03f.2 — Frontend: contratos de vídeo em `lib/api/contracts.ts`
- **Status:** completed
- **Tests:** type-only; `tsc --noEmit` limpo
- **Observations:** `Video`/`VideoStatus` derivados de `paths["/videos/{id}"]`, per TD-01 do próprio contrato OpenAPI.

### SI-03f.3 — BFF: proxy do protocolo tus
- **Status:** completed
- **Tests:** 4 passing (`app/api/videos/upload/[[...path]]/__tests__/route.integration.test.ts`)
- **Observations:**
  - **Desvio do plano original (corrigido nesta sessão):** o arquivo foi inicialmente criado em `app/api/videos/upload/[...path]/route.ts` (catch-all obrigatório). Esse segmento NÃO casa com a rota-pai sem sub-segmentos (`POST /api/videos/upload`, usada pelo `upload-create` inicial do tus) — apenas um catch-all **opcional** (`[[...path]]`) casa tanto com zero quanto com N segmentos. Renomeado o diretório para `app/api/videos/upload/[[...path]]/` antes de qualquer teste; os docs (`phase-03-videos-frontend.md`, TD-01) foram atualizados para refletir o path correto.
  - Teste de integração mocka a sessão iron-session via `vi.mock("next/headers", ...)` (mesmo padrão de `session.test.ts`) e usa `setSession()` real para simular login; cobre 401 sem sessão (sem round-trip upstream), POST (upload-create) e PATCH (chunk) com sessão válida.

### SI-03f.4 — BFF: proxy de status/stream/download
- **Status:** completed
- **Tests:** 7 passing (`[id]/route`, `[id]/stream/route`, `[id]/download/route`)
- **Observations:**
  - `GET /api/videos/[id]` é um pass-through simples via `upstream.GET` (cliente `openapi-fetch` tipado).
  - `stream`/`download` usam `fetch(..., { redirect: "manual" })` cru (não o cliente `upstream`) para poder ler o header `Location` do 302 e reemitir via `NextResponse.redirect`.
  - **Gotcha de ordenação de módulos (relevante para futuras SIs com RSC + MSW):** quando o módulo da rota/página é importado estaticamente no topo do arquivo de teste, `lib/api/upstream.ts` é avaliado (e o cliente `openapi-fetch` criado) ANTES do `beforeAll` do `mocks/setup.ts` rodar `server.listen()` — se o cliente capturasse `fetch` nesse momento, o patch do MSW não teria efeito. A correção (replicada nas 3 rotas de SI-03f.4 e na página de SI-03f.7) é importar o módulo testado via `await import(...)` dentro de um `beforeAll` próprio no arquivo de teste, igual ao padrão já usado em `app/api/auth/**/__tests__/*.integration.test.ts`.

### SI-03f.5 — Componente: upload-form + hook
- **Status:** completed
- **Tests:** 3 passing (hook) + 4 passing (componente)
- **Observations:**
  - `use-video-upload.ts`: wrapper de `tus-js-client` com fingerprint/resume automático (`findPreviousUploads`/`resumeFromPreviousUpload`), `chunkSize` de 8MB (espelha o `partSize` do `@tus/s3-store` do backend).
  - **OQ-1 (Video.id ausente na resposta do tus) resolvido no backend nesta mesma sessão** (ver `phase-03-videos-frontend.md` → `## Open Questions`): header `X-Video-Id` lido em `onAfterResponse`.
  - Teste do hook mocka `Upload` (classe) via `vi.mock("tus-js-client", ...)` com uma classe mock que captura as `options` passadas, permitindo disparar `onProgress`/`onAfterResponse`/`onSuccess`/`onError` diretamente nos testes sem I/O real.

### SI-03f.6 — Página `/upload`
- **Status:** completed
- **Tests:** 2 passing
- **Observations:** RSC simples: `getSession()` + `redirect("/login")` se anônimo; teste mocka `getSession` e `redirect`/`useRouter` de `next/navigation` (o `UploadForm` client component também usa `useRouter`, então o mock precisa cobrir ambos os exports).

### SI-03f.7 — Componente + Página: status/playback mínimo
- **Status:** completed
- **Tests:** 3 passing (poller) + 2 passing (página `/videos/[id]`)
- **Observations:**
  - `VideoPlayer` usa `Button asChild` (Radix `Slot`) para o link de download — portanto é renderizado como `<a>`/role `link`, não `role=button` (ajuste nos testes).
  - Teste do poller usa `vi.useFakeTimers()`; `vi.advanceTimersByTimeAsync(2000)` sozinho não é suficiente para o `fetch().then(setVideo)` assíncrono propagar para o DOM — foi necessário um segundo `advanceTimersByTimeAsync(0)` para drenar o microtask queue antes da asserção.
  - Teste da página `/videos/[id]` usa `renderToStaticMarkup` (react-dom/server) em vez de `@testing-library/react` + jsdom, para evitar o conflito conhecido entre o polyfill de `fetch` do jsdom e o patch do MSW (o mesmo gotcha de ordenação de módulos descrito em SI-03f.4 se aplicaria de qualquer forma; a página importa `../page` dentro de `beforeAll`).

### SI-03f.8 — E2E: fluxo completo upload → status → playback
- **Status:** spec escrita, execução bloqueada
- **Tests:** n/a (não executado)
- **Observations:**
  - `tests/upload-and-playback.e2e-spec.ts` foi escrita (login → `/upload` → seleção de arquivo → upload via `tus-js-client` → redirect para `/videos/[id]` com status `ready` já fixado via trigger reservado `READY_VIDEO_ID` em `mocks/handlers/videos.ts` → asserts de player/download; mais um teste de redirect anônimo). Segue o mesmo padrão de `tests/auth-login.e2e-spec.ts` (fixture `network` de `tests/fixtures.ts`, sem `page.route()`).
  - `next-frontend/.env.local` não existia nesta sessão (API_URL/SESSION_PASSWORD ausentes) — criado pelo usuário durante a sessão com `API_URL=http://host.docker.internal:3000` (os dois stacks Docker ainda não compartilham rede, per `next-frontend/CLAUDE.md`) e `SESSION_PASSWORD` com 32+ caracteres.
  - Com o `.env.local` correto, `docker compose exec -d next-frontend sh -c "MSW_ENABLED=true npm run dev"` sobe normalmente e responde 200 em `/login`.
  - **Execução bloqueada:** `npx playwright install chromium` falha tanto no ambiente do agente quanto no terminal do próprio usuário com `Error: self-signed certificate in certificate chain` (`SELF_SIGNED_CERT_IN_CHAIN`) ao baixar o binário de `cdn.playwright.dev` — indica um proxy de inspeção SSL na rede (comum em rede corporativa) cujo certificado não é confiável pelo Node por padrão. Não é um problema do código do projeto.
  - **Ação para o usuário, quando quiser fechar este item:** instalar o Chromium do Playwright fora dessa rede (ex.: desligar VPN/proxy corporativo temporariamente) ou configurar `NODE_EXTRA_CA_CERTS` apontando para o certificado raiz corporativo antes de rodar `npx playwright install chromium`. Depois, com o dev server no ar (`MSW_ENABLED=true`), rodar `npx playwright test tests/upload-and-playback.e2e-spec.ts`.

### Validação manual (DoD) — fluxo real contra o MinIO do compose
- **Status:** tentada, não concluída
- **Observations:**
  - `curl` do shell do agente para `http://localhost:3000` (porta publicada pelo `nestjs-api`) e para `http://127.0.0.1:3000` retornou consistentemente `Connection reset by peer`, inclusive para um `GET` simples sem corpo — não parece relacionado ao código da aplicação (o backend e seus 152+67 testes automatizados, incluindo o `upload.e2e-spec.ts` real contra Postgres, passam integralmente).
  - Causa provável: particularidade de roteamento de rede do ambiente de execução do agente (sandbox), não reproduzida nos testes automatizados.
  - **Ação para o usuário:** rodar manualmente, fora do sandbox do agente, algo como:
    ```bash
    curl -s -X POST http://localhost:3000/videos/upload \
      -H "Tus-Resumable: 1.0.0" -H "Upload-Length: <bytes>" \
      -H "Authorization: Bearer <access_token>"
    ```
    contra o compose já em execução, para fechar este item do Definition of Done antes de considerar a fase 100% encerrada.
