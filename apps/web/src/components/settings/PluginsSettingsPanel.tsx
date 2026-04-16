import { type ReactNode, useState } from "react";
import { DownloadIcon, PlusIcon, SearchIcon } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { Input } from "~/components/ui/input";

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

interface Plugin {
  id: string;
  name: string;
  description: string;
  types: ("MCP" | "Agent" | "Command" | "Skill")[];
  source: string;
}

const MOCK_AVAILABLE_PLUGINS: Plugin[] = [
  {
    id: "gitlab",
    name: "gitlab",
    description:
      "GitLab DevOps platform integration. Manage repositories, merge requests, CI/CD pipelines, issues, and wikis. Full access to GitLab's comprehensive...",
    types: ["MCP"],
    source: "claude-plugins-official",
  },
  {
    id: "adspiper-ads-agent",
    name: "adspiper-ads-agent",
    description:
      "Cross-platform ad management for Google Ads, Meta Ads, TikTok Ads, and LinkedIn Ads. 91 tools for keyword research, campaign creation, performance analysis...",
    types: ["Agent"],
    source: "claude-plugins-official",
  },
  {
    id: "agent-sdk-dev",
    name: "agent-sdk-dev",
    description: "Development kit for working with the Claude Agent SDK",
    types: ["Agent", "Command"],
    source: "claude-plugins-official",
  },
];

export function PluginsSettingsPanel() {
  const [activeTab, setActiveTab] = useState<"discover" | "installed" | "marketplace">("discover");
  const [searchQuery, setSearchQuery] = useState("");

  return (
    <SettingsPageContainer>
      <div className="flex items-center gap-1 rounded-lg border bg-card p-1">
        {(["discover", "installed", "marketplace"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === tab
                ? "bg-muted text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      {activeTab === "discover" && (
        <>
          <div className="relative">
            <SearchIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search plugins..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <SettingsSection title="Available Plugins">
            <div className="p-4 text-xs text-muted-foreground">
              {MOCK_AVAILABLE_PLUGINS.length} plugin(s) available
            </div>
            <div className="divide-y divide-border">
              {MOCK_AVAILABLE_PLUGINS.map((plugin) => (
                <div
                  key={plugin.id}
                  className="flex items-start gap-3 px-4 py-4 first:pt-4 last:pb-4 sm:px-5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate text-sm font-medium text-foreground">
                        {plugin.name}
                      </h3>
                      <div className="flex gap-1">
                        {plugin.types.map((type) => (
                          <span
                            key={type}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              type === "MCP"
                                ? "bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-300"
                                : "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300"
                            }`}
                          >
                            {type}
                          </span>
                        ))}
                      </div>
                    </div>
                    <p className="line-clamp-2 text-xs text-muted-foreground">
                      {plugin.description}
                    </p>
                    <span className="text-[10px] text-muted-foreground/60">
                      from {plugin.source}
                    </span>
                  </div>
                  <Button size="sm" className="shrink-0 gap-1 bg-emerald-600 hover:bg-emerald-700">
                    <DownloadIcon className="size-3" />
                    Install
                  </Button>
                </div>
              ))}
            </div>
          </SettingsSection>
        </>
      )}

      {activeTab === "installed" && (
        <SettingsSection title="Installed Plugins">
          <Empty>
            <EmptyMedia>
              <DownloadIcon className="size-8 text-muted-foreground/50" />
            </EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>No plugins installed</EmptyTitle>
            </EmptyHeader>
            <EmptyDescription>
              Browse the Discover tab to find and install plugins.
            </EmptyDescription>
          </Empty>
        </SettingsSection>
      )}

      {activeTab === "marketplace" && (
        <>
          <SettingsSection title="Plugin Marketplaces">
            <div className="border-t border-border px-4 py-4 first:border-t-0 sm:px-5">
              <Button variant="outline" className="w-full gap-2">
                <PlusIcon className="size-3.5" />
                Add Marketplace
              </Button>
            </div>
          </SettingsSection>

          <SettingsSection title="Configured Marketplaces">
            <div className="divide-y divide-border">
              <div className="px-4 py-4 first:pt-4 last:pb-4 sm:px-5">
                <div className="flex items-start justify-between">
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="truncate text-sm font-medium text-foreground">
                      claude-plugins-official
                    </h3>
                    <p className="truncate text-xs text-muted-foreground">
                      anthropics/claude-plugins-official
                    </p>
                    <p className="line-clamp-2 text-xs text-muted-foreground">
                      Directory of popular Claude Code extensions including development tools,
                      productivity plugins, and MCP integrations
                    </p>
                    <div className="flex gap-4 text-[10px] text-muted-foreground/60">
                      <span>123 available</span>
                      <span>Updated 4/5/2026</span>
                    </div>
                  </div>
                  <Button size="icon-xs" variant="ghost" className="size-7 text-muted-foreground">
                    <span className="sr-only">Remove</span>
                    <svg
                      className="size-3.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M19 7l-.867 12.142A2 2 0 0 1 16.138 21H7.862a2 2 0 0 1-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v3M4 7h16"
                      />
                    </svg>
                  </Button>
                </div>
              </div>
            </div>
          </SettingsSection>
        </>
      )}
    </SettingsPageContainer>
  );
}
