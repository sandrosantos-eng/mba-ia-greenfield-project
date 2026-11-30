---
subproject: backend
runner: jest+supertest
scope: phase-03-videos
si: SI-03.6
target_file: test/videos.e2e-spec.ts
---

# GET /videos/:id, /stream, /download Test Plan

## Application Overview

Endpoints públicos de consulta e entrega de vídeo (`GET /videos/:id`, `GET /videos/:id/stream`, `GET /videos/:id/download`). Não exigem autenticação — seguem o princípio de "assistir livremente" do projeto. Stream e download redirecionam (`302`) para uma URL assinada contra o storage quando o vídeo está `ready`; retornam `409`/`422` conforme o `status` do vídeo.

## Test Scenarios

### 1. Consulta de status

**Setup:** truncar tabela `videos`; bootstrap do módulo de testes (NestJS `Test.createTestingModule(...).compile()`) com `VideosController` e `StorageModule` reais (test config).

#### 1.1. retorna-404-para-video-inexistente

**Covers AC:** #1
**Source:** auto
**Last sync:** 2026-11-09T22:34:11Z

**Steps:**
  1. GET /videos/:id com um `id` que não corresponde a nenhum vídeo
    - expect: resposta `404 VIDEO_NOT_FOUND`

### 2. Streaming

**Setup:** mesmo bootstrap da seção 1; vídeos seedados com cada `status` (`ready`, `processing`, `failed`).

#### 2.1. redireciona-para-url-assinada-quando-ready

**Covers AC:** #2
**Source:** auto
**Last sync:** 2026-11-09T22:34:11Z

**Steps:**
  1. GET /videos/:id/stream para um vídeo com `status: 'ready'`
    - expect: resposta `302`
    - expect: header `Location` presente, apontando para uma URL assinada contra o `storageKey` do vídeo

#### 2.2. retorna-409-quando-ainda-processando

**Covers AC:** #3
**Source:** auto
**Last sync:** 2026-11-09T22:34:11Z

**Steps:**
  1. GET /videos/:id/stream para um vídeo com `status: 'processing'`
    - expect: resposta `409 VIDEO_NOT_READY`

### 3. Download

**Setup:** mesmo bootstrap da seção 1.

#### 3.1. retorna-422-quando-processamento-falhou

**Covers AC:** #4
**Source:** auto
**Last sync:** 2026-11-09T22:34:11Z

**Steps:**
  1. GET /videos/:id/download para um vídeo com `status: 'failed'`
    - expect: resposta `422 VIDEO_PROCESSING_FAILED`

### 4. Acesso anônimo

**Setup:** mesmo bootstrap da seção 1; nenhum header `Authorization` enviado em nenhuma requisição.

#### 4.1. nao-exige-autenticacao-em-nenhum-endpoint

**Covers AC:** #5
**Source:** auto
**Last sync:** 2026-11-09T22:34:11Z

**Steps:**
  1. GET /videos/:id, GET /videos/:id/stream e GET /videos/:id/download sem header `Authorization`, cada um contra um vídeo com `status` compatível
    - expect: nenhum dos três retorna `401`
