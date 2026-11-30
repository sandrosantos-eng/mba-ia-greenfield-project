// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import { VideoReactions } from "../video-reactions";

describe("<VideoReactions />", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders disabled buttons with counts when anonymous (no my-reaction fetch)", () => {
    render(
      <VideoReactions
        videoId="vid-1"
        isLoggedIn={false}
        initialLikesCount={3}
        initialDislikesCount={1}
      />
    );

    expect(screen.getByRole("button", { name: /👍 3/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /👎 1/ })).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetches the current reaction on mount and highlights it when logged in", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ type: "like" }),
    });

    render(
      <VideoReactions
        videoId="vid-1"
        isLoggedIn={true}
        initialLikesCount={3}
        initialDislikesCount={1}
      />
    );

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /👍 3/ })).toHaveAttribute(
        "aria-pressed",
        "true"
      )
    );
  });

  it("toggles like off and decrements the count on a second click", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => ({ type: "like" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) });

    render(
      <VideoReactions
        videoId="vid-1"
        isLoggedIn={true}
        initialLikesCount={3}
        initialDislikesCount={1}
      />
    );

    const likeButton = screen.getByRole("button", { name: /👍/ });
    await waitFor(() => expect(likeButton).toHaveAttribute("aria-pressed", "true"));

    await userEvent.click(likeButton);

    await waitFor(() => expect(screen.getByRole("button", { name: /👍 2/ })).toBeInTheDocument());
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/videos/vid-1/reactions",
      expect.objectContaining({ method: "POST" })
    );
  });
});
