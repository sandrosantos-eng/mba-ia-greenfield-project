import { http, HttpResponse } from "msw";

import type { Category } from "@/lib/api/contracts";
import { env } from "@/lib/env";

export const FIXTURE_CATEGORIES: Category[] = [
  { id: "cat-1111-1111-1111-111111111111", name: "Música", slug: "musica" },
  { id: "cat-2222-2222-2222-222222222222", name: "Jogos", slug: "jogos" },
  { id: "cat-3333-3333-3333-333333333333", name: "Tecnologia", slug: "tecnologia" },
];

export const handlers = [
  // GET /categories
  http.get(`${env.API_URL}/categories`, () => {
    return HttpResponse.json<Category[]>(FIXTURE_CATEGORIES);
  }),
];
