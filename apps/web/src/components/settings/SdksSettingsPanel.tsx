import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BoxIcon,
  DownloadIcon,
  LoaderIcon,
  TrashIcon,
  CheckCircleIcon,
  XCircleIcon,
  AlertCircleIcon,
} from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { Progress } from "~/components/ui/progress";
import { toastManager } from "~/components/ui/toast";
import { ensureNativeApi } from "~/nativeApi";
import type { SdkDetectionResult } from "@t3tools/contracts";

interface InstallSession {
  installId: string;
  sdkId: string;
  status: string;
  progress: number;
  output: string;
}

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

type SdkCategory = "runtime" | "lsp" | "tool" | "cli";

const CATEGORY_LABELS: Record<SdkCategory, string> = {
  runtime: "Runtimes",
  lsp: "Language Servers",
  tool: "Tools",
  cli: "CLI Tools",
};

const CATEGORY_ORDER: SdkCategory[] = ["runtime", "lsp", "tool", "cli"];

function getInstallMethodLabel(method: string): string {
  switch (method) {
    case "github":
      return "GitHub";
    case "npm":
      return "npm";
    case "go":
      return "Go";
    case "gem":
      return "Ruby Gems";
    case "dotnet":
      return ".NET";
    case "curl":
      return "curl";
    case "path":
      return "System PATH";
    default:
      return method;
  }
}

function getStatusIcon(result: SdkDetectionResult) {
  if (result.status === "installed" && result.isManaged) {
    return <CheckCircleIcon className="size-4 text-green-500" />;
  }
  if (result.status === "installed") {
    return <CheckCircleIcon className="size-4 text-yellow-500" />;
  }
  if (result.status === "path_only") {
    return <AlertCircleIcon className="size-4 text-yellow-500" />;
  }
  return <XCircleIcon className="size-4 text-muted-foreground" />;
}

function getStatusLabel(result: SdkDetectionResult): string {
  if (result.status === "installed" && result.isManaged) {
    return `Installed (managed)`;
  }
  if (result.status === "installed") {
    return `Installed (system)`;
  }
  if (result.status === "path_only") {
    return `Found in PATH`;
  }
  return `Not found`;
}

function getInstallStatusLabel(status: string): string {
  switch (status) {
    case "pending":
      return "Preparing...";
    case "preparing":
      return "Preparing...";
    case "downloading":
      return "Downloading...";
    case "extracting":
      return "Extracting...";
    case "installing":
      return "Installing...";
    case "completed":
      return "Complete";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
    default:
      return status;
  }
}

export function SdksSettingsPanel() {
  const [sdkResults, setSdkResults] = useState<SdkDetectionResult[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDetecting, setIsDetecting] = useState(false);
  const [activeInstalls, setActiveInstalls] = useState<Map<string, InstallSession>>(new Map());
  const [uninstallingSdk, setUninstallingSdk] = useState<string | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);

  const detectAllSdks = useCallback(async () => {
    setIsDetecting(true);
    try {
      const api = ensureNativeApi();
      const results = await api.sdk.detectAll();
      setSdkResults(results);
    } catch (error) {
      console.error("Failed to detect SDKs:", error);
      toastManager.add({
        type: "error",
        title: "Failed to detect SDKs",
        description: error instanceof Error ? error.message : "An error occurred",
      });
    } finally {
      setIsDetecting(false);
      setIsLoading(false);
    }
  }, []);

  const setupInstallSubscription = useCallback(() => {
    const api = ensureNativeApi();
    unsubscribeRef.current = api.sdk.onInstallEvent((event) => {
      setActiveInstalls((prev) => {
        const next = new Map(prev);
        const session: InstallSession = {
          installId: event.installId,
          sdkId: event.sdkId,
          status: event.status,
          progress: event.progress,
          output: event.output,
        };

        if (
          event.status === "completed" ||
          event.status === "failed" ||
          event.status === "cancelled"
        ) {
          next.delete(event.installId);
        } else {
          next.set(event.installId, session);
        }

        return next;
      });

      if (event.status === "completed") {
        toastManager.add({
          type: "success",
          title: "Installation complete",
          description: `Installed ${event.sdkId}`,
        });
        detectAllSdks();
      } else if (event.status === "failed") {
        toastManager.add({
          type: "error",
          title: "Installation failed",
          description: event.error ?? "An error occurred",
        });
      }
    });
  }, [detectAllSdks]);

  useEffect(() => {
    detectAllSdks();
    setupInstallSubscription();
    return () => {
      unsubscribeRef.current?.();
    };
  }, [detectAllSdks, setupInstallSubscription]);

  const handleInstall = useCallback(async (sdkId: string) => {
    try {
      const api = ensureNativeApi();
      const installId = await api.sdk.installStart(sdkId);
      setActiveInstalls((prev) => {
        const next = new Map(prev);
        next.set(installId, {
          installId,
          sdkId,
          status: "pending",
          progress: 0,
          output: "",
        });
        return next;
      });
    } catch (error) {
      toastManager.add({
        type: "error",
        title: "Failed to start installation",
        description: error instanceof Error ? error.message : "An error occurred",
      });
    }
  }, []);

  const handleCancelInstall = useCallback(async (installId: string) => {
    try {
      const api = ensureNativeApi();
      await api.sdk.installCancel(installId);
      setActiveInstalls((prev) => {
        const next = new Map(prev);
        next.delete(installId);
        return next;
      });
    } catch (error) {
      toastManager.add({
        type: "error",
        title: "Failed to cancel installation",
        description: error instanceof Error ? error.message : "An error occurred",
      });
    }
  }, []);

  const handleUninstall = useCallback(
    async (sdkId: string) => {
      setUninstallingSdk(sdkId);
      try {
        const api = ensureNativeApi();
        const result = await api.sdk.uninstall(sdkId);
        if (result.success) {
          toastManager.add({
            type: "success",
            title: `Uninstalled ${result.sdk.name}`,
          });
          await detectAllSdks();
        } else {
          toastManager.add({
            type: "error",
            title: `Failed to uninstall ${result.sdk.name}`,
            description: result.error ?? "An error occurred",
          });
        }
      } catch (error) {
        toastManager.add({
          type: "error",
          title: "Uninstallation failed",
          description: error instanceof Error ? error.message : "An error occurred",
        });
      } finally {
        setUninstallingSdk(null);
      }
    },
    [detectAllSdks],
  );

  const getActiveInstall = useCallback(
    (sdkId: string): InstallSession | undefined => {
      for (const session of activeInstalls.values()) {
        if (session.sdkId === sdkId) {
          return session;
        }
      }
      return undefined;
    },
    [activeInstalls],
  );

  const groupedSdks = useMemo(() => {
    const groups: Record<SdkCategory, SdkDetectionResult[]> = {
      runtime: [],
      lsp: [],
      tool: [],
      cli: [],
    };
    for (const result of sdkResults) {
      const category = result.sdk.category as SdkCategory;
      groups[category].push(result);
    }
    return groups;
  }, [sdkResults]);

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
          Manage SDKs and tools installed for T3 Code. SDKs are installed to{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
            ~/.local/share/t3code/bin/sdk
          </code>{" "}
          to avoid conflicts with other installations.
        </p>
      </div>

      <SettingsSection
        title="SDKs"
        headerAction={
          <Button
            variant="outline"
            size="sm"
            className="h-7 gap-1.5"
            onClick={() => void detectAllSdks()}
            disabled={isDetecting}
          >
            <LoaderIcon className={`size-3.5 ${isDetecting ? "animate-spin" : ""}`} />
            <span>{isDetecting ? "Detecting..." : "Refresh"}</span>
          </Button>
        }
      >
        {sdkResults.length === 0 ? (
          <Empty>
            <EmptyMedia>
              <BoxIcon className="size-8 text-muted-foreground/50" />
            </EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>No SDKs detected</EmptyTitle>
              <EmptyDescription>SDKs will appear here once detected.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            {CATEGORY_ORDER.map((category) => {
              const items = groupedSdks[category];
              if (items.length === 0) return null;
              return (
                <div key={category}>
                  <div className="border-t border-border px-4 py-2 first:border-t-0 sm:px-5 bg-muted/30">
                    <h3 className="text-xs font-medium text-muted-foreground">
                      {CATEGORY_LABELS[category]}
                    </h3>
                  </div>
                  {items.map((result) => {
                    const canInstall =
                      result.status === "missing" && result.sdk.installMethod !== "path";
                    const canUninstall = result.isManaged;
                    const activeInstall = getActiveInstall(result.sdk.id);
                    const isInstalling = !!activeInstall;
                    const isUninstalling = uninstallingSdk === result.sdk.id;

                    return (
                      <div
                        key={result.sdk.id}
                        className="border-t border-border px-4 py-3 first:border-t-0 sm:px-5"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              {getStatusIcon(result)}
                              <h4 className="text-sm font-medium text-foreground">
                                {result.sdk.name}
                              </h4>
                            </div>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {result.sdk.description}
                            </p>
                            <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                              <span>{getStatusLabel(result)}</span>
                              {result.installedVersion && (
                                <>
                                  <span>·</span>
                                  <span>v{result.installedVersion}</span>
                                </>
                              )}
                              <span>·</span>
                              <span>{getInstallMethodLabel(result.sdk.installMethod)}</span>
                            </div>
                            {isInstalling && (
                              <div className="mt-2 space-y-1">
                                <div className="flex items-center gap-2 text-xs">
                                  <span className="text-muted-foreground">
                                    {getInstallStatusLabel(activeInstall.status)}
                                  </span>
                                  <span className="text-muted-foreground">
                                    {activeInstall.progress}%
                                  </span>
                                </div>
                                <Progress value={activeInstall.progress} className="h-1.5" />
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {canInstall && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 gap-1.5"
                                onClick={() => void handleInstall(result.sdk.id)}
                                disabled={isInstalling || isUninstalling}
                              >
                                {isInstalling ? (
                                  <>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-6 px-1.5 text-destructive hover:text-destructive"
                                      onClick={() =>
                                        void handleCancelInstall(activeInstall.installId)
                                      }
                                    >
                                      <XCircleIcon className="size-3.5" />
                                    </Button>
                                  </>
                                ) : (
                                  <DownloadIcon className="size-3.5" />
                                )}
                                <span>{isInstalling ? "Installing" : "Install"}</span>
                              </Button>
                            )}
                            {canUninstall && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 gap-1.5 text-destructive hover:text-destructive"
                                onClick={() => void handleUninstall(result.sdk.id)}
                                disabled={isInstalling || isUninstalling}
                              >
                                {isUninstalling ? (
                                  <LoaderIcon className="size-3.5 animate-spin" />
                                ) : (
                                  <TrashIcon className="size-3.5" />
                                )}
                                <span>{isUninstalling ? "Removing..." : "Remove"}</span>
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </>
        )}
      </SettingsSection>
    </SettingsPageContainer>
  );
}
