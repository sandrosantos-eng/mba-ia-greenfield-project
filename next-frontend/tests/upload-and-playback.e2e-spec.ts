import { expect, test } from "./fixtures";

// Upstream is faked server-side by mocks/handlers/videos.ts via
// instrumentation.ts. The tus `POST /videos/upload` fixture always returns
// `X-Video-Id: READY_VIDEO_ID` (mocks/handlers/videos.ts), so the upload
// always navigates to a video whose status is already `ready` — this avoids
// waiting on real processing time in E2E (per TD-03/phase plan OQ note).
const READY_VIDEO_ID = "11111111-1111-1111-1111-111111111111";

test.describe("upload-and-playback", () => {
  test("1.1 login-upload-redirect-playback", async ({ page }) => {
    // 1. Login (session cookie required by /upload, per TD-0x auth gate).
    await page.goto("/login");
    await page.getByLabel("Email address").fill("user@example.com");
    await page.getByLabel("Password", { exact: true }).fill("secret123");

    const loginResponse = page.waitForResponse(
      (r) => r.url().includes("/api/auth/login") && r.request().method() === "POST"
    );
    await page.getByRole("button", { name: "Sign in" }).click();
    await loginResponse;

    await expect
      .poll(async () =>
        (await page.context().cookies()).some((c) => c.name.includes("session"))
      )
      .toBe(true);

    // 2. Navigate to /upload (authenticated route).
    await page.goto("/upload");
    await expect(page.getByLabel("Vídeo")).toBeVisible();

    // 3. Select a small file and submit — tus-js-client talks to the
    // same-origin BFF proxy, which forwards to the (MSW-faked) upstream.
    await page.setInputFiles("#video-file", {
      name: "fixture.mp4",
      mimeType: "video/mp4",
      buffer: Buffer.from("fixture-video-bytes"),
    });

    const submit = page.getByRole("button", { name: /enviar vídeo/i });
    await expect(submit).toBeEnabled();
    await submit.click();

    // 4. Upload completes → redirected to /videos/[id] with the fixture's
    // reserved READY_VIDEO_ID (no intermediate "processing" wait needed).
    await expect(page).toHaveURL(new RegExp(`/videos/${READY_VIDEO_ID}$`), {
      timeout: 15_000,
    });

    // 5. Status is already `ready` → player + download link visible
    // immediately (no polling interval needs to fire). The fixture video has
    // a title set (phase-05-video-viewing redesign: the heading shows
    // `title ?? originalFilename`), so assert on the title rather than the
    // original filename.
    await expect(
      page.getByRole("heading", { name: "Fixture Ready Video" })
    ).toBeVisible();
    await expect(page.locator("video")).toBeVisible();
    await expect(
      page.getByRole("link", { name: /baixar vídeo/i })
    ).toBeVisible();
  });

  test("1.2 upload-sem-sessao-redireciona-para-login", async ({ page }) => {
    // Anonymous access to /upload must redirect (SI-03f.6 acceptance criteria).
    await page.goto("/upload");
    await expect(page).toHaveURL(/\/login$/);
  });
});
