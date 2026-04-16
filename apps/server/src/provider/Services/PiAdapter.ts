/**
 * PiAdapter - Pi Agent implementation of the generic provider adapter contract.
 *
 * This service owns Pi runtime/session semantics and emits canonical
 * provider runtime events. It delegates to the Pi coding-agent runtime
 * from the pi-mono-main codebase.
 *
 * @module PiAdapter
 */
import { ServiceMap } from "effect";

import type { ProviderAdapterError } from "../Errors.ts";
import type { ProviderAdapterShape } from "./ProviderAdapter.ts";

/**
 * PiAdapterShape - Service API for the Pi Agent provider adapter.
 */
export interface PiAdapterShape extends ProviderAdapterShape<ProviderAdapterError> {
  readonly provider: "pi";
}

/**
 * PiAdapter - Service tag for Pi Agent provider adapter operations.
 */
export class PiAdapter extends ServiceMap.Service<PiAdapter, PiAdapterShape>()(
  "t3/provider/Services/PiAdapter",
) {}
