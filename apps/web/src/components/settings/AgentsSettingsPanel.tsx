import { type ReactNode, useCallback, useState } from "react";
import { BotIcon, FolderOpenIcon, LoaderIcon, PlusIcon, RefreshCwIcon } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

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

interface Agent {
  id: string;
  name: string;
  description: string;
  icon?: {
    color: string;
  };
}

const MOCK_AGENTS: Agent[] = [
  {
    id: "bug-analyzer",
    name: "bug-analyzer",
    description:
      "Expert debugger specialized in deep code execution flow analysis and root cause investigation.",
    icon: { color: "#3b82f6" },
  },
  {
    id: "code-reviewer",
    name: "code-reviewer",
    description:
      "Elite code review expert specializing in modern AI-powered code analysis, security, and performance.",
    icon: { color: "#8b5cf6" },
  },
  {
    id: "dev-planner",
    name: "dev-planner",
    description:
      "Development planner for task decomposition, dependency analysis, and timeline estimation.",
    icon: { color: "#10b981" },
  },
];

export function AgentsSettingsPanel() {
  const [agents] = useState<Agent[]>(MOCK_AGENTS);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    setTimeout(() => setIsRefreshing(false), 1000);
  }, []);

  const handleOpenFolder = useCallback(() => {
    console.log("Open agents folder");
  }, []);

  return (
    <SettingsPageContainer>
      <SettingsSection
        title="User Agents"
        headerAction={
          <div className="flex items-center gap-1.5">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    className="size-5 rounded-sm p-0 text-muted-foreground hover:text-foreground"
                    disabled={isRefreshing}
                    onClick={handleRefresh}
                    aria-label="Refresh agents"
                  >
                    {isRefreshing ? (
                      <LoaderIcon className="size-3 animate-spin" />
                    ) : (
                      <RefreshCwIcon className="size-3" />
                    )}
                  </Button>
                }
              />
              <TooltipPopup side="top">Refresh agents</TooltipPopup>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    className="size-5 rounded-sm p-0 text-muted-foreground hover:text-foreground"
                    onClick={handleOpenFolder}
                    aria-label="Open agents folder"
                  >
                    <FolderOpenIcon className="size-3" />
                  </Button>
                }
              />
              <TooltipPopup side="top">Open agents folder</TooltipPopup>
            </Tooltip>
          </div>
        }
      >
        {agents.length === 0 ? (
          <Empty>
            <EmptyMedia>
              <BotIcon className="size-8 text-muted-foreground/50" />
            </EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>No agents configured</EmptyTitle>
            </EmptyHeader>
            <EmptyDescription>
              Create your first agent to get started with specialized AI assistance.
            </EmptyDescription>
          </Empty>
        ) : (
          <div className="divide-y divide-border">
            {agents.map((agent) => (
              <div
                key={agent.id}
                className="flex items-start gap-3 px-4 py-4 first:pt-4 last:pb-4 sm:px-5"
              >
                <div
                  className="mt-0.5 size-8 shrink-0 rounded-md"
                  style={{ backgroundColor: agent.icon?.color ?? "#6b7280" }}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate text-sm font-medium text-foreground">{agent.name}</h3>
                  </div>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{agent.description}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="icon-xs" variant="ghost" className="size-7 text-muted-foreground">
                    <span className="sr-only">Edit</span>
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
                        d="M11 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5m-1.414-9.414a2 2 0 1 1 2.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                      />
                    </svg>
                  </Button>
                  <Button size="icon-xs" variant="ghost" className="size-7 text-muted-foreground">
                    <span className="sr-only">Delete</span>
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
            ))}
          </div>
        )}
        <div className="border-t border-border px-4 py-4 first:border-t-0 sm:px-5">
          <Button variant="outline" className="w-full gap-2">
            <PlusIcon className="size-3.5" />
            Add New Agent
          </Button>
        </div>
      </SettingsSection>
    </SettingsPageContainer>
  );
}
