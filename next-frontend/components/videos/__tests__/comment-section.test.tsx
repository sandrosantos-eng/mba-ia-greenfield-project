// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import type { Comment } from "@/lib/api/contracts";
import { CommentSection } from "../comment-section";

const BASE_COMMENT: Comment = {
  id: "c1",
  videoId: "vid-1",
  userId: "user-1",
  parentId: null,
  content: "First comment",
  createdAt: "2026-01-01T00:00:00.000Z",
  likesCount: 0,
  dislikesCount: 0,
};

describe("<CommentSection />", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders existing comments grouped with their replies", () => {
    const reply: Comment = { ...BASE_COMMENT, id: "c2", parentId: "c1", content: "A reply" };
    render(
      <CommentSection
        videoId="vid-1"
        initialComments={[BASE_COMMENT, reply]}
        isLoggedIn={false}
        currentUserId={null}
      />
    );

    expect(screen.getByText("First comment")).toBeInTheDocument();
    expect(screen.getByText("A reply")).toBeInTheDocument();
    expect(screen.getByText("Faça login para comentar.")).toBeInTheDocument();
  });

  it("shows the delete action only for the comment's owner", () => {
    render(
      <CommentSection
        videoId="vid-1"
        initialComments={[BASE_COMMENT]}
        isLoggedIn={true}
        currentUserId="user-1"
      />
    );

    expect(screen.getByRole("button", { name: "Excluir" })).toBeInTheDocument();
  });

  it("does not show the delete action for a different user", () => {
    render(
      <CommentSection
        videoId="vid-1"
        initialComments={[BASE_COMMENT]}
        isLoggedIn={true}
        currentUserId="someone-else"
      />
    );

    expect(screen.queryByRole("button", { name: "Excluir" })).not.toBeInTheDocument();
  });

  it("posts a new top-level comment and refreshes the list", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: true }) // POST /comments
      .mockResolvedValueOnce({ ok: true, json: async () => [BASE_COMMENT] }); // GET refresh

    render(
      <CommentSection
        videoId="vid-1"
        initialComments={[]}
        isLoggedIn={true}
        currentUserId="user-1"
      />
    );

    await userEvent.type(screen.getByPlaceholderText("Escreva um comentário…"), "First comment");
    await userEvent.click(screen.getByRole("button", { name: "Comentar" }));

    await waitFor(() => expect(screen.getByText("First comment")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/videos/vid-1/comments",
      expect.objectContaining({ method: "POST" })
    );
  });
});
