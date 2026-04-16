import { type ReactNode, useState } from "react";
import { ExternalLinkIcon, PenLineIcon } from "lucide-react";
import { cn } from "~/lib/utils";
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

interface OutputStyle {
  id: string;
  name: string;
  description: string;
  selected: boolean;
  source: "default" | "user";
}

const MOCK_OUTPUT_STYLES: OutputStyle[] = [
  {
    id: "default",
    name: "Default",
    description: "Claude completes coding tasks efficiently and provides concise responses.",
    selected: true,
    source: "default",
  },
  {
    id: "explanatory",
    name: "Explanatory",
    description: "Claude explains its implementation choices and codebase patterns.",
    selected: false,
    source: "default",
  },
  {
    id: "learning",
    name: "Learning",
    description: "Claude pauses and asks you to write small pieces of code for hands-on practice.",
    selected: false,
    source: "default",
  },
  {
    id: "coding-vibes",
    name: "Coding Vibes",
    description:
      "Energetic, casual coding buddy with modern dev vibes - adapts to user's language while keeping the energy.",
    selected: false,
    source: "user",
  },
];

export function OutputStyleSettingsPanel() {
  const [styles, setStyles] = useState<OutputStyle[]>(MOCK_OUTPUT_STYLES);

  const selectStyle = (id: string) => {
    setStyles((prev) =>
      prev.map((style) => ({
        ...style,
        selected: style.id === id,
      })),
    );
  };

  return (
    <SettingsPageContainer>
      <div className="flex items-center gap-2 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
        <span>Manage your output styles, stored in</span>
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
          C:\Users\NCDEV\.claude\output-styles
        </code>
        <Button
          size="icon-xs"
          variant="ghost"
          className="size-5 rounded-sm p-0 text-muted-foreground"
        >
          <ExternalLinkIcon className="size-3" />
          <span className="sr-only">Open folder</span>
        </Button>
      </div>

      <SettingsSection title="Output Styles">
        {styles.length === 0 ? (
          <Empty>
            <EmptyMedia>
              <PenLineIcon className="size-8 text-muted-foreground/50" />
            </EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>No output styles</EmptyTitle>
            </EmptyHeader>
            <EmptyDescription>
              Create custom output styles to customize how Claude responds.
            </EmptyDescription>
          </Empty>
        ) : (
          <div className="divide-y divide-border">
            {styles.map((style) => (
              <div
                key={style.id}
                className="flex items-start gap-3 px-4 py-4 first:pt-4 last:pb-4 sm:px-5"
              >
                <button
                  type="button"
                  className="mt-0.5 shrink-0"
                  onClick={() => selectStyle(style.id)}
                  aria-label={`Select ${style.name}`}
                >
                  <div
                    className={cn(
                      "size-4 rounded-full border-2 transition-colors",
                      style.selected
                        ? "border-primary bg-primary"
                        : "border-muted-foreground/30 hover:border-muted-foreground/50",
                    )}
                  >
                    {style.selected && (
                      <div className="flex h-full items-center justify-center">
                        <div className="size-2 rounded-full bg-background" />
                      </div>
                    )}
                  </div>
                </button>
                <div className="min-w-0 flex-1 space-y-1">
                  <h3 className="truncate text-sm font-medium text-foreground">{style.name}</h3>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{style.description}</p>
                </div>
                {style.source === "user" && (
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
                )}
              </div>
            ))}
          </div>
        )}
        <div className="border-t border-border px-4 py-4 first:border-t-0 sm:px-5">
          <Button variant="outline" className="w-full gap-2">
            <PenLineIcon className="size-3.5" />
            Add Output Style
          </Button>
        </div>
      </SettingsSection>
    </SettingsPageContainer>
  );
}
