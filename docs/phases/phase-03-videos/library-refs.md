---
libs:
  "@tus/server":
    version: "^2.4.7"
    context7_id: "unavailable — fetched via WebFetch (GitHub raw README) / npm registry, not Context7 MCP"
    fetched_at: "2026-11-09T19:21:56"
  "@tus/s3-store":
    version: "^2.1.0"
    context7_id: "unavailable — fetched via WebFetch (GitHub raw README) / npm registry, not Context7 MCP"
    fetched_at: "2026-11-09T19:21:56"
  "pg-boss":
    version: "^12.38.1"
    context7_id: "unavailable — fetched via WebFetch (GitHub raw README) / npm registry, not Context7 MCP"
    fetched_at: "2026-11-09T19:21:56"
  "fluent-ffmpeg":
    version: "^2.1.3"
    context7_id: "unavailable — fetched via WebFetch (GitHub raw README) / npm registry, not Context7 MCP"
    fetched_at: "2026-11-09T19:21:56"
  "@aws-sdk/client-s3":
    version: "^3.1165.0"
    context7_id: "unavailable — fetched via WebFetch (GitHub raw README) / npm registry, not Context7 MCP"
    fetched_at: "2026-11-09T19:21:56"
  "@aws-sdk/s3-request-presigner":
    version: "^3.1165.0"
    context7_id: "unavailable — fetched via WebFetch (GitHub raw README) / npm registry, not Context7 MCP"
    fetched_at: "2026-11-09T19:21:56"
sources_mtime:
  docs/decisions/technical-decisions-phase-03-videos.md: "2026-11-09T19:08:55"
---

# phase-03-videos — Library Refs

> **Nota de proveniência:** o Context7 MCP não está disponível nesta sessão (ferramentas `mcp__context7__resolve-library-id` / `mcp__context7__query-docs` ausentes). Por decisão explícita do usuário, este cache foi materializado via `WebFetch`/`WebSearch` contra READMEs oficiais no GitHub e o registry do npm (`registry.npmjs.org`). `WebSearch` retornou erro de API nesta sessão; o npm website (`npmjs.com`) bloqueou o fetch com HTTP 403 — os dados abaixo vêm de `raw.githubusercontent.com` (READMEs) e `registry.npmjs.org` (versões). Re-execute este estágio com Context7 disponível caso precise de documentação mais completa/atualizada.

### @tus/server

**Versão:** ^2.4.7 (tus-node-server monorepo, major 2.x — "integra em todos os meta-frameworks e runtimes JS").

**Setup básico:**

```javascript
import { Server } from "@tus/server";
import { S3Store } from "@tus/s3-store";

const tusServer = new Server({
  path: "/files",
  datastore: s3Store, // ver seção @tus/s3-store abaixo
});
```

**Integração com handler HTTP (Express/Nest — rota raw, fora do pipeline normal de DTO/ValidationPipe):**

```javascript
app.all("/files", (req, res) => tusServer.handle(req.raw, res.raw));
app.all("/files/*", (req, res) => tusServer.handle(req.raw, res.raw));
```

No NestJS, isso normalmente é montado via `app.use()` ou um controller com `@All()` que delega ao `tusServer.handle()`, pois o protocolo tus usa verbos HTTP não convencionais (PATCH com `Upload-Offset`, etc.) incompatíveis com o roteamento declarativo padrão de DTOs.

### @tus/s3-store

**Versão:** ^2.1.0.

**Configuração para MinIO (S3-compatible):**

```javascript
import { S3Store } from "@tus/s3-store";

const s3Store = new S3Store({
  partSize: 8 * 1024 * 1024,
  s3ClientConfig: {
    bucket: "videos-bucket",
    region: "us-east-1", // MinIO aceita qualquer valor não-vazio
    endpoint: "http://minio:9000", // nome do serviço Docker Compose, não localhost
    credentials: {
      accessKeyId: process.env.MINIO_ACCESS_KEY,
      secretAccessKey: process.env.MINIO_SECRET_KEY,
    },
    forcePathStyle: true, // necessário para MinIO (path-style em vez de virtual-hosted-style)
  },
});
```

`s3ClientConfig` é passado diretamente ao AWS SDK v3 (`@aws-sdk/client-s3`), então a mesma configuração de client serve tanto para o `S3Store` do tus quanto para operações de streaming/presigned URL da TD-04/TD-06. **Atenção:** MinIO pode ter limites diferentes de partes simultâneas em multipart upload — pode ser necessário ajustar `maxMultipartParts`.

### pg-boss

**Versão:** ^12.38.1. Requer Node 22.12+ e PostgreSQL 13+. Usa `SELECT ... FOR UPDATE SKIP LOCKED` do Postgres para permitir múltiplos workers reivindicando jobs concorrentemente sem bloqueio.

**Instanciação e start:**

```javascript
const { PgBoss } = require('pg-boss');
const boss = new PgBoss('postgres://user:pass@db:5432/streamtube'); // "db" = nome do serviço Compose
await boss.start();
```

**Enviar job (API side, após pré-cadastro do vídeo como rascunho):**

```javascript
const id = await boss.send('process-video', { videoId });
```

**Processar job (worker side, processo Nest separado por TD-07):**

```javascript
await boss.work('process-video', async ([job]) => {
  console.log(`Job ${job.id} recebido:`, job.data);
  // extrair metadata, gerar thumbnail, atualizar status (TD-08)
});
```

Suporta retry automático com backoff exponencial nativamente — cobre a estratégia de retry decidida na TD-08 sem reimplementar backoff na camada de domínio.

### fluent-ffmpeg

**Versão:** ^2.1.3. **Aviso importante da documentação oficial: "This library is no longer maintained and no longer works properly with recent ffmpeg versions."** Requer `ffmpeg` (>= 0.9) e `ffprobe` instalados no sistema/imagem Docker do worker; localiza via `PATH` ou variáveis `FFMPEG_PATH`/`FFPROBE_PATH`.

**Extração de metadata (ffprobe):**

```javascript
ffmpeg.ffprobe('/path/to/video.mp4', function(err, metadata) {
  console.dir(metadata); // duration, formato, codecs, etc.
});
```

**Geração de thumbnail:**

```javascript
ffmpeg('/path/to/video.mp4')
  .screenshots({
    count: 1,
    folder: '/tmp/thumbnails',
    size: '320x240',
  });
```

**Configurar caminho do binário (útil para a imagem Docker multi-stage do worker, per TD-07):**

```javascript
const Ffmpeg = require('fluent-ffmpeg');
Ffmpeg.setFfmpegPath('/usr/bin/ffmpeg');
```

**Advisory para o /implement:** dado o aviso de "no longer maintained", validar durante a implementação se a versão do `ffmpeg` binário instalado na imagem do worker é compatível com os comandos gerados pela lib (testar extração de metadata + thumbnail em CI antes de fechar a Fase 03).

### @aws-sdk/client-s3

**Versão:** ^3.1165.0.

**Instanciação com endpoint customizado (MinIO):**

```javascript
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";

const s3Client = new S3Client({
  region: "us-east-1",
  endpoint: "http://minio:9000", // nome do serviço Compose
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.MINIO_ACCESS_KEY,
    secretAccessKey: process.env.MINIO_SECRET_KEY,
  },
});
```

**Upload/Download:**

```javascript
await s3Client.send(new PutObjectCommand({ Bucket: "videos", Key: key, Body: buffer }));
const data = await s3Client.send(new GetObjectCommand({ Bucket: "videos", Key: key }));
```

Erros incluem `error.$metadata` (request id) útil para debug. Este mesmo client (com `forcePathStyle: true`) deve ser reaproveitado tanto pelo `@tus/s3-store` (TD-01) quanto pelo streaming/presigned URLs (TD-04/TD-06), por decisão da TD-04.

### @aws-sdk/s3-request-presigner

**Versão:** ^3.1165.0.

**Gerar presigned URL:**

```javascript
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";

const command = new GetObjectCommand({ Bucket: "videos", Key: key });
const url = await getSignedUrl(s3Client, command, { expiresIn: 3600 });
```

`expiresIn` é opcional; default 900 segundos (15 min) se omitido. Funciona também com `PutObjectCommand` (útil caso a API precise assinar uploads diretos no futuro). Esta é a base da estratégia de streaming/download decidida na TD-06.
