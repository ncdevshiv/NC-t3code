import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  type ProviderInfo,
  type ProviderModel,
  type ProviderKind,
  PROVIDER_DISPLAY_NAMES,
} from "@t3tools/contracts";

/** The canonical agent types (ProviderKind values) */
const AGENT_KINDS: ProviderKind[] = ["codex", "claudeAgent", "pi", "opencode", "kilo"];

/** Agent option derived from a configured provider */
export interface AgentOption {
  id: ProviderKind;
  name: string;
  models: ProviderModel[];
  /** Whether at least one associated provider has an API key set */
  configured: boolean;
}

/** Build a unified model list from all providers */
function buildUnifiedModels(providers: ProviderInfo[]): ProviderModel[] {
  const allModels: ProviderModel[] = [];
  for (const p of providers) {
    allModels.push(...Object.values(p.models ?? {}));
  }
  // Deduplicate by id
  const seen = new Set<string>();
  return allModels.filter((m) => {
    if (seen.has(m.id)) return false;
    seen.add(m.id);
    return true;
  });
}

/** Derive configured agents from provider list — all agents share the same unified model list */
export function getConfiguredAgents(providers: ProviderInfo[]): AgentOption[] {
  const hasAnyKey = providers.some((p) => p.apiKeySet);
  const unifiedModels = buildUnifiedModels(providers);

  return AGENT_KINDS.map((kind) => ({
    id: kind,
    name: PROVIDER_DISPLAY_NAMES[kind] ?? kind,
    models: unifiedModels,
    configured: hasAnyKey,
  }));
}

/** Get models for a given agent */
export function getModelsForAgent(agents: AgentOption[], agentId: string | null): ProviderModel[] {
  if (!agentId) return [];
  return agents.find((a) => a.id === agentId)?.models ?? [];
}

export interface ProviderStoreState {
  currentAgent: string | null;
  currentModel: string | null;
  /** Cached provider list from the server */
  cachedProviders: ProviderInfo[];

  setAgent: (agentId: string) => void;
  setModel: (modelId: string) => void;
  setCachedProviders: (providers: ProviderInfo[]) => void;
  clearProvider: (providerId: string) => void;
  reset: () => void;
}

export const useProviderStore = create<ProviderStoreState>()(
  persist(
    (set) => ({
      currentAgent: null,
      currentModel: null,
      cachedProviders: [],

      setAgent: (agentId) =>
        set({ currentAgent: agentId }),

      setModel: (modelId) =>
        set({ currentModel: modelId }),

      setCachedProviders: (providers) =>
        set({ cachedProviders: providers }),

      /** Clear cached data for a removed provider */
      clearProvider: (providerId) =>
        set((state) => {
          const next = { ...state };
          // Remove the provider from cache
          next.cachedProviders = next.cachedProviders.filter((p) => p.id !== providerId);
          // If no providers have API keys anymore, reset agent/model selection
          if (!next.cachedProviders.some((p) => p.apiKeySet)) {
            next.currentAgent = null;
            next.currentModel = null;
          }
          return next;
        }),

      reset: () =>
        set({ currentAgent: null, currentModel: null }),
    }),
    {
      name: "t3code-provider-store",
      partialize: (state) => ({
        currentAgent: state.currentAgent,
        currentModel: state.currentModel,
      }),
    },
  ),
);
