/**
 * KiloAdapter - Kilo Agent implementation of the generic provider adapter contract.
 *
 * This service owns Kilo runtime/session semantics and emits canonical
 * provider runtime events. It delegates to the Kilo runtime from the
 * kilocode-main codebase.
 *
 * @module KiloAdapter
 */
import { ServiceMap } from "effect";

import type { ProviderAdapterError } from "../Errors.ts";
import type { ProviderAdapterShape } from "./ProviderAdapter.ts";

/**
 * KiloAdapterShape - Service API for the Kilo Agent provider adapter.
 */
export interface KiloAdapterShape extends ProviderAdapterShape<ProviderAdapterError> {
  readonly provider: "kilo";
}

/**
 * KiloAdapter - Service tag for Kilo Agent provider adapter operations.
 */
export class KiloAdapter extends ServiceMap.Service<KiloAdapter, KiloAdapterShape>()(
  "t3/provider/Services/KiloAdapter",
) {}
