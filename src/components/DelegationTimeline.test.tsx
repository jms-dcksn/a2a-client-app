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
    task: "Find current sources",
    remoteText: "Remote answer",
    taskId: "task-1",
    contextId: "context-1",
    skillId: "research",
    progressStates: ["delegated", "submitted", "working", "artifact", "completed"],
    rawEvents: [{ sequence: 1 }, { sequence: 2 }],
    ...overrides,
  };
}

describe("DelegationTimeline", () => {
  it("renders streaming progress and doubly collapsed raw event history", async () => {
    const user = userEvent.setup();
    render(<DelegationTimeline event={event()} onEditConnection={vi.fn()} />);

    expect(screen.getByText("Research Agent")).toBeInTheDocument();
    const progress = screen.getByRole("progressbar", {
      name: /Research Agent delegation progress: Completed/i,
    });
    expect(progress).toHaveAttribute("aria-valuemin", "0");
    expect(progress).toHaveAttribute("aria-valuemax", "5");
    expect(progress).toHaveAttribute("aria-valuenow", "5");
    expect(screen.getByText("Delegated")).toBeInTheDocument();
    expect(screen.getByText("Submitted")).toBeInTheDocument();
    expect(screen.getByText("Working")).toBeInTheDocument();
    expect(screen.getByText("Artifact")).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(screen.queryByText("Remote answer")).not.toBeInTheDocument();
    expect(screen.queryByText(/"sequence": 1/)).not.toBeInTheDocument();

    await user.click(screen.getByText("Technical details"));

    expect(screen.queryByText("Remote answer")).not.toBeInTheDocument();
    expect(screen.getByText(/Find current sources/)).toBeVisible();
    expect(screen.getByText(/task-1/)).toBeVisible();
    expect(screen.getByText(/context-1/)).toBeVisible();
    expect(screen.queryByText(/"sequence": 1/)).not.toBeInTheDocument();

    await user.click(screen.getByText("Raw A2A events"));

    expect(screen.getByText(/"sequence": 1/)).toBeVisible();
    expect(screen.getByText(/"sequence": 2/)).toBeVisible();
  });

  it("shows only locally known states for a waiting unary agent", () => {
    render(
      <DelegationTimeline
        event={event({
          state: "waiting",
          protocol: "unary",
          remoteText: undefined,
          progressStates: ["delegated", "waiting"],
          rawEvents: undefined,
        })}
        onEditConnection={vi.fn()}
      />,
    );

    expect(screen.getByText("Delegated")).toBeInTheDocument();
    expect(screen.getByText("Waiting")).toBeInTheDocument();
    expect(screen.queryByText("Working")).not.toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
    expect(screen.getByRole("progressbar", {
      name: /Research Agent delegation progress: Waiting/i,
    })).toHaveAttribute("aria-valuenow", "2");
    expect(screen.queryByText("Raw A2A events")).not.toBeInTheDocument();
  });

  it("shows observed progress without fabricating phases before failure", () => {
    render(
      <DelegationTimeline
        event={event({
          state: "failed",
          progressStates: ["delegated", "working", "failed"],
          rawEvents: [{ sequence: 1 }],
        })}
        onEditConnection={vi.fn()}
      />,
    );

    expect(screen.getByRole("progressbar", {
      name: /Research Agent delegation progress: Failed/i,
    })).toHaveAttribute("aria-valuenow", "3");
    expect(screen.getByText("Submitted")).toHaveAttribute("data-status", "complete");
    expect(screen.getByText("Working")).toHaveAttribute("data-status", "complete");
    expect(screen.getByText("Artifact")).toHaveAttribute("data-status", "upcoming");
    expect(screen.getByText("Failed")).toHaveAttribute("data-status", "current");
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
