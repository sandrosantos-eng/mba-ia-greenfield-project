// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import { SubscribeButton } from "../subscribe-button";

describe("<SubscribeButton />", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders only the subscribers count when anonymous", () => {
    render(
      <SubscribeButton nickname="alice" isLoggedIn={false} initialSubscribersCount={5} />
    );

    expect(screen.getByText("5 inscritos")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("subscribes and increments the count when clicked while logged in", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => ({ subscribed: false }) })
      .mockResolvedValueOnce({ ok: true });

    render(
      <SubscribeButton nickname="alice" isLoggedIn={true} initialSubscribersCount={5} />
    );

    const button = await screen.findByRole("button", { name: "Inscrever-se" });
    await userEvent.click(button);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Inscrito" })).toBeInTheDocument()
    );
    expect(screen.getByText("6 inscritos")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/channels/alice/subscribe",
      expect.objectContaining({ method: "POST" })
    );
  });
});
