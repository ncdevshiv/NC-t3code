/**
 * PiAdapterLive - Scoped live implementation for the Pi Agent provider adapter.
 *
 * Wraps `PiAppServerManager` behind the `PiAdapter` service contract and
 * maps manager failures into the shared `ProviderAdapterError` algebra.
 *
 * Spawns `pi --mode rpc` as a child process and communicates via JSONL RPC
 * over stdio, following the Pi RPC protocol from pi-mono-main.
 *
 * @module PiAdapterLive
 */
import {
  type CanonicalRequestType,
  type ProviderEvent,
  type ProviderRuntimeEvent,
  type ProviderSendTurnInput,
  type ProviderSession,
  type ProviderSessionStartInput,
  type ProviderTurnStartResult,
  type ProviderUserInputAnswers,
  RuntimeItemId,
  RuntimeRequestId,
  ProviderItemId,
  ThreadId,
  TurnId,
  ApprovalRequestId,
} from "@t3tools/contracts";
import { Effect, Layer, Queue, Stream } from "effect";

import {
  ProviderAdapterProcessError,
  ProviderAdapterRequestError,
  ProviderAdapterSessionClosedError,
  ProviderAdapterSessionNotFoundError,
  type ProviderAdapterError,
} from "../Errors.ts";
import { PiAdapter, type PiAdapterShape } from "../Services/PiAdapter.ts";
import type { ProviderThreadSnapshot } from "../Services/ProviderAdapter.ts";
import {
  PiAppServerManager,
  type PiAppServerStartSessionInput,
  resolvePiBinaryPath,
} from "../../piAppServerManager.ts";
import { ServerConfig } from "../../config.ts";

const PROVIDER = "pi" as const;

function toMessage(cause: unknown, fallback: string): string {
  if (cause instanceof Error && cause.message.length > 0) return cause.message;
  return fallback;
}

function toSessionError(
  threadId: ThreadId,
  cause: unknown,
): ProviderAdapterSessionNotFoundError | ProviderAdapterSessionClosedError | undefined {
  const normalized = toMessage(cause, "").toLowerCase();
  if (normalized.includes("unknown session") || normalized.includes("not found")) {
    return new ProviderAdapterSessionNotFoundError({ provider: PROVIDER, threadId, cause });
  }
  if (normalized.includes("closed")) {
    return new ProviderAdapterSessionClosedError({ provider: PROVIDER, threadId, cause });
  }
  return undefined;
}

function toRequestError(threadId: ThreadId, method: string, cause: unknown): ProviderAdapterError {
  const sessionError = toSessionError(threadId, cause);
  if (sessionError) return sessionError;
  return new ProviderAdapterRequestError({
    provider: PROVIDER,
    method,
    detail: toMessage(cause, `${method} failed`),
    cause,
  });
}

function asObject(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object") return undefined;
  return value as Record<string, unknown>;
}

function asRuntimeItemId(itemId: ProviderItemId): RuntimeItemId {
  return RuntimeItemId.makeUnsafe(itemId);
}

function asRuntimeRequestId(requestId: string): RuntimeRequestId {
  return RuntimeRequestId.makeUnsafe(requestId);
}

function resolveModelFromSelection(
  input: ProviderSendTurnInput,
): { model?: string; providerName?: string } {
  if (!input.modelSelection) return {};
  if (input.modelSelection.provider !== "pi") return {};
  return { model: input.modelSelection.model };
}

// ============================================================================
// Event mapping
// ============================================================================

function mapPiEventToRuntimeEvent(
  event: ProviderEvent,
  canonicalThreadId: ThreadId,
): ProviderRuntimeEvent | undefined {
  const payload = asObject(event.payload);
  const method = event.method ?? "";

  // Session lifecycle events
  if (event.kind === "session") {
    return {
      type: "session.started",
      eventId: event.id,
      provider: PROVIDER,
      threadId: canonicalThreadId,
      createdAt: event.createdAt,
      payload: { message: event.message },
    };
  }

  // Error events
  if (event.kind === "error") {
    return {
      type: "session.state.changed",
      eventId: event.id,
      provider: PROVIDER,
      threadId: canonicalThreadId,
      createdAt: event.createdAt,
      payload: { state: "error", reason: event.message },
    };
  }

  // Approval/user-input requests
  if (event.kind === "request") {
    const requestType: CanonicalRequestType = method.includes("requestUserInput")
      ? "tool_user_input"
      : method.includes("commandExecution") || method.includes("bash")
        ? "command_execution_approval"
        : method.includes("fileRead")
          ? "file_read_approval"
          : method.includes("fileChange")
            ? "file_change_approval"
            : "unknown";

    if (method.includes("requestUserInput")) {
      return {
        type: "user-input.requested",
        eventId: event.id,
        provider: PROVIDER,
        threadId: canonicalThreadId,
        createdAt: event.createdAt,
        ...(event.turnId ? { turnId: event.turnId } : {}),
        ...(event.itemId ? { itemId: asRuntimeItemId(event.itemId) } : {}),
        ...(event.requestId ? { requestId: asRuntimeRequestId(event.requestId) } : {}),
        payload: {
          questions: [],
        },
        providerRefs: {
          ...(event.turnId ? { providerTurnId: event.turnId } : {}),
          ...(event.itemId ? { providerItemId: event.itemId } : {}),
          ...(event.requestId ? { providerRequestId: event.requestId } : {}),
        },
      };
    }

    return {
      type: "request.opened",
      eventId: event.id,
      provider: PROVIDER,
      threadId: canonicalThreadId,
      createdAt: event.createdAt,
      ...(event.turnId ? { turnId: event.turnId } : {}),
      ...(event.itemId ? { itemId: asRuntimeItemId(event.itemId) } : {}),
      ...(event.requestId ? { requestId: asRuntimeRequestId(event.requestId) } : {}),
      payload: {
        requestType,
        detail: method,
        args: payload,
      },
      providerRefs: {
        ...(event.turnId ? { providerTurnId: event.turnId } : {}),
        ...(event.itemId ? { providerItemId: event.itemId } : {}),
        ...(event.requestId ? { providerRequestId: event.requestId } : {}),
      },
    };
  }

  // Notification events
  if (event.kind === "notification") {
    // Turn lifecycle
    if (method === "turn/started") {
      return {
        type: "turn.started",
        eventId: event.id,
        provider: PROVIDER,
        threadId: canonicalThreadId,
        createdAt: event.createdAt,
        ...(event.turnId ? { turnId: event.turnId } : {}),
        payload: {},
      };
    }

    if (method === "turn/completed") {
      return {
        type: "turn.completed",
        eventId: event.id,
        provider: PROVIDER,
        threadId: canonicalThreadId,
        createdAt: event.createdAt,
        ...(event.turnId ? { turnId: event.turnId } : {}),
        payload: { state: "completed" },
      };
    }

    // Content streaming
    if (method === "item/agentMessage/delta") {
      return {
        type: "content.delta",
        eventId: event.id,
        provider: PROVIDER,
        threadId: canonicalThreadId,
        createdAt: event.createdAt,
        ...(event.turnId ? { turnId: event.turnId } : {}),
        ...(event.itemId ? { itemId: asRuntimeItemId(event.itemId) } : {}),
        payload: {
          streamKind: "assistant_text",
          delta: event.textDelta ?? "",
        },
        providerRefs: {
          ...(event.turnId ? { providerTurnId: event.turnId } : {}),
          ...(event.itemId ? { providerItemId: event.itemId } : {}),
        },
      };
    }

    // Tool calls
    if (method === "item/tool/call") {
      return {
        type: "item.started",
        eventId: event.id,
        provider: PROVIDER,
        threadId: canonicalThreadId,
        createdAt: event.createdAt,
        ...(event.turnId ? { turnId: event.turnId } : {}),
        ...(event.itemId ? { itemId: asRuntimeItemId(event.itemId) } : {}),
        payload: {
          itemType: "dynamic_tool_call",
          data: payload,
        },
        providerRefs: {
          ...(event.turnId ? { providerTurnId: event.turnId } : {}),
          ...(event.itemId ? { providerItemId: event.itemId } : {}),
        },
      };
    }

    // Tool results
    if (method === "item/tool/result") {
      return {
        type: "item.completed",
        eventId: event.id,
        provider: PROVIDER,
        threadId: canonicalThreadId,
        createdAt: event.createdAt,
        ...(event.turnId ? { turnId: event.turnId } : {}),
        ...(event.itemId ? { itemId: asRuntimeItemId(event.itemId) } : {}),
        payload: {
          itemType: "dynamic_tool_call",
          data: payload,
        },
        providerRefs: {
          ...(event.turnId ? { providerTurnId: event.turnId } : {}),
          ...(event.itemId ? { providerItemId: event.itemId } : {}),
        },
      };
    }

    // Generic notification → session.state.changed
    return {
      type: "session.state.changed",
      eventId: event.id,
      provider: PROVIDER,
      threadId: canonicalThreadId,
      createdAt: event.createdAt,
      payload: { state: "running", detail: payload },
    };
  }

  return undefined;
}

// ============================================================================
// PiAdapterLive
// ============================================================================

export interface PiAdapterLiveOptions {
  readonly manager?: PiAppServerManager;
  readonly binaryPath?: string;
}

const makePiAdapter = Effect.fn("makePiAdapter")(function* (
  options?: PiAdapterLiveOptions,
) {
  const runtimeEventQueue = yield* Queue.unbounded<ProviderRuntimeEvent>();
  const _serverConfig = yield* ServerConfig;

  const manager = options?.manager ?? new PiAppServerManager();

  // Bridge PiAppServerManager events to our runtime event queue
  manager.on("event", (event: ProviderEvent) => {
    const threadId = event.threadId;
    if (!threadId) return;

    const runtimeEvent = mapPiEventToRuntimeEvent(event, threadId);
    if (runtimeEvent) {
      Queue.offer(runtimeEventQueue, runtimeEvent).pipe(Effect.runPromise, () => {});
    }
  });

  const startSession = (
    input: ProviderSessionStartInput,
  ): Effect.Effect<ProviderSession, ProviderAdapterError> =>
    Effect.tryPromise({
      try: async () => {
        const binaryPath = options?.binaryPath ?? resolvePiBinaryPath();
        const model = input.modelSelection?.provider === "pi"
          ? input.modelSelection.model
          : undefined;

        const startInput: PiAppServerStartSessionInput = {
          threadId: input.threadId,
          provider: "pi",
          ...(input.cwd ? { cwd: input.cwd } : {}),
          ...(model ? { model } : {}),
          resumeCursor: input.resumeCursor,
          binaryPath,
          runtimeMode: input.runtimeMode,
        };

        return manager.startSession(startInput);
      },
      catch: (cause) =>
        new ProviderAdapterProcessError({
          provider: PROVIDER,
          threadId: input.threadId,
          detail: toMessage(cause, "Failed to start Pi session"),
          cause,
        }),
    });

  const sendTurn = (
    input: ProviderSendTurnInput,
  ): Effect.Effect<ProviderTurnStartResult, ProviderAdapterError> =>
    Effect.tryPromise({
      try: async () => {
        const { model, providerName } = resolveModelFromSelection(input);
        const turnInput: import("../../piAppServerManager.ts").PiAppServerSendTurnInput = {
          threadId: input.threadId,
          ...(input.input ? { input: input.input } : {}),
          ...(model ? { model } : {}),
          ...(providerName ? { providerName } : {}),
        };
        return manager.sendTurn(turnInput);
      },
      catch: (cause) => toRequestError(input.threadId, "turn/start", cause),
    });

  const interruptTurn = (
    threadId: ThreadId,
    turnId?: TurnId,
  ): Effect.Effect<void, ProviderAdapterError> =>
    Effect.tryPromise({
      try: () => manager.interruptTurn(threadId, turnId),
      catch: (cause) => toRequestError(threadId, "turn/interrupt", cause),
    });

  const respondToRequest = (
    threadId: ThreadId,
    requestId: ApprovalRequestId,
    decision: "accept" | "decline" | "cancel" | "acceptForSession",
  ): Effect.Effect<void, ProviderAdapterError> =>
    Effect.tryPromise({
      try: () => manager.respondToRequest(threadId, requestId, decision),
      catch: (cause) => toRequestError(threadId, "request/respond", cause),
    });

  const respondToUserInput = (
    threadId: ThreadId,
    requestId: ApprovalRequestId,
    answers: ProviderUserInputAnswers,
  ): Effect.Effect<void, ProviderAdapterError> =>
    Effect.tryPromise({
      try: () => manager.respondToUserInput(threadId, requestId, answers),
      catch: (cause) => toRequestError(threadId, "userInput/respond", cause),
    });

  const stopSession = (threadId: ThreadId): Effect.Effect<void, ProviderAdapterError> =>
    Effect.sync(() => manager.stopSession(threadId));

  const listSessions = (): Effect.Effect<ReadonlyArray<ProviderSession>> =>
    Effect.sync(() => manager.listSessions());

  const hasSession = (threadId: ThreadId): Effect.Effect<boolean> =>
    Effect.sync(() => manager.hasSession(threadId));

  const readThread = (threadId: ThreadId): Effect.Effect<ProviderThreadSnapshot, ProviderAdapterError> =>
    Effect.tryPromise({
      try: async () => {
        const snapshot = await manager.readThread(threadId);
        return {
          threadId,
          turns: snapshot.turns.map((t) => ({ id: t.id, items: t.items })),
        };
      },
      catch: (cause) => toRequestError(threadId, "readThread", cause),
    });

  const rollbackThread = (
    threadId: ThreadId,
    numTurns: number,
  ): Effect.Effect<ProviderThreadSnapshot, ProviderAdapterError> =>
    Effect.tryPromise({
      try: async () => {
        const snapshot = await manager.rollbackThread(threadId, numTurns);
        return {
          threadId,
          turns: snapshot.turns.map((t) => ({ id: t.id, items: t.items })),
        };
      },
      catch: (cause) => toRequestError(threadId, "rollbackThread", cause),
    });

  const stopAll = (): Effect.Effect<void, ProviderAdapterError> =>
    Effect.sync(() => manager.stopAll());

  const streamEvents = Stream.fromQueue(runtimeEventQueue);

  return {
    provider: PROVIDER,
    capabilities: { sessionModelSwitch: "unsupported" },
    startSession,
    sendTurn,
    interruptTurn,
    respondToRequest,
    respondToUserInput,
    stopSession,
    listSessions,
    hasSession,
    readThread,
    rollbackThread,
    stopAll,
    streamEvents,
  } satisfies PiAdapterShape;
});

export const PiAdapterLive = Layer.effect(PiAdapter, makePiAdapter());

export function makePiAdapterLive(options?: PiAdapterLiveOptions) {
  return Layer.effect(PiAdapter, makePiAdapter(options));
}
