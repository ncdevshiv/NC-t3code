/**
 * SdkInstallManager - Service interface for SDK installation sessions.
 *
 * @module SdkInstallManager
 */
import { Effect, Schema, ServiceMap } from "effect";

export class SdkInstallStartError extends Schema.TaggedErrorClass<SdkInstallStartError>()(
  "SdkInstallStartError",
  {
    message: Schema.String,
    sdkId: Schema.String,
    cause: Schema.optional(Schema.Defect),
  },
) {}

export class SdkInstallCancelError extends Schema.TaggedErrorClass<SdkInstallCancelError>()(
  "SdkInstallCancelError",
  {
    message: Schema.String,
    installId: Schema.String,
    cause: Schema.optional(Schema.Defect),
  },
) {}

export class SdkInstallGetResultError extends Schema.TaggedErrorClass<SdkInstallGetResultError>()(
  "SdkInstallGetResultError",
  {
    message: Schema.String,
    installId: Schema.String,
    cause: Schema.optional(Schema.Defect),
  },
) {}

export interface SdkInstallProgress {
  readonly bytesDownloaded: number;
  readonly totalBytes: number;
  readonly percentage: number;
}

export interface SdkInstallSession {
  readonly installId: string;
  readonly sdkId: string;
  readonly version: string | null;
  readonly status:
    | "pending"
    | "preparing"
    | "downloading"
    | "extracting"
    | "installing"
    | "completed"
    | "failed"
    | "cancelled";
  readonly progress: number;
  readonly output: string;
  readonly installedPath: string | null;
  readonly error: string | null;
  readonly startedAt: string;
  readonly completedAt: string | null;
}

export interface SdkInstallManagerShape {
  readonly start: (sdkId: string, version?: string) => Effect.Effect<string, SdkInstallStartError>;
  readonly cancel: (installId: string) => Effect.Effect<boolean, SdkInstallCancelError>;
  readonly getResult: (
    installId: string,
  ) => Effect.Effect<SdkInstallSession, SdkInstallGetResultError>;
  readonly subscribe: (
    listener: (event: SdkInstallSession) => Effect.Effect<void>,
  ) => Effect.Effect<() => void>;
}

export class SdkInstallManager extends ServiceMap.Service<
  SdkInstallManager,
  SdkInstallManagerShape
>()("t3/sdk/Services/InstallManager/SdkInstallManager") {}
