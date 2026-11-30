---
subproject: backend
runner: jest+supertest
scope: phase-03-videos
si: SI-03.5
target_file: test/upload.e2e-spec.ts
---

# POST /videos/upload Test Plan

## Application Overview

Endpoint de upload resumível de vídeos (protocolo tus) montado em `ALL /videos/upload*`. Pré-cadastra o vídeo como rascunho na criação (`onUploadCreate`) e enfileira o job de processamento ao concluir (`onUploadFinish`). Requer autenticação JWT e respeita o limite de 10GB por `Upload-Length`.

## Test Scenarios

### 1. Criação do upload

**Setup:** truncar tabela `videos`; bootstrap do módulo de testes (NestJS `Test.createTestingModule(...).compile()`) com `UploadController`, `QueueModule` e `StorageModule` reais (test config).

#### 1.1. cria-video-draft-ao-iniciar-upload

**Covers AC:** #1
**Source:** auto
**Last sync:** 2026-11-09T22:34:11Z

**Steps:**
  1. POST /videos/upload autenticado com header `Upload-Length` ≤ 10GB
    - expect: resposta `201`
    - expect: um registro `Video` é criado no banco com `status: 'draft'` e `userId` do usuário autenticado

#### 1.2. rejeita-upload-acima-do-limite

**Covers AC:** #2
**Source:** auto
**Last sync:** 2026-11-09T22:34:11Z

**Steps:**
  1. POST /videos/upload autenticado com header `Upload-Length` acima de 10GB
    - expect: resposta `413 UPLOAD_SIZE_EXCEEDED`

#### 1.3. rejeita-upload-sem-autenticacao

**Covers AC:** #3
**Source:** auto
**Last sync:** 2026-11-09T22:34:11Z

**Steps:**
  1. POST /videos/upload sem header `Authorization`
    - expect: resposta `401`

### 2. Conclusão do upload

**Setup:** mesmo bootstrap da seção 1; `PgBoss` real com config de teste (per Testing Requirements — Service with configured lib).

#### 2.1. enfileira-job-process-video-ao-concluir

**Covers AC:** #4
**Source:** auto
**Last sync:** 2026-11-09T22:34:11Z

**Steps:**
  1. Completar o upload de um vídeo via protocolo tus (criação + append até `Upload-Offset` igual a `Upload-Length`)
    - expect: hook `onUploadFinish` dispara
    - expect: um job `process-video` com `{ videoId }` correto é enfileirado via `boss.send`
