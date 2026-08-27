import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { RemoteAgentResponseCard } from "./RemoteAgentResponse";

describe("RemoteAgentResponseCard", () => {
  it("renders named GitHub-flavored Markdown without executing raw HTML", () => {
    const { container } = render(
      <RemoteAgentResponseCard
        response={{
          delegationId: "call-1",
          connectionId: "conn-1",
          agentName: "Research Agent",
          state: "streaming",
          text: [
            "## Findings",
            "",
            "- One",
            "- Two",
            "",
            "[Source](https://example.com)",
            "",
            "| Item | Result |",
            "| --- | --- |",
            "| KYC | Valid |",
            "",
            "```json",
            '{"ok":true}',
            "```",
            "",
            '<script>window.bad = true</script>',
          ].join("\n"),
        }}
      />,
    );

    const article = screen.getByRole("article", {
      name: "Response from Research Agent",
    });
    expect(within(article).getByRole("heading", { name: "Findings" })).toBeInTheDocument();
    expect(within(article).getByRole("list")).toBeInTheDocument();
    // Streamdown renders links as an interstitial control rather than a bare
    // anchor, so untrusted remote-agent output cannot navigate on one click.
    // The destination is revealed to the user first.
    expect(within(article).getByRole("button", { name: "Source" })).toBeInTheDocument();
    expect(container.querySelector("a")).not.toBeInTheDocument();
    expect(within(article).getByRole("table")).toBeInTheDocument();
    expect(within(article).getByText('{"ok":true}')).toBeInTheDocument();
    expect(container.querySelector("script")).not.toBeInTheDocument();
  });

  it("keeps partial text visible when the remote response fails", () => {
    render(
      <RemoteAgentResponseCard
        response={{
          delegationId: "call-2",
          connectionId: "conn-1",
          agentName: "Research Agent",
          state: "failed",
          text: "Partial **answer**",
        }}
      />,
    );

    expect(screen.getByText("Partial response")).toBeInTheDocument();
    expect(screen.getByText("answer")).toBeInTheDocument();
  });
  it("reveals a link destination before allowing navigation", async () => {
    const user = userEvent.setup();
    render(
      <RemoteAgentResponseCard
        response={{
          delegationId: "call-1",
          connectionId: "conn-1",
          agentName: "Research Agent",
          state: "complete",
          text: "[Source](https://example.com/report)",
        }}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Source" }));

    expect(screen.getByText(/https:\/\/example\.com\/report/)).toBeInTheDocument();
  });
});
