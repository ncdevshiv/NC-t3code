/**
 * Models.dev Live Fetcher
 *
 * Fetches provider and model definitions from the models.dev API
 * (https://models.dev/api.json) and maps them to the internal
 * ProviderModel/ProviderInfo types used by t3code.
 *
 * This replaces the hardcoded model definitions in providerModels.ts
 * with live data from models.dev, ensuring model lists are always
 * up-to-date without manual maintenance.
 *
 * @module modelsDevFetcher
 */
import type { ProviderModel } from "@t3tools/contracts";

const MODELS_DEV_URL = "https://models.dev/api.json";

// ============================================================================
// models.dev API response types
// ============================================================================

interface ModelsDevModality {
  input: string[];
  output: string[];
}

interface ModelsDevCost {
  input: number;
  output: number;
  cache_read?: number;
  cache_write?: number;
  reasoning?: number;
  input_audio?: number;
  output_audio?: number;
}

interface ModelsDevLimit {
  context: number;
  output: number;
  input?: number | null;
}

interface ModelsDevModel {
  id: string;
  name: string;
  family?: string;
  attachment?: boolean;
  reasoning?: boolean;
  tool_call?: boolean;
  temperature?: boolean;
  knowledge?: string;
  release_date?: string;
  last_updated?: string;
  modalities?: ModelsDevModality;
  open_weights?: boolean;
  cost?: ModelsDevCost;
  limit?: ModelsDevLimit;
  structured_output?: boolean;
  interleaved?: boolean | { field: string };
}

interface ModelsDevProvider {
  id: string;
  name: string;
  env: string[];
  npm: string;
  api?: string;
  doc?: string;
  models: Record<string, ModelsDevModel>;
}

type ModelsDevResponse = Record<string, ModelsDevProvider>;

// ============================================================================
// Mapping helpers
// ============================================================================

function mapInputModalities(modalities: ModelsDevModality | undefined): ProviderModel["capabilities"]["input"] {
  if (!modalities) return { text: true, audio: false, image: false, video: false, pdf: false };
  return {
    text: modalities.input.includes("text"),
    audio: modalities.input.includes("audio"),
    image: modalities.input.includes("image"),
    video: modalities.input.includes("video"),
    pdf: modalities.input.includes("pdf"),
  };
}

function mapOutputModalities(modalities: ModelsDevModality | undefined): ProviderModel["capabilities"]["output"] {
  if (!modalities) return { text: true, audio: false, image: false, video: false, pdf: false };
  return {
    text: modalities.output.includes("text"),
    audio: modalities.output.includes("audio"),
    image: modalities.output.includes("image"),
    video: modalities.output.includes("video"),
    pdf: modalities.output.includes("pdf"),
  };
}

function mapInterleaved(
  raw: boolean | { field: string } | undefined,
): ProviderModel["capabilities"]["interleaved"] {
  if (!raw) return false;
  if (typeof raw === "object" && "field" in raw) {
    const field = raw.field as string;
    if (field === "reasoning_content" || field === "reasoning_details") {
      return { field };
    }
    return { field: "reasoning_content" };
  }
  return false;
}

function mapCost(cost: ModelsDevCost | undefined): ProviderModel["cost"] {
  if (!cost) {
    return { input: 0, output: 0, cache: { read: 0, write: 0 } };
  }
  return {
    input: cost.input,
    output: cost.output,
    cache: {
      read: cost.cache_read ?? 0,
      write: cost.cache_write ?? 0,
    },
  };
}

function mapLimit(limit: ModelsDevLimit | undefined): ProviderModel["limit"] {
  if (!limit) {
    return { context: 0, input: null, output: 0 };
  }
  return {
    context: limit.context,
    input: limit.input ?? null,
    output: limit.output,
  };
}

function mapStatus(model: ModelsDevModel): ProviderModel["status"] {
  const date = model.release_date ?? "";
  if (date.includes("preview") || date.includes("beta")) return "beta";
  if (date.includes("deprecated")) return "deprecated";
  return "active";
}

function mapModelsDevModel(
  model: ModelsDevModel,
  providerId: string,
  npmPackage: string,
  apiBase: string | undefined,
): ProviderModel {
  return {
    id: model.id,
    providerID: providerId,
    name: model.name,
    family: model.family ?? model.id.split("-")[0] ?? "",
    status: mapStatus(model),
    api: {
      id: model.id,
      url: apiBase ?? "",
      npm: npmPackage,
    },
    capabilities: {
      temperature: model.temperature ?? false,
      reasoning: model.reasoning ?? false,
      attachment: model.attachment ?? false,
      toolcall: model.tool_call ?? false,
      input: mapInputModalities(model.modalities),
      output: mapOutputModalities(model.modalities),
      interleaved: mapInterleaved(model.interleaved),
    },
    cost: mapCost(model.cost),
    limit: mapLimit(model.limit),
    options: {},
    headers: {},
    release_date: model.release_date ?? "",
  };
}

// ============================================================================
// Cache
// ============================================================================

interface CachedData {
  fetchedAt: number;
  providers: Record<string, Record<string, ProviderModel>>;
  providerDefs: Record<string, { name: string; env: string[]; npm: string; api?: string; doc?: string }>;
}

const CACHE_TTL_MS = 30 * 60 * 1_000; // 30 minutes

let cache: CachedData | null = null;
/** Pending fetch promise — prevents concurrent duplicate fetches (race condition fix) */
let pendingFetch: Promise<CachedData> | null = null;

// ============================================================================
// Public API
// ============================================================================

/**
 * Fetch provider and model data from models.dev API.
 * Results are cached for 30 minutes.
 * Concurrent calls share a single in-flight fetch (dedup).
 */
export async function fetchModelsDev(): Promise<CachedData> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) {
    return cache;
  }

  // Dedup: if a fetch is already in flight, reuse it
  if (pendingFetch) return pendingFetch;

  pendingFetch = (async () => {
    try {
      const response = await fetch(MODELS_DEV_URL, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(15_000),
      });

      if (!response.ok) {
        throw new Error(`models.dev API returned ${response.status}: ${response.statusText}`);
      }

      const data: ModelsDevResponse = await response.json() as ModelsDevResponse;

      const providers: Record<string, Record<string, ProviderModel>> = {};
      const providerDefs: CachedData["providerDefs"] = {};

      for (const [, provider] of Object.entries(data)) {
        const providerId = provider.id;
        const npmPackage = provider.npm;
        const apiBase = provider.api;

        const def: { name: string; env: string[]; npm: string; api?: string; doc?: string } = {
          name: provider.name,
          env: provider.env,
          npm: npmPackage,
        };
        if (apiBase) def.api = apiBase;
        if (provider.doc) def.doc = provider.doc;
        providerDefs[providerId] = def;

        const models: Record<string, ProviderModel> = {};
        for (const [modelId, model] of Object.entries(provider.models)) {
          // Skip embedding models: temperature=false + tool_call=false indicates non-generative
          if (model.temperature === false && model.tool_call === false) {
            continue;
          }
          // Skip models with no text output (TTS, image-generation, etc.)
          if (model.modalities && !model.modalities.output.includes("text")) {
            continue;
          }
          models[modelId] = mapModelsDevModel(model, providerId, npmPackage, apiBase);
        }
        providers[providerId] = models;
      }

      cache = { fetchedAt: Date.now(), providers, providerDefs };
      return cache;
    } finally {
      pendingFetch = null;
    }
  })();

  return pendingFetch;
}

/**
 * Get models for a specific provider from models.dev.
 * Falls back to empty object if fetch fails or provider not found.
 */
export async function getModelsDevModels(providerId: string): Promise<Record<string, ProviderModel>> {
  try {
    const data = await fetchModelsDev();
    return data.providers[providerId] ?? {};
  } catch {
    return {};
  }
}

/**
 * Get all provider IDs from models.dev.
 */
export async function getModelsDevProviderIds(): Promise<string[]> {
  try {
    const data = await fetchModelsDev();
    return Object.keys(data.providerDefs);
  } catch {
    return [];
  }
}

/**
 * Get provider definition from models.dev.
 */
export async function getModelsDevProviderDef(
  providerId: string,
): Promise<{ name: string; env: string[]; npm: string; api?: string; doc?: string } | undefined> {
  try {
    const data = await fetchModelsDev();
    return data.providerDefs[providerId];
  } catch {
    return undefined;
  }
}

/**
 * Invalidate the cache, forcing a fresh fetch on next call.
 */
export function invalidateModelsDevCache(): void {
  cache = null;
  pendingFetch = null;
}
