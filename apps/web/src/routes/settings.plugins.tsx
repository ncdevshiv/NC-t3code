import { createFileRoute } from "@tanstack/react-router";

import { PluginsSettingsPanel } from "../components/settings/PluginsSettingsPanel";

export const Route = createFileRoute("/settings/plugins")({
  component: PluginsSettingsPanel,
});
