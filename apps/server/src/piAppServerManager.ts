/**
 * PiAppServerManager - Manages Pi agent subprocesses using JSONL RPC over stdio.
 *
 * Spawns `pi --mode rpc` as a child process and communicates via
 * newline-delimited JSON on stdin/stdout, following the Pi RPC protocol.
 *
 * Based on the CodexAppServerManager pattern and the Pi RPC protocol
 * defined in pi-mono-main/packages/coding-agent/src/modes/rpc/.
 *
 * @module PiAppServerManager
 */
import { type ChildProcessWithoutNullStreams, spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import readline from "node:readline";

import {
  ApprovalRequestId,
  EventId,
  type ProviderApprovalDecision,
  type ProviderEvent,
  type ProviderSession,
  type ProviderTurnStartResult,
  type ProviderUserInputAnswers,
  ProviderItemId,
  ThreadId,
  TurnId,
} from "@t3tools/contracts";
import { Effect, ServiceMap } from "effect";

// ============================================================================
// Types
// ============================================================================

interface PendingRpcRequest {
  command: string;
  timeout: ReturnType<typeof setTimeout>;
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

interface PiSessionContext {
  session: ProviderSession;
  child: ChildProcessWithoutNullStreams;
  output: readline.Interface;
  pending: Map<string, PendingRpcRequest>;
  pendingExtensionRequests: Map<
    string,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >;
  nextCommandId: number;
  stopping: boolean;
}

export interface PiAppServerStartSessionInput {
  readonly threadId: ThreadId;
  readonly provider?: "pi";
  readonly cwd?: string;
  readonly model?: string;
  readonly providerName?: string;
  readonly resumeCursor?: unknown;
  readonly binaryPath: string;
  readonly homePath?: string;
  readonly runtimeMode: "approval-required" | "full-access";
}

export interface PiAppServerSendTurnInput {
  readonly threadId: ThreadId;
  readonly input?: string;
  readonly attachments?: ReadonlyArray<{ type: "image"; url: string }>;
  readonly model?: string;
  readonly providerName?: string;
}

export interface PiThreadTurnSnapshot {
  id: TurnId;
  items: unknown[];
}

export interface PiThreadSnapshot {
  threadId: string;
  turns: PiThreadTurnSnapshot[];
}

export interface PiAvailableModel {
  id: string;
  provider: string;
  name?: string | undefined;
  description?: string | undefined;
  contextWindow?: number | undefined;
  supportsStreaming?: boolean | undefined;
  supportsThinking?: boolean | undefined;
  supportsImages?: boolean | undefined;
}

// ============================================================================
// Helpers
// ============================================================================

function toMessage(cause: unknown, fallback: string): string {
  if (cause instanceof Error && cause.message.length > 0) {
    return cause.message;
  }
  return fallback;
}

/**
 * Kill a child process tree (Windows-safe).
 */
function killChildTree(child: ChildProcessWithoutNullStreams): void {
  if (process.platform === "win32" && child.pid !== undefined) {
    try {
      spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      return;
    } catch {
      // Fall through to direct kill when taskkill is unavailable.
    }
  }
  child.kill();
}

function asObject(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function asArray(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function toTurnId(value: string | undefined): TurnId | undefined {
  return value?.trim() ? TurnId.makeUnsafe(value) : undefined;
}

function toProviderItemId(value: string | undefined): ProviderItemId | undefined {
  return value?.trim() ? ProviderItemId.makeUnsafe(value) : undefined;
}

function readResumeThreadId(input: { resumeCursor?: unknown }): string | undefined {
  const cursor = asObject(input.resumeCursor);
  if (!cursor) return undefined;
  const threadId = asString(cursor.threadId) ?? asString(cursor.sessionId);
  return threadId?.trim() || undefined;
}

/**
 * Resolve the pi binary path. Checks for `pi` in PATH, then falls back
 * to common locations.
 */
export function resolvePiBinaryPath(): string {
  // Try to find pi in PATH
  try {
    const result = spawnSync("pi", ["--version"], {
      stdio: "pipe",
      shell: process.platform === "win32",
      timeout: 3_000,
    });
    if (result.status === 0) {
      return "pi";
    }
  } catch {
    // pi not found in PATH
  }

  // Try npx
  try {
    const result = spawnSync("npx", ["@anthropic-ai/pi", "--version"], {
      stdio: "pipe",
      shell: process.platform === "win32",
      timeout: 5_000,
    });
    if (result.status === 0) {
      return "npx";
    }
  } catch {
    // npx pi not found
  }

  // Default - will fail at spawn time with a clear error
  return "pi";
}

// ============================================================================
// PiAppServerManager
// ============================================================================

export interface PiAppServerManagerEvents {
  event: [event: ProviderEvent];
}

export class PiAppServerManager extends EventEmitter<PiAppServerManagerEvents> {
  private readonly sessions = new Map<ThreadId, PiSessionContext>();

  private runPromise: (effect: Effect.Effect<unknown, never>) => Promise<unknown>;
  constructor(services?: ServiceMap.ServiceMap<never>) {
    super();
    this.runPromise = services ? Effect.runPromiseWith(services) : Effect.runPromise;
  }

  // --------------------------------------------------------------------------
  // Session lifecycle
  // --------------------------------------------------------------------------

  async startSession(input: PiAppServerStartSessionInput): Promise<ProviderSession> {
    const threadId = input.threadId;
    const now = new Date().toISOString();
    let context: PiSessionContext | undefined;

    try {
      const resolvedCwd = input.cwd ?? process.cwd();

      const session: ProviderSession = {
        provider: "pi",
        status: "connecting",
        runtimeMode: input.runtimeMode,
        model: input.model,
        cwd: resolvedCwd,
        threadId,
        createdAt: now,
        updatedAt: now,
      };

      const piBinaryPath = input.binaryPath;
      const piHomePath = input.homePath;

      // Build spawn args: pi --mode rpc [--model <model>] [--provider <provider>]
      const spawnArgs = ["--mode", "rpc"];
      if (input.model) {
        spawnArgs.push("--model", input.model);
      }
      if (input.providerName) {
        spawnArgs.push("--provider", input.providerName);
      }
      if (input.runtimeMode === "approval-required") {
        // Pi doesn't have a direct approval mode, but we can set tools to require confirmation
        // This is handled at the agent level, not the CLI level
      }

      const child = spawn(piBinaryPath, spawnArgs, {
        cwd: resolvedCwd,
        env: {
          ...process.env,
          ...(piHomePath ? { PI_HOME: piHomePath } : {}),
          PI_CODING_AGENT: "true",
        },
        stdio: ["pipe", "pipe", "pipe"],
        shell: process.platform === "win32",
      });

      const output = readline.createInterface({ input: child.stdout });

      context = {
        session,
        child,
        output,
        pending: new Map(),
        pendingExtensionRequests: new Map(),
        nextCommandId: 1,
        stopping: false,
      };

      this.sessions.set(threadId, context);
      this.attachProcessListeners(context);

      this.emitLifecycleEvent(context, "session/connecting", "Starting pi --mode rpc");

      // Wait briefly for the process to initialize
      // Pi RPC mode emits events on stdout; we wait for a get_state response
      // to confirm the process is ready.
      try {
        const stateResponse = await this.sendCommand(context, "get_state", {}, 10_000);
        const stateData = asObject(stateResponse);
        if (stateData) {
          const model = asObject(stateData.model);
          const modelId = asString(model?.id);
          if (modelId && !session.model) {
            this.updateSession(context, { model: modelId });
          }
        }
      } catch (probeError) {
        // get_state might fail if pi isn't fully initialized yet,
        // but the process is running - we can proceed
        await Effect.logInfo("pi get_state probe completed (may have timed out)", {
          threadId,
          error: toMessage(probeError, "unknown"),
        }).pipe(this.runPromise);
      }

      // If resuming, try to switch to the existing session
      const resumeSessionId = readResumeThreadId(input);
      if (resumeSessionId) {
        try {
          await this.sendCommand(context, "switch_session", { sessionPath: resumeSessionId }, 10_000);
          this.emitLifecycleEvent(
            context,
            "session/threadOpenResolved",
            `Resumed pi session ${resumeSessionId}.`,
          );
        } catch {
          this.emitLifecycleEvent(
            context,
            "session/threadResumeFallback",
            `Could not resume session ${resumeSessionId}; using current session.`,
          );
        }
      }

      this.updateSession(context, { status: "ready" });
      this.emitLifecycleEvent(context, "session/ready", "Pi agent session ready");
      return { ...context.session };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to start Pi session.";
      if (context) {
        this.updateSession(context, {
          status: "error",
          lastError: message,
        });
        this.emitErrorEvent(context, "session/startFailed", message);
        this.stopSession(threadId);
      } else {
        this.emitEvent({
          id: EventId.makeUnsafe(randomUUID()),
          kind: "error",
          provider: "pi",
          threadId,
          createdAt: new Date().toISOString(),
          method: "session/startFailed",
          message,
        });
      }
      throw new Error(message, { cause: error });
    }
  }

  // --------------------------------------------------------------------------
  // Turn management
  // --------------------------------------------------------------------------

  async sendTurn(input: PiAppServerSendTurnInput): Promise<ProviderTurnStartResult> {
    const context = this.requireSession(input.threadId);

    const message = input.input ?? "";
    if (!message.trim() && !(input.attachments && input.attachments.length > 0)) {
      throw new Error("Turn input must include text or attachments.");
    }

    // Build images array from attachments
    const images: Array<{ type: "image"; url: string }> = [];
    for (const attachment of input.attachments ?? []) {
      if (attachment.type === "image") {
        images.push({ type: "image", url: attachment.url });
      }
    }

    // If a model change is requested, set it first
    if (input.model || input.providerName) {
      try {
        const modelsResponse = await this.sendCommand(context, "get_available_models", {}, 10_000);
        const modelsData = asObject(modelsResponse);
        const models = asArray(modelsData?.models) ?? [];
        const targetModel = models.find((m: unknown) => {
          const model = asObject(m);
          if (!model) return false;
          if (input.providerName && asString(model.provider) !== input.providerName) return false;
          if (input.model && asString(model.id) !== input.model) return false;
          return true;
        });
        if (targetModel) {
          const modelObj = asObject(targetModel);
          await this.sendCommand(
            context,
            "set_model",
            { provider: asString(modelObj?.provider), modelId: asString(modelObj?.id) },
            10_000,
          );
        }
      } catch {
        // Model change is best-effort; continue with prompt
      }
    }

    // Send the prompt command
    // Pi's prompt is async - events stream after the response
    const promptResponse = await this.sendCommand(
      context,
      "prompt",
      {
        message,
        ...(images.length > 0 ? { images } : {}),
      },
      15_000,
    );

    // Pi RPC returns { type: "response", command: "prompt", success: true }
    // The actual turn ID comes from the streamed events
    // Generate a turn ID from the response or create one
    const responseData = asObject(promptResponse);
    const turnIdRaw = asString(responseData?.turnId) ?? asString(responseData?.id);
    const turnId = turnIdRaw ? TurnId.makeUnsafe(turnIdRaw) : TurnId.makeUnsafe(randomUUID());

    this.updateSession(context, {
      status: "running",
      activeTurnId: turnId,
    });

    return {
      threadId: context.session.threadId,
      turnId,
      ...(context.session.resumeCursor !== undefined
        ? { resumeCursor: context.session.resumeCursor }
        : {}),
    };
  }

  async interruptTurn(threadId: ThreadId, _turnId?: TurnId): Promise<void> {
    const context = this.requireSession(threadId);
    try {
      await this.sendCommand(context, "abort", {}, 10_000);
    } catch {
      // Best-effort abort
    }
    this.updateSession(context, {
      status: "ready",
      activeTurnId: undefined,
    });
  }

  // --------------------------------------------------------------------------
  // Approval / user input
  // --------------------------------------------------------------------------

  async respondToRequest(
    threadId: ThreadId,
    _requestId: ApprovalRequestId,
    _decision: ProviderApprovalDecision,
  ): Promise<void> {
    const context = this.requireSession(threadId);
    // Pi's approval model is handled differently than Codex.
    // For tool approval, Pi uses extension_ui_request/response.
    // For now, we acknowledge the request. Full approval flow
    // will be implemented when we integrate Pi's permission system.
    this.emitEvent({
      id: EventId.makeUnsafe(randomUUID()),
      kind: "notification",
      provider: "pi",
      threadId: context.session.threadId,
      createdAt: new Date().toISOString(),
      method: "item/requestApproval/decision",
      payload: { decision: _decision },
    });
  }

  async respondToUserInput(
    threadId: ThreadId,
    requestId: ApprovalRequestId,
    answers: ProviderUserInputAnswers,
  ): Promise<void> {
    const context = this.requireSession(threadId);
    // Respond to a pending extension UI request
    const pending = context.pendingExtensionRequests.get(requestId);
    if (pending) {
      context.pendingExtensionRequests.delete(requestId);
      // Build the extension_ui_response
      const firstAnswer = Object.values(answers)[0];
      if (typeof firstAnswer === "string") {
        this.writeCommand(context, {
          type: "extension_ui_response",
          id: requestId,
          value: firstAnswer,
        });
      } else if (firstAnswer === undefined || firstAnswer === null) {
        this.writeCommand(context, {
          type: "extension_ui_response",
          id: requestId,
          cancelled: true,
        });
      }
      pending.resolve(answers);
    }

    this.emitEvent({
      id: EventId.makeUnsafe(randomUUID()),
      kind: "notification",
      provider: "pi",
      threadId: context.session.threadId,
      createdAt: new Date().toISOString(),
      method: "item/tool/requestUserInput/answered",
      requestId,
      payload: { requestId, answers },
    });
  }

  // --------------------------------------------------------------------------
  // Session management
  // --------------------------------------------------------------------------

  stopSession(threadId: ThreadId): void {
    const context = this.sessions.get(threadId);
    if (!context) {
      return;
    }

    context.stopping = true;

    for (const pending of context.pending.values()) {
      clearTimeout(pending.timeout);
      pending.reject(new Error("Session stopped before command completed."));
    }
    context.pending.clear();
    context.pendingExtensionRequests.clear();

    context.output.close();

    if (!context.child.killed) {
      killChildTree(context.child);
    }

    this.updateSession(context, {
      status: "closed",
      activeTurnId: undefined,
    });
    this.emitLifecycleEvent(context, "session/closed", "Session stopped");
    this.sessions.delete(threadId);
  }

  listSessions(): ProviderSession[] {
    return Array.from(this.sessions.values(), ({ session }) => ({ ...session }));
  }

  hasSession(threadId: ThreadId): boolean {
    return this.sessions.has(threadId);
  }

  stopAll(): void {
    for (const threadId of this.sessions.keys()) {
      this.stopSession(threadId);
    }
  }

  // --------------------------------------------------------------------------
  // Model discovery
  // --------------------------------------------------------------------------

  async getAvailableModels(threadId: ThreadId): Promise<PiAvailableModel[]> {
    const context = this.requireSession(threadId);
    try {
      const response = await this.sendCommand(context, "get_available_models", {}, 10_000);
      const data = asObject(response);
      const models = asArray(data?.models) ?? [];
      return models.map((m: unknown) => {
        const model = asObject(m) ?? {};
        return {
          id: asString(model.id) ?? "unknown",
          provider: asString(model.provider) ?? "unknown",
          name: asString(model.name),
          description: asString(model.description),
          contextWindow: asNumber(model.contextWindow),
          supportsStreaming: model.supportsStreaming === true,
          supportsThinking: model.supportsThinking === true,
          supportsImages: model.supportsImages === true,
        };
      });
    } catch {
      return [];
    }
  }

  // --------------------------------------------------------------------------
  // Thread read/rollback (delegated to pi session)
  // --------------------------------------------------------------------------

  async readThread(threadId: ThreadId): Promise<PiThreadSnapshot> {
    const context = this.requireSession(threadId);
    try {
      const response = await this.sendCommand(context, "get_messages", {}, 15_000);
      const data = asObject(response);
      const messages = asArray(data?.messages) ?? [];

      // Map pi messages to our thread snapshot format
      const turnId = TurnId.makeUnsafe(randomUUID());
      return {
        threadId,
        turns: [
          {
            id: turnId,
            items: messages,
          },
        ],
      };
    } catch {
      return { threadId, turns: [] };
    }
  }

  async rollbackThread(threadId: ThreadId, _numTurns: number): Promise<PiThreadSnapshot> {
    // Pi doesn't have a direct rollback command in RPC mode.
    // Revert is done via message deletion. For now, return current state.
    return this.readThread(threadId);
  }

  // --------------------------------------------------------------------------
  // Private: process communication
  // --------------------------------------------------------------------------

  private requireSession(threadId: ThreadId): PiSessionContext {
    const context = this.sessions.get(threadId);
    if (!context) {
      throw new Error(`Unknown session for thread: ${threadId}`);
    }
    if (context.session.status === "closed") {
      throw new Error(`Session is closed for thread: ${threadId}`);
    }
    return context;
  }

  private attachProcessListeners(context: PiSessionContext): void {
    context.output.on("line", (line) => {
      this.handleStdoutLine(context, line);
    });

    context.child.stderr.on("data", (chunk: Buffer) => {
      const raw = chunk.toString();
      const lines = raw.split(/\r?\n/g);
      for (const rawLine of lines) {
        const trimmed = rawLine.trim();
        if (!trimmed) continue;
        this.emitNotificationEvent(context, "process/stderr", trimmed);
      }
    });

    context.child.on("error", (error) => {
      const message = error.message || "pi process errored.";
      this.updateSession(context, {
        status: "error",
        lastError: message,
      });
      this.emitErrorEvent(context, "process/error", message);
    });

    context.child.on("exit", (code, signal) => {
      if (context.stopping) {
        return;
      }
      const message = `pi process exited (code=${code ?? "null"}, signal=${signal ?? "null"}).`;
      this.updateSession(context, {
        status: "closed",
        activeTurnId: undefined,
        lastError: code === 0 ? context.session.lastError : message,
      });
      this.emitLifecycleEvent(context, "session/exited", message);
      this.sessions.delete(context.session.threadId);
    });
  }

  private handleStdoutLine(context: PiSessionContext, line: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      this.emitErrorEvent(context, "protocol/parseError", "Received invalid JSON from pi process.");
      return;
    }

    if (!parsed || typeof parsed !== "object") {
      this.emitErrorEvent(context, "protocol/invalidMessage", "Received non-object from pi process.");
      return;
    }

    const record = parsed as Record<string, unknown>;
    const type = asString(record.type);

    // Pi RPC protocol message types:
    // 1. "response" - response to a command we sent
    // 2. Agent session events - streamed during prompt processing
    // 3. "extension_ui_request" - Pi asking for user input
    // 4. "extension_error" - extension error

    if (type === "response") {
      this.handleResponse(context, record);
      return;
    }

    if (type === "extension_ui_request") {
      this.handleExtensionUIRequest(context, record);
      return;
    }

    if (type === "extension_error") {
      this.emitEvent({
        id: EventId.makeUnsafe(randomUUID()),
        kind: "notification",
        provider: "pi",
        threadId: context.session.threadId,
        createdAt: new Date().toISOString(),
        method: "extension/error",
        payload: record,
      });
      return;
    }

    // All other objects are agent session events streamed during processing
    // These include: assistant messages, tool calls, tool results, etc.
    this.handleAgentEvent(context, record);
  }

  private handleResponse(context: PiSessionContext, response: Record<string, unknown>): void {
    const id = asString(response.id);
    if (!id) {
      // Response without ID - could be an async response for prompt
      // Check if it's a success/failure for a known command
      const command = asString(response.command);
      const success = response.success === true;

      if (command === "prompt" && success) {
        // Prompt was accepted - events will stream
        return;
      }

      if (!success) {
        const errorMessage = asString(response.error) ?? "Unknown error from pi";
        this.emitErrorEvent(context, `command/${command ?? "unknown"}/failed`, errorMessage);
      }
      return;
    }

    const pending = context.pending.get(id);
    if (!pending) {
      return;
    }

    clearTimeout(pending.timeout);
    context.pending.delete(id);

    const success = response.success !== false;
    if (!success) {
      const errorMessage = asString(response.error) ?? `${pending.command} failed`;
      pending.reject(new Error(errorMessage));
      return;
    }

    pending.resolve(response.data);
  }

  private handleExtensionUIRequest(
    context: PiSessionContext,
    request: Record<string, unknown>,
  ): void {
    const id = asString(request.id);
    const method = asString(request.method);
    if (!id || !method) return;

    // Create a pending request that can be resolved by respondToUserInput
    const requestId = ApprovalRequestId.makeUnsafe(id);
    context.pendingExtensionRequests.set(id, {
      resolve: () => {},
      reject: () => {},
    });

    // Emit as a user input request event
    const questions: Array<{
      id: string;
      header: string;
      question: string;
      options: Array<{ label: string; description: string }>;
    }> = [];

    if (method === "select") {
      const title = asString(request.title) ?? "Select";
      const options = asArray(request.options) ?? [];
      questions.push({
        id,
        header: title,
        question: title,
        options: options.map((o: unknown) => {
          const optStr = typeof o === "string" ? o : String(o);
          return { label: optStr, description: optStr };
        }),
      });
    } else if (method === "confirm") {
      const title = asString(request.title) ?? "Confirm";
      const message = asString(request.message) ?? "";
      questions.push({
        id,
        header: title,
        question: message || title,
        options: [
          { label: "Yes", description: "Confirm" },
          { label: "No", description: "Decline" },
        ],
      });
    } else if (method === "input") {
      const title = asString(request.title) ?? "Input";
      questions.push({
        id,
        header: title,
        question: title,
        options: [{ label: "Submit", description: "Submit input" }],
      });
    }

    if (questions.length > 0) {
      this.emitEvent({
        id: EventId.makeUnsafe(randomUUID()),
        kind: "request",
        provider: "pi",
        threadId: context.session.threadId,
        createdAt: new Date().toISOString(),
        method: "item/tool/requestUserInput",
        requestId,
        requestKind: undefined,
        payload: { questions, method },
      });
    }
  }

  private handleAgentEvent(context: PiSessionContext, event: Record<string, unknown>): void {
    // Pi agent events have various shapes depending on the event type.
    // We normalize them into our ProviderEvent format.
    const eventType = asString(event.type) ?? "unknown";
    const role = asString(event.role);

    // Determine the canonical method name
    let method = `pi/event/${eventType}`;
    let turnId: TurnId | undefined;
    let itemId: ProviderItemId | undefined;
    let textDelta: string | undefined;

    // Map Pi event types to our canonical methods
    if (role === "assistant" || eventType === "assistant") {
      method = "item/agentMessage/delta";
      textDelta = asString(event.text) ?? asString(event.content);
      const entryId = asString(event.entryId) ?? asString(event.id);
      if (entryId) itemId = toProviderItemId(entryId);
    } else if (role === "tool_use" || eventType === "tool_use" || eventType === "toolCall") {
      method = "item/tool/call";
      const _toolName = asString(event.name) ?? asString(event.toolName) ?? "unknown";
      const entryId = asString(event.entryId) ?? asString(event.id);
      if (entryId) itemId = toProviderItemId(entryId);
    } else if (role === "tool_result" || eventType === "tool_result" || eventType === "toolResult") {
      method = "item/tool/result";
      const entryId = asString(event.entryId) ?? asString(event.id);
      if (entryId) itemId = toProviderItemId(entryId);
    } else if (eventType === "streaming_started" || eventType === "streamingStarted") {
      method = "turn/started";
      turnId = toTurnId(asString(event.turnId) ?? asString(event.id));
      this.updateSession(context, { status: "running", activeTurnId: turnId });
    } else if (eventType === "streaming_stopped" || eventType === "streamingStopped" || eventType === "done") {
      method = "turn/completed";
      this.updateSession(context, { status: "ready", activeTurnId: undefined });
    } else if (eventType === "error") {
      method = "error";
      const errorMessage = asString(event.message) ?? asString(event.error) ?? "Pi agent error";
      this.updateSession(context, { lastError: errorMessage });
    }

    // Extract turn/item IDs from the event
    const entryId = asString(event.entryId) ?? asString(event.id);
    if (entryId && !itemId) itemId = toProviderItemId(entryId);
    const eventTurnId = asString(event.turnId);
    if (eventTurnId && !turnId) turnId = toTurnId(eventTurnId);

    this.emitEvent({
      id: EventId.makeUnsafe(randomUUID()),
      kind: "notification",
      provider: "pi",
      threadId: context.session.threadId,
      createdAt: asString(event.timestamp) ?? new Date().toISOString(),
      method,
      ...(turnId ? { turnId } : {}),
      ...(itemId ? { itemId } : {}),
      textDelta,
      payload: event,
    });
  }

  // --------------------------------------------------------------------------
  // Private: command sending
  // --------------------------------------------------------------------------

  private async sendCommand<TResponse>(
    context: PiSessionContext,
    command: string,
    params: Record<string, unknown>,
    timeoutMs = 20_000,
  ): Promise<TResponse> {
    const id = String(context.nextCommandId++);

    const result = await new Promise<unknown>((resolve, reject) => {
      const timeout = setTimeout(() => {
        context.pending.delete(id);
        reject(new Error(`Timed out waiting for ${command} response.`));
      }, timeoutMs);

      context.pending.set(id, {
        command,
        timeout,
        resolve,
        reject,
      });

      this.writeCommand(context, {
        id,
        type: command,
        ...params,
      });
    });

    return result as TResponse;
  }

  private writeCommand(context: PiSessionContext, command: unknown): void {
    const encoded = JSON.stringify(command);
    if (!context.child.stdin.writable) {
      throw new Error("Cannot write to pi process stdin.");
    }
    context.child.stdin.write(`${encoded}\n`);
  }

  // --------------------------------------------------------------------------
  // Private: event emission
  // --------------------------------------------------------------------------

  private emitLifecycleEvent(context: PiSessionContext, method: string, message: string): void {
    this.emitEvent({
      id: EventId.makeUnsafe(randomUUID()),
      kind: "session",
      provider: "pi",
      threadId: context.session.threadId,
      createdAt: new Date().toISOString(),
      method,
      message,
    });
  }

  private emitErrorEvent(context: PiSessionContext, method: string, message: string): void {
    this.emitEvent({
      id: EventId.makeUnsafe(randomUUID()),
      kind: "error",
      provider: "pi",
      threadId: context.session.threadId,
      createdAt: new Date().toISOString(),
      method,
      message,
    });
  }

  private emitNotificationEvent(
    context: PiSessionContext,
    method: string,
    message: string,
  ): void {
    this.emitEvent({
      id: EventId.makeUnsafe(randomUUID()),
      kind: "notification",
      provider: "pi",
      threadId: context.session.threadId,
      createdAt: new Date().toISOString(),
      method,
      message,
    });
  }

  private emitEvent(event: ProviderEvent): void {
    this.emit("event", event);
  }

  private updateSession(context: PiSessionContext, updates: Partial<ProviderSession>): void {
    context.session = {
      ...context.session,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
  }
}
