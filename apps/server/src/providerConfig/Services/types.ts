/**
 * Provider Configuration Types
 *
 * Based on opencode/kilocode provider implementations.
 * These types mirror the contracts package but are specific to server implementation.
 */
import type { ProviderModel } from "@t3tools/contracts";

export interface ProviderInfo {
  id: string;
  name: string;
  source: "env" | "config" | "custom" | "api";
  status: "active" | "inactive" | "error";
  apiKeySet: boolean;
  models: Record<string, ProviderModel>;
}

export interface ProviderHealthStatus {
  providerId: string;
  healthy: boolean;
  error: string | null;
  latencyMs: number | null;
}

export type { ProviderModel };

export interface ProviderDefinition {
  id: string;
  name: string;
  source: "env" | "config" | "custom" | "api";
  env: string[];
  apiKeyEnvVar?: string;
  baseURL?: string;
  npmPackage?: string;
}

/**
 * Bundled Provider Definitions
 *
 * Based on opencode/kilocode BUNDLED_PROVIDERS + CUSTOM_LOADERS.
 * Contains ALL providers supported by the system.
 */
export const BUNDLED_PROVIDERS: Record<string, ProviderDefinition> = {
  // AI SDK Bundled Providers (21 providers)
  "@ai-sdk/amazon-bedrock": {
    id: "amazon-bedrock",
    name: "Amazon Bedrock",
    source: "env",
    env: [
      "AWS_REGION",
      "AWS_PROFILE",
      "AWS_ACCESS_KEY_ID",
      "AWS_BEARER_TOKEN_BEDROCK",
      "AWS_WEB_IDENTITY_TOKEN_FILE",
    ],
    npmPackage: "@ai-sdk/amazon-bedrock",
  },
  "@ai-sdk/anthropic": {
    id: "anthropic",
    name: "Anthropic",
    source: "env",
    env: ["ANTHROPIC_API_KEY"],
    apiKeyEnvVar: "ANTHROPIC_API_KEY",
    npmPackage: "@ai-sdk/anthropic",
  },
  "@ai-sdk/azure": {
    id: "azure",
    name: "Azure AI",
    source: "config",
    env: ["AZURE_API_KEY", "AZURE_RESOURCE_NAME"],
    apiKeyEnvVar: "AZURE_API_KEY",
    npmPackage: "@ai-sdk/azure",
  },
  "@ai-sdk/google": {
    id: "google",
    name: "Google AI (Gemini)",
    source: "env",
    env: ["GOOGLE_GENERATIVE_AI_API_KEY", "GEMINI_API_KEY"],
    apiKeyEnvVar: "GOOGLE_GENERATIVE_AI_API_KEY",
    npmPackage: "@ai-sdk/google",
  },
  "@ai-sdk/google-vertex": {
    id: "google-vertex",
    name: "Google Vertex AI",
    source: "env",
    env: ["GOOGLE_CLOUD_PROJECT", "GCP_PROJECT", "GCLOUD_PROJECT", "GOOGLE_VERTEX_LOCATION"],
    baseURL: "https://{location}-aiplatform.googleapis.com",
    npmPackage: "@ai-sdk/google-vertex",
  },
  "@ai-sdk/google-vertex/anthropic": {
    id: "google-vertex-anthropic",
    name: "Google Vertex AI (Anthropic)",
    source: "env",
    env: ["GOOGLE_CLOUD_PROJECT", "GCP_PROJECT", "GCLOUD_PROJECT", "VERTEX_LOCATION"],
    npmPackage: "@ai-sdk/google-vertex/anthropic",
  },
  "@ai-sdk/openai": {
    id: "openai",
    name: "OpenAI",
    source: "env",
    env: ["OPENAI_API_KEY"],
    apiKeyEnvVar: "OPENAI_API_KEY",
    npmPackage: "@ai-sdk/openai",
  },
  "@ai-sdk/openai-compatible": {
    id: "openai-compatible",
    name: "OpenAI Compatible",
    source: "custom",
    env: [],
    npmPackage: "@ai-sdk/openai-compatible",
  },
  "@openrouter/ai-sdk-provider": {
    id: "openrouter",
    name: "OpenRouter",
    source: "env",
    env: ["OPENROUTER_API_KEY"],
    apiKeyEnvVar: "OPENROUTER_API_KEY",
    npmPackage: "@openrouter/ai-sdk-provider",
  },
  "@ai-sdk/xai": {
    id: "xai",
    name: "xAI (Grok)",
    source: "env",
    env: ["XAI_API_KEY"],
    apiKeyEnvVar: "XAI_API_KEY",
    npmPackage: "@ai-sdk/xai",
  },
  "@ai-sdk/mistral": {
    id: "mistral",
    name: "Mistral AI",
    source: "env",
    env: ["MISTRAL_API_KEY"],
    apiKeyEnvVar: "MISTRAL_API_KEY",
    npmPackage: "@ai-sdk/mistral",
  },
  "@ai-sdk/groq": {
    id: "groq",
    name: "Groq",
    source: "env",
    env: ["GROQ_API_KEY"],
    apiKeyEnvVar: "GROQ_API_KEY",
    npmPackage: "@ai-sdk/groq",
  },
  "@ai-sdk/deepinfra": {
    id: "deepinfra",
    name: "DeepInfra",
    source: "env",
    env: ["DEEPINFRA_API_KEY"],
    apiKeyEnvVar: "DEEPINFRA_API_KEY",
    npmPackage: "@ai-sdk/deepinfra",
  },
  "@ai-sdk/cerebras": {
    id: "cerebras",
    name: "Cerebras",
    source: "env",
    env: ["CEREBRAS_API_KEY"],
    apiKeyEnvVar: "CEREBRAS_API_KEY",
    npmPackage: "@ai-sdk/cerebras",
  },
  "@ai-sdk/cohere": {
    id: "cohere",
    name: "Cohere",
    source: "env",
    env: ["COHERE_API_KEY"],
    apiKeyEnvVar: "COHERE_API_KEY",
    npmPackage: "@ai-sdk/cohere",
  },
  "@ai-sdk/gateway": {
    id: "gateway",
    name: "AI Gateway",
    source: "config",
    env: [],
    npmPackage: "@ai-sdk/gateway",
  },
  "@ai-sdk/togetherai": {
    id: "togetherai",
    name: "Together AI",
    source: "env",
    env: ["TOGETHER_API_KEY"],
    apiKeyEnvVar: "TOGETHER_API_KEY",
    npmPackage: "@ai-sdk/togetherai",
  },
  "@ai-sdk/perplexity": {
    id: "perplexity",
    name: "Perplexity",
    source: "env",
    env: ["PERPLEXITY_API_KEY"],
    apiKeyEnvVar: "PERPLEXITY_API_KEY",
    npmPackage: "@ai-sdk/perplexity",
  },
  "@ai-sdk/vercel": {
    id: "vercel",
    name: "Vercel AI",
    source: "env",
    env: ["VERCEL_API_TOKEN"],
    apiKeyEnvVar: "VERCEL_API_TOKEN",
    npmPackage: "@ai-sdk/vercel",
  },
  "gitlab-ai-provider": {
    id: "gitlab",
    name: "GitLab AI",
    source: "env",
    env: ["GITLAB_TOKEN", "GITLAB_INSTANCE_URL"],
    apiKeyEnvVar: "GITLAB_TOKEN",
    npmPackage: "gitlab-ai-provider",
  },
  "@ai-sdk/github-copilot": {
    id: "github-copilot",
    name: "GitHub Copilot",
    source: "env",
    env: ["GITHUB_TOKEN"],
    apiKeyEnvVar: "GITHUB_TOKEN",
    npmPackage: "@ai-sdk/github-copilot",
  },
  "venice-ai-sdk-provider": {
    id: "venice",
    name: "Venice AI",
    source: "env",
    env: ["VENICE_API_KEY"],
    apiKeyEnvVar: "VENICE_API_KEY",
    npmPackage: "venice-ai-sdk-provider",
  },

  // Additional Providers (from custom loaders)
  "azure-cognitive-services": {
    id: "azure-cognitive-services",
    name: "Azure Cognitive Services",
    source: "env",
    env: ["AZURE_COGNITIVE_SERVICES_RESOURCE_NAME"],
    baseURL: "https://{resourceName}.cognitiveservices.azure.com/openai",
    npmPackage: "@ai-sdk/azure",
  },
  "cloudflare-workers-ai": {
    id: "cloudflare-workers-ai",
    name: "Cloudflare Workers AI",
    source: "env",
    env: ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_KEY"],
    baseURL: "https://api.cloudflare.com/client/v4/accounts/{accountId}/ai/v1",
    npmPackage: "@ai-sdk/openai-compatible",
  },
  "cloudflare-ai-gateway": {
    id: "cloudflare-ai-gateway",
    name: "Cloudflare AI Gateway",
    source: "env",
    env: ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_GATEWAY_ID", "CLOUDFLARE_API_TOKEN"],
    npmPackage: "ai-gateway-provider",
  },
  "sap-ai-core": {
    id: "sap-ai-core",
    name: "SAP AI Core",
    source: "api",
    env: ["AICORE_SERVICE_KEY", "AICORE_DEPLOYMENT_ID", "AICORE_RESOURCE_GROUP"],
    npmPackage: "@ai-sdk/openai-compatible",
  },
  zenmux: {
    id: "zenmux",
    name: "Zenmux",
    source: "env",
    env: ["ZENMUX_API_KEY"],
    apiKeyEnvVar: "ZENMUX_API_KEY",
    npmPackage: "@openrouter/ai-sdk-provider",
  },
  opencode: {
    id: "opencode",
    name: "OpenCode",
    source: "env",
    env: ["OPENCODE_API_KEY"],
    apiKeyEnvVar: "OPENCODE_API_KEY",
    npmPackage: "@ai-sdk/openai-compatible",
  },
  kilo: {
    id: "kilo",
    name: "Kilo Gateway",
    source: "env",
    env: ["KILO_API_KEY", "KILO_ORG_ID"],
    apiKeyEnvVar: "KILO_API_KEY",
    baseURL: "https://api.kilo.ai/api/openrouter",
    npmPackage: "@kilocode/kilo-gateway",
  },
  apertis: {
    id: "apertis",
    name: "Apertis",
    source: "env",
    env: ["APERTIS_API_KEY", "APERTIS_BASE_URL"],
    apiKeyEnvVar: "APERTIS_API_KEY",
    baseURL: "https://api.apertis.ai/v1",
    npmPackage: "@ai-sdk/openai-compatible",
  },
};

/**
 * Default headers for OpenAI-compatible providers
 */
export const DEFAULT_HEADERS = {
  "HTTP-Referer": "https://t3code.ai/",
  "X-Title": "T3 Code",
};

/**
 * Get all provider IDs (e.g. "openai", "anthropic")
 */
export function getProviderIds(): string[] {
  return Object.values(BUNDLED_PROVIDERS).map((def) => def.id);
}

/**
 * Get provider definition by provider ID (e.g. "openai", "anthropic")
 * Note: BUNDLED_PROVIDERS is keyed by npm package name, so we search by the `id` field.
 */
export function getProviderDef(providerId: string): ProviderDefinition | undefined {
  return Object.values(BUNDLED_PROVIDERS).find((def) => def.id === providerId);
}
