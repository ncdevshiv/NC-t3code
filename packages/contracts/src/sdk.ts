import { Schema } from "effect";

export const SdkInstallMethod = Schema.Literals([
  "github",
  "npm",
  "gem",
  "go",
  "dotnet",
  "curl",
  "path",
]);
export type SdkInstallMethod = typeof SdkInstallMethod.Type;

export const SdkCategory = Schema.Literals(["runtime", "lsp", "tool", "cli"]);
export type SdkCategory = typeof SdkCategory.Type;

export const SdkStatus = Schema.Literals(["installed", "missing", "path_only"]);
export type SdkStatus = typeof SdkStatus.Type;

export const SdkInfoSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  description: Schema.String,
  category: SdkCategory,
  installMethod: SdkInstallMethod,
  binaryName: Schema.String,
});

export type SdkInfo = typeof SdkInfoSchema.Type;

export const SdkDetectionResultSchema = Schema.Struct({
  sdk: SdkInfoSchema,
  status: SdkStatus,
  installedPath: Schema.NullOr(Schema.String),
  installedVersion: Schema.NullOr(Schema.String),
  managedPath: Schema.NullOr(Schema.String),
  isManaged: Schema.Boolean,
});

export type SdkDetectionResult = typeof SdkDetectionResultSchema.Type;

export const SdkInstallResultSchema = Schema.Struct({
  sdk: SdkInfoSchema,
  success: Schema.Boolean,
  installedPath: Schema.NullOr(Schema.String),
  error: Schema.NullOr(Schema.String),
});

export type SdkInstallResult = typeof SdkInstallResultSchema.Type;

export const SdkUninstallResultSchema = Schema.Struct({
  sdk: SdkInfoSchema,
  success: Schema.Boolean,
  error: Schema.NullOr(Schema.String),
});

export type SdkUninstallResult = typeof SdkUninstallResultSchema.Type;

export const SdkDetectionResultsSchema = Schema.Array(SdkDetectionResultSchema);
export type SdkDetectionResults = typeof SdkDetectionResultsSchema.Type;
