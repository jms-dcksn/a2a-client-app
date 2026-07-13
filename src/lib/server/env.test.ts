import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_CONNECTION_ID } from "@/lib/defaults";
import {
  getOrchestratorConfig,
  getServerConfig,
  requireCookieSecret,
} from "./env";

const envKeys = [
  "A2A_COOKIE_SECRET",
  "A2A_DEFAULT_AGENT_NAME",
  "A2A_DEFAULT_AGENT_URL",
  "A2A_DEFAULT_AGENT_BEARER_TOKEN",
  "A2A_ORCHESTRATOR_MODEL",
];

const snapshotEnv = () => Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));

const restoreEnv = (snapshot: Record<string, string | undefined>) => {
  for (const key of envKeys) {
    const value = snapshot[key];
    if (value === undefined) {
      delete process.env[key];
      continue;
    }

    process.env[key] = value;
  }
};

describe("env", () => {
  const initialEnv = snapshotEnv();

  afterEach(() => {
    restoreEnv(initialEnv);
  });

  it("reads default agent env values from getServerConfig", () => {
    process.env.A2A_COOKIE_SECRET = "12345678901234567890123456789012";
    process.env.A2A_DEFAULT_AGENT_NAME = "Custom Agent";
    process.env.A2A_DEFAULT_AGENT_URL = "https://agent.example.com";
    process.env.A2A_DEFAULT_AGENT_BEARER_TOKEN = "agent-token";

    expect(getServerConfig()).toEqual({
      cookieSecret: "12345678901234567890123456789012",
      defaultAgent: {
        id: DEFAULT_CONNECTION_ID,
        name: "Custom Agent",
        baseUrl: "https://agent.example.com",
        bearerToken: "agent-token",
      },
    });
  });

  it("throws when the cookie secret is missing", () => {
    delete process.env.A2A_COOKIE_SECRET;

    expect(() => requireCookieSecret()).toThrow(
      "A2A_COOKIE_SECRET is required for token cookies",
    );
  });

  it("returns the configured cookie secret", () => {
    process.env.A2A_COOKIE_SECRET = "12345678901234567890123456789012";

    expect(requireCookieSecret()).toBe("12345678901234567890123456789012");
  });

  it("returns the default orchestration model and execution limits", () => {
    delete process.env.A2A_ORCHESTRATOR_MODEL;

    expect(getOrchestratorConfig()).toEqual({
      model: "openai/gpt-5-mini",
      remoteTimeoutMs: 120_000,
      turnTimeoutMs: 240_000,
      maxSteps: 6,
      maxDelegations: 3,
    });
  });

  it("reads the orchestration model from the environment", () => {
    process.env.A2A_ORCHESTRATOR_MODEL = "anthropic/claude-sonnet-4.6";

    expect(getOrchestratorConfig().model).toBe("anthropic/claude-sonnet-4.6");
  });
});
