import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CopyButton } from "./CopyButton";

function stubClipboard() {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  return writeText;
}

describe("CopyButton", () => {
  it("writes the text to the clipboard and confirms", async () => {
    const writeText = stubClipboard();
    render(<CopyButton text="hello agent" />);

    await userEvent.click(screen.getByRole("button", { name: "Copy" }));

    expect(writeText).toHaveBeenCalledWith("hello agent");
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("is disabled when there is nothing to copy", () => {
    stubClipboard();
    render(<CopyButton text="" />);

    expect(screen.getByRole("button", { name: "Copy" })).toBeDisabled();
  });

  it("stays quiet when the clipboard rejects", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(<CopyButton text="hello" />);

    await userEvent.click(screen.getByRole("button", { name: "Copy" }));

    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
  });
});
