/**
 * OpencodeAdapter - OpenCode Agent implementation of the generic provider adapter contract.
 *
 * This service owns OpenCode runtime/session semantics and emits canonical
 * provider runtime events. It delegates to the OpenCode runtime from the
 * opencode-dev codebase.
 *
 * @module OpencodeAdapter
 */
import { ServiceMap } from "effect";

import type { ProviderAdapterError } from "../Errors.ts";
import type { ProviderAdapterShape } from "./ProviderAdapter.ts";

/**
 * OpencodeAdapterShape - Service API for the OpenCode Agent provider adapter.
 */
export interface OpencodeAdapterShape extends ProviderAdapterShape<ProviderAdapterError> {
  readonly provider: "opencode";
}

/**
 * OpencodeAdapter - Service tag for OpenCode Agent provider adapter operations.
 */
export class OpencodeAdapter extends ServiceMap.Service<OpencodeAdapter, OpencodeAdapterShape>()(
  "t3/provider/Services/OpencodeAdapter",
) {}
