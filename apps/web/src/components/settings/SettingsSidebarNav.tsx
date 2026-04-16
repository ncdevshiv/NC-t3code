import type { ComponentType } from "react";
import {
  ArchiveIcon,
  ArrowLeftIcon,
  BotIcon,
  BrainIcon,
  CommandIcon,
  FileTextIcon,
  Grid3X3Icon,
  KeyIcon,
  PenLineIcon,
  PlugIcon,
  Settings2Icon,
  ZapIcon,
  PackageIcon,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";

import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "../ui/sidebar";

export type SettingsSectionPath =
  | "/settings/general"
  | "/settings/archived"
  | "/settings/sdks"
  | "/settings/providers"
  | "/settings/agents"
  | "/settings/commands"
  | "/settings/skills"
  | "/settings/mcp-servers"
  | "/settings/memory"
  | "/settings/output-style"
  | "/settings/plugins"
  | "/settings/hooks";

export const SETTINGS_NAV_ITEMS: ReadonlyArray<{
  label: string;
  to: SettingsSectionPath;
  icon: ComponentType<{ className?: string }>;
}> = [
  { label: "General", to: "/settings/general", icon: Settings2Icon },
  { label: "SDKs", to: "/settings/sdks", icon: PackageIcon },
  { label: "Providers", to: "/settings/providers", icon: KeyIcon },
  { label: "Agents", to: "/settings/agents", icon: BotIcon },
  { label: "Commands", to: "/settings/commands", icon: CommandIcon },
  { label: "Skills", to: "/settings/skills", icon: FileTextIcon },
  { label: "MCP Servers", to: "/settings/mcp-servers", icon: Grid3X3Icon },
  { label: "Memory", to: "/settings/memory", icon: BrainIcon },
  { label: "Output Style", to: "/settings/output-style", icon: PenLineIcon },
  { label: "Plugins", to: "/settings/plugins", icon: PlugIcon },
  { label: "Hooks", to: "/settings/hooks", icon: ZapIcon },
  { label: "Archive", to: "/settings/archived", icon: ArchiveIcon },
];

export function SettingsSidebarNav({ pathname }: { pathname: string }) {
  const navigate = useNavigate();

  return (
    <>
      <SidebarContent className="overflow-x-hidden">
        <SidebarGroup className="px-2 py-3">
          <SidebarMenu>
            {SETTINGS_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.to;
              return (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton
                    size="sm"
                    isActive={isActive}
                    className={
                      isActive
                        ? "gap-2 px-2 py-2 text-left text-xs text-foreground"
                        : "gap-2 px-2 py-2 text-left text-xs text-muted-foreground hover:text-foreground/80"
                    }
                    onClick={() => void navigate({ to: item.to, replace: true })}
                  >
                    <Icon
                      className={
                        isActive
                          ? "size-4 shrink-0 text-foreground"
                          : "size-4 shrink-0 text-muted-foreground"
                      }
                    />
                    <span className="truncate">{item.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <SidebarSeparator />
      <SidebarFooter className="p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="sm"
              className="gap-2 px-2 py-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
              onClick={() => window.history.back()}
            >
              <ArrowLeftIcon className="size-4" />
              <span>Back</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </>
  );
}
