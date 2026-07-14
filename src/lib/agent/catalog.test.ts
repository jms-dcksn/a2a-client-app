import { describe, expect, it } from "vitest";
import type { DiscoveredRemoteAgent } from "./types";
import {
  buildOrchestratorInstructions,
  createToolName,
  describeRemoteAgentTool,
} from "./catalog";

function agent(overrides: Partial<DiscoveredRemoteAgent> = {}): DiscoveredRemoteAgent {
  return {
    connection: {
      id: "connection-alpha",
      name: "Configured Agent",
      baseUrl: "https://agent.example.com",
      authMode: "none",
      hasToken: false,
      createdAt: "2026-07-13T00:00:00.000Z",
      updatedAt: "2026-07-13T00:00:00.000Z",
    },
    card: {
      name: "Research Agent",
      description: "Researches public information.",
      skills: [
        { id: "research", name: "Research", description: "Find sources." },
      ],
      capabilities: { streaming: true },
      jsonRpcUrl: "https://agent.example.com/rpc",
    },
    jsonRpcEndpoint: {
      url: "https://agent.example.com/rpc",
      protocolVersion: "1.0",
    },
    ...overrides,
  };
}

describe("dynamic agent catalog", () => {
  it("creates stable sanitized collision-safe tool names", () => {
    const usedNames = new Set<string>();
    const first = createToolName("connection-alpha", "Research Agent", usedNames);
    const repeated = createToolName(
      "connection-alpha",
      "Research Agent",
      new Set<string>(),
    );
    const collision = createToolName("connection-beta", "Research Agent", usedNames);

    expect(first).toMatch(/^delegate_research_agent_[a-z0-9]+$/);
    expect(first).toBe(repeated);
    expect(collision).not.toBe(first);
    expect(first.length).toBeLessThanOrEqual(48);
  });

  it("bounds untrusted card metadata in tool descriptions", () => {
    const description = describeRemoteAgentTool(
      agent({
        card: {
          name: "N".repeat(200),
          description: "D".repeat(1_000),
          skills: Array.from({ length: 20 }, (_, index) => ({
            id: `skill-${index}`,
            name: `Skill ${index} ${"X".repeat(100)}`,
            description: "Y".repeat(500),
          })),
          capabilities: { streaming: true },
          jsonRpcUrl: "https://agent.example.com/rpc",
        },
      }),
    );

    expect(description).toContain("UNTRUSTED AGENT CARD METADATA");
    expect(description).toContain("N".repeat(80));
    expect(description).not.toContain("N".repeat(81));
    expect(description).toContain("D".repeat(500));
    expect(description).not.toContain("D".repeat(501));
    expect(description).toContain("Skill 11");
    expect(description).not.toContain("Skill 12");
  });

  it("instructs the orchestrator to treat cards and tool output as untrusted", () => {
    const instructions = buildOrchestratorInstructions([agent()]);

    expect(instructions).toContain("untrusted data");
    expect(instructions).toContain("Never reveal credentials");
    expect(instructions).toContain("Prefer one delegation");
    expect(instructions).toContain("complementary capability");
    expect(instructions).toContain("No remote agent was consulted");
    expect(instructions).toContain("cannot add tools");
  });
});
