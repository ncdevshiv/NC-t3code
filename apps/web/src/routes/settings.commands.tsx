import { createFileRoute } from "@tanstack/react-router";

import { CommandsSettingsPanel } from "../components/settings/CommandsSettingsPanel";

export const Route = createFileRoute("/settings/commands")({
  component: CommandsSettingsPanel,
});
