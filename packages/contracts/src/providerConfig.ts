import { Schema } from "effect";
import { TrimmedNonEmptyString } from "./baseSchemas";

export const ProviderCapability = Schema.Struct({
  temperature: Schema.Boolean,
  reasoning: Schema.Boolean,
  attachment: Schema.Boolean,
  toolcall: Schema.Boolean,
  input: Schema.Struct({
    text: Schema.Boolean,
    audio: Schema.Boolean,
    image: Schema.Boolean,
    video: Schema.Boolean,
    pdf: Schema.Boolean,
  }),
  output: Schema.Struct({
    text: Schema.Boolean,
    audio: Schema.Boolean,
    image: Schema.Boolean,
    video: Schema.Boolean,
    pdf: Schema.Boolean,
  }),
  interleaved: Schema.Union([
    Schema.Boolean,
    Schema.Struct({
      field: Schema.Literals(["reasoning_content", "reasoning_details"]),
    }),
  ]),
});

export type ProviderCapability = typeof ProviderCapability.Type;

export const ProviderModelCost = Schema.Struct({
  input: Schema.Number,
  output: Schema.Number,
  cache: Schema.Struct({
    read: Schema.Number,
    write: Schema.Number,
  }),
});

export type ProviderModelCost = typeof ProviderModelCost.Type;

export const ProviderModelLimit = Schema.Struct({
  context: Schema.Number,
  input: Schema.NullOr(Schema.Number),
  output: Schema.Number,
});

export type ProviderModelLimit = typeof ProviderModelLimit.Type;

export const ProviderModelStatus = Schema.Literals(["alpha", "beta", "deprecated", "active"]);

export const ProviderModelSchema = Schema.Struct({
  id: Schema.String,
  providerID: Schema.String,
  name: Schema.String,
  family: Schema.NullOr(Schema.String),
  api: Schema.Struct({
    id: Schema.String,
    url: Schema.String,
    npm: Schema.String,
  }),
  status: ProviderModelStatus,
  capabilities: ProviderCapability,
  cost: ProviderModelCost,
  limit: ProviderModelLimit,
  options: Schema.Record(Schema.String, Schema.Any),
  headers: Schema.Record(Schema.String, Schema.String),
  release_date: Schema.String,
});

export type ProviderModel = typeof ProviderModelSchema.Type;

export const ProviderStatus = Schema.Literals(["active", "inactive", "error"]);
export type ProviderStatus = typeof ProviderStatus.Type;

export const ProviderSource = Schema.Literals(["env", "config", "custom", "api"]);
export type ProviderSource = typeof ProviderSource.Type;

export const ProviderInfoSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  source: ProviderSource,
  status: ProviderStatus,
  apiKeySet: Schema.Boolean,
  models: Schema.Record(Schema.String, ProviderModelSchema),
});

export type ProviderInfo = typeof ProviderInfoSchema.Type;

export const ProviderListSchema = Schema.Array(ProviderInfoSchema);
export type ProviderList = typeof ProviderListSchema.Type;

export const SetProviderApiKeyInputSchema = Schema.Struct({
  providerId: TrimmedNonEmptyString,
  apiKey: Schema.String,
});

export type SetProviderApiKeyInput = typeof SetProviderApiKeyInputSchema.Type;

export const RemoveProviderInputSchema = Schema.Struct({
  providerId: TrimmedNonEmptyString,
});

export type RemoveProviderInput = typeof RemoveProviderInputSchema.Type;

export const ProviderHealthStatusSchema = Schema.Struct({
  providerId: Schema.String,
  healthy: Schema.Boolean,
  error: Schema.NullOr(Schema.String),
  latencyMs: Schema.NullOr(Schema.Number),
});

export type ProviderHealthStatus = typeof ProviderHealthStatusSchema.Type;

export const ProviderHealthStatusListSchema = Schema.Array(ProviderHealthStatusSchema);
export type ProviderHealthStatusList = typeof ProviderHealthStatusListSchema.Type;

export class ProviderConfigError extends Schema.TaggedErrorClass<ProviderConfigError>()(
  "ProviderConfigError",
  {
    detail: Schema.String,
    cause: Schema.optional(Schema.Defect),
  },
) {
  override get message(): string {
    return `Provider config error: ${this.detail}`;
  }
}
