import { type ReactNode, useState } from "react";
import { FileTextIcon, FolderOpenIcon, LoaderIcon, PlusIcon, RefreshCwIcon } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { Switch } from "~/components/ui/switch";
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

interface Skill {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  source: "user" | "plugin";
  pluginSource?: string;
}

const MOCK_PLUGIN_SKILLS: Skill[] = [
  {
    id: "frontend-design",
    name: "frontend-design",
    description:
      "Create distinctive, production-grade frontend interfaces with high design quality. Use this skill when the user...",
    enabled: true,
    source: "plugin",
    pluginSource: "frontend-design@claude-plugins-official",
  },
  {
    id: "brainstorming",
    name: "brainstorming",
    description:
      '"You MUST use this before any creative work - creating features, building components, adding functionality..."',
    enabled: false,
    source: "plugin",
    pluginSource: "superpowers@claude-plugins-official",
  },
  {
    id: "dispatching-parallel-agents",
    name: "dispatching-parallel-agents",
    description:
      "Use when facing 2+ independent tasks that can be worked on without shared state...",
    enabled: true,
    source: "plugin",
    pluginSource: "superpowers@claude-plugins-official",
  },
];

export function SkillsSettingsPanel() {
  const [skills, setSkills] = useState<Skill[]>(MOCK_PLUGIN_SKILLS);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => setIsRefreshing(false), 1000);
  };

  const toggleSkill = (id: string) => {
    setSkills((prev) =>
      prev.map((skill) => (skill.id === id ? { ...skill, enabled: !skill.enabled } : skill)),
    );
  };

  return (
    <SettingsPageContainer>
      <div className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">
        A Skill is a markdown file that teaches the agent how to do something specific.
      </div>

      <SettingsSection
        title="User Skills"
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
                    aria-label="Refresh skills"
                  >
                    {isRefreshing ? (
                      <LoaderIcon className="size-3 animate-spin" />
                    ) : (
                      <RefreshCwIcon className="size-3" />
                    )}
                  </Button>
                }
              />
              <TooltipPopup side="top">Refresh skills</TooltipPopup>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    className="size-5 rounded-sm p-0 text-muted-foreground hover:text-foreground"
                    aria-label="Open skills folder"
                  >
                    <FolderOpenIcon className="size-3" />
                  </Button>
                }
              />
              <TooltipPopup side="top">Open skills folder</TooltipPopup>
            </Tooltip>
          </div>
        }
      >
        <Empty>
          <EmptyMedia>
            <FileTextIcon className="size-8 text-muted-foreground/50" />
          </EmptyMedia>
          <EmptyHeader>
            <EmptyTitle>No user skills</EmptyTitle>
          </EmptyHeader>
          <EmptyDescription>
            Create custom skills to teach the agent specific capabilities.
          </EmptyDescription>
        </Empty>
        <div className="border-t border-border px-4 py-4 first:border-t-0 sm:px-5">
          <Button variant="outline" className="w-full gap-2">
            <PlusIcon className="size-3.5" />
            Add User Skill
          </Button>
        </div>
      </SettingsSection>

      <SettingsSection title="Plugin Skills">
        {skills.length === 0 ? (
          <Empty>
            <EmptyDescription>No plugin skills available.</EmptyDescription>
          </Empty>
        ) : (
          <div className="divide-y divide-border">
            {skills.map((skill) => (
              <div
                key={skill.id}
                className="flex items-start gap-3 px-4 py-4 first:pt-4 last:pb-4 sm:px-5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <h3 className="truncate text-sm font-medium text-foreground">{skill.name}</h3>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{skill.description}</p>
                  {skill.pluginSource && (
                    <span className="text-[10px] text-muted-foreground/60">
                      from {skill.pluginSource}
                    </span>
                  )}
                </div>
                <Switch
                  checked={skill.enabled}
                  onCheckedChange={() => toggleSkill(skill.id)}
                  aria-label={`Enable ${skill.name}`}
                />
              </div>
            ))}
          </div>
        )}
      </SettingsSection>
    </SettingsPageContainer>
  );
}
