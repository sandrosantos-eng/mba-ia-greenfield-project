# Phase 05 — Página de Visualização do Vídeo — Context

## Scope

**Capabilities:**
- Player de vídeo com controles (play/pause, volume, progresso) — já existe (Fase 03), reaproveitado.
- Layout completo: vídeo principal + info (título, canal, views, descrição expansível) + sidebar de sugestões.
- Contagem de visualizações (incrementada ao iniciar reprodução via `/stream`).
- Sugestões de vídeos da mesma categoria na sidebar.
- Acesso anônimo e a vídeos unlisted via link direto — já existe (Fase 03), sem mudança.
- Botão de download — já existe (Fase 03), reaproveitado no novo layout.

**Out of scope (explicitamente adiado):**
- Likes/dislikes, comentários, inscrições (Fase 06).
- Home/busca/listagem geral (Fase 07) — sugestões desta fase são um endpoint isolado, não uma listagem geral.
- Deduplicação de views por usuário/sessão (não pedida pelo `project-plan.md` para esta fase).

**Deliverables:**
- Migração adicionando `viewsCount: number` (default 0) a `Video`.
- `GET /videos/:id` estendido com `viewsCount` e `channel: { id, name, nickname }`.
- Incremento atômico de `viewsCount` em `GET /videos/:id/stream`.
- `GET /videos/:id/suggestions` novo (público, filtra `visibility=public` + `publishedAt IS NOT NULL`, mesma categoria com fallback para mais recentes).
- Página `app/videos/[id]/page.tsx` redesenhada: layout vídeo+sidebar, descrição expansível, link para o canal, contagem de views.
- `openapi.json` sincronizado.

**Affected subprojects:** `nestjs-project/` e `next-frontend/` (mesma sessão).

**Neighbors:**
- Fase 03 (Upload) e Fase 04 (Canal) — antecessoras; reaproveita `VideoPlayer`, `VideosController`, `ChannelsController`'s padrão de filtro de listagem.
- Fase 06 (Interações Sociais) — sucessora; vai adicionar likes/comentários/inscrições na mesma página.

---

## Decisions Index

| TD | Topic | Status | Decision |
|----|-------|--------|----------|
| TD-01 | Contagem de visualizações | decided | Incremento atômico em `GET /videos/:id/stream` |
| TD-02 | Sugestões por categoria | decided | `GET /videos/:id/suggestions`, filtra `visibility=public` + fallback |
| TD-03 | Info do canal na resposta | decided | `channel: {id,name,nickname}` resolvido por busca adicional (sem relação ORM) |
| TD-04 | Player e download | decided | Sem mudança — já implementado na Fase 03 |
| TD-05 | Acesso anônimo/unlisted | decided | Sem mudança — já implementado na Fase 03 |

## Inherited Conventions

- `DomainException` + `DomainExceptionFilter` genérico — nenhuma exceção nova necessária nesta fase.
- `@Public()` explícito nas rotas anônimas apesar do `JwtAuthGuard` global.
- Swagger: `schema` com `required: [...]` explícito nos 200 de sucesso (lição repetida nas Fases 03/04 — sem isso o `openapi-typescript` não tipa o corpo).
- Sem relação ORM cross-module em `Video` (mesmo padrão de `categoryId` na Fase 04) — joins resolvidos via busca adicional no service/controller.
- Filtro de "listagem pública" = `visibility=public AND publishedAt IS NOT NULL` (já usado em `GET /channels/:nickname`).
- Migrações TypeORM manuais, cobertas por `database/migrations.integration-spec.ts`.

## Testing Requirements (nestjs-project)

| Artifact | Layer |
|----------|-------|
| Migração `viewsCount` | coberta pelo `migrations.integration-spec.ts` existente |
| Incremento de views no `stream` | unit (`VideosController`/service) + e2e |
| `GET /videos/:id/suggestions` | unit + e2e |
| `GET /videos/:id` com `channel`/`viewsCount` | e2e (estender `videos.e2e-spec.ts`) |

## Testing Requirements (next-frontend)

| Artifact | Layer |
|----------|-------|
| Página de visualização (layout completo) | integration (RSC) |
| Descrição expansível | component/wiring |
