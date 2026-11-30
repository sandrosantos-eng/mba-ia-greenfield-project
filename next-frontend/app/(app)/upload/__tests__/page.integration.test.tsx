// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

const { redirectMock, getSessionMock } = vi.hoisted(() => ({
  redirectMock: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
  getSessionMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/auth/session", () => ({ getSession: getSessionMock }));

import UploadPage from "../page";

describe("UploadPage (RSC)", () => {
  beforeEach(() => {
    redirectMock.mockClear();
  });

  it("redirects anonymous users to /login", async () => {
    getSessionMock.mockResolvedValue({ isLoggedIn: false });

    await expect(UploadPage()).rejects.toThrow("NEXT_REDIRECT");
    expect(redirectMock).toHaveBeenCalledWith("/login");
  });

  it("renders the upload form for a logged-in user", async () => {
    getSessionMock.mockResolvedValue({ isLoggedIn: true });

    const element = await UploadPage();
    render(element);

    expect(screen.getAllByText("Enviar vídeo").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Vídeo")).toBeInTheDocument();
  });
});
