import { describe, expect, it } from "vitest";
import type { ConnectionMetadata } from "@/lib/types";
import { createToolName } from "./catalog";
import { buildToolLabels, toolLabel } from "./tool-labels";

function connection(
  id: string,
  cardName?: string,
): ConnectionMetadata {
  return {
    id,
    name: id,
    baseUrl: `https://${id}.example.com`,
    authMode: "none",
    hasToken: false,
    sendBearerTokenOnDiscovery: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    agentCard: cardName
      ? { name: cardName, skills: [] }
      : undefined,
  };
}

describe("tool-labels", () => {
  it("maps the generated tool name back to the agent display name", () => {
    const connections = [connection("conn-a", "Web Search Agent")];
    const labels = buildToolLabels(connections);
    const toolName = createToolName("conn-a", "Web Search Agent", new Set());

    expect(labels[toolName]).toBe("Web Search Agent");
    expect(toolLabel(toolName, labels)).toBe("Web Search Agent");
  });

  it("skips connections without a discovered agent card", () => {
    expect(buildToolLabels([connection("conn-a")])).toEqual({});
  });

  it("resolves distinct labels when two agents share a card name", () => {
    const labels = buildToolLabels([
      connection("conn-a", "Search"),
      connection("conn-b", "Search"),
    ]);

    expect(Object.keys(labels)).toHaveLength(2);
    expect(new Set(Object.values(labels))).toEqual(new Set(["Search"]));
  });

  it("prettifies the embedded slug when the tool is unknown", () => {
    expect(toolLabel("delegate_web_search_agent_a1b2c3d4", {})).toBe(
      "Web Search Agent",
    );
  });

  it("returns the raw name when there is no slug to recover", () => {
    expect(toolLabel("something_else", {})).toBe("Something");
  });
});
