import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { DelegationEvent } from "@/lib/agent/types";
import { DelegationTimeline } from "./DelegationTimeline";

function event(overrides: Partial<DelegationEvent> = {}): DelegationEvent {
  return {
    delegationId: "call-1",
    connectionId: "conn-1",
    agentName: "Research Agent",
    state: "completed",
    protocol: "streaming",
    detail: "Finished searching",
    remoteText: "Remote answer",
    taskId: "task-1",
    contextId: "context-1",
    skillId: "research",
    ...overrides,
  };
}

describe("DelegationTimeline", () => {
  it("renders a compact streaming lifecycle and collapsed technical details", async () => {
    const user = userEvent.setup();
    render(<DelegationTimeline event={event()} onEditConnection={vi.fn()} />);

    expect(screen.getByText("Research Agent")).toBeInTheDocument();
    expect(screen.getByText("Delegated")).toBeInTheDocument();
    expect(screen.getByText("Working")).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(screen.queryByText("Remote answer")).not.toBeVisible();

    await user.click(screen.getByText("Technical details"));

    expect(screen.getByText("Remote answer")).toBeVisible();
    expect(screen.getByText(/task-1/)).toBeVisible();
    expect(screen.getByText(/context-1/)).toBeVisible();
  });

  it("shows only locally known states for a waiting unary agent", () => {
    render(
      <DelegationTimeline
        event={event({ state: "waiting", protocol: "unary", remoteText: undefined })}
        onEditConnection={vi.fn()}
      />,
    );

    expect(screen.getByText("Delegated")).toBeInTheDocument();
    expect(screen.getByText("Waiting")).toBeInTheDocument();
    expect(screen.queryByText("Working")).not.toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });

  it("offers connection editing for authentication failures", async () => {
    const user = userEvent.setup();
    const onEditConnection = vi.fn();
    render(
      <DelegationTimeline
        event={event({
          state: "failed",
          errorCode: "UNAUTHORIZED",
          detail: "The bearer token was rejected",
        })}
        onEditConnection={onEditConnection}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Edit connection" }));

    expect(onEditConnection).toHaveBeenCalledWith("conn-1");
  });

  it("does not render unexpected credential fields", () => {
    render(
      <DelegationTimeline
        event={{
          ...event(),
          authorization: "Bearer should-not-render",
          cookie: "should-not-render",
        } as DelegationEvent}
        onEditConnection={vi.fn()}
      />,
    );

    expect(screen.queryByText(/should-not-render/)).not.toBeInTheDocument();
  });
});
