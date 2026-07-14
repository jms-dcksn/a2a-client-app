import { render, screen, within } from "@testing-library/react";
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
    expect(within(article).getByRole("link", { name: "Source" })).toHaveAttribute(
      "rel",
      expect.stringContaining("noopener"),
    );
    expect(within(article).getByRole("table")).toBeInTheDocument();
    expect(within(article).getByText('{"ok":true}')).toBeInTheDocument();
    expect(article.querySelector("pre code")).toHaveClass("bg-transparent", "text-inherit");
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
});
