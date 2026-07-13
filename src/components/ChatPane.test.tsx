import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@/lib/types";
import { ChatPane } from "./ChatPane";

function failedMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "assistant-failed",
    sessionId: "session-1",
    role: "assistant",
    content: "Request failed",
    status: "failed",
    createdAt: "2026-07-09T00:00:00.000Z",
    error: "Request failed",
    ...overrides,
  };
}

describe("ChatPane", () => {
  it("retries a failed assistant message", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn().mockResolvedValue(undefined);

    render(
      <ChatPane
        disabled={false}
        messages={[failedMessage()]}
        onEditConnection={vi.fn()}
        onRetry={onRetry}
        onSend={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(onRetry).toHaveBeenCalledWith("assistant-failed");
  });

  it("offers connection editing for authentication failures", async () => {
    const user = userEvent.setup();
    const onEditConnection = vi.fn();

    render(
      <ChatPane
        disabled={false}
        messages={[failedMessage({ errorCode: "MISSING_TOKEN" })]}
        onEditConnection={onEditConnection}
        onRetry={vi.fn()}
        onSend={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit connection" }));

    expect(onEditConnection).toHaveBeenCalledTimes(1);
  });
});
