import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ConnectionMetadata } from "@/lib/types";
import { AgentCardModal } from "./AgentCardModal";

function createConnection(
  overrides: Partial<ConnectionMetadata> = {},
): ConnectionMetadata {
  return {
    id: "conn-1",
    name: "Weather connection",
    baseUrl: "https://agent.example.com",
    authMode: "none",
    hasToken: false,
    createdAt: "2026-07-09T00:00:00.000Z",
    updatedAt: "2026-07-09T00:00:00.000Z",
    discoveryStatus: "available",
    lastCheckedAt: "2026-07-13T15:30:00.000Z",
    agentCard: {
      name: "Weather Agent",
      description: "Provides weather forecasts.",
      providerName: "Acme",
      version: "1.2.3",
      jsonRpcUrl: "https://agent.example.com/rpc",
      httpJsonUrl: "https://agent.example.com/http",
      skills: [
        {
          id: "forecast-v2",
          name: "Weather forecast",
          description: "Forecast weather",
        },
        { id: "conditions", name: "Current conditions" },
      ],
    },
    rawAgentCard: {
      name: "Weather Agent",
      supportedInterfaces: [
        { url: "https://agent.example.com/rpc", protocolBinding: "JSONRPC" },
        { url: "https://agent.example.com/http", protocolBinding: "HTTP+JSON" },
      ],
    },
    ...overrides,
  };
}

describe("AgentCardModal", () => {
  it("renders discovered details, focuses close, and closes on request", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <AgentCardModal
        connection={createConnection()}
        onClose={onClose}
        onRefresh={vi.fn()}
        open
      />,
    );

    expect(screen.getByRole("dialog", { name: /agent card/i })).toBeInTheDocument();
    expect(screen.getByText("Weather Agent")).toBeInTheDocument();
    expect(screen.getByText("Provides weather forecasts.")).toBeInTheDocument();
    expect(screen.getByText("Acme")).toBeInTheDocument();
    expect(screen.getByText("1.2.3")).toBeInTheDocument();
    expect(screen.getByText("https://agent.example.com/rpc")).toBeInTheDocument();
    expect(screen.getByText("https://agent.example.com/http")).toBeInTheDocument();
    expect(screen.getByText("forecast-v2")).toBeInTheDocument();
    expect(screen.getByText("Weather forecast")).toBeInTheDocument();
    expect(screen.getByText("Forecast weather")).toBeInTheDocument();
    expect(screen.getByText("conditions")).toBeInTheDocument();
    expect(screen.getByText("Current conditions")).toBeInTheDocument();
    expect(screen.getAllByText("Identifier")).toHaveLength(2);
    expect(screen.getByText(/"supportedInterfaces"/)).toBeInTheDocument();

    const closeButton = screen.getByRole("button", { name: "Close" });
    expect(closeButton).toHaveFocus();
    await user.click(closeButton);

    expect(onClose).toHaveBeenCalledOnce();
  });

  it("fetches a missing card and shows pending state", async () => {
    const user = userEvent.setup();
    const connection = createConnection({
      agentCard: undefined,
      rawAgentCard: undefined,
      discoveryStatus: "not_checked",
      lastCheckedAt: undefined,
    });
    const onRefresh = vi.fn(
      () => new Promise<never>(() => undefined),
    );

    render(
      <AgentCardModal
        connection={connection}
        onClose={vi.fn()}
        onRefresh={onRefresh}
        open
      />,
    );

    expect(
      screen.getByText("No agent card has been discovered for this connection."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Fetch agent card" }));

    expect(onRefresh).toHaveBeenCalledWith(connection);
    expect(screen.getByRole("button", { name: "Fetching..." })).toBeDisabled();
  });

  it("keeps the dialog open and enables retry after refresh fails", async () => {
    const user = userEvent.setup();
    const onRefresh = vi.fn().mockRejectedValue(new Error("Discovery failed"));

    render(
      <AgentCardModal
        connection={createConnection({ agentCard: undefined, rawAgentCard: undefined })}
        onClose={vi.fn()}
        onRefresh={onRefresh}
        open
      />,
    );

    await user.click(screen.getByRole("button", { name: "Fetch agent card" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Discovery failed");
    expect(screen.getByRole("dialog", { name: /agent card/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fetch agent card" })).toBeEnabled();
  });

  it("explains when the normalized card has no raw JSON", () => {
    render(
      <AgentCardModal
        connection={createConnection({ rawAgentCard: undefined })}
        onClose={vi.fn()}
        onRefresh={vi.fn()}
        open
      />,
    );

    expect(
      screen.getByText("Refresh to capture the raw agent card."),
    ).toBeInTheDocument();
  });

  it("clears stale refresh errors when the connection changes", async () => {
    const user = userEvent.setup();
    const onRefresh = vi.fn().mockRejectedValue(new Error("Discovery failed"));
    const firstConnection = createConnection({
      agentCard: undefined,
      rawAgentCard: undefined,
    });

    const { rerender } = render(
      <AgentCardModal
        connection={firstConnection}
        onClose={vi.fn()}
        onRefresh={onRefresh}
        open
      />,
    );

    await user.click(screen.getByRole("button", { name: "Fetch agent card" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Discovery failed");

    rerender(
      <AgentCardModal
        connection={createConnection({ id: "conn-2", name: "Second connection" })}
        onClose={vi.fn()}
        onRefresh={onRefresh}
        open
      />,
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    rerender(
      <AgentCardModal
        connection={firstConnection}
        onClose={vi.fn()}
        onRefresh={onRefresh}
        open
      />,
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("renders nothing when closed or no connection is supplied", () => {
    const { rerender } = render(
      <AgentCardModal
        connection={createConnection()}
        onClose={vi.fn()}
        onRefresh={vi.fn()}
        open={false}
      />,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    rerender(
      <AgentCardModal
        onClose={vi.fn()}
        onRefresh={vi.fn()}
        open
      />,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
