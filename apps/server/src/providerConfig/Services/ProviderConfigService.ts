/**
 * Provider Configuration Service
 *
 * Provides provider configuration, API key management, and model listings.
 * Based on opencode/kilocode provider implementations.
 *
 * @module ProviderConfigService
 */
import { Effect, Layer, ServiceMap } from "effect";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import path from "path";
import type { ProviderInfo, ProviderHealthStatus } from "./types";
import { BUNDLED_PROVIDERS, getProviderDef, DEFAULT_HEADERS } from "./types";
import { getProviderModels } from "../Loaders/providerModels";
import { getModelsDevModels, getModelsDevProviderIds, getModelsDevProviderDef, invalidateModelsDevCache } from "../Loaders/modelsDevFetcher";

export interface ProviderConfigServiceShape {
  readonly listProviders: () => Effect.Effect<ProviderInfo[]>;
  readonly getProvider: (providerId: string) => Effect.Effect<ProviderInfo | undefined>;
  readonly setApiKey: (providerId: string, apiKey: string) => Effect.Effect<boolean>;
  readonly removeProvider: (providerId: string) => Effect.Effect<boolean>;
  readonly healthCheck: (providerId: string) => Effect.Effect<ProviderHealthStatus>;
  readonly healthCheckAll: () => Effect.Effect<ProviderHealthStatus[]>;
  readonly getApiKeys: () => Effect.Effect<Record<string, string>>;
  readonly getDefaultHeaders: () => Record<string, string>;
  readonly refreshModels: () => Effect.Effect<void>;
}

export class ProviderConfigService extends ServiceMap.Service<
  ProviderConfigService,
  ProviderConfigServiceShape
>()("t3/providerConfig/ProviderConfigService") {
  static readonly layerTest = () =>
    Layer.effect(
      ProviderConfigService,
      Effect.succeed({
        listProviders: () => Effect.succeed([]),
        getProvider: () => Effect.succeed(undefined),
        setApiKey: (_providerId: string, _apiKey: string) => Effect.succeed(true),
        removeProvider: (_providerId: string) => Effect.succeed(false),
        healthCheck: (_providerId: string) =>
          Effect.succeed({
            providerId: "",
            healthy: false,
            error: "Not implemented in test",
            latencyMs: null,
          }),
        healthCheckAll: () => Effect.succeed([]),
        getApiKeys: () => Effect.succeed({}),
        getDefaultHeaders: () => DEFAULT_HEADERS,
        refreshModels: () => Effect.succeed(undefined),
      } satisfies ProviderConfigServiceShape),
    );
}

interface KeyStore {
  version: number;
  keys: Record<string, string>;
}

function getConfigDir(): string {
  const home =
    process.env.T3CODE_HOME || path.join(process.env.HOME || "", ".local", "share", "t3code");
  return path.join(home, "config");
}

function getKeysPath(): string {
  return path.join(getConfigDir(), "provider-keys.json");
}

function loadKeyStore(): KeyStore {
  const keysPath = getKeysPath();
  if (!existsSync(keysPath)) {
    return { version: 1, keys: {} };
  }
  try {
    const raw = readFileSync(keysPath, "utf-8");
    return JSON.parse(raw) as KeyStore;
  } catch {
    return { version: 1, keys: {} };
  }
}

function saveKeyStore(store: KeyStore): void {
  const configDir = getConfigDir();
  mkdirSync(configDir, { recursive: true });
  const keysPath = getKeysPath();
  writeFileSync(keysPath, JSON.stringify(store, null, 2), "utf-8");
}

/**
 * Create ProviderConfigService
 */
function makeProviderConfigService(): Effect.Effect<ProviderConfigServiceShape> {
  /**
   * List all providers with their current status
   */
  const listProvidersBundled = (): ProviderInfo[] => {
    const store = loadKeyStore();
    const providers: ProviderInfo[] = [];
    for (const [, def] of Object.entries(BUNDLED_PROVIDERS)) {
      const hasKey = Boolean(store.keys[def.id]);
      providers.push({
        id: def.id,
        name: def.name,
        source: def.source,
        status: hasKey ? "active" : "inactive",
        apiKeySet: hasKey,
        models: getProviderModels(def.id),
      });
    }
    return providers;
  };

  const listProviders = (): Effect.Effect<ProviderInfo[]> =>
    Effect.tryPromise(async () => {
      const store = loadKeyStore();
      const providers: ProviderInfo[] = [];

      // Bundled model providers (OpenAI, Anthropic, etc.)
      for (const [, def] of Object.entries(BUNDLED_PROVIDERS)) {
        const hasKey = Boolean(store.keys[def.id]);
        // Try models.dev first, fall back to bundled models
        let models = await getModelsDevModels(def.id);
        if (Object.keys(models).length === 0) {
          models = getProviderModels(def.id);
        }
        providers.push({
          id: def.id,
          name: def.name,
          source: def.source,
          status: hasKey ? "active" as const : "inactive" as const,
          apiKeySet: hasKey,
          models,
        });
      }

      // Also include providers from models.dev that aren't in BUNDLED_PROVIDERS
      // BUNDLED_PROVIDERS is keyed by npm package name (e.g. "@ai-sdk/openai"),
      // not by provider id (e.g. "openai"), so we must check against the `id` field.
      const bundledIds = new Set(Object.values(BUNDLED_PROVIDERS).map((d) => d.id));
      const devProviderIds = await getModelsDevProviderIds();
      for (const providerId of devProviderIds) {
        if (bundledIds.has(providerId)) continue;
        const hasKey = Boolean(store.keys[providerId]);
        const models = await getModelsDevModels(providerId);
        if (Object.keys(models).length === 0) continue;
        const devDef = await getModelsDevProviderDef(providerId);
        providers.push({
          id: providerId,
          name: devDef?.name ?? providerId,
          source: "api" as const,
          status: hasKey ? "active" as const : "inactive" as const,
          apiKeySet: hasKey,
          models,
        });
      }

      return providers;
    }).pipe(
      Effect.sandbox,
      Effect.catch(() => Effect.sync(() => listProvidersBundled())),
    );

  /**
   * Get single provider info
   */
  const getProviderBundled = (providerId: string): ProviderInfo | undefined => {
    const def = getProviderDef(providerId);
    if (!def) return undefined;
    const store = loadKeyStore();
    const hasKey = Boolean(store.keys[providerId]);
    return {
      id: def.id,
      name: def.name,
      source: def.source,
      status: hasKey ? "active" : "inactive",
      apiKeySet: hasKey,
      models: getProviderModels(def.id),
    };
  };

  const getProvider = (providerId: string): Effect.Effect<ProviderInfo | undefined> =>
    Effect.tryPromise(async () => {
      const def = getProviderDef(providerId);
      if (!def) return undefined;

      const store = loadKeyStore();
      const hasKey = Boolean(store.keys[providerId]);

      // Try models.dev first, fall back to bundled models
      let models = await getModelsDevModels(def.id);
      if (Object.keys(models).length === 0) {
        models = getProviderModels(def.id);
      }

      return {
        id: def.id,
        name: def.name,
        source: def.source,
        status: hasKey ? "active" as const : "inactive" as const,
        apiKeySet: hasKey,
        models,
      };
    }).pipe(
      Effect.sandbox,
      Effect.catch(() => Effect.sync(() => getProviderBundled(providerId))),
    );

  /**
   * Set API key for a provider
   */
  const setApiKey = (providerId: string, apiKey: string): Effect.Effect<boolean> =>
    Effect.sync(() => {
      // Check if this is a known bundled provider (by id, not npm package key)
      const isBundled = Boolean(getProviderDef(providerId));
      if (!isBundled) {
        // Allow setting keys for unknown providers too (for custom providers)
        // This supports opencode/kilo/pi agent providers that aren't in BUNDLED_PROVIDERS
      }

      const store = loadKeyStore();
      store.keys[providerId] = apiKey;
      saveKeyStore(store);
      return true;
    });

  /**
   * Remove API key for a provider
   */
  const removeProvider = (providerId: string): Effect.Effect<boolean> =>
    Effect.sync(() => {
      const store = loadKeyStore();
      if (store.keys[providerId]) {
        delete store.keys[providerId];
        saveKeyStore(store);
        return true;
      }
      return false;
    });

  /**
   * Health check for a provider
   */
  const healthCheck = (providerId: string): Effect.Effect<ProviderHealthStatus> =>
    Effect.sync(() => {
      const store = loadKeyStore();
      const apiKey = store.keys[providerId];

      if (!apiKey) {
        return {
          providerId,
          healthy: false,
          error: "No API key configured",
          latencyMs: null,
        };
      }

      return {
        providerId,
        healthy: true,
        error: null,
        latencyMs: null,
      };
    });

  /**
   * Health check all providers
   */
  const healthCheckAll = (): Effect.Effect<ProviderHealthStatus[]> =>
    Effect.gen(function* () {
      const results: ProviderHealthStatus[] = [];
      // Use provider IDs (not npm package keys) from BUNDLED_PROVIDERS
      const bundledIds = Object.values(BUNDLED_PROVIDERS).map((d) => d.id);
      // Also include any providers that have API keys set (from models.dev, etc.)
      const store = loadKeyStore();
      const keyedIds = Object.keys(store.keys);
      const allIds = new Set([...bundledIds, ...keyedIds]);
      for (const providerId of allIds) {
        const result = yield* healthCheck(providerId);
        results.push(result);
      }
      return results;
    });

  /**
   * Get all stored API keys (metadata only)
   */
  const getApiKeys = (): Effect.Effect<Record<string, string>> =>
    Effect.sync(() => {
      const store = loadKeyStore();
      const result: Record<string, string> = {};
      for (const [id, key] of Object.entries(store.keys)) {
        if (key) {
          result[id] = "[SET]";
        }
      }
      return result;
    });

  /**
   * Get default headers for provider requests
   */
  const getDefaultHeaders = (): Record<string, string> => DEFAULT_HEADERS;

  const refreshModels = (): Effect.Effect<void> =>
    Effect.sync(() => {
      invalidateModelsDevCache();
    });

  return Effect.succeed({
    listProviders,
    getProvider,
    setApiKey,
    removeProvider,
    healthCheck,
    healthCheckAll,
    getApiKeys,
    getDefaultHeaders,
    refreshModels,
  } satisfies ProviderConfigServiceShape);
}

/**
 * Provider Configuration Service Layer
 */
export const ProviderConfigServiceLive = Layer.effect(
  ProviderConfigService,
  makeProviderConfigService(),
);
