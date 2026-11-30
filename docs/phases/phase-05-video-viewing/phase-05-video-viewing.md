# Phase 05 — Página de Visualização do Vídeo

Ver `context.md` para escopo completo e `../../decisions/technical-decisions-phase-05-video-viewing.md` para as decisões técnicas.

## Scope Implementation (SIs)

### SI-05.1 — Migração: `viewsCount`
- **Technical actions:** Nova migração `AddViewsCountToVideos` adicionando `viewsCount: integer NOT NULL DEFAULT 0` a `videos`; coluna espelhada em `Video` entity.
- **Tests:** coberta pelo `migrations.integration-spec.ts` existente (roda todas as migrações).
- **Dependencies:** nenhuma.

### SI-05.2 — `VideosService.incrementViews` + resposta estendida
- **Technical actions:** Novo método `incrementViews(videoId)` (query builder `.increment()`, atômico). `VideosController.stream` chama antes de redirecionar. `VideoStatusResponse`/`toStatusResponse` ganham `viewsCount` e `channel: {id,name,nickname}` (resolvido via busca em `Channel` por `user_id`).
- **Tests:** unit (`videos.service.spec.ts`) + e2e (`videos.e2e-spec.ts`).
- **Dependencies:** SI-05.1.

### SI-05.3 — `GET /videos/:id/suggestions`
- **Technical actions:** Novo método de serviço + rota pública. Filtra `visibility=public AND publishedAt IS NOT NULL`, mesma `categoryId`, exclui o próprio id, `ORDER BY publishedAt DESC LIMIT 10`; completa com os mais recentes de qualquer categoria se insuficiente.
- **Tests:** unit + e2e.
- **Dependencies:** nenhuma (independente de SI-05.2).

### SI-05.4 — Export/sync OpenAPI
- **Technical actions:** `npm run openapi:export` + `scripts/sync-openapi.sh` + `npm run openapi:types` no frontend.
- **Dependencies:** SI-05.2, SI-05.3.

### SI-05.5 — Página de visualização completa (frontend)
- **Technical actions:** Redesenho de `app/videos/[id]/page.tsx`: layout vídeo+sidebar; `components/videos/video-description.tsx` (expand/collapse); sidebar de sugestões (RSC); link para o canal; contagem de views. `VideoStatusPoller` mantido para o estado "processando" (pós-upload).
- **Tests:** integration (RSC) + component.
- **Dependencies:** SI-05.4.

## Definition of Done

- [x] Suíte completa (unit + integration + e2e) passa, backend e frontend. (Backend: 181/181 unit+integration, 98/98 e2e. Frontend: 100/100.)
- [x] `tsc --noEmit` limpo nos dois subprojetos.
- [x] `npm run lint` sem erros novos (apenas debt pré-existente documentado em progress.md).
- [x] `openapi.json` sincronizado e consumido pelo frontend.

Ver `progress.md` para descobertas e detalhes de implementação.
