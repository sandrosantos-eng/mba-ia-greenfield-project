// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect } from "vitest";

import { VideoDescription } from "../video-description";

describe("<VideoDescription />", () => {
  it("renders nothing when there is no description", () => {
    const { container } = render(<VideoDescription description={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the full description without a toggle when it is short", () => {
    render(<VideoDescription description="A short description." />);
    expect(screen.getByText("A short description.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("truncates a long description and expands it on click", async () => {
    const long = "x".repeat(250);
    render(<VideoDescription description={long} />);

    expect(screen.getByText(/…$/)).toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: /mostrar mais/i });

    await userEvent.click(toggle);

    expect(screen.getByText(long)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /mostrar menos/i })
    ).toBeInTheDocument();
  });
});
