export interface Provider {
  readonly id: string;
  readonly name: string;
  readonly baseurl: string;
  readonly aisdk: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface Model {
  readonly id: string;
  readonly providerId: string;
  readonly baseurlId: number | null;
  readonly name: string;
  readonly family: string;
  readonly modelId: string;
  readonly toolCall: boolean;
  readonly reasoning: boolean;
  readonly structuredOutput: boolean;
  readonly contextLimit: number;
  readonly inputLimit: number;
  readonly outputLimit: number;
  readonly inputCost: number;
  readonly outputCost: number;
  readonly reasoningCost: number;
  readonly cacheReadCost: number;
  readonly cacheWriteCost: number;
  readonly audioInputCost: number;
  readonly audioOutputCost: number;
  readonly temperature: number;
  readonly weights: string;
  readonly knowledge: string;
  readonly releaseDate: string;
  readonly lastUpdated: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ApiKey {
  readonly id: number;
  readonly providerId: string;
  readonly baseurlId: number | null;
  readonly keyValue: string;
  readonly label: string;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProviderBaseurl {
  readonly id: number;
  readonly providerId: string;
  readonly baseurl: string;
  readonly isDefault: boolean;
}

export interface AgentInfo {
  readonly providerId: string;
  readonly name: string;
  readonly installed: boolean;
  readonly installCommand?: string;
  readonly version?: string;
  readonly homepage?: string;
}

export interface AgentInstallResult {
  readonly success: boolean;
  readonly message: string;
  readonly version?: string;
}

export interface ProviderWithModels {
  readonly provider: Provider;
  readonly models: readonly Model[];
  readonly apiKeys: readonly ApiKey[];
  readonly baseurls: readonly ProviderBaseurl[];
}

export interface ModelSearchFilters {
  readonly providerId?: string;
  readonly capability?: "tool_call" | "reasoning" | "structured_output";
  readonly maxInputCost?: number;
  readonly maxOutputCost?: number;
  readonly minContextLimit?: number;
  readonly hasPricing?: boolean;
}

export interface CostBreakdown {
  readonly inputCost: number;
  readonly outputCost: number;
  readonly cacheReadCost: number;
  readonly cacheWriteCost: number;
  readonly reasoningCost: number;
  readonly totalCost: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cachedTokens: number;
  readonly reasoningTokens: number;
}

export interface CompactionRecommendation {
  readonly shouldCompact: boolean;
  readonly currentTokens: number;
  readonly contextLimit: number;
  readonly usagePercentage: number;
  readonly recommendedStrategy: "none" | "summarize" | "truncate" | "hybrid";
  readonly estimatedTokensToRemove: number;
}
