import { createFileRoute } from "@tanstack/react-router";

import { MCPServersSettingsPanel } from "../components/settings/MCPServersSettingsPanel";

export const Route = createFileRoute("/settings/mcp-servers")({
  component: MCPServersSettingsPanel,
});
