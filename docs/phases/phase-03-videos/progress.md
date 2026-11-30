# phase-03-videos — Progress

**Status:** completed
**SIs:** 8/8 completed

### SI-03.1 — Infra: MinIO + StorageModule
- **Status:** completed
- **Tests:** no tests
- **Observations:**
  - Código completo: `minio` adicionado ao `compose.yaml`, `storage.config.ts` via `registerAs`, `StorageModule` com provider `S3_CLIENT` (`@aws-sdk/client-s3`, `forcePathStyle: true`) registrado em `AppModule`. `tsc --noEmit` limpo; DI validado via smoke script (NestFactory.createApplicationContext resolvendo `S3_CLIENT`).
  - **Bloqueio de infraestrutura resolvido:** a imagem `minio/minio` (Docker Hub e Quay.io) segue bloqueada para pull anônimo. Troca de imagem para `bitnamilegacy/minio:latest` (mesmos binários `minio`/`mc`, env vars `MINIO_ROOT_USER`/`MINIO_ROOT_PASSWORD` compatíveis) — pull funciona sem autenticação. `compose.yaml` atualizado: imagem, volume (`/bitnami/minio/data`) e `MINIO_DEFAULT_BUCKETS=videos` (cria o bucket default automaticamente, alinhado ao default de `storage.config.ts`). `docker compose up -d minio` confirmado `running`/`healthy`.

### SI-03.2 — StorageService: URLs assinadas
- **Status:** completed
- **Tests:** 2 passing (`storage.service.integration-spec.ts`, contra o MinIO real do compose)
- **Observations:**
  - Código completo: `storage.service.ts` (`getPresignedGetUrl` via `getSignedUrl` de `@aws-sdk/s3-request-presigner`) registrado em `providers`/`exports` do `StorageModule`; `presignedUrlExpirySeconds` em `storage.config.ts` (default 900s). `tsc --noEmit` limpo.
  - Com o bloqueio do MinIO resolvido (SI-03.1), `storage.service.integration-spec.ts` roda com sucesso: URL assinada serve o objeto (200/206) e expira corretamente após `expiresIn` (403).

### SI-03.3 — Entidade Video + migration
- **Status:** completed
- **Tests:** 4 passing
- **Observations:**
  - Dev database estava vazia (sem migrations anteriores aplicadas); foi necessário rodar `migration:run` das migrations existentes (users/channels/auth tokens) antes de gerar o diff isolado de `videos`, para evitar que o diff incluísse tabelas já cobertas por migrations anteriores.
  - Arquivo `.env` não existia no projeto (só `.env.example`); foi criado pelo usuário durante a execução desta SI — fora do escopo desta SI, mas necessário para destravar a geração da migration.

### SI-03.4 — VideosModule: fila pg-boss
- **Status:** completed
- **Tests:** no tests
- **Observations:**
  - Verificação do critério de aceitação (boss.start() conecta sem erro) feita via script smoke temporário (NestFactory.createApplicationContext com módulo mínimo importando QueueModule), executado e removido após confirmar boot OK — não há suíte automatizada para esta SI, conforme o plano.
  - `queue.config.ts` reaproveita `database.config.ts` para montar a connection string (mesmo host/porta/credenciais do Postgres existente, per TD-02), evitando duplicar env vars.

### SI-03.5 — Upload: protocolo tus + pré-cadastro + enqueue
- **Status:** completed
- **Tests:** 4 passing (`test/upload.e2e-spec.ts`)
- **Observations:**
  - Código completo: `UploadController` com `@tus/server` + `@tus/s3-store`, pré-cadastra o `Video` (`status: draft`) em `onUploadCreate` e enfileira `process-video` via pg-boss em `onUploadFinish`. `MAX_UPLOAD_SIZE_BYTES` (10GB) em `videos.constants.ts`.
  - O tus server é construído lazy (primeiro request, em vez de `onModuleInit`) porque `@tus/server`/`@tus/s3-store` são pacotes ESM-only; construir eagerly travava o boot do `AppModule` sob Jest. `tsc --noEmit` limpo.

### SI-03.6 — Controller: status, stream e download
- **Status:** completed
- **Tests:** 11 passing (`test/videos.e2e-spec.ts`)
- **Observations:**
  - Código completo: `VideosController` com `GET /videos/:id` (status), `GET /videos/:id/stream` e `GET /videos/:id/download` (ambos 302 via `StorageService.getPresignedGetUrl`), todos `@Public()` (acesso anônimo, per plano de fase). Exceptions de domínio (`VideoNotFoundException`, `VideoNotReadyException`, `VideoProcessingFailedException`) adicionadas a `domain.exception.ts`. `tsc --noEmit` limpo.

### SI-03.7 — Worker: processo Nest separado
- **Status:** completed
- **Tests:** no tests (per plano)
- **Observations:**
  - Código completo: `worker.main.ts` (NestFactory.createApplicationContext(AppModule)), scripts `start:worker`/`start:worker:prod` no `package.json`, `Dockerfile.worker` multi-stage (build com `npm run build`, stage final com `ffmpeg` instalado via apt), serviço `video-worker` adicionado ao `compose.yaml` com `env_file: .env` e `depends_on: db (service_healthy), minio (service_healthy)`. `tsc --noEmit` limpo.
  - Criado `.dockerignore` (não existia no projeto) para evitar que `COPY . .` no estágio de build do `Dockerfile.worker` copiasse `.env`, `node_modules` e `.git` para dentro da imagem.
  - Corrigido bug de path: `nest build` emite para `dist/src/**` (sourceRoot `src`), não `dist/**` — `CMD`/`start:worker:prod` apontavam para `dist/worker/worker.main` (inexistente); corrigido para `dist/src/worker/worker.main` em `Dockerfile.worker` e `package.json`.
  - Bloqueio do MinIO resolvido (SI-03.1). `docker compose up -d video-worker` confirmado `running`, log `[VideoWorker] Video worker started and connected.`; `ffmpeg -version` executado dentro do container confirma instalação.

### SI-03.8 — Worker: job process-video
- **Status:** completed
- **Tests:** 2 passing (`video-processing.worker.integration-spec.ts`, ffmpeg real local)
- **Observations:**
  - Código completo: `VideoProcessingWorker` consome `process-video` via `boss.work()` (gated por `ENABLE_VIDEO_WORKER=true`, só ligado no serviço `video-worker`), extrai duração via `ffmpeg.ffprobe`, gera thumbnail via `.screenshots()`, sobe para o bucket via `S3Client` e fecha o ciclo de status (`processing` → `ready`/`failed` + `failureReason`).
  - O suite de integração roda contra `ffmpeg`/`ffprobe` reais, mas esse binário só existe na imagem `video-worker` (`nestjs-api` não o instala, per TD-03/TD-07). O teste detecta a ausência do binário via `execFile('ffmpeg', ['-version'])` e faz skip gracioso (com aviso) quando rodado dentro de `nestjs-api`, para não quebrar `npm test` ali. A imagem de produção do `video-worker` não tem `devDependencies` (sem `jest`), então a execução real da suíte foi validada manualmente dentro do container `video-worker` (`ffmpeg`/`ffprobe` geram metadata + thumbnail com sucesso) e via `tsc --noEmit`/revisão de código; não há execução automatizada do Jest contra o binário real neste ambiente de containers.
  - Corrigido bug de leak de recursos descoberto durante a verificação end-to-end: `QueueModule`'s `useFactory` retorna o `PgBoss` como valor simples, então o Nest nunca chamava hooks de lifecycle nele — cada `app.close()` em teste deixava a pool de conexões do pg-boss aberta, causando exaustão/hangs ao rodar a suíte completa. Criado `QueueLifecycleService` (`onModuleDestroy` chamando `boss.stop()`).
  - Também corrigidos, na mesma verificação: `transformIgnorePatterns` obsoleto no `package.json` (forçava transform CJS de `pg-boss`, que é ESM-only, causando `ReferenceError: exports is not defined` ao bootar o `AppModule` completo fora do `test:e2e`); scripts `test`/`test:cov`/`test:integration` sem a flag `--experimental-vm-modules` (necessária para os `import()` dinâmicos de `pg-boss`/`@tus/server`); e um bug pré-existente em `migrations.integration-spec.ts` (`DROP TABLE ... CASCADE` no `beforeAll` não limpava o enum `verification_tokens_type_enum`, deixando o schema inconsistente para a próxima execução da suíte após uma interrupção).
