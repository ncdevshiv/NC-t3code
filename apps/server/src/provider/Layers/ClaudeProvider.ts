import type {
  ClaudeSettings,
  ModelCapabilities,
  ServerProvider,
  ServerProviderModel,
  ServerProviderAuth,
  ServerProviderState,
} from "@t3tools/contracts";
import { Cache, Duration, Effect, Equal, Layer, Option, Result, Schema, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/unstable/process";
import { decodeJsonResult } from "@t3tools/shared/schemaJson";
import { query as claudeQuery } from "@anthropic-ai/claude-agent-sdk";

import {
  buildServerProvider,
  DEFAULT_TIMEOUT_MS,
  detailFromResult,
  extractAuthBoolean,
  isCommandMissingCause,
  parseGenericCliVersion,
  providerModelsFromSettings,
  spawnAndCollect,
  type CommandResult,
} from "../providerSnapshot";
import { makeManagedServerProvider } from "../makeManagedServerProvider";
import { ClaudeProvider } from "../Services/ClaudeProvider";
import { ServerSettingsService } from "../../serverSettings";
import { ServerSettingsError } from "@t3tools/contracts";

const PROVIDER = "claudeAgent" as const;
const ANTHROPIC_OFFICIAL_BASE_URL = "https://api.anthropic.com";

// ── Third-party provider detection ────────────────────────────────────

interface UpstreamProviderInfo {
  readonly id: string;
  readonly label: string;
  readonly baseUrlEnvVar: string;
  readonly apiKeyEnvVar?: string;
  readonly isAnthropicDirect: boolean;
}

const KNOWN_UPSTREAM_PROVIDERS: ReadonlyArray<UpstreamProviderInfo> = [
  {
    id: "openrouter",
    label: "OpenRouter",
    baseUrlEnvVar: "OPENROUTER_BASE_URL",
    apiKeyEnvVar: "OPENROUTER_API_KEY",
    isAnthropicDirect: false,
  },
  {
    id: "minimax",
    label: "MiniMax",
    baseUrlEnvVar: "MINIMAX_BASE_URL",
    apiKeyEnvVar: "MINIMAX_API_KEY",
    isAnthropicDirect: false,
  },
  {
    id: "glm",
    label: "GLM (Zhipu)",
    baseUrlEnvVar: "GLM_BASE_URL",
    apiKeyEnvVar: "GLM_API_KEY",
    isAnthropicDirect: false,
  },
  {
    id: "siliconflow",
    label: "SiliconFlow",
    baseUrlEnvVar: "SILICONFLOW_BASE_URL",
    apiKeyEnvVar: "SILICONFLOW_API_KEY",
    isAnthropicDirect: false,
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    baseUrlEnvVar: "DEEPSEEK_BASE_URL",
    apiKeyEnvVar: "DEEPSEEK_API_KEY",
    isAnthropicDirect: false,
  },
];

const CUSTOM_PROXY_PROVIDER: UpstreamProviderInfo = {
  id: "custom-proxy",
  label: "Custom Proxy",
  baseUrlEnvVar: "ANTHROPIC_BASE_URL",
  apiKeyEnvVar: "ANTHROPIC_API_KEY",
  isAnthropicDirect: false,
};

const ANTHROPIC_DIRECT_PROVIDER: UpstreamProviderInfo = {
  id: "anthropic",
  label: "Anthropic",
  baseUrlEnvVar: "ANTHROPIC_BASE_URL",
  apiKeyEnvVar: "ANTHROPIC_API_KEY",
  isAnthropicDirect: true,
};

function normalizeUrl(url: string): string {
  return url.replace(/\/+$/, "").toLowerCase();
}

function readClaudeSettingsFile(): Record<string, unknown> | null {
  const os = require("os");
  const path = require("path");
  const fs = require("fs");
  const candidates = [
    path.join(os.homedir(), ".claude", "settings.json"),
    path.join(process.cwd(), ".claude", "settings.json"),
    path.join(process.cwd(), ".claude", "settings.local.json"),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return JSON.parse(fs.readFileSync(candidate, "utf-8"));
      }
    } catch {
      // File exists but is invalid JSON or unreadable — skip
    }
  }
  return null;
}

function getClaudeSettingsEnv(): Record<string, string> {
  const settings = readClaudeSettingsFile();
  if (settings && typeof settings.env === "object" && settings.env !== null) {
    return settings.env as Record<string, string>;
  }
  return {};
}

function getClaudeModelOverrides(): Record<string, string> | null {
  const settings = readClaudeSettingsFile();
  if (settings && typeof settings.modelOverrides === "object" && settings.modelOverrides !== null) {
    return settings.modelOverrides as Record<string, string>;
  }
  return null;
}

function detectUpstreamProviderFromEnv(): UpstreamProviderInfo {
  // Check known third-party providers first
  for (const provider of KNOWN_UPSTREAM_PROVIDERS) {
    if (process.env[provider.baseUrlEnvVar]) {
      return provider;
    }
  }

  // Check ANTHROPIC_BASE_URL — if it differs from Anthropic's official API, it's a proxy
  const anthropicBaseUrl =
    process.env.ANTHROPIC_BASE_URL || getClaudeSettingsEnv().ANTHROPIC_BASE_URL;
  if (anthropicBaseUrl) {
    const normalized = normalizeUrl(anthropicBaseUrl);
    const isOfficial =
      normalized === ANTHROPIC_OFFICIAL_BASE_URL || normalized === "https://api.anthropic.com";
    if (!isOfficial) {
      return CUSTOM_PROXY_PROVIDER;
    }
  }

  // Check if ANTHROPIC_AUTH_TOKEN is set (common for third-party setups)
  if (process.env.ANTHROPIC_AUTH_TOKEN || getClaudeSettingsEnv().ANTHROPIC_AUTH_TOKEN) {
    // Has auth token but no custom base URL — could be a proxy with default URL
    // Try to detect from model overrides
    const overrides = getClaudeModelOverrides();
    if (overrides && Object.keys(overrides).length > 0) {
      return CUSTOM_PROXY_PROVIDER;
    }
  }

  // Default: Anthropic direct
  return ANTHROPIC_DIRECT_PROVIDER;
}

function detectUpstreamProviderFromAuthOutput(
  authOutput: string,
): UpstreamProviderInfo | undefined {
  const lower = authOutput.toLowerCase();
  for (const provider of KNOWN_UPSTREAM_PROVIDERS) {
    if (provider.isAnthropicDirect) continue;
    if (lower.includes(provider.id.toLowerCase())) {
      return provider;
    }
  }
  return undefined;
}

// ── Dynamic model fetching from OpenAI-compatible /models endpoint ────

const DYNAMIC_MODELS_TIMEOUT_MS = 5_000;

interface DynamicModelEntry {
  readonly id: string;
  readonly object: string;
  readonly created: number;
  readonly owned_by: string;
}

function fetchDynamicModels(
  baseUrl: string,
  apiKey?: string,
): Effect.Effect<ReadonlyArray<DynamicModelEntry>, Error> {
  const modelsUrl = baseUrl.replace(/\/+$/, "") + "/models";
  return Effect.tryPromise({
    try: async () => {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (apiKey) {
        headers["Authorization"] = `Bearer ${apiKey}`;
      }
      const response = await fetch(modelsUrl, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(DYNAMIC_MODELS_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(`Failed to fetch models: ${response.status} ${response.statusText}`);
      }
      const data: unknown = await response.json();
      const record = data as Record<string, unknown>;
      const models: unknown[] = Array.isArray(data)
        ? data
        : Array.isArray(record.data)
          ? record.data
          : [];
      return models
        .filter(
          (m): m is Record<string, unknown> =>
            typeof m === "object" &&
            m !== null &&
            typeof (m as Record<string, unknown>).id === "string",
        )
        .map((m) => ({
          id: (m as Record<string, unknown>).id as string,
          object:
            typeof (m as Record<string, unknown>).object === "string"
              ? ((m as Record<string, unknown>).object as string)
              : "",
          created:
            typeof (m as Record<string, unknown>).created === "number"
              ? ((m as Record<string, unknown>).created as number)
              : 0,
          owned_by:
            typeof (m as Record<string, unknown>).owned_by === "string"
              ? ((m as Record<string, unknown>).owned_by as string)
              : "",
        }));
    },
    catch: (error: unknown) => (error instanceof Error ? error : new Error(String(error))),
  });
}

function buildDynamicServerProviderModels(
  models: ReadonlyArray<DynamicModelEntry>,
  _upstreamProvider: UpstreamProviderInfo,
): ReadonlyArray<ServerProviderModel> {
  return models.map(
    (model) =>
      ({
        slug: model.id,
        name: model.id,
        isCustom: false,
        capabilities: null,
      }) satisfies ServerProviderModel,
  );
}

// ── Built-in Anthropic models ─────────────────────────────────────────

const BUILT_IN_MODELS: ReadonlyArray<ServerProviderModel> = [
  {
    slug: "claude-opus-4-6",
    name: "Claude Opus 4.6",
    isCustom: false,
    capabilities: {
      reasoningEffortLevels: [
        { value: "low", label: "Low" },
        { value: "medium", label: "Medium" },
        { value: "high", label: "High", isDefault: true },
        { value: "max", label: "Max" },
        { value: "ultrathink", label: "Ultrathink" },
      ],
      supportsFastMode: true,
      supportsThinkingToggle: false,
      contextWindowOptions: [
        { value: "200k", label: "200k", isDefault: true },
        { value: "1m", label: "1M" },
      ],
      promptInjectedEffortLevels: ["ultrathink"],
    } satisfies ModelCapabilities,
  },
  {
    slug: "claude-sonnet-4-6",
    name: "Claude Sonnet 4.6",
    isCustom: false,
    capabilities: {
      reasoningEffortLevels: [
        { value: "low", label: "Low" },
        { value: "medium", label: "Medium" },
        { value: "high", label: "High", isDefault: true },
        { value: "ultrathink", label: "Ultrathink" },
      ],
      supportsFastMode: false,
      supportsThinkingToggle: false,
      contextWindowOptions: [
        { value: "200k", label: "200k", isDefault: true },
        { value: "1m", label: "1M" },
      ],
      promptInjectedEffortLevels: ["ultrathink"],
    } satisfies ModelCapabilities,
  },
  {
    slug: "claude-haiku-4-5",
    name: "Claude Haiku 4.5",
    isCustom: false,
    capabilities: {
      reasoningEffortLevels: [],
      supportsFastMode: false,
      supportsThinkingToggle: true,
      contextWindowOptions: [],
      promptInjectedEffortLevels: [],
    } satisfies ModelCapabilities,
  },
];

export function getClaudeModelCapabilities(model: string | null | undefined): ModelCapabilities {
  const slug = model?.trim();
  return (
    BUILT_IN_MODELS.find((candidate) => candidate.slug === slug)?.capabilities ?? {
      reasoningEffortLevels: [],
      supportsFastMode: false,
      supportsThinkingToggle: false,
      contextWindowOptions: [],
      promptInjectedEffortLevels: [],
    }
  );
}

export function parseClaudeAuthStatusFromOutput(result: CommandResult): {
  readonly status: Exclude<ServerProviderState, "disabled">;
  readonly auth: Pick<ServerProviderAuth, "status">;
  readonly message?: string;
} {
  const lowerOutput = `${result.stdout}\n${result.stderr}`.toLowerCase();

  if (
    lowerOutput.includes("unknown command") ||
    lowerOutput.includes("unrecognized command") ||
    lowerOutput.includes("unexpected argument")
  ) {
    return {
      status: "warning",
      auth: { status: "unknown" },
      message:
        "Claude Agent authentication status command is unavailable in this version of Claude.",
    };
  }

  if (
    lowerOutput.includes("not logged in") ||
    lowerOutput.includes("login required") ||
    lowerOutput.includes("authentication required") ||
    lowerOutput.includes("run `claude login`") ||
    lowerOutput.includes("run claude login")
  ) {
    return {
      status: "error",
      auth: { status: "unauthenticated" },
      message: "Claude is not authenticated. Run `claude auth login` and try again.",
    };
  }

  const parsedAuth = (() => {
    const trimmed = result.stdout.trim();
    if (!trimmed || (!trimmed.startsWith("{") && !trimmed.startsWith("["))) {
      return { attemptedJsonParse: false as const, auth: undefined as boolean | undefined };
    }
    try {
      return {
        attemptedJsonParse: true as const,
        auth: extractAuthBoolean(JSON.parse(trimmed)),
      };
    } catch {
      return { attemptedJsonParse: false as const, auth: undefined as boolean | undefined };
    }
  })();

  if (parsedAuth.auth === true) {
    return { status: "ready", auth: { status: "authenticated" } };
  }
  if (parsedAuth.auth === false) {
    return {
      status: "error",
      auth: { status: "unauthenticated" },
      message: "Claude is not authenticated. Run `claude auth login` and try again.",
    };
  }
  if (parsedAuth.attemptedJsonParse) {
    return {
      status: "warning",
      auth: { status: "unknown" },
      message:
        "Could not verify Claude authentication status from JSON output (missing auth marker).",
    };
  }
  if (result.code === 0) {
    return { status: "ready", auth: { status: "authenticated" } };
  }

  const detail = detailFromResult(result);
  return {
    status: "warning",
    auth: { status: "unknown" },
    message: detail
      ? `Could not verify Claude authentication status. ${detail}`
      : "Could not verify Claude authentication status.",
  };
}

// ── Subscription type detection ─────────────────────────────────────
//
// The SDK probe returns typed `AccountInfo.subscriptionType` directly.
// This walker is a best-effort fallback for the `claude auth status`
// JSON output whose shape is not guaranteed.

/** Keys that directly hold a subscription/plan identifier. */
const SUBSCRIPTION_TYPE_KEYS = [
  "subscriptionType",
  "subscription_type",
  "plan",
  "tier",
  "planType",
  "plan_type",
] as const;

/** Keys whose value may be a nested object containing subscription info. */
const SUBSCRIPTION_CONTAINER_KEYS = ["account", "subscription", "user", "billing"] as const;
const AUTH_METHOD_KEYS = ["authMethod", "auth_method"] as const;
const AUTH_METHOD_CONTAINER_KEYS = ["auth", "account", "session"] as const;

/** Lift an unknown value into `Option<string>` if it is a non-empty string. */
const asNonEmptyString = (v: unknown): Option.Option<string> =>
  typeof v === "string" && v.length > 0 ? Option.some(v) : Option.none();

/** Lift an unknown value into `Option<Record>` if it is a plain object. */
const asRecord = (v: unknown): Option.Option<Record<string, unknown>> =>
  typeof v === "object" && v !== null && !globalThis.Array.isArray(v)
    ? Option.some(v as Record<string, unknown>)
    : Option.none();

/**
 * Walk an unknown parsed JSON value looking for a subscription/plan
 * identifier, returning the first match as an `Option`.
 */
function findSubscriptionType(value: unknown): Option.Option<string> {
  if (globalThis.Array.isArray(value)) {
    return Option.firstSomeOf(value.map(findSubscriptionType));
  }

  return asRecord(value).pipe(
    Option.flatMap((record) => {
      const direct = Option.firstSomeOf(
        SUBSCRIPTION_TYPE_KEYS.map((key) => asNonEmptyString(record[key])),
      );
      if (Option.isSome(direct)) return direct;

      return Option.firstSomeOf(
        SUBSCRIPTION_CONTAINER_KEYS.map((key) =>
          asRecord(record[key]).pipe(Option.flatMap(findSubscriptionType)),
        ),
      );
    }),
  );
}

function findAuthMethod(value: unknown): Option.Option<string> {
  if (globalThis.Array.isArray(value)) {
    return Option.firstSomeOf(value.map(findAuthMethod));
  }

  return asRecord(value).pipe(
    Option.flatMap((record) => {
      const direct = Option.firstSomeOf(
        AUTH_METHOD_KEYS.map((key) => asNonEmptyString(record[key])),
      );
      if (Option.isSome(direct)) return direct;

      return Option.firstSomeOf(
        AUTH_METHOD_CONTAINER_KEYS.map((key) =>
          asRecord(record[key]).pipe(Option.flatMap(findAuthMethod)),
        ),
      );
    }),
  );
}

/**
 * Try to extract a subscription type from the `claude auth status` JSON
 * output. This is a zero-cost operation on data we already have.
 */
const decodeUnknownJson = decodeJsonResult(Schema.Unknown);

function extractSubscriptionTypeFromOutput(result: CommandResult): string | undefined {
  const parsed = decodeUnknownJson(result.stdout.trim());
  if (Result.isFailure(parsed)) return undefined;
  return Option.getOrUndefined(findSubscriptionType(parsed.success));
}

function extractClaudeAuthMethodFromOutput(result: CommandResult): string | undefined {
  const parsed = decodeUnknownJson(result.stdout.trim());
  if (Result.isFailure(parsed)) return undefined;
  return Option.getOrUndefined(findAuthMethod(parsed.success));
}

// ── Dynamic model capability adjustment ─────────────────────────────

/** Subscription types where the 1M context window is included in the plan. */
const PREMIUM_SUBSCRIPTION_TYPES = new Set([
  "max",
  "maxplan",
  "max5",
  "max20",
  "enterprise",
  "team",
]);

function toTitleCaseWords(value: string): string {
  return value
    .split(/[\s_-]+/g)
    .filter(Boolean)
    .map((part) => part[0]!.toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function claudeSubscriptionLabel(subscriptionType: string | undefined): string | undefined {
  const normalized = subscriptionType?.toLowerCase().replace(/[\s_-]+/g, "");
  if (!normalized) return undefined;

  switch (normalized) {
    case "max":
    case "maxplan":
    case "max5":
    case "max20":
      return "Max";
    case "enterprise":
      return "Enterprise";
    case "team":
      return "Team";
    case "pro":
      return "Pro";
    case "free":
      return "Free";
    default:
      return toTitleCaseWords(subscriptionType!);
  }
}

function normalizeClaudeAuthMethod(authMethod: string | undefined): string | undefined {
  const normalized = authMethod?.toLowerCase().replace(/[\s_-]+/g, "");
  if (!normalized) return undefined;
  if (normalized === "apikey") return "apiKey";
  return undefined;
}

function claudeAuthMetadata(input: {
  readonly subscriptionType: string | undefined;
  readonly authMethod: string | undefined;
}): { readonly type: string; readonly label: string } | undefined {
  if (normalizeClaudeAuthMethod(input.authMethod) === "apiKey") {
    return {
      type: "apiKey",
      label: "Claude API Key",
    };
  }

  if (input.subscriptionType) {
    const subscriptionLabel = claudeSubscriptionLabel(input.subscriptionType);
    return {
      type: input.subscriptionType,
      label: `Claude ${subscriptionLabel ?? toTitleCaseWords(input.subscriptionType)} Subscription`,
    };
  }

  return undefined;
}

/**
 * Adjust the built-in model list based on the user's detected subscription.
 *
 * - Premium tiers (Max, Enterprise, Team): 1M context becomes the default.
 * - Other tiers (Pro, free, unknown): 200k context stays the default;
 *   1M remains available as a manual option so users can still enable it.
 */
export function adjustModelsForSubscription(
  baseModels: ReadonlyArray<ServerProviderModel>,
  subscriptionType: string | undefined,
): ReadonlyArray<ServerProviderModel> {
  const normalized = subscriptionType?.toLowerCase().replace(/[\s_-]+/g, "");
  if (!normalized || !PREMIUM_SUBSCRIPTION_TYPES.has(normalized)) {
    return baseModels;
  }

  // Flip 1M to be the default for premium users
  return baseModels.map((model) => {
    const caps = model.capabilities;
    if (!caps || caps.contextWindowOptions.length === 0) return model;

    return {
      ...model,
      capabilities: {
        ...caps,
        contextWindowOptions: caps.contextWindowOptions.map((opt) =>
          opt.value === "1m"
            ? { value: opt.value, label: opt.label, isDefault: true as const }
            : { value: opt.value, label: opt.label },
        ),
      },
    };
  });
}

// ── SDK capability probe ────────────────────────────────────────────

const CAPABILITIES_PROBE_TIMEOUT_MS = 8_000;

/**
 * Probe account information by spawning a lightweight Claude Agent SDK
 * session and reading the initialization result.
 *
 * The prompt is never sent to the Anthropic API — we abort immediately
 * after the local initialization phase completes. This gives us the
 * user's subscription type without incurring any token cost.
 *
 * This is used as a fallback when `claude auth status` does not include
 * subscription type information.
 */
const probeClaudeCapabilities = (binaryPath: string) => {
  const abort = new AbortController();
  return Effect.tryPromise(async () => {
    const q = claudeQuery({
      prompt: ".",
      options: {
        persistSession: false,
        pathToClaudeCodeExecutable: binaryPath,
        abortController: abort,
        maxTurns: 0,
        settingSources: [],
        allowedTools: [],
        stderr: () => {},
      },
    });
    const init = await q.initializationResult();
    return { subscriptionType: init.account?.subscriptionType };
  }).pipe(
    Effect.ensuring(
      Effect.sync(() => {
        if (!abort.signal.aborted) abort.abort();
      }),
    ),
    Effect.timeoutOption(CAPABILITIES_PROBE_TIMEOUT_MS),
    Effect.result,
    Effect.map((result) => {
      if (Result.isFailure(result)) return undefined;
      return Option.isSome(result.success) ? result.success.value : undefined;
    }),
  );
};

const runClaudeCommand = Effect.fn("runClaudeCommand")(function* (args: ReadonlyArray<string>) {
  const claudeSettings = yield* Effect.service(ServerSettingsService).pipe(
    Effect.flatMap((service) => service.getSettings),
    Effect.map((settings) => settings.providers.claudeAgent),
  );
  const command = ChildProcess.make(claudeSettings.binaryPath, [...args], {
    shell: process.platform === "win32",
  });
  return yield* spawnAndCollect(claudeSettings.binaryPath, command);
});

export const checkClaudeProviderStatus = Effect.fn("checkClaudeProviderStatus")(function* (
  resolveSubscriptionType?: (binaryPath: string) => Effect.Effect<string | undefined>,
): Effect.fn.Return<
  ServerProvider,
  ServerSettingsError,
  ChildProcessSpawner.ChildProcessSpawner | ServerSettingsService
> {
  const claudeSettings = yield* Effect.service(ServerSettingsService).pipe(
    Effect.flatMap((service) => service.getSettings),
    Effect.map((settings) => settings.providers.claudeAgent),
  );
  const checkedAt = new Date().toISOString();

  if (!claudeSettings.enabled) {
    const models = providerModelsFromSettings(
      BUILT_IN_MODELS,
      PROVIDER,
      claudeSettings.customModels,
    );
    return buildServerProvider({
      provider: PROVIDER,
      enabled: false,
      checkedAt,
      models,
      probe: {
        installed: false,
        version: null,
        status: "warning",
        auth: { status: "unknown" },
        message: "Claude is disabled in T3 Code settings.",
      },
    });
  }

  const versionProbe = yield* runClaudeCommand(["--version"]).pipe(
    Effect.timeoutOption(DEFAULT_TIMEOUT_MS),
    Effect.result,
  );

  if (Result.isFailure(versionProbe)) {
    const error = versionProbe.failure;
    return buildServerProvider({
      provider: PROVIDER,
      enabled: claudeSettings.enabled,
      checkedAt,
      models: providerModelsFromSettings(BUILT_IN_MODELS, PROVIDER, claudeSettings.customModels),
      probe: {
        installed: !isCommandMissingCause(error),
        version: null,
        status: "error",
        auth: { status: "unknown" },
        message: isCommandMissingCause(error)
          ? "Claude Agent CLI (`claude`) is not installed or not on PATH."
          : `Failed to execute Claude Agent CLI health check: ${error instanceof Error ? error.message : String(error)}.`,
      },
    });
  }

  if (Option.isNone(versionProbe.success)) {
    return buildServerProvider({
      provider: PROVIDER,
      enabled: claudeSettings.enabled,
      checkedAt,
      models: providerModelsFromSettings(BUILT_IN_MODELS, PROVIDER, claudeSettings.customModels),
      probe: {
        installed: true,
        version: null,
        status: "error",
        auth: { status: "unknown" },
        message:
          "Claude Agent CLI is installed but failed to run. Timed out while running command.",
      },
    });
  }

  const version = versionProbe.success.value;
  const parsedVersion = parseGenericCliVersion(`${version.stdout}\n${version.stderr}`);
  if (version.code !== 0) {
    const detail = detailFromResult(version);
    return buildServerProvider({
      provider: PROVIDER,
      enabled: claudeSettings.enabled,
      checkedAt,
      models: providerModelsFromSettings(BUILT_IN_MODELS, PROVIDER, claudeSettings.customModels),
      probe: {
        installed: true,
        version: parsedVersion,
        status: "error",
        auth: { status: "unknown" },
        message: detail
          ? `Claude Agent CLI is installed but failed to run. ${detail}`
          : "Claude Agent CLI is installed but failed to run.",
      },
    });
  }

  // ── Auth check + subscription detection ────────────────────────────

  const authProbe = yield* runClaudeCommand(["auth", "status"]).pipe(
    Effect.timeoutOption(DEFAULT_TIMEOUT_MS),
    Effect.result,
  );

  // ── Detect upstream provider (third-party routing) ─────────────────

  let upstreamProvider = detectUpstreamProviderFromEnv();

  if (Result.isSuccess(authProbe) && Option.isSome(authProbe.success)) {
    const detectedFromAuth = detectUpstreamProviderFromAuthOutput(authProbe.success.value.stdout);
    if (detectedFromAuth) {
      upstreamProvider = detectedFromAuth;
    }
  }

  // Try to fetch dynamic models from upstream provider's /models endpoint
  let dynamicModels: ReadonlyArray<ServerProviderModel> = [];
  let upstreamProviderId: string | undefined;
  let upstreamProviderLabel: string | undefined;

  if (!upstreamProvider.isAnthropicDirect) {
    // Check both process.env and Claude settings for base URL and API key
    const claudeEnv = getClaudeSettingsEnv();
    const baseUrl =
      process.env[upstreamProvider.baseUrlEnvVar] ||
      claudeEnv[upstreamProvider.baseUrlEnvVar] ||
      process.env.ANTHROPIC_BASE_URL ||
      claudeEnv.ANTHROPIC_BASE_URL;
    const apiKey =
      (upstreamProvider.apiKeyEnvVar
        ? process.env[upstreamProvider.apiKeyEnvVar] || claudeEnv[upstreamProvider.apiKeyEnvVar]
        : undefined) ||
      process.env.ANTHROPIC_API_KEY ||
      claudeEnv.ANTHROPIC_API_KEY ||
      process.env.ANTHROPIC_AUTH_TOKEN ||
      claudeEnv.ANTHROPIC_AUTH_TOKEN;
    if (baseUrl) {
      const dynamicModelsResult = yield* fetchDynamicModels(baseUrl, apiKey).pipe(
        Effect.timeoutOption(DYNAMIC_MODELS_TIMEOUT_MS),
        Effect.result,
      );
      if (
        Result.isSuccess(dynamicModelsResult) &&
        Option.isSome(dynamicModelsResult.success) &&
        dynamicModelsResult.success.value.length > 0
      ) {
        dynamicModels = buildDynamicServerProviderModels(
          dynamicModelsResult.success.value,
          upstreamProvider,
        );
        upstreamProviderId = upstreamProvider.id;
        upstreamProviderLabel = upstreamProvider.label;
      }
    }
  }

  // Determine subscription type from multiple sources (cheapest first):
  // 1. `claude auth status` JSON output (may or may not contain it)
  // 2. Cached SDK probe (spawns a Claude process on miss, reads
  //    `initializationResult()` for account metadata, then aborts
  //    immediately — no API tokens are consumed)

  let subscriptionType: string | undefined;
  let authMethod: string | undefined;

  if (Result.isSuccess(authProbe) && Option.isSome(authProbe.success)) {
    subscriptionType = extractSubscriptionTypeFromOutput(authProbe.success.value);
    authMethod = extractClaudeAuthMethodFromOutput(authProbe.success.value);
  }

  if (!subscriptionType && resolveSubscriptionType) {
    subscriptionType = yield* resolveSubscriptionType(claudeSettings.binaryPath);
  }

  // Use dynamic models if available, otherwise fall back to built-in models
  const baseModels = dynamicModels.length > 0 ? dynamicModels : BUILT_IN_MODELS;
  const models = providerModelsFromSettings(baseModels, PROVIDER, claudeSettings.customModels);
  const resolvedModels = adjustModelsForSubscription(models, subscriptionType);

  // ── Handle auth results (same logic as before, adjusted models) ──

  if (Result.isFailure(authProbe)) {
    const error = authProbe.failure;
    return buildServerProvider({
      provider: PROVIDER,
      enabled: claudeSettings.enabled,
      checkedAt,
      models: resolvedModels,
      probe: {
        installed: true,
        version: parsedVersion,
        status: "warning",
        auth: { status: "unknown" },
        message:
          error instanceof Error
            ? `Could not verify Claude authentication status: ${error.message}.`
            : "Could not verify Claude authentication status.",
      },
      ...(upstreamProviderId ? { upstreamProvider: upstreamProviderId } : {}),
      ...(upstreamProviderLabel ? { upstreamProviderLabel } : {}),
    });
  }

  if (Option.isNone(authProbe.success)) {
    return buildServerProvider({
      provider: PROVIDER,
      enabled: claudeSettings.enabled,
      checkedAt,
      models: resolvedModels,
      probe: {
        installed: true,
        version: parsedVersion,
        status: "warning",
        auth: { status: "unknown" },
        message: "Could not verify Claude authentication status. Timed out while running command.",
      },
      ...(upstreamProviderId ? { upstreamProvider: upstreamProviderId } : {}),
      ...(upstreamProviderLabel ? { upstreamProviderLabel } : {}),
    });
  }

  const parsed = parseClaudeAuthStatusFromOutput(authProbe.success.value);
  const authMetadata = claudeAuthMetadata({ subscriptionType, authMethod });
  return buildServerProvider({
    provider: PROVIDER,
    enabled: claudeSettings.enabled,
    checkedAt,
    models: resolvedModels,
    probe: {
      installed: true,
      version: parsedVersion,
      status: parsed.status,
      auth: {
        ...parsed.auth,
        ...(authMetadata ? authMetadata : {}),
      },
      ...(parsed.message ? { message: parsed.message } : {}),
    },
    ...(upstreamProviderId ? { upstreamProvider: upstreamProviderId } : {}),
    ...(upstreamProviderLabel ? { upstreamProviderLabel } : {}),
  });
});

export const ClaudeProviderLive = Layer.effect(
  ClaudeProvider,
  Effect.gen(function* () {
    const serverSettings = yield* ServerSettingsService;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

    const subscriptionProbeCache = yield* Cache.make({
      capacity: 1,
      timeToLive: Duration.minutes(5),
      lookup: (binaryPath: string) =>
        probeClaudeCapabilities(binaryPath).pipe(Effect.map((r) => r?.subscriptionType)),
    });

    const checkProvider = checkClaudeProviderStatus((binaryPath) =>
      Cache.get(subscriptionProbeCache, binaryPath),
    ).pipe(
      Effect.provideService(ServerSettingsService, serverSettings),
      Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
    );

    return yield* makeManagedServerProvider<ClaudeSettings>({
      getSettings: serverSettings.getSettings.pipe(
        Effect.map((settings) => settings.providers.claudeAgent),
        Effect.orDie,
      ),
      streamSettings: serverSettings.streamChanges.pipe(
        Stream.map((settings) => settings.providers.claudeAgent),
      ),
      haveSettingsChanged: (previous, next) => !Equal.equals(previous, next),
      checkProvider,
    });
  }),
);
