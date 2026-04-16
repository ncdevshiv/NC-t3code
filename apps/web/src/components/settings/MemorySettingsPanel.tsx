import { type ReactNode } from "react";
import { BrainIcon, PlusIcon } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";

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

export function MemorySettingsPanel() {
  return (
    <SettingsPageContainer>
      <div className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">
        <p>
          Manage Claude Code's memory, stored in{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">CLAUDE.md</code>.
        </p>
      </div>

      <SettingsSection title="Memory">
        <Empty>
          <EmptyMedia>
            <BrainIcon className="size-8 text-muted-foreground/50" />
          </EmptyMedia>
          <EmptyHeader>
            <EmptyTitle>No CLAUDE.md found</EmptyTitle>
          </EmptyHeader>
          <EmptyDescription>
            In the chat, type{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">/init</code> to
            initialize a new CLAUDE.md file with codebase documentation.
          </EmptyDescription>
        </Empty>
        <div className="border-t border-border px-4 py-4 first:border-t-0 sm:px-5">
          <Button variant="outline" className="w-full gap-2">
            <PlusIcon className="size-3.5" />
            Create manually
          </Button>
        </div>
      </SettingsSection>
    </SettingsPageContainer>
  );
}
