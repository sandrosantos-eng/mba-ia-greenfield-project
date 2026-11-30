---
kind: phase
name: phase-03-videos
test_specs_aware: true
sources_mtime:
  docs/phases/phase-03-videos/context.md: "2026-11-09T19:22:37"
  docs/phases/phase-03-videos/library-refs.md: "2026-11-09T19:22:29"
  docs/decisions/technical-decisions-phase-03-videos.md: "2026-11-09T19:08:55"
---

# Phase 03 — Upload e Processamento de Vídeos

## Objective

Entregar upload resumível de vídeos de até 10GB via tus, pré-cadastro automático como rascunho, processamento em background (extração de metadados + geração de thumbnail via FFmpeg), URL única por vídeo, e entrega via streaming (Range) e download via presigned URLs.

---

## Step Implementations

### SI-03.1 — Infra: MinIO + StorageModule

**Description:** Provisiona o object storage S3-compatible (MinIO) e o módulo Nest que expõe o client S3 compartilhado por upload, streaming e download.

**Technical actions:**

1. Adicionar serviço `minio` ao `docker-compose.yml` (per `phase-03-videos/TD-04`) — imagem `minio/minio`, portas `9000`/`9001`, volume persistente, healthcheck.
2. Criar `src/config/storage.config.ts` via `registerAs` (padrão de `phase-01-configuracao-base/TD-03`) com `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET`.
3. Criar `StorageModule` com provider `S3_CLIENT` (`@aws-sdk/client-s3`), `endpoint` apontando para o serviço Compose, `forcePathStyle: true` (per `phase-03-videos/TD-04`).

**Tests:** _(empty — Infra)_

**Dependencies:** none

**Acceptance criteria:**

- `docker compose up -d minio` deixa o serviço `minio` com status `running`.
- `StorageModule` compila e injeta `S3_CLIENT` sem erro de DI.

---

### SI-03.2 — StorageService: URLs assinadas

**Description:** Serviço que gera presigned URLs para streaming e download, base da estratégia de entrega decidida na TD-06.

**Technical actions:**

1. Criar `storage.service.ts` com `getPresignedGetUrl(key: string): Promise<string>` via `getSignedUrl` (`@aws-sdk/s3-request-presigner`) (per `phase-03-videos/TD-06`).
2. Registrar `StorageService` nos `providers`/`exports` do `StorageModule`.

**Tests:**

| Artifact | Layer | Test file |
|----------|-------|-----------|
| `StorageService` | Integration: real client contra MinIO (side-effect dep de storage) | `storage.service.integration-spec.ts` |

**Dependencies:** SI-03.1

**Acceptance criteria:**

- `getPresignedGetUrl(key)` para um objeto existente retorna uma URL que, requisitada via HTTP, retorna `200`/`206` com o conteúdo do objeto.
- A URL assinada expira após o `expiresIn` configurado — requisição posterior à expiração retorna `403` do MinIO.

---

### SI-03.3 — Entidade Video + migration

**Description:** Modelo de dados do vídeo, incluindo o ciclo de status (TD-08) e o identificador único (TD-05).

**Technical actions:**

1. Criar `video.entity.ts` com os campos de `### Data Model → Video` (id UUID v4, userId, originalFilename, status enum, storageKey, thumbnailKey, durationSeconds, sizeBytes, failureReason) (per `phase-03-videos/TD-05`, `phase-03-videos/TD-08`).
2. Gerar migration TypeORM criando a tabela `videos` com índice único em `storageKey` e índices em `userId`/`status`.

**Tests:**

| Artifact | Layer | Test file |
|----------|-------|-----------|
| `Video` | Integration: constraints, defaults, enum de status | `video.entity.integration-spec.ts` |

**Dependencies:** none

**Acceptance criteria:**

- Inserir um `Video` sem `status` persiste com `status: 'draft'` (default).
- Inserir dois `Video` com o mesmo `storageKey` viola a constraint unique.

---

### SI-03.4 — VideosModule: fila pg-boss

**Description:** Infraestrutura de fila sobre o Postgres existente, usada pelo upload (produtor) e pelo worker (consumidor).

**Technical actions:**

1. Instalar `pg-boss`; criar `queue.config.ts` via `registerAs` com a connection string do Postgres existente (per `phase-03-videos/TD-02`).
2. Criar `QueueModule` com provider `PgBoss`, iniciado via `boss.start()` no `onModuleInit`.

**Tests:** _(empty — Infra; comportamento de enqueue/consume testado em SI-03.5 e SI-03.8)_

**Dependencies:** none

**Acceptance criteria:**

- `QueueModule` compila e `boss.start()` conecta ao Postgres sem erro na inicialização do módulo.

---

### SI-03.5 — Upload: protocolo tus + pré-cadastro + enqueue

**Description:** Endpoint de upload resumível que pré-cadastra o vídeo como rascunho e dispara o processamento ao final do upload.

**Technical actions:**

1. Criar `UploadController` montando `@tus/server` com `S3Store` em `ALL /videos/upload*` (per `phase-03-videos/TD-01`), reaproveitando o `S3_CLIENT` de SI-03.1.
2. Implementar hook `onUploadCreate`: validar `Upload-Length` ≤ 10GB e criar `Video` com `status: 'draft'` vinculado ao `userId` autenticado (per `phase-03-videos/TD-08`).
3. Implementar hook `onUploadFinish`: enfileirar job `process-video` via `boss.send('process-video', { videoId })` (per `### Events/Messages`, `phase-03-videos/TD-02`).
4. Aplicar guard de autenticação JWT (per `phase-02-auth`) na criação do upload.

**Route:** POST /videos/upload

**Test Specs:** see `nestjs-project/specs/upload.plan.md`

**Dependencies:** SI-03.3, SI-03.4

**Acceptance criteria:**

- `POST /videos/upload` autenticado com `Upload-Length` ≤ 10GB cria um `Video` com `status: 'draft'`.
- `POST /videos/upload` com `Upload-Length` acima de 10GB retorna `413 UPLOAD_SIZE_EXCEEDED`.
- `POST /videos/upload` sem header `Authorization` retorna `401`.
- Ao concluir o upload (`onUploadFinish`), um job `process-video` com o `videoId` correto é enfileirado.

---

### SI-03.6 — Controller: status, stream e download

**Description:** Endpoints públicos de consulta e entrega do vídeo, consistentes com o princípio de assistir livremente sem autenticação.

**Technical actions:**

1. Criar `VideosController` com `GET /videos/:id`, `GET /videos/:id/stream`, `GET /videos/:id/download` per `### API Contracts` (per `phase-03-videos/TD-06`).
2. Implementar redirecionamento `302` para URL assinada via `StorageService` quando `status: 'ready'`; retornar `409 VIDEO_NOT_READY` / `422 VIDEO_PROCESSING_FAILED` conforme `status`.

**Route:** GET /videos/:id

**Test Specs:** see `nestjs-project/specs/videos.plan.md`

**Dependencies:** SI-03.2, SI-03.3

**Acceptance criteria:**

- `GET /videos/:id` com id inexistente retorna `404 VIDEO_NOT_FOUND`.
- `GET /videos/:id/stream` com vídeo `ready` retorna `302` com header `Location` apontando para uma URL assinada.
- `GET /videos/:id/stream` com vídeo `processing` retorna `409 VIDEO_NOT_READY`.
- `GET /videos/:id/download` com vídeo `failed` retorna `422 VIDEO_PROCESSING_FAILED`.
- Nenhum dos três endpoints exige autenticação.

---

### SI-03.7 — Worker: processo Nest separado

**Description:** Entrypoint de processo isolado para o worker de vídeo, reaproveitando o mesmo codebase/modelo de dados (TD-07), com a imagem Docker trazendo o binário `ffmpeg`.

**Technical actions:**

1. Criar `src/worker/worker.main.ts` como entrypoint separado (`NestFactory.createApplicationContext`), reaproveitando as entities/TypeORM do `AppModule` (per `phase-03-videos/TD-07`).
2. Criar `Dockerfile.worker` multi-stage instalando o binário `ffmpeg` na imagem final (per `phase-03-videos/TD-03`, `phase-03-videos/TD-07`).
3. Adicionar serviço `video-worker` ao `docker-compose.yml` usando `Dockerfile.worker`, mesma rede/variáveis de ambiente do Postgres e MinIO.

**Tests:** _(empty — Infra; comportamento do worker testado em SI-03.8)_

**Dependencies:** SI-03.1, SI-03.4

**Acceptance criteria:**

- `docker compose up -d video-worker` deixa o serviço com status `running` e conectado ao Postgres.
- `ffmpeg -version` executado dentro do container `video-worker` retorna sucesso.

---

### SI-03.8 — Worker: job process-video

**Description:** Handler que consome o job de processamento, extrai metadados e thumbnail, e fecha o ciclo de status do vídeo (TD-08).

**Technical actions:**

1. Implementar `VideoProcessingWorker` consumindo `process-video` via `boss.work()` (per `### Events/Messages`, `phase-03-videos/TD-02`).
2. No handler, atualizar `Video.status` para `'processing'`, extrair metadados via `ffmpeg.ffprobe` e persistir `durationSeconds` (per `phase-03-videos/TD-03`).
3. Gerar thumbnail via `.screenshots()`, enviar o arquivo gerado ao bucket via `StorageService`, persistir `thumbnailKey`.
4. Ao concluir com sucesso, atualizar `status: 'ready'`; em falha, deixar o retry nativo do pg-boss atuar e, após esgotar as tentativas, atualizar `status: 'failed'` + `failureReason` (per `phase-03-videos/TD-08`).

**Tests:**

| Artifact | Layer | Test file |
|----------|-------|-----------|
| `VideoProcessingWorker` | Integration: real capture service (ffmpeg local) — metadata + thumbnail + transição de status | `video-processing.worker.integration-spec.ts` |

**Dependencies:** SI-03.2, SI-03.3, SI-03.7

**Acceptance criteria:**

- Um job `process-video` para um vídeo válido resulta em `status: 'ready'`, `durationSeconds` preenchido e `thumbnailKey` apontando para um objeto existente no bucket.
- Um job cujo processamento falha repetidamente resulta em `status: 'failed'` com `failureReason` preenchido, após o esgotamento das tentativas do pg-boss.

---

## Technical Specifications

### Data Model

#### Video

| Field | Type | Constraints |
|-------|------|-------------|
| id | uuid | PK, generated (per phase-03-videos/TD-05) |
| userId | uuid | FK → User, not null |
| originalFilename | varchar(255) | not null |
| status | enum (`draft`, `processing`, `ready`, `failed`) | not null, default `draft` (per phase-03-videos/TD-08) |
| storageKey | varchar(512) | unique, not null — object key no bucket (per phase-03-videos/TD-01, TD-04) |
| thumbnailKey | varchar(512) | nullable — set by worker after processing (per phase-03-videos/TD-03) |
| durationSeconds | integer | nullable — set by worker from ffprobe metadata (per phase-03-videos/TD-03) |
| sizeBytes | bigint | nullable — set once upload completes |
| failureReason | varchar(255) | nullable — set when `status = failed` (per phase-03-videos/TD-08) |
| created_at | timestamptz | default now() |
| updated_at | timestamptz | default now(), updated on status transition |

**Relations:** `User` has many `Video` (one-to-many)
**Indexes:** unique on `storageKey`; index on `userId`; index on `status` (worker/status queries)

### API Contracts

#### ALL /videos/upload{,/*} (SI-03.2)

Raw tus protocol handler (per phase-03-videos/TD-01) — mounted via `app.use()`, not a conventional DTO-validated route; `@tus/server` handles `POST` (create), `PATCH` (append bytes + `Upload-Offset` header), `HEAD` (resume offset check), `OPTIONS` (protocol capability discovery), `DELETE` (abort). On `onUploadCreate`, the API pre-registers the `Video` row as `status: draft` (per phase-03-videos/TD-08) before the first byte is written. On `onUploadFinish`, the API enqueues the `process-video` job (see `### Events/Messages`).

**Request headers:**
- Authorization: Bearer {token}, required — only the authenticated owner may create/append an upload
- Tus-Resumable: 1.0.0, required (protocol header)
- Upload-Length: integer, required on create — rejected if it implies a size over the 10GB ceiling (per phase-03-videos/TD-01)

**Response 201 (create) / 204 (PATCH append) / 200 (HEAD):** per tus protocol — no custom body.

**Error responses:**
- 413 UPLOAD_SIZE_EXCEEDED: when `Upload-Length` exceeds the 10GB ceiling
- 400 UPLOAD_PROTOCOL_ERROR: malformed tus request (missing/invalid protocol headers)
- 401 UNAUTHORIZED: missing/invalid bearer token

---

#### GET /videos/:id (SI-03.3)

**Response 200:**
- id: string (uuid)
- status: string (`draft` | `processing` | `ready` | `failed`)
- originalFilename: string
- durationSeconds: number | null
- sizeBytes: number | null
- createdAt: string (ISO-8601)

**Error responses:**
- 404 VIDEO_NOT_FOUND: when `id` does not match any video

---

#### GET /videos/:id/stream (SI-03.4)

Redirects to a presigned storage URL supporting `Range` requests for seek-enabled playback (per phase-03-videos/TD-06).

**Response 302:** `Location` header set to a presigned GET URL against the storage object identified by `storageKey`.

**Error responses:**
- 404 VIDEO_NOT_FOUND: when `id` does not match any video
- 409 VIDEO_NOT_READY: when `status != ready`
- 422 VIDEO_PROCESSING_FAILED: when `status == failed`

---

#### GET /videos/:id/download (SI-03.5)

Redirects to a presigned storage URL for full-file download (per phase-03-videos/TD-06).

**Response 302:** `Location` header set to a presigned GET URL against the storage object identified by `storageKey`.

**Error responses:**
- 404 VIDEO_NOT_FOUND: when `id` does not match any video
- 409 VIDEO_NOT_READY: when `status != ready`
- 422 VIDEO_PROCESSING_FAILED: when `status == failed`

### Authorization Matrix

| Endpoint | Anonymous | Authenticated | Owner |
|----------|-----------|---------------|-------|
| ALL /videos/upload{,/*} | ✗ | ✗ | ✓ |
| GET /videos/:id | ✓ | ✓ | ✓ |
| GET /videos/:id/stream | ✓ | ✓ | ✓ |
| GET /videos/:id/download | ✓ | ✓ | ✓ |

Anonymous read access on status/stream/download follows the project's "anonymous users can watch freely" principle (`docs/project-plan.md`); only upload creation/append requires ownership, enforced by the authenticated user's `userId` matching the tus upload's associated `Video.userId`.

### Error Catalog

Error response shape inherited from `phase-02-auth/TD-07` (Custom Domain Exception Filter): `{ statusCode, error, message }`.

| error | HTTP | Trigger |
|-----------|------|---------|
| VIDEO_NOT_FOUND | 404 | `:id` não corresponde a nenhum vídeo |
| VIDEO_NOT_READY | 409 | Stream/download solicitado antes do processamento concluir (`status` ainda `draft` ou `processing`) |
| VIDEO_PROCESSING_FAILED | 422 | Stream/download solicitado após o processamento falhar (`status: failed`) |
| UPLOAD_SIZE_EXCEEDED | 413 | `Upload-Length` do tus excede o limite de 10GB |
| UPLOAD_PROTOCOL_ERROR | 400 | Requisição tus malformada (headers de protocolo ausentes/inválidos) |

### Events/Messages

#### process-video

**Payload:**

```json
{ "videoId": "uuid" }
```

**Producer:** `VideosService` (via `onUploadFinish` hook do tus — per `phase-03-videos/TD-01`, `phase-03-videos/TD-02`)
**Consumer:** `VideoProcessingWorker`, processo Nest separado no mesmo codebase (per `phase-03-videos/TD-07`)
**Trigger:** upload completo (tus `onUploadFinish`) — o vídeo já existe como `draft` (pré-cadastrado no `onUploadCreate`); o job dispara a extração de metadados (ffprobe) e a geração de thumbnail (per `phase-03-videos/TD-03`), e ao final atualiza `status` para `ready` ou `failed` (per `phase-03-videos/TD-08`)
**Delivery semantics:** at-least-once, com retry e backoff exponencial nativos do `pg-boss` (per `phase-03-videos/TD-02`, `phase-03-videos/TD-08`) — esgotamento de tentativas marca `status: failed` + `failureReason`

---

<!-- phase-a-complete -->

## Dependency Map

| SI | Depends on |
|----|------------|
| SI-03.1 — Infra: MinIO + StorageModule | none |
| SI-03.2 — StorageService: URLs assinadas | SI-03.1 |
| SI-03.3 — Entidade Video + migration | none |
| SI-03.4 — VideosModule: fila pg-boss | none |
| SI-03.5 — Upload: protocolo tus + pré-cadastro + enqueue | SI-03.3, SI-03.4 |
| SI-03.6 — Controller: status, stream e download | SI-03.2, SI-03.3 |
| SI-03.7 — Worker: processo Nest separado | SI-03.1, SI-03.4 |
| SI-03.8 — Worker: job process-video | SI-03.2, SI-03.3, SI-03.7 |

**Build order sugerido (topológico):** SI-03.3, SI-03.4, SI-03.1 → SI-03.2, SI-03.7 → SI-03.5, SI-03.6 → SI-03.8.

---

## Deliverables

### SI Checklist

- [x] SI-03.1 — Infra: MinIO + StorageModule
- [x] SI-03.2 — StorageService: URLs assinadas
- [x] SI-03.3 — Entidade Video + migration
- [x] SI-03.4 — VideosModule: fila pg-boss
- [x] SI-03.5 — Upload: protocolo tus + pré-cadastro + enqueue
- [x] SI-03.6 — Controller: status, stream e download
- [x] SI-03.7 — Worker: processo Nest separado
- [x] SI-03.8 — Worker: job process-video

### Test Suites

Executar dentro do container (`nestjs-project/CLAUDE.md`):

```bash
docker compose exec nestjs-api npm test -- --runInBand
docker compose exec nestjs-api npm run test:e2e
docker compose exec nestjs-api npx tsc --noEmit
docker compose exec nestjs-api npm run lint
```

### Definition of Done

- [x] Suíte de testes relevante (unit + integration + e2e) passa para cada SI implementado.
- [x] Suíte completa de testes passa antes de finalizar a fase (`npm test -- --runInBand`: 26 suites/152 testes, confirmado estável em 3 execuções seguidas; `npm run test:e2e`: 5 suites/67 testes).
- [x] `npx tsc --noEmit` compila sem erros.
- [ ] `npm run lint` sem erros — **não cumprido**: ~165 erros pré-existentes no baseline (confirmados via comparação antes/depois das mudanças desta fase, fora do escopo per `CLAUDE.md`); nenhum erro novo de categoria distinta foi introduzido pelos arquivos desta fase.
- [x] `docker compose up -d minio video-worker` sobe os serviços de infra adicionados nesta fase sem erro.
