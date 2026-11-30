# Phase 04 — Gerenciamento de Vídeos e Canal (backend slice)

## Objective

Entregar o backend completo da Fase 04: categorias, edição de metadados de vídeo (título/descrição/categoria/thumbnail), visibilidade, fluxo rascunho→publicação, listagem de vídeos do canal e página pública do canal — deixando o `openapi.json` pronto para o frontend (sessão futura).

---

## Step Implementations

### SI-04.1 — Categorias: entidade + migração + seed + `GET /categories`

**Technical actions:**
1. `src/categories/entities/category.entity.ts` (`id` uuid, `name` varchar(50) unique, `slug` varchar(50) unique).
2. Migração `CreateCategories` — cria tabela + `INSERT` de uma lista fixa (~12 categorias: Música, Jogos, Educação, Esportes, Tecnologia, Culinária, Viagem, Notícias, Comédia, Filmes e Séries, Ciência, Outros).
3. `src/categories/categories.module.ts` + `categories.controller.ts` (`GET /categories`, `@Public()`).

**Tests:** `categories.controller.integration-spec.ts` ou `.e2e-spec.ts` (lista as 12 categorias seedadas).

**Dependencies:** none

---

### SI-04.2 — Migração: extensão de `Video` (title/description/categoryId/visibility/publishedAt)

**Technical actions:**
1. Migração `AddMetadataToVideos` — `ALTER TABLE videos ADD COLUMN title varchar(255) NULL, description text NULL, "categoryId" uuid NULL, visibility videos_visibility_enum NOT NULL DEFAULT 'public', "publishedAt" timestamp NULL` + FK `categoryId → categories.id` (`ON DELETE SET NULL`) + índice em `visibility`.
2. Atualizar `Video` entity com os novos campos + `VideoVisibility` enum.

**Tests:** coberto pelo `migrations.integration-spec.ts` existente.

**Dependencies:** SI-04.1

---

### SI-04.3 — `StorageService.putObject()`

**Technical actions:**
1. Novo método `putObject(key: string, body: Buffer, contentType: string): Promise<void>` usando `PutObjectCommand` do `@aws-sdk/client-s3` (já é dependência).

**Tests:** `storage.service.integration-spec.ts` (estender — sobe um objeto e confirma leitura via `getPresignedGetUrl` + fetch real contra o MinIO do compose).

**Dependencies:** none

---

### SI-04.4 — Novas exceções de domínio (ownership)

**Technical actions:**
1. `VideoForbiddenException` (403, `VIDEO_FORBIDDEN`) e `ChannelForbiddenException` (403, `CHANNEL_FORBIDDEN`) em `common/exceptions/domain.exception.ts`.
2. `CategoryNotFoundException` (404, `CATEGORY_NOT_FOUND`) — usada na validação de `categoryId` em `PATCH /videos/:id`.

**Tests:** cobertas indiretamente pelos e2e de SI-04.5/04.6 (sem spec unitário próprio — são classes triviais, igual às exceções existentes).

**Dependencies:** none

---

### SI-04.5 — `VideosService` + `PATCH /videos/:id`, `POST /videos/:id/publish`, `POST /videos/:id/thumbnail`

**Technical actions:**
1. `src/videos/videos.service.ts` — `updateMetadata(videoId, userId, dto)` (valida ownership, valida `categoryId` existe se informado), `publish(videoId, userId)` (valida ownership + `status === READY` + `title` presente, idempotente), `updateThumbnail(videoId, userId, buffer, mimetype)` (valida ownership + mimetype, `putObject` + atualiza `thumbnailKey`).
2. `src/videos/dto/update-video.dto.ts` (`title?`, `description?`, `categoryId?`, `visibility?`, class-validator).
3. `VideosController`: `@Patch(':id')`, `@Post(':id/publish')`, `@Post(':id/thumbnail')` (`FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 5MB } })`), todas autenticadas (sem `@Public()`), Swagger decorators.
4. `GET /videos/:id` estendido: `title`, `description`, `categoryId`, `visibility`, `publishedAt` no corpo de resposta.
5. `npm install multer @types/multer` (TD-04).

**Tests:**

| Artifact | Layer | Test file |
|----------|-------|-----------|
| `VideosService` | Unit (mocka repository/storage) | `videos.service.spec.ts` |
| `PATCH/:publish/:thumbnail /videos/:id` | E2E | `test/videos.e2e-spec.ts` (estender) |

**Dependencies:** SI-04.2, SI-04.3, SI-04.4

---

### SI-04.6 — `ChannelsController` + `GET /channels/me/videos`, `PATCH /channels/me`, `GET /channels/:nickname`

**Technical actions:**
1. Estender `ChannelsService`: `findByUserId`, `findByNickname`, `updateChannel(userId, dto)` (valida ownership implícito — só atualiza o canal do próprio `userId`; nickname único — reusa `nickname.util.ts` se o nickname mudar).
2. `src/channels/dto/update-channel.dto.ts` (`name?`, `nickname?`, `description?`).
3. `src/channels/channels.controller.ts` (novo): `@Get('me/videos')` (autenticado, lista todos os vídeos do `userId`, qualquer status/visibilidade), `@Patch('me')` (autenticado), `@Get(':nickname')` (`@Public()`, retorna canal + vídeos com `visibility=public` AND `publishedAt IS NOT NULL`).
4. Registrar `ChannelsController` em `ChannelsModule`.

**Tests:**

| Artifact | Layer | Test file |
|----------|-------|-----------|
| `ChannelsService` (novos métodos) | Unit | `channels.service.spec.ts` (estender) |
| `ChannelsController` | E2E | `test/channels.e2e-spec.ts` (novo) |

**Dependencies:** SI-04.2 (precisa de `visibility`/`publishedAt` em `Video` para filtrar a listagem pública)

---

### SI-04.7 — Export/sync do contrato OpenAPI

**Technical actions:**
1. `npm run openapi:export` (nestjs-api) + `scripts/sync-openapi.sh` (host) — deixa `next-frontend/openapi.json`/`types.gen.ts` prontos, sem consumir ainda (frontend fica para sessão futura).

**Tests:** coberto por `openapi-export.integration-spec.ts` existente.

**Dependencies:** SI-04.1, SI-04.5, SI-04.6

---

## Dependency Graph

| SI | Depends on |
|----|-----------|
| SI-04.1 — Categorias | none |
| SI-04.2 — Migração Video | SI-04.1 |
| SI-04.3 — StorageService.putObject | none |
| SI-04.4 — Exceções de domínio | none |
| SI-04.5 — VideosService + rotas | SI-04.2, SI-04.3, SI-04.4 |
| SI-04.6 — ChannelsController + rotas | SI-04.2 |
| SI-04.7 — Export/sync OpenAPI | SI-04.1, SI-04.5, SI-04.6 |

**Build order sugerido:** (SI-04.1, SI-04.3, SI-04.4 em paralelo) → SI-04.2 → (SI-04.5, SI-04.6 em paralelo) → SI-04.7.

---

## Deliverables

### SI Checklist

- [x] SI-04.1 — Categorias: entidade + migração + seed + `GET /categories`
- [x] SI-04.2 — Migração: extensão de `Video`
- [x] SI-04.3 — `StorageService.putObject()`
- [x] SI-04.4 — Novas exceções de domínio
- [x] SI-04.5 — `VideosService` + rotas de edição/publicação/thumbnail
- [x] SI-04.6 — `ChannelsController` + rotas de canal
- [x] SI-04.7 — Export/sync OpenAPI

### Test Suites

```bash
docker compose exec nestjs-api npm test -- --runInBand
docker compose exec nestjs-api npm run test:e2e
docker compose exec nestjs-api npx tsc --noEmit
docker compose exec nestjs-api npm run openapi:export && bash ../scripts/sync-openapi.sh
```

### Definition of Done

- [x] Suíte de testes relevante passa para cada SI implementado.
- [x] Suíte completa (unit + integration + e2e) passa antes de finalizar a fase: **177/177 unit+integration, 90/90 e2e**.
- [x] `npx tsc --noEmit` compila sem erros.
- [x] `npm run lint` sem erros novos (código novo da Fase 04 está limpo; débito pré-existente em arquivos não tocados por esta fase documentado em `progress.md`).
- [x] `openapi.json` sincronizado para `next-frontend` (sem consumo nesta sessão — frontend fica para sessão futura).

### Addendum — Frontend (sessão seguinte)

O frontend da Fase 04 foi implementado em uma sessão posterior (painel de gerenciamento, edição de
vídeo/canal, página pública de canal). Ver `progress.md` para detalhes completos, incluindo a correção
de schemas OpenAPI incompletos e o endpoint `GET /channels/me` adicionado para suportar o formulário de
edição de canal.
