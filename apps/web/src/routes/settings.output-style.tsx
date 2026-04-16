import { createFileRoute } from "@tanstack/react-router";

import { OutputStyleSettingsPanel } from "../components/settings/OutputStyleSettingsPanel";

export const Route = createFileRoute("/settings/output-style")({
  component: OutputStyleSettingsPanel,
});
