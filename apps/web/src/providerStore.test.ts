import { describe, expect, it } from "vitest";
import { getConfiguredAgents, getModelsForAgent } from "./providerStore";
import type { ProviderInfo } from "@t3tools/contracts";

const MOCK_PROVIDERS: ProviderInfo[] = [
  {
    id: "openai",
    name: "OpenAI",
    source: "env",
    status: "active",
    apiKeySet: true,
    models: {
      "gpt-4o": {
        id: "gpt-4o",
        providerID: "openai",
        name: "GPT-4o",
        family: "gpt-4",
        status: "active",
        api: { id: "gpt-4o", url: "", npm: "@ai-sdk/openai" },
        capabilities: {
          temperature: true,
          reasoning: false,
          attachment: true,
          toolcall: true,
          input: { text: true, audio: false, image: true, video: false, pdf: false },
          output: { text: true, audio: false, image: false, video: false, pdf: false },
          interleaved: false,
        },
        cost: { input: 2.5, output: 10, cache: { read: 1.25, write: 0 } },
        limit: { context: 128000, input: null, output: 16384 },
        options: {},
        headers: {},
        release_date: "2024-05-13",
      },
    },
  },
  {
    id: "anthropic",
    name: "Anthropic",
    source: "env",
    status: "inactive",
    apiKeySet: false,
    models: {
      "claude-sonnet-4-20250514": {
        id: "claude-sonnet-4-20250514",
        providerID: "anthropic",
        name: "Claude Sonnet 4",
        family: null,
        status: "active",
        api: { id: "claude-sonnet-4-20250514", url: "", npm: "@ai-sdk/anthropic" },
        capabilities: {
          temperature: true,
          reasoning: false,
          attachment: true,
          toolcall: true,
          input: { text: true, audio: false, image: true, video: false, pdf: false },
          output: { text: true, audio: false, image: false, video: false, pdf: false },
          interleaved: false,
        },
        cost: { input: 3, output: 15, cache: { read: 0.3, write: 3.75 } },
        limit: { context: 200000, input: null, output: 16384 },
        options: {},
        headers: {},
        release_date: "2025-05-14",
      },
    },
  },
];

describe("getConfiguredAgents", () => {
  it("returns all 5 agent kinds", () => {
    const agents = getConfiguredAgents(MOCK_PROVIDERS);
    expect(agents).toHaveLength(5);
    expect(agents.map((a) => a.id)).toEqual(["codex", "claudeAgent", "pi", "opencode", "kilo"]);
  });

  it("all agents are configured when any provider has apiKeySet", () => {
    const agents = getConfiguredAgents(MOCK_PROVIDERS);
    // openai has apiKeySet=true, so all agents are configured
    expect(agents.every((a) => a.configured)).toBe(true);
  });

  it("all agents share the unified model list from all providers", () => {
    const agents = getConfiguredAgents(MOCK_PROVIDERS);
    // 2 models total: gpt-4o + claude-sonnet-4-20250514
    expect(agents[0]?.models).toHaveLength(2);
    expect(agents[0]?.models.map((m) => m.id)).toContain("gpt-4o");
    expect(agents[0]?.models.map((m) => m.id)).toContain("claude-sonnet-4-20250514");
  });

  it("returns all 5 agent kinds even with empty providers", () => {
    const agents = getConfiguredAgents([]);
    expect(agents).toHaveLength(5);
    expect(agents.every((a) => !a.configured)).toBe(true);
  });

  it("no agents configured when no providers have API keys", () => {
    const noKeyProviders = MOCK_PROVIDERS.map((p) => ({ ...p, apiKeySet: false }));
    const agents = getConfiguredAgents(noKeyProviders);
    expect(agents.every((a) => !a.configured)).toBe(true);
  });
});

describe("getModelsForAgent", () => {
  const agents = getConfiguredAgents(MOCK_PROVIDERS);

  it("returns unified models for a valid agent", () => {
    const models = getModelsForAgent(agents, "codex");
    expect(models).toHaveLength(2);
    expect(models.map((m) => m.id)).toContain("gpt-4o");
  });

  it("returns empty array for null agent", () => {
    const models = getModelsForAgent(agents, null);
    expect(models).toEqual([]);
  });

  it("returns empty array for unknown agent", () => {
    const models = getModelsForAgent(agents, "nonexistent");
    expect(models).toEqual([]);
  });
});
