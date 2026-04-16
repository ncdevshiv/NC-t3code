/**
 * OpencodeServerManager - Manages OpenCode agent subprocesses using HTTP REST + SSE.
 *
 * Spawns `opencode serve` as a child process and communicates via HTTP REST
 * endpoints and SSE event stream, following the OpenCode server protocol
 * from opencode-dev.
 *
 * Key endpoints:
 * - POST /session          - Create session
 * - POST /:sessionID/message - Send message (streaming)
 * - POST /:sessionID/abort  - Abort session
 * - GET  /event            - SSE event stream
 * - GET  /provider          - List providers
 * - GET  /:sessionID        - Get session info
 * - GET  /:sessionID/message - Get messages
 * - POST /:sessionID/revert  - Revert message
 *
 * @module OpencodeServerManager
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
  ThreadId,
  TurnId,
} from "@t3tools/contracts";
import { Effect, ServiceMap } from "effect";

// ============================================================================
// Types
// ============================================================================

interface OpencodeSessionContext {
  session: ProviderSession;
  child: ChildProcessWithoutNullStreams;
  output: readline.Interface;
  baseUrl: string;
  sseConnected: boolean;
  stopping: boolean;
  sessionId?: string;
}

export interface OpencodeServerStartSessionInput {
  readonly threadId: ThreadId;
  readonly provider?: "opencode";
  readonly cwd?: string;
  readonly model?: string;
  readonly providerName?: string;
  readonly resumeCursor?: unknown;
  readonly binaryPath: string;
  readonly homePath?: string;
  readonly runtimeMode: "approval-required" | "full-access";
  readonly port?: number;
}

export interface OpencodeServerSendTurnInput {
  readonly threadId: ThreadId;
  readonly input?: string;
  readonly attachments?: ReadonlyArray<{ type: "image"; url: string }>;
  readonly model?: string;
  readonly providerName?: string;
}

export interface OpencodeProviderInfo {
  id: string;
  name: string;
  models: Array<{ id: string; name: string }>;
}

// ============================================================================
// Helpers
// ============================================================================

function killChildTree(child: ChildProcessWithoutNullStreams): void {
  if (process.platform === "win32" && child.pid !== undefined) {
    try {
      spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      return;
    } catch {
      // Fall through
    }
  }
  child.kill();
}

function asObject(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object") return undefined;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function asArray(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

/**
 * Resolve the opencode binary path.
 */
export function resolveOpencodeBinaryPath(): string {
  try {
    const result = spawnSync("opencode", ["--version"], {
      stdio: "pipe",
      shell: process.platform === "win32",
      timeout: 3_000,
    });
    if (result.status === 0) return "opencode";
  } catch {
    // not found
  }

  try {
    const result = spawnSync("npx", ["opencode", "--version"], {
      stdio: "pipe",
      shell: process.platform === "win32",
      timeout: 5_000,
    });
    if (result.status === 0) return "npx";
  } catch {
    // not found
  }

  return "opencode";
}

/**
 * Find a free port for the opencode server.
 */
function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const net = require("node:net");
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (addr && typeof addr === "object") {
        const port = addr.port;
        server.close(() => resolve(port));
      } else {
        server.close(() => reject(new Error("Failed to find free port")));
      }
    });
    server.on("error", (err: Error) => reject(err));
  });
}

// ============================================================================
// OpencodeServerManager
// ============================================================================

export interface OpencodeServerManagerEvents {
  event: [event: ProviderEvent];
}

export class OpencodeServerManager extends EventEmitter<OpencodeServerManagerEvents> {
  private readonly sessions = new Map<ThreadId, OpencodeSessionContext>();

  private runPromise: (effect: Effect.Effect<unknown, never>) => Promise<unknown>;
  constructor(services?: ServiceMap.ServiceMap<never>) {
    super();
    this.runPromise = services ? Effect.runPromiseWith(services) : Effect.runPromise;
  }

  // --------------------------------------------------------------------------
  // Session lifecycle
  // --------------------------------------------------------------------------

  async startSession(input: OpencodeServerStartSessionInput): Promise<ProviderSession> {
    const threadId = input.threadId;
    const now = new Date().toISOString();
    let context: OpencodeSessionContext | undefined;

    try {
      const resolvedCwd = input.cwd ?? process.cwd();
      const port = input.port ?? await findFreePort();

      const session: ProviderSession = {
        provider: "opencode",
        status: "connecting",
        runtimeMode: input.runtimeMode,
        ...(input.model ? { model: input.model } : {}),
        ...(input.cwd ? { cwd: resolvedCwd } : {}),
        threadId,
        createdAt: now,
        updatedAt: now,
      };

      const binaryPath = input.binaryPath;
      const opencodeHomePath = input.homePath;

      // Spawn `opencode serve --port <port>`
      const spawnArgs = ["serve", "--port", String(port)];
      const child = spawn(binaryPath, spawnArgs, {
        cwd: resolvedCwd,
        env: {
          ...process.env,
          ...(opencodeHomePath ? { OPENCODE_HOME: opencodeHomePath } : {}),
        },
        stdio: ["pipe", "pipe", "pipe"],
        shell: process.platform === "win32",
      });

      const output = readline.createInterface({ input: child.stdout });
      const baseUrl = `http://127.0.0.1:${port}`;

      context = {
        session,
        child,
        output,
        baseUrl,
        sseConnected: false,
        stopping: false,
      };

      this.sessions.set(threadId, context);
      this.attachProcessListeners(context);

      this.emitLifecycleEvent(context, "session/connecting", `Starting opencode serve on port ${port}`);

      // Wait for the server to be ready by polling the health endpoint
      await this.waitForServerReady(context);

      // Create an opencode session via REST API
      const opencodeSession = await this.createOpencodeSession(context, input);
      const sessionObj = asObject(opencodeSession);
      const sessionId = asString(sessionObj?.id);
      if (sessionId) context.sessionId = sessionId;

      // Connect to the SSE event stream
      this.connectSSE(context);

      this.updateSession(context, { status: "ready" });
      this.emitLifecycleEvent(context, "session/ready", "OpenCode agent session ready");
      return { ...context.session };
    } catch (startError) {
      const message = startError instanceof Error ? startError.message : "Failed to start OpenCode session.";
      if (context) {
        this.updateSession(context, { status: "error", lastError: message });
        this.emitErrorEvent(context, "session/startFailed", message);
        this.stopSession(threadId);
      } else {
        this.emitEvent({
          id: EventId.makeUnsafe(randomUUID()),
          kind: "error",
          provider: "opencode",
          threadId,
          createdAt: new Date().toISOString(),
          method: "session/startFailed",
          message,
        });
      }
      throw new Error(message, { cause: startError });
    }
  }

  // --------------------------------------------------------------------------
  // Turn management
  // --------------------------------------------------------------------------

  async sendTurn(input: OpencodeServerSendTurnInput): Promise<ProviderTurnStartResult> {
    const context = this.requireSession(input.threadId);
    const sessionId = context.sessionId;
    if (!sessionId) throw new Error("No OpenCode session ID available.");

    const message = input.input ?? "";
    if (!message.trim()) {
      throw new Error("Turn input must include text.");
    }

    // Build the prompt request body
    const body: Record<string, unknown> = {
      content: message,
      ...(input.model || input.providerName
        ? { model: `${input.providerName ?? ""}/${input.model ?? ""}`.replace(/^\//, "") }
        : {}),
    };

    // Send the message via REST API
    const turnId = TurnId.makeUnsafe(randomUUID());

    try {
      const response = await this.httpPost(
        context,
        `/session/${sessionId}/message`,
        body,
      );

      // OpenCode returns the message result
      const responseData = asObject(response);
      const msgId = asString(responseData?.id);
      const effectiveTurnId = msgId ? TurnId.makeUnsafe(msgId) : turnId;

      this.updateSession(context, {
        status: "running",
        activeTurnId: effectiveTurnId,
      });

      return {
        threadId: context.session.threadId,
        turnId: effectiveTurnId,
        ...(context.session.resumeCursor !== undefined
          ? { resumeCursor: context.session.resumeCursor }
          : {}),
      };
    } catch {
      // Try the async prompt endpoint instead
      try {
        await this.httpPost(context, `/session/${sessionId}/prompt_async`, body);
      } catch {
        // Both failed
      }

      this.updateSession(context, {
        status: "ready",
        activeTurnId: turnId,
      });

      return {
        threadId: context.session.threadId,
        turnId,
      };
    }
  }

  async interruptTurn(threadId: ThreadId, _turnId?: TurnId): Promise<void> {
    const context = this.requireSession(threadId);
    const sessionId = context.sessionId;
    if (!sessionId) return;

    try {
      await this.httpPost(context, `/session/${sessionId}/abort`, {});
    } catch {
      // Best-effort abort
    }
    this.updateSession(context, { status: "ready", activeTurnId: undefined });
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
    // OpenCode handles approvals through its own permission system.
    // We emit the decision event for the runtime layer.
    this.emitEvent({
      id: EventId.makeUnsafe(randomUUID()),
      kind: "notification",
      provider: "opencode",
      threadId: context.session.threadId,
      createdAt: new Date().toISOString(),
      method: "item/requestApproval/decision",
      payload: { decision: _decision },
    });
  }

  async respondToUserInput(
    threadId: ThreadId,
    _requestId: ApprovalRequestId,
    answers: ProviderUserInputAnswers,
  ): Promise<void> {
    const context = this.requireSession(threadId);
    // OpenCode doesn't have a direct user-input response endpoint.
    // The approval is handled through the permission system.
    this.emitEvent({
      id: EventId.makeUnsafe(randomUUID()),
      kind: "notification",
      provider: "opencode",
      threadId: context.session.threadId,
      createdAt: new Date().toISOString(),
      method: "item/tool/requestUserInput/answered",
      requestId: _requestId,
      payload: { requestId: _requestId, answers },
    });
  }

  // --------------------------------------------------------------------------
  // Session management
  // --------------------------------------------------------------------------

  stopSession(threadId: ThreadId): void {
    const context = this.sessions.get(threadId);
    if (!context) return;

    context.stopping = true;
    context.output.close();

    if (!context.child.killed) {
      killChildTree(context.child);
    }

    this.updateSession(context, { status: "closed", activeTurnId: undefined });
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
  // Provider/model discovery
  // --------------------------------------------------------------------------

  async listProviders(threadId: ThreadId): Promise<OpencodeProviderInfo[]> {
    const context = this.requireSession(threadId);
    try {
      const response = await this.httpGet(context, "/provider");
      const providers = asArray(response) ?? [];
      return providers.map((p: unknown) => {
        const provider = asObject(p) ?? {};
        return {
          id: asString(provider.id) ?? "unknown",
          name: asString(provider.name) ?? "unknown",
          models: (asArray(provider.models) ?? []).map((m: unknown) => {
            const model = asObject(m) ?? {};
            return {
              id: asString(model.id) ?? "unknown",
              name: asString(model.name) ?? asString(model.id) ?? "unknown",
            };
          }),
        };
      });
    } catch {
      return [];
    }
  }

  // --------------------------------------------------------------------------
  // Thread read/rollback
  // --------------------------------------------------------------------------

  async readThread(threadId: ThreadId): Promise<{ threadId: ThreadId; turns: Array<{ id: TurnId; items: unknown[] }> }> {
    const context = this.requireSession(threadId);
    const sessionId = context.sessionId;
    if (!sessionId) return { threadId, turns: [] };

    try {
      const messages = await this.httpGet(context, `/session/${sessionId}/message`);
      const msgArray = asArray(messages) ?? [];
      return {
        threadId,
        turns: [{
          id: TurnId.makeUnsafe(randomUUID()),
          items: msgArray,
        }],
      };
    } catch {
      return { threadId, turns: [] };
    }
  }

  async rollbackThread(threadId: ThreadId, _numTurns: number): Promise<{ threadId: ThreadId; turns: Array<{ id: TurnId; items: unknown[] }> }> {
    // OpenCode supports message revert via DELETE /session/:id/message/:messageID
    // For now, return current state
    return this.readThread(threadId);
  }

  // --------------------------------------------------------------------------
  // Private: HTTP helpers
  // --------------------------------------------------------------------------

  private async waitForServerReady(context: OpencodeSessionContext, maxRetries = 20): Promise<void> {
    for (let i = 0; i < maxRetries; i++) {
      try {
        const response = await this.httpGet(context, "/provider", 2_000);
        if (response) return;
      } catch {
        // Server not ready yet
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error("OpenCode server did not become ready in time.");
  }

  private async createOpencodeSession(
    context: OpencodeSessionContext,
    input: OpencodeServerStartSessionInput,
  ): Promise<unknown> {
    const body: Record<string, unknown> = {};
    if (input.model && input.providerName) {
      body.model = `${input.providerName}/${input.model}`;
    } else if (input.model) {
      body.model = input.model;
    }

    try {
      return await this.httpPost(context, "/session", body);
    } catch {
      // Session creation may fail if there's already an active session
      // Try to list existing sessions and use the first one
      try {
        const sessions = await this.httpGet(context, "/session");
        const sessionArray = asArray(sessions) ?? [];
        if (sessionArray.length > 0) {
          return asObject(sessionArray[0]);
        }
      } catch {
        // No existing sessions
      }
      return undefined;
    }
  }

  private connectSSE(context: OpencodeSessionContext): void {
    // Connect to the SSE event stream and forward events
    const url = `${context.baseUrl}/event`;

    // Use fetch with ReadableStream for SSE
    const connectSSE = async () => {
      try {
        const response = await fetch(url, {
          headers: { Accept: "text/event-stream" },
        });

        if (!response.ok || !response.body) {
          return;
        }

        context.sseConnected = true;
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            if (line.startsWith("data: ")) {
              const data = line.slice(6).trim();
              if (!data) continue;
              try {
                const event = JSON.parse(data);
                this.handleSSEEvent(context, event);
              } catch {
                // Invalid JSON in SSE data
              }
            }
          }
        }
      } catch {
        // SSE connection lost - will be handled by process exit
      } finally {
        context.sseConnected = false;
      }
    };

    connectSSE();
  }

  private handleSSEEvent(context: OpencodeSessionContext, event: Record<string, unknown>): void {
    const eventType = asString(event.type) ?? "unknown";
    const properties = asObject(event.properties) ?? event;

    // Map OpenCode SSE events to our ProviderEvent format
    let method = `opencode/event/${eventType}`;
    let kind: ProviderEvent["kind"] = "notification";

    if (eventType === "server.connected") {
      kind = "session";
      method = "session/connected";
    } else if (eventType.includes("session") && eventType.includes("created")) {
      kind = "session";
      method = "session/created";
    } else if (eventType.includes("message") && eventType.includes("created")) {
      kind = "notification";
      method = "item/agentMessage/delta";
    } else if (eventType.includes("message") && eventType.includes("completed")) {
      kind = "notification";
      method = "turn/completed";
    } else if (eventType.includes("error")) {
      kind = "error";
      method = "error";
    } else if (eventType.includes("permission") || eventType.includes("approval")) {
      kind = "request";
      method = "item/requestApproval";
    }

    this.emitEvent({
      id: EventId.makeUnsafe(randomUUID()),
      kind,
      provider: "opencode",
      threadId: context.session.threadId,
      createdAt: new Date().toISOString(),
      method,
      payload: properties,
    });
  }

  private async httpGet(
    context: OpencodeSessionContext,
    path: string,
    timeoutMs = 10_000,
  ): Promise<unknown> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(`${context.baseUrl}${path}`, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      return await response.json();
    } finally {
      clearTimeout(timeout);
    }
  }

  private async httpPost(
    context: OpencodeSessionContext,
    path: string,
    body: Record<string, unknown>,
    timeoutMs = 15_000,
  ): Promise<unknown> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(`${context.baseUrl}${path}`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const text = await response.text();
      if (!text.trim()) return {};
      return JSON.parse(text);
    } finally {
      clearTimeout(timeout);
    }
  }

  // --------------------------------------------------------------------------
  // Private: process management
  // --------------------------------------------------------------------------

  private requireSession(threadId: ThreadId): OpencodeSessionContext {
    const context = this.sessions.get(threadId);
    if (!context) throw new Error(`Unknown session for thread: ${threadId}`);
    if (context.session.status === "closed") throw new Error(`Session is closed for thread: ${threadId}`);
    return context;
  }

  private attachProcessListeners(context: OpencodeSessionContext): void {
    context.output.on("line", (_line) => {
      // Log server output for debugging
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
      const message = error.message || "opencode serve process errored.";
      this.updateSession(context, { status: "error", lastError: message });
      this.emitErrorEvent(context, "process/error", message);
    });

    context.child.on("exit", (code, signal) => {
      if (context.stopping) return;
      const message = `opencode serve exited (code=${code ?? "null"}, signal=${signal ?? "null"}).`;
      this.updateSession(context, { status: "closed", activeTurnId: undefined, lastError: code === 0 ? context.session.lastError : message });
      this.emitLifecycleEvent(context, "session/exited", message);
      this.sessions.delete(context.session.threadId);
    });
  }

  // --------------------------------------------------------------------------
  // Private: event emission
  // --------------------------------------------------------------------------

  private emitLifecycleEvent(context: OpencodeSessionContext, method: string, message: string): void {
    this.emitEvent({
      id: EventId.makeUnsafe(randomUUID()),
      kind: "session",
      provider: "opencode",
      threadId: context.session.threadId,
      createdAt: new Date().toISOString(),
      method,
      message,
    });
  }

  private emitErrorEvent(context: OpencodeSessionContext, method: string, message: string): void {
    this.emitEvent({
      id: EventId.makeUnsafe(randomUUID()),
      kind: "error",
      provider: "opencode",
      threadId: context.session.threadId,
      createdAt: new Date().toISOString(),
      method,
      message,
    });
  }

  private emitNotificationEvent(context: OpencodeSessionContext, method: string, message: string): void {
    this.emitEvent({
      id: EventId.makeUnsafe(randomUUID()),
      kind: "notification",
      provider: "opencode",
      threadId: context.session.threadId,
      createdAt: new Date().toISOString(),
      method,
      message,
    });
  }

  private emitEvent(event: ProviderEvent): void {
    this.emit("event", event);
  }

  private updateSession(context: OpencodeSessionContext, updates: Partial<ProviderSession>): void {
    context.session = { ...context.session, ...updates, updatedAt: new Date().toISOString() };
  }
}
