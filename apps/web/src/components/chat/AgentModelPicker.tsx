import { memo, useState, useMemo, useCallback, useRef, useEffect } from "react";
import { ChevronDownIcon, BotIcon, CpuIcon, SearchIcon, ChevronRightIcon, LockIcon } from "lucide-react";
import { Button } from "../ui/button";
import {
  Menu,
  MenuGroup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuPopup,
  MenuTrigger,
} from "../ui/menu";
import { cn } from "~/lib/utils";
import {
  type ProviderInfo,
  type ProviderModel,
  type ProviderKind,
  PROVIDER_DISPLAY_NAMES,
} from "@t3tools/contracts";

/** The canonical agent types (ProviderKind values) */
const AGENT_KINDS: ProviderKind[] = ["codex", "claudeAgent", "pi", "opencode", "kilo"];

/** A configured agent with its available models */
export interface AgentOption {
  id: ProviderKind;
  name: string;
  models: ProviderModel[];
  /** Whether at least one associated provider has an API key set */
  configured: boolean;
}

interface AgentModelPickerProps {
  providers: ProviderInfo[];
  currentAgent: string | null;
  currentModel: string | null;
  /** When set, thread is active and locked to this provider. Only this provider's models are shown. */
  lockedProvider?: ProviderKind | null;
  compact?: boolean;
  onAgentChange: (agentId: string) => void;
  onModelChange: (modelId: string) => void;
}

/**
 * Build a unified model list from providers with API keys configured.
 * All agents share the same unified model list (agents are provider-agnostic).
 */
function buildAvailableModels(providers: ProviderInfo[]): ProviderModel[] {
  const allModels: ProviderModel[] = [];
  for (const p of providers) {
    // Only include models from providers that have an API key set
    if (p.apiKeySet) {
      allModels.push(...Object.values(p.models ?? {}));
    }
  }
  // Deduplicate by id
  const seen = new Set<string>();
  return allModels.filter((m) => {
    if (seen.has(m.id)) return false;
    seen.add(m.id);
    return true;
  });
}

/** Group models by provider for display */
function groupModelsByProvider(models: ProviderModel[]): Map<string, ProviderModel[]> {
  const groups = new Map<string, ProviderModel[]>();
  for (const m of models) {
    const pid = m.providerID ?? "other";
    const list = groups.get(pid) ?? [];
    list.push(m);
    groups.set(pid, list);
  }
  return groups;
}

/**
 * Build agent options from provider list.
 * All agents share the same unified model list (agents are provider-agnostic).
 */
export function getConfiguredAgents(providers: ProviderInfo[]): AgentOption[] {
  const hasAnyKey = providers.some((p) => p.apiKeySet);
  const availableModels = buildAvailableModels(providers);

  return AGENT_KINDS.map((kind) => ({
    id: kind,
    name: PROVIDER_DISPLAY_NAMES[kind] ?? kind,
    models: availableModels,
    configured: hasAnyKey,
  }));
}

/** Get models for a given agent */
export function getModelsForAgent(agents: AgentOption[], agentId: string | null): ProviderModel[] {
  if (!agentId) return [];
  return agents.find((a) => a.id === agentId)?.models ?? [];
}

export const AgentModelPicker = memo(function AgentModelPicker(props: AgentModelPickerProps) {
  const { providers, currentAgent, currentModel, lockedProvider, compact, onAgentChange, onModelChange } =
    props;

  // Agent picker is disabled when locked to a provider (cannot change agents mid-session)
  const isAgentPickerDisabled = Boolean(lockedProvider);

  const [agentMenuOpen, setAgentMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [expandedProviders, setExpandedProviders] = useState<Set<string>>(new Set());
  const searchInputRef = useRef<HTMLInputElement>(null);

  const agents = useMemo(() => getConfiguredAgents(providers), [providers]);
  const configuredAgents = useMemo(() => agents.filter((a) => a.configured), [agents]);
  const currentAgentData = useMemo(
    () => agents.find((a) => a.id === currentAgent),
    [agents, currentAgent],
  );
  const currentModels = useMemo(
    () => getModelsForAgent(agents, currentAgent),
    [agents, currentAgent],
  );

  // Filter models by search
  const filteredModels = useMemo(() => {
    if (!modelSearch.trim()) return currentModels;
    const q = modelSearch.toLowerCase();
    return currentModels.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        (m.family && m.family.toLowerCase().includes(q)),
    );
  }, [currentModels, modelSearch]);

  // Group filtered models by provider
  const groupedModels = useMemo(() => groupModelsByProvider(filteredModels), [filteredModels]);

  // Provider name lookup
  const providerNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of providers) {
      map.set(p.id, p.name);
    }
    return map;
  }, [providers]);

  // Auto-expand providers when search is active
  useEffect(() => {
    if (modelSearch.trim()) {
      // Expand all providers when searching
      const allProviderIds = Array.from(groupedModels.keys());
      setExpandedProviders(new Set(allProviderIds));
    }
  }, [modelSearch, groupedModels]);

  const toggleProviderExpanded = useCallback((providerId: string) => {
    setExpandedProviders((prev) => {
      const next = new Set(prev);
      if (next.has(providerId)) {
        next.delete(providerId);
      } else {
        next.add(providerId);
      }
      return next;
    });
  }, []);

  const expandAllProviders = useCallback(() => {
    const allProviderIds = Array.from(groupedModels.keys());
    setExpandedProviders(new Set(allProviderIds));
  }, [groupedModels]);

  const collapseAllProviders = useCallback(() => {
    setExpandedProviders(new Set());
  }, []);

  const selectedAgentLabel = currentAgentData?.name ?? "Choose an Agent";
  const selectedModelLabel =
    currentModels.find((m) => m.id === currentModel)?.name ??
    (currentModel ?? "Choose a Model");

  const handleAgentSelect = useCallback(
    (agentId: string) => {
      onAgentChange(agentId);
      setAgentMenuOpen(false);
      // Reset model when agent changes
      const newAgent = agents.find((a) => a.id === agentId);
      if (newAgent && newAgent.models && newAgent.models.length > 0 && newAgent.models[0]) {
        onModelChange(newAgent.models[0].id);
      } else {
        onModelChange("");
      }
    },
    [agents, onAgentChange, onModelChange],
  );

  const handleModelSelect = useCallback(
    (modelId: string) => {
      onModelChange(modelId);
      setModelMenuOpen(false);
      setModelSearch("");
    },
    [onModelChange],
  );

  // Focus search input when model menu opens
  useEffect(() => {
    if (modelMenuOpen) {
      setModelSearch("");
      // Small delay to let the menu render
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [modelMenuOpen]);

  const hasAgent = currentAgent !== null;
  const hasModel = currentModel !== null && currentModel !== "";

  return (
    <div className="flex items-center gap-1 min-w-0">
      {/* Agent Picker */}
      <Menu
        open={agentMenuOpen}
        onOpenChange={(open) => {
          if (isAgentPickerDisabled) {
            setAgentMenuOpen(false);
            return;
          }
          setAgentMenuOpen(open);
        }}
      >
        <MenuTrigger
          render={
            <Button
              size="sm"
              variant="ghost"
              data-chat-agent-picker="true"
              title={isAgentPickerDisabled ? "Thread is active — cannot change agent" : undefined}
              className={cn(
                "min-w-0 justify-start overflow-hidden whitespace-nowrap px-2 text-muted-foreground/70 hover:text-foreground/80 [&_svg]:mx-0",
                compact ? "max-w-36 shrink-0" : "max-w-44 shrink sm:max-w-52 sm:px-3",
                isAgentPickerDisabled && "cursor-not-allowed opacity-70",
              )}
              disabled={isAgentPickerDisabled}
            />
          }
        >
          <span className="flex min-w-0 w-full items-center gap-2 overflow-hidden">
            <BotIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground/70" />
            <span className="min-w-0 flex-1 truncate">
              {hasAgent ? selectedAgentLabel : "Choose an Agent"}
            </span>
            {isAgentPickerDisabled ? (
              <LockIcon aria-hidden="true" className="size-3 shrink-0 text-muted-foreground/50" />
            ) : (
              <ChevronDownIcon aria-hidden="true" className="size-3 shrink-0 opacity-60" />
            )}
          </span>
        </MenuTrigger>
        <MenuPopup align="start">
          <MenuGroup>
            <MenuRadioGroup
              value={currentAgent ?? ""}
              onValueChange={(value) => handleAgentSelect(value)}
            >
              {configuredAgents.map((agent) => (
                <MenuRadioItem
                  key={agent.id}
                  value={agent.id}
                  onClick={() => setAgentMenuOpen(false)}
                >
                  {agent.name}
                </MenuRadioItem>
              ))}
              {configuredAgents.length === 0 && (
                <div className="px-2 py-3 text-xs text-muted-foreground text-center">
                  No configured agents. Add API keys in Settings.
                </div>
              )}
            </MenuRadioGroup>
          </MenuGroup>
        </MenuPopup>
      </Menu>

      {/* Model Picker */}
      <Menu
        open={modelMenuOpen}
        onOpenChange={(open) => {
          if (!hasAgent) {
            setModelMenuOpen(false);
            return;
          }
          setModelMenuOpen(open);
        }}
      >
        <MenuTrigger
          render={
            <Button
              size="sm"
              variant="ghost"
              data-chat-model-picker="true"
              title={!hasAgent ? "Select an agent first" : lockedProvider ? `Models from ${lockedProvider}` : undefined}
              className={cn(
                "min-w-0 justify-start overflow-hidden whitespace-nowrap px-2 text-muted-foreground/70 hover:text-foreground/80 [&_svg]:mx-0",
                compact ? "max-w-36 shrink-0" : "max-w-44 shrink sm:max-w-52 sm:px-3",
                !hasAgent && "opacity-50",
              )}
              disabled={!hasAgent}
            />
          }
        >
          <span className="flex min-w-0 w-full items-center gap-2 overflow-hidden">
            <CpuIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground/70" />
            <span className="min-w-0 flex-1 truncate">
              {hasAgent && hasModel ? selectedModelLabel : "Choose a Model"}
            </span>
            <ChevronDownIcon aria-hidden="true" className="size-3 shrink-0 opacity-60" />
          </span>
        </MenuTrigger>
        <MenuPopup align="start" className="max-h-80 overflow-y-auto">
          {/* Search input */}
          <div className="sticky top-0 z-10 border-b bg-popover px-2 py-1.5">
            <div className="relative">
              <SearchIcon className="absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground/50" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search models..."
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                className="w-full rounded-md border bg-background py-1.5 pl-7 pr-2 text-xs outline-none focus:ring-1 focus:ring-ring"
                onKeyDown={(e) => {
                  // Prevent menu from closing on input keys
                  if (e.key === "Escape") {
                    setModelSearch("");
                    e.stopPropagation();
                  }
                }}
              />
            </div>
            {modelSearch && (
              <p className="mt-1 text-[10px] text-muted-foreground">
                {filteredModels.length} of {currentModels.length} models
              </p>
            )}
          </div>

          <MenuGroup>
            {/* Expand/Collapse All buttons */}
            {groupedModels.size > 1 && !modelSearch && (
              <div className="flex items-center justify-between px-2 py-1.5 border-b border-border/50">
                <span className="text-[10px] text-muted-foreground">
                  {Array.from(groupedModels.entries()).filter(([id]) => expandedProviders.has(id)).length} of {groupedModels.size} providers expanded
                </span>
                <div className="flex gap-1">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      expandAllProviders();
                    }}
                    className="text-[10px] px-1.5 py-0.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                  >
                    Expand all
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      collapseAllProviders();
                    }}
                    className="text-[10px] px-1.5 py-0.5 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                  >
                    Collapse all
                  </button>
                </div>
              </div>
            )}
            <MenuRadioGroup
              value={currentModel ?? ""}
              onValueChange={(value) => handleModelSelect(value)}
            >
              {Array.from(groupedModels.entries()).map(([providerId, models]) => {
                const isExpanded = modelSearch.trim() ? true : expandedProviders.has(providerId);
                return (
                  <div key={providerId}>
                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        toggleProviderExpanded(providerId);
                      }}
                      className="w-full flex items-center justify-between px-2 py-1.5 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground/60 hover:bg-accent/50 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-1">
                        {isExpanded ? (
                          <ChevronDownIcon className="size-3" />
                        ) : (
                          <ChevronRightIcon className="size-3" />
                        )}
                        {providerNameMap.get(providerId) ?? providerId}
                        <span className="text-muted-foreground/40">({models.length})</span>
                      </span>
                    </button>
                    {isExpanded && models.map((model) => (
                      <MenuRadioItem
                        key={model.id}
                        value={model.id}
                        onClick={() => setModelMenuOpen(false)}
                      >
                        {model.name}
                      </MenuRadioItem>
                    ))}
                  </div>
                );
              })}
              {filteredModels.length === 0 && (
                <div className="px-2 py-3 text-xs text-muted-foreground text-center">
                  {modelSearch ? "No models match your search." : "No models available."}
                </div>
              )}
            </MenuRadioGroup>
          </MenuGroup>
        </MenuPopup>
      </Menu>
    </div>
  );
});
