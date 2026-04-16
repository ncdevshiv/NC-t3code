import { createFileRoute } from "@tanstack/react-router";

import { SdksSettingsPanel } from "../components/settings/SdksSettingsPanel";

export const Route = createFileRoute("/settings/sdks")({
  component: SdksSettingsPanel,
});
