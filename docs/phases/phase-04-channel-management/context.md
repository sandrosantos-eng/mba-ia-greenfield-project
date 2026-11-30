# Phase 04 — Gerenciamento de Vídeos e Canal (backend slice) — Context

## Scope

**Capabilities (subset desta sessão — backend apenas):**
- Categorias de vídeo disponíveis na plataforma (lista fixa, seed).
- Edição das informações do vídeo: título, descrição, categoria, thumbnail customizada.
- Visibilidade do vídeo: público ou unlisted.
- Fluxo de rascunho → publicação.
- Listagem de vídeos do canal autenticado (painel de gerenciamento — dados brutos; UI fica para o frontend, sessão futura).
- Edição das informações do canal: nickname, nome, descrição.
- Página pública do canal (endpoint de dados — info do canal + vídeos públicos).

**Out of scope (explicitamente adiado):**
- Frontend da Fase 04 (painel de gerenciamento, telas de edição, página pública) — sessão futura, por decisão do usuário.
- Contagens de likes/comentários/inscritos (Fase 06) — campos ficam ausentes/zerados nesta fase.
- Endpoint de "despublicar" um vídeo.
- Admin CRUD de categorias (lista fixa via seed apenas).
- Deleção de vídeo/canal.

**Deliverables:**
- Entidade `Category` + migração + seed + `GET /categories`.
- Migração estendendo `Video` (`title`, `description`, `categoryId`, `visibility`, `publishedAt`).
- `VideosService` novo + `PATCH /videos/:id`, `POST /videos/:id/publish`, `POST /videos/:id/thumbnail`.
- `GET /videos/:id` (existente) estendido com os novos campos.
- `ChannelsController` novo (hoje só existe `ChannelsService`) + `GET /channels/me/videos`, `PATCH /channels/me`, `GET /channels/:nickname`.
- `StorageService.putObject()` novo.
- `openapi.json` atualizado + sincronizado para `next-frontend` (contratos ficam prontos para quando o frontend desta fase for implementado).

**Affected subprojects:** `nestjs-project/` (primário). `next-frontend/` recebe apenas o `openapi.json` sincronizado (sem consumo nesta sessão).

**Neighbors:**
- Fase 03 (Upload e Processamento) — antecessora direta; `Video` já existe com `status`/`storageKey`/`thumbnailKey`.
- Fase 05 (Página de Visualização) — sucessora; consome `categoryId`/`title`/`description`/`visibility` que esta fase cria.

---

## Decisions Index

| TD | Topic | Status | Decision |
|----|-------|--------|----------|
| TD-01 | Modelagem de categorias | decided | Entidade `Category` própria + seed fixo via migração |
| TD-02 | Fluxo rascunho→publicação | decided | Campo `publishedAt: Date \| null` em `Video` |
| TD-03 | Visibilidade | decided | Enum `visibility: 'public' \| 'unlisted'`, default `'public'` |
| TD-04 | Upload de thumbnail | decided | `multipart/form-data` via `FileInterceptor`/`multer` + `StorageService.putObject()` |
| TD-05 | Autorização de edição (ownership) | decided | Checagem inline + `VideoForbiddenException`/`ChannelForbiddenException` (403) |

## Inherited Conventions

- `DomainException` abstrata (`errorCode`, `httpStatus`, `message`) + `DomainExceptionFilter` genérico (`common/exceptions/domain.exception.ts`) — toda nova exceção de domínio estende essa classe, sem mudança no filtro.
- `@Public()` decorator explícito em cada rota anônima, apesar do `JwtAuthGuard` global (per `phase-03-videos/TD-06`) — rotas novas autenticadas **não** recebem `@Public()`.
- `@CurrentUser()` decorator (`auth/decorators/current-user.decorator.ts`) para extrair `JwtPayload` (`{ sub, email }`) do request.
- Migrações TypeORM manuais (não `synchronize`), nomeadas `<timestamp>-<PascalCaseDescription>.ts`, cobertas por `database/migrations.integration-spec.ts` (roda `up`+`down` de todas as migrações contra um Postgres real).
- Swagger: `@ApiTags`/`@ApiOperation`/`@ApiResponse` com `schema: { $ref: getSchemaPath(ApiErrorEnvelope) }` para erros; `required: [...]` explícito no schema de sucesso (lição da Fase 03 frontend — sem isso, `openapi-typescript` marca tudo como opcional).
- Módulos de feature: `entities/`, `*.module.ts`, `*.service.ts`, `*.controller.ts` (quando aplicável), testes `.spec.ts` (unit) + `.integration-spec.ts` (contra Postgres real) + `.e2e-spec.ts` (Supertest, `test/`).

## Testing Requirements (nestjs-project)

| Artifact | Layer |
|----------|-------|
| `Category` entity | integration (`entities/category.entity.integration-spec.ts`) |
| Migração de categorias + extensão de `Video` | coberta pelo `migrations.integration-spec.ts` existente (roda todas automaticamente) |
| `VideosService` (update/publish/thumbnail) | unit (mocka repository) |
| `StorageService.putObject` | integration (contra MinIO real do compose) |
| `VideosController` (novas rotas) | e2e (`test/videos.e2e-spec.ts`, estender o existente) |
| `ChannelsController` (novo) | unit (service) + e2e (`test/channels.e2e-spec.ts`, novo) |
| `GET /categories` | e2e |
