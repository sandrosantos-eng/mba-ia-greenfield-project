// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";

const { pushMock, hookState } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  hookState: {
    status: "idle" as string,
    progress: 0,
    videoId: null as string | null,
    error: null as string | null,
    start: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock("@/lib/videos/use-video-upload", () => ({
  useVideoUpload: () => hookState,
}));

import { UploadForm } from "../upload-form";

describe("<UploadForm />", () => {
  beforeEach(() => {
    pushMock.mockClear();
    hookState.status = "idle";
    hookState.progress = 0;
    hookState.videoId = null;
    hookState.error = null;
    hookState.start.mockClear();
  });

  it("enables the submit button only after a file is selected, then calls start()", async () => {
    const user = userEvent.setup();
    render(<UploadForm />);

    const submit = screen.getByRole("button", { name: /enviar vídeo/i });
    expect(submit).toBeDisabled();

    const file = new File(["content"], "video.mp4", { type: "video/mp4" });
    const input = screen.getByLabelText("Vídeo") as HTMLInputElement;
    await user.upload(input, file);

    expect(submit).toBeEnabled();
    await user.click(submit);

    expect(hookState.start).toHaveBeenCalledWith(file);
  });

  it("shows a progress bar while uploading", () => {
    hookState.status = "uploading";
    hookState.progress = 42;
    render(<UploadForm />);

    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "42");
  });

  it("shows an error alert on failure", () => {
    hookState.status = "error";
    hookState.error = "Upload failed";
    render(<UploadForm />);

    expect(screen.getByRole("alert")).toHaveTextContent("Upload failed");
  });

  it("navigates to /videos/[id] on success", async () => {
    hookState.status = "success";
    hookState.videoId = "video-123";
    render(<UploadForm />);

    await waitFor(() =>
      expect(pushMock).toHaveBeenCalledWith("/videos/video-123")
    );
  });
});
