import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ConnectionMetadata } from "@/lib/types";
import { ConnectionModal } from "./ConnectionModal";

function createConnection(overrides: Partial<ConnectionMetadata> = {}): ConnectionMetadata {
  return {
    id: "conn-1",
    name: "Agent One",
    baseUrl: "https://agent-one.example.com",
    authMode: "bearer",
    hasToken: true,
    createdAt: "2026-07-09T00:00:00.000Z",
    updatedAt: "2026-07-09T00:00:00.000Z",
    ...overrides,
  };
}

describe("ConnectionModal", () => {
  it("reinitializes edit state from props without requiring a remount", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSave = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <ConnectionModal connection={createConnection()} onClose={onClose} onSave={onSave} onTest={vi.fn()} open />,
    );

    expect(screen.getByLabelText("Name")).toHaveValue("Agent One");
    expect(screen.getByLabelText("Base URL")).toHaveValue("https://agent-one.example.com");
    expect(screen.getByLabelText("Bearer token")).toHaveAttribute("placeholder", "Encrypted token saved");

    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Dirty draft");
    await user.type(screen.getByLabelText("Bearer token"), "secret-token");

    rerender(
      <ConnectionModal
        connection={createConnection({
          id: "conn-2",
          name: "Agent Two",
          baseUrl: "https://agent-two.example.com",
          hasToken: false,
        })}
        onClose={onClose}
        onSave={onSave}
        onTest={vi.fn()}
        open
      />,
    );

    expect(screen.getByLabelText("Name")).toHaveValue("Agent Two");
    expect(screen.getByLabelText("Base URL")).toHaveValue("https://agent-two.example.com");
    expect(screen.getByLabelText("Bearer token")).toHaveValue("");
    expect(screen.getByLabelText("Bearer token")).toHaveAttribute("placeholder", "");
  });

  it("resets the form when reopening for a new connection and submits the token from form data", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSave = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <ConnectionModal connection={createConnection()} onClose={onClose} onSave={onSave} onTest={vi.fn()} open />,
    );

    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Edited name");
    await user.clear(screen.getByLabelText("Base URL"));
    await user.type(screen.getByLabelText("Base URL"), "https://edited.example.com");

    rerender(<ConnectionModal onClose={onClose} onSave={onSave} onTest={vi.fn()} open={false} />);
    rerender(<ConnectionModal onClose={onClose} onSave={onSave} onTest={vi.fn()} open />);

    expect(screen.getByLabelText("Name")).toHaveValue("");
    expect(screen.getByLabelText("Base URL")).toHaveValue("");
    expect(
      screen.getByRole("checkbox", {
        name: "Send bearer token during Agent Card discovery",
      }),
    ).not.toBeChecked();

    await user.type(screen.getByLabelText("Name"), "Fresh agent");
    await user.type(screen.getByLabelText("Base URL"), "https://fresh.example.com");
    await user.type(screen.getByLabelText("Bearer token"), "fresh-token");
    await user.click(
      screen.getByRole("checkbox", {
        name: "Send bearer token during Agent Card discovery",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onSave).toHaveBeenCalledWith({
      id: undefined,
      name: "Fresh agent",
      baseUrl: "https://fresh.example.com",
      authMode: "bearer",
      bearerToken: "fresh-token",
      sendBearerTokenOnDiscovery: true,
    });
  });

  it("restores the saved discovery authentication setting when editing", () => {
    render(
      <ConnectionModal
        connection={createConnection({
          sendBearerTokenOnDiscovery: true,
        } as Partial<ConnectionMetadata>)}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onTest={vi.fn()}
        open
      />,
    );

    expect(
      screen.getByRole("checkbox", {
        name: "Send bearer token during Agent Card discovery",
      }),
    ).toBeChecked();
  });

  it("keeps the modal open and renders an inline save failure", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSave = vi.fn().mockRejectedValue(new Error("Save failed"));

    render(
      <ConnectionModal connection={createConnection()} onClose={onClose} onSave={onSave} onTest={vi.fn()} open />,
    );

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Save failed");
    expect(screen.getByRole("heading", { name: "Agent connection" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows a successful public discovery test without closing the modal", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onTest = vi.fn().mockResolvedValue({
      name: "Discovered Agent",
      skills: [],
    });

    render(
      <ConnectionModal
        onClose={onClose}
        onSave={vi.fn()}
        onTest={onTest}
        open
      />,
    );

    await user.type(screen.getByLabelText("Name"), "Temporary Agent");
    await user.type(
      screen.getByLabelText("Base URL"),
      "https://temporary.example.com",
    );
    await user.click(screen.getByRole("button", { name: "Test connection" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Connected to Discovered Agent",
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows a public discovery test failure without closing the modal", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onTest = vi.fn().mockRejectedValue(new Error("Discovery failed"));

    render(
      <ConnectionModal
        onClose={onClose}
        onSave={vi.fn()}
        onTest={onTest}
        open
      />,
    );

    await user.type(screen.getByLabelText("Name"), "Temporary Agent");
    await user.type(
      screen.getByLabelText("Base URL"),
      "https://temporary.example.com",
    );
    await user.click(screen.getByRole("button", { name: "Test connection" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Discovery failed");
    expect(onClose).not.toHaveBeenCalled();
  });
});
