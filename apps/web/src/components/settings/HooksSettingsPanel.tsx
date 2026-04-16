import { type ReactNode, useState } from "react";
import { ExternalLinkIcon, InfoIcon, PlusIcon, ZapIcon } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { Switch } from "~/components/ui/switch";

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

export function HooksSettingsPanel() {
  const [hooksEnabled, setHooksEnabled] = useState(true);

  return (
    <SettingsPageContainer>
      <div className="flex items-center gap-2 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
        <InfoIcon className="size-4 shrink-0" />
        <span>
          Manage your event hooks, stored in{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
            .claude/settings.json
          </code>
        </span>
        <Button
          size="icon-xs"
          variant="ghost"
          className="size-5 rounded-sm p-0 text-muted-foreground"
        >
          <ExternalLinkIcon className="size-3" />
          <span className="sr-only">Open file</span>
        </Button>
      </div>

      <SettingsSection title="Hooks">
        <div className="flex items-center justify-between border-t border-border px-4 py-4 first:border-t-0 sm:px-5">
          <div className="flex items-center gap-3">
            <ZapIcon className="size-4 text-muted-foreground" />
            <span className="text-sm text-foreground">Enable hooks</span>
          </div>
          <Switch checked={hooksEnabled} onCheckedChange={setHooksEnabled} />
        </div>

        <div className="border-t border-border px-4 py-4 first:border-t-0 sm:px-5">
          <Empty>
            <EmptyMedia>
              <ZapIcon className="size-8 text-muted-foreground/50" />
            </EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>No hooks configured</EmptyTitle>
            </EmptyHeader>
            <EmptyDescription>
              Create event-driven automation that triggers on specific events.
            </EmptyDescription>
          </Empty>
        </div>

        <div className="border-t border-border px-4 py-4 first:border-t-0 sm:px-5">
          <Button variant="outline" className="w-full gap-2" disabled={!hooksEnabled}>
            <PlusIcon className="size-3.5" />
            Add New Hook
          </Button>
        </div>
      </SettingsSection>
    </SettingsPageContainer>
  );
}
