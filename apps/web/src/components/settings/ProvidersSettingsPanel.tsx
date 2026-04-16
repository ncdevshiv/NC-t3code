import { type ReactNode, useCallback, useEffect, useState } from "react";
import {
  KeyIcon,
  CheckCircleIcon,
  XCircleIcon,
  LoaderIcon,
  PlusIcon,
  TrashIcon,
  RefreshCwIcon,
  PencilIcon,
  ChevronDownIcon,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { Input } from "~/components/ui/input";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "~/components/ui/dialog";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsiblePanel,
} from "~/components/ui/collapsible";
import { toastManager } from "~/components/ui/toast";
import { ensureNativeApi } from "~/nativeApi";
import {
  type ProviderInfo,
  type ProviderModel,
  type ProviderKind,
  type ProviderHealthStatus,
  PROVIDER_DISPLAY_NAMES as AGENT_DISPLAY_NAMES,
} from "@t3tools/contracts";
import { cn } from "~/lib/utils";

const AGENT_KINDS: ProviderKind[] = ["codex", "claudeAgent", "pi", "opencode", "kilo"];

function SettingsPageContainer({ children }: { children: ReactNode }) {
  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">{children}</div>
    </div>
  );
}

function SettingsSection({
  title,
  icon,
  headerAction,
  children,
}: {
  title: string;
  icon?: ReactNode;
  headerAction?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
          {icon}
          {title}
        </h2>
        {headerAction}
      </div>
      <div className="relative overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-xs/5 not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-2xl)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)] dark:before:shadow-[0_-1px_--theme(--color-white/6%)]">
        {children}
      </div>
    </section>
  );
}

function getProviderDisplayName(providerOrId: ProviderInfo | string): string {
  if (typeof providerOrId === "string") return providerOrId;
  return providerOrId.name || providerOrId.id;
}

interface AgentGroup {
  kind: ProviderKind;
  name: string;
  configured: boolean;
}

function buildAgentGroups(providers: ProviderInfo[]): AgentGroup[] {
  const hasAnyKey = providers.some((p) => p.apiKeySet);
  return AGENT_KINDS.map((kind) => ({
    kind,
    name: AGENT_DISPLAY_NAMES[kind] ?? kind,
    configured: hasAnyKey,
  }));
}

function buildUnifiedModels(providers: ProviderInfo[]): Record<string, ProviderModel> {
  const allModels: ProviderModel[] = [];
  for (const p of providers) {
    allModels.push(...Object.values(p.models ?? {}));
  }
  const seen = new Set<string>();
  const unique = allModels.filter((m) => {
    if (seen.has(m.id)) return false;
    seen.add(m.id);
    return true;
  });
  return Object.fromEntries(unique.map((m) => [m.id, m]));
}

function getStatusIcon(apiKeySet: boolean, healthy?: boolean) {
  if (!apiKeySet) {
    return <XCircleIcon className="size-4 text-muted-foreground" />;
  }
  if (healthy === true) {
    return <CheckCircleIcon className="size-4 text-green-500" />;
  }
  if (healthy === false) {
    return <XCircleIcon className="size-4 text-destructive" />;
  }
  return <CheckCircleIcon className="size-4 text-yellow-500" />;
}

function getStatusLabel(apiKeySet: boolean, healthy?: boolean): string {
  if (!apiKeySet) {
    return "Not set";
  }
  if (healthy === true) {
    return "Connected";
  }
  if (healthy === false) {
    return "Error";
  }
  return "Configured";
}

/** Collapsible model list for a provider */
function ProviderModelAccordion({ models }: { models: Record<string, ProviderModel> }) {
  const modelList = Object.values(models);
  if (modelList.length === 0) return null;

  return (
    <Collapsible>
      <CollapsibleTrigger
        className={cn(
          "flex w-full items-center gap-1.5 rounded-md px-1 py-1 text-xs text-muted-foreground",
          "hover:text-foreground/80 transition-colors",
        )}
      >
        <ChevronDownIcon className="size-3 shrink-0 transition-transform duration-200 [[data-panel-closed]>&]:-rotate-90" />
        <span>{modelList.length} model{modelList.length !== 1 ? "s" : ""}</span>
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="mt-1 space-y-0.5 pl-4">
          {modelList.map((model) => (
            <div
              key={model.id}
              className="flex items-center justify-between rounded-md px-2 py-1 text-xs"
            >
              <span className="text-foreground truncate">{model.name}</span>
              <span className="text-muted-foreground/60 shrink-0 ml-2 font-mono text-[10px]">
                {model.id}
              </span>
            </div>
          ))}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

/** Modal dialog for adding or editing an API key */
function ApiKeyModal({
  providerId,
  providerName,
  mode,
  open,
  onOpenChange,
  onSaved,
}: {
  providerId: string;
  providerName: string;
  mode: "add" | "edit";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void>;
}) {
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = useCallback(async () => {
    if (!apiKeyInput.trim()) {
      toastManager.add({
        type: "error",
        title: "API key required",
        description: "Please enter an API key",
      });
      return;
    }

    setIsSaving(true);
    try {
      const api = ensureNativeApi();
      await api.provider.setApiKey(providerId, apiKeyInput.trim());
      toastManager.add({
        type: "success",
        title: mode === "add" ? "API key added" : "API key updated",
        description: `API key for ${providerName} has been ${mode === "add" ? "saved" : "updated"}`,
      });
      setApiKeyInput("");
      onOpenChange(false);
      await onSaved();
    } catch (error) {
      console.error("Failed to save API key:", error);
      toastManager.add({
        type: "error",
        title: "Failed to save API key",
        description: error instanceof Error ? error.message : "An error occurred",
      });
    } finally {
      setIsSaving(false);
    }
  }, [apiKeyInput, providerId, providerName, mode, onOpenChange, onSaved]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{mode === "add" ? "Add API Key" : "Edit API Key"}</DialogTitle>
          <DialogDescription>
            {mode === "add"
              ? `Enter the API key for ${providerName} to enable it.`
              : `Update the API key for ${providerName}.`}
          </DialogDescription>
        </DialogHeader>
        <div className="px-6 pb-2">
          <Input
            type="password"
            placeholder={mode === "edit" ? "Enter new API key" : "Enter API key"}
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            className="w-full"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter" && apiKeyInput.trim()) {
                void handleSave();
              }
            }}
          />
        </div>
        <DialogFooter variant="bare">
          <DialogClose render={<Button variant="outline" size="sm" />}>
            Cancel
          </DialogClose>
          <Button size="sm" disabled={!apiKeyInput.trim() || isSaving} onClick={() => void handleSave()}>
            {isSaving ? <LoaderIcon className="size-3.5 animate-spin" /> : null}
            {mode === "add" ? "Add Key" : "Update Key"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

export function ProvidersSettingsPanel() {
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [healthStatuses, setHealthStatuses] = useState<Map<string, ProviderHealthStatus>>(
    new Map(),
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);

  // Modal state
  const [modalProviderId, setModalProviderId] = useState<string | null>(null);
  const [modalMode, setModalMode] = useState<"add" | "edit">("add");

  const loadProviders = useCallback(async (signal?: AbortSignal) => {
    try {
      const api = ensureNativeApi();
      const results = await api.provider.listProviders();
      if (signal?.aborted) return;
      setProviders(results);
    } catch (error) {
      if (signal?.aborted) return;
      console.error("Failed to load providers:", error);
      toastManager.add({
        type: "error",
        title: "Failed to load providers",
        description: error instanceof Error ? error.message : "An error occurred",
      });
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, []);

  const checkHealth = useCallback(async (signal?: AbortSignal) => {
    setIsCheckingHealth(true);
    try {
      const api = ensureNativeApi();
      const results = await api.provider.healthCheck();
      if (signal?.aborted) return;
      const statusMap = new Map<string, ProviderHealthStatus>();
      for (const status of results) {
        statusMap.set(status.providerId, status);
      }
      setHealthStatuses(statusMap);
    } catch (error) {
      if (signal?.aborted) return;
      console.error("Failed to check health:", error);
    } finally {
      if (!signal?.aborted) setIsCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadProviders(controller.signal);
    checkHealth(controller.signal);
    return () => controller.abort();
  }, [loadProviders, checkHealth]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await loadProviders();
    await checkHealth();
    setIsRefreshing(false);
  }, [loadProviders, checkHealth]);

  const handleAfterSave = useCallback(async () => {
    await loadProviders();
    await checkHealth();
  }, [loadProviders, checkHealth]);

  const handleRemoveProvider = useCallback(
    async (providerId: string) => {
      try {
        const api = ensureNativeApi();
        await api.provider.removeProvider(providerId);
        toastManager.add({
          type: "success",
          title: "API key removed",
          description: `API key for ${getProviderDisplayName(providerId)} has been removed. Status reverted to "Not set".`,
        });
        await loadProviders();
        await checkHealth();
      } catch (error) {
        console.error("Failed to remove provider:", error);
        toastManager.add({
          type: "error",
          title: "Failed to remove API key",
          description: error instanceof Error ? error.message : "An error occurred",
        });
      }
    },
    [loadProviders, checkHealth],
  );

  const openAddModal = useCallback((providerId: string) => {
    setModalProviderId(providerId);
    setModalMode("add");
  }, []);

  const openEditModal = useCallback((providerId: string) => {
    setModalProviderId(providerId);
    setModalMode("edit");
  }, []);

  const closeModal = useCallback(() => {
    setModalProviderId(null);
  }, []);

  const modalProvider = providers.find((p) => p.id === modalProviderId);

  if (isLoading) {
    return (
      <SettingsPageContainer>
        <div className="flex items-center justify-center py-12">
          <LoaderIcon className="size-6 animate-spin text-muted-foreground" />
        </div>
      </SettingsPageContainer>
    );
  }

  return (
    <SettingsPageContainer>
      <div className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">
        <p>
          Each agent (Codex, Claude, Pi, OpenCode, Kilo) can use any provider and model below.
          Set API keys for the providers you want, and all agents will be able to use them.
        </p>
      </div>

      <SettingsSection
        title="Agents"
        headerAction={
          <Button
            variant="outline"
            size="sm"
            className="h-7 gap-1.5"
            onClick={() => void handleRefresh()}
            disabled={isRefreshing || isCheckingHealth}
          >
            <RefreshCwIcon className={`size-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            <span>{isRefreshing ? "Refreshing..." : "Refresh"}</span>
          </Button>
        }
      >
        {providers.length === 0 ? (
          <Empty>
            <EmptyMedia>
              <KeyIcon className="size-8 text-muted-foreground/50" />
            </EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>No providers configured</EmptyTitle>
              <EmptyDescription>Configure API keys below to enable agents</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="divide-y divide-border">
            {buildAgentGroups(providers).map((agent) => (
              <div key={agent.kind} className="px-4 py-3 sm:px-5 flex items-center gap-3">
                {getStatusIcon(agent.configured)}
                <div className="flex-1 min-w-0">
                  <h4 className="text-sm font-medium text-foreground">{agent.name}</h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {agent.configured ? "Available \u00B7 Uses all providers below" : "Set a provider API key below to enable"}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </SettingsSection>

      <SettingsSection title="Providers">
        {providers.length === 0 ? (
          <Empty>
            <EmptyMedia>
              <KeyIcon className="size-8 text-muted-foreground/50" />
            </EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>No providers found</EmptyTitle>
              <EmptyDescription>Provider list will appear after refresh</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="divide-y divide-border">
            {providers.map((provider) => {
              const healthStatus = healthStatuses.get(provider.id);
              return (
                <div key={provider.id} className="px-4 py-4 sm:px-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      {getStatusIcon(provider.apiKeySet, healthStatus?.healthy)}
                      <div className="flex-1 min-w-0">
                        <h4 className="text-sm font-medium text-foreground">
                          {getProviderDisplayName(provider)}
                        </h4>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          API status: {getStatusLabel(provider.apiKeySet, healthStatus?.healthy)}
                        </p>
                        {healthStatus?.error && (
                          <p className="text-xs text-destructive mt-1">{healthStatus.error}</p>
                        )}
                        {healthStatus?.latencyMs != null && (
                          <p className="text-xs text-muted-foreground mt-1">
                            Latency: {healthStatus.latencyMs}ms
                          </p>
                        )}
                        <div className="mt-2">
                          <ProviderModelAccordion models={provider.models ?? {}} />
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {!provider.apiKeySet && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1.5"
                          onClick={() => openAddModal(provider.id)}
                        >
                          <PlusIcon className="size-3.5" />
                          <span>Add API Key</span>
                        </Button>
                      )}
                      {provider.apiKeySet && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1.5"
                            onClick={() => openEditModal(provider.id)}
                          >
                            <PencilIcon className="size-3.5" />
                            <span>Edit</span>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1.5 text-destructive hover:text-destructive"
                            onClick={() => void handleRemoveProvider(provider.id)}
                          >
                            <TrashIcon className="size-3.5" />
                            <span>Remove</span>
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SettingsSection>

      <SettingsSection title="Available Models">
        <div className="p-4 sm:p-5">
          <ProviderModelAccordion models={buildUnifiedModels(providers)} />
        </div>
      </SettingsSection>

      {/* API Key Modal */}
      {modalProvider && (
        <ApiKeyModal
          providerId={modalProvider.id}
          providerName={getProviderDisplayName(modalProvider)}
          mode={modalMode}
          open={modalProviderId !== null}
          onOpenChange={(open) => {
            if (!open) closeModal();
          }}
          onSaved={handleAfterSave}
        />
      )}
    </SettingsPageContainer>
  );
}
