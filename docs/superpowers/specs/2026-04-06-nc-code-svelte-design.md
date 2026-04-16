# NC Code Svelte — Design Specification

**Date:** 2026-04-06
**Status:** Draft
**Stack:** Tauri 2 + Svelte 5 (frontend) · Rust (backend) · gRPC (IPC) · Wasm (tool execution)

---

## 1. Overview

NC Code Svelte is a native desktop coding agent GUI, rebuilt from scratch in Rust + Svelte 5. It replaces the Electron + Node.js + React stack with a lean Tauri 2 application.

The application communicates with its own Rust backend via **gRPC** over a Unix domain socket (or TCP localhost). The backend is embedded in the Tauri process.

### Key Design Goals

- **Native agent**: No external CLI dependencies. The Rust backend implements the agent directly, calling model APIs over HTTP.
- **Universal provider support**: Any OpenAI-compatible API endpoint (Anthropic, OpenRouter, Groq, Together, Ollama, custom proxies, etc.).
- **Code-based Wasm tools**: Tools are compiled to Wasm modules, loaded at runtime, and executed in an isolated Wasm sandbox.
- **Event sourcing**: All state changes are captured as immutable events, stored in SQLite.
- **Exact look and feel**: The Svelte 5 UI replicates the current React UI pixel-for-pixel.

---

## 2. Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    Svelte 5 UI (WASM)                    │
│              (src/lib + $components + $lib)              │
└──────────────────────┬──────────────────────────────────┘
                       │ gRPC (tonic) over Unix socket
┌──────────────────────┴──────────────────────────────────┐
│                      Rust Backend                         │
│                                                          │
│  ┌────────────┐  ┌─────────────┐  ┌──────────────────┐  │
│  │ gRPC       │  │ Orchestration│  │ ToolRegistry    │  │
│  │ Server     │──│ Event Store  │  │ (Wasm runtime)  │  │
│  │            │  │ (SQLite)     │  │                 │  │
│  └────────────┘  └─────────────┘  └──────────────────┘  │
│                                                          │
│  ┌────────────┐  ┌─────────────┐  ┌──────────────────┐  │
│  │ Agent      │  │ Terminal    │  │ Git Manager     │  │
│  │ (provider  │  │ PTY (port)  │  │                 │  │
│  │  adapters) │  │             │  │                 │  │
│  └────────────┘  └─────────────┘  └──────────────────┘  │
│                                                          │
│  ┌────────────┐  ┌─────────────┐  ┌──────────────────┐  │
│  │ Checkpoint │  │ Provider    │  │ Settings Store  │  │
│  │ Store      │  │ Config      │  │ (SQLite)        │  │
│  └────────────┘  └─────────────┘  └──────────────────┘  │
└──────────────────────────────────────────────────────────┘
```

### 2.1 Frontend (Svelte 5)

**Entry point:** `src/main.ts` → Svelte 5 app with `$state`, `$derived`, `$effect`.

**Routing:** Use `@sveltejs/router` or `tanstack/router` adapted for Svelte. Keep the same URL structure as current (`/_chat`, `/_chat/:threadId`, `/settings`, etc.).

**State management:** Svelte 5 runes (`$state`, `$derived`) + a thin `AppState` store that mirrors the Zustand store from the current app. State synced with backend via gRPC streams.

**Components:** Direct port of existing React components to Svelte 5 syntax. See Section 4 for mapping.

### 2.2 Backend (Rust)

**Runtime:** Tokio async runtime. All services are `tokio::spawn` tasks communicating via channels.

**Database:** SQLite via `rusqlite` or `sqlx` (with SQLite). Two databases:

- `orchestration.db` — event store, read model projections
- `config.db` — providers, models, API keys, tools, settings

**gRPC:** `tonic` with `prost` for protobuf serialization. Unix domain socket at `$T3CODE_HOME/grpc.sock`.

**PTY:** `portable-pty` crate for cross-platform terminal emulation.

**Wasm runtime:** `wasmtime` for tool execution. Each tool is a `.wasm` file loaded from `$T3CODE_HOME/tools/`.

### 2.3 Communication Protocol

gRPC over Unix domain socket (faster than TCP, no network exposure).

```
Client (Svelte/Wasm)                   Server (Rust)
      │                                     │
      │── gRPC: SubscribeEvents ────────────▶│ (stream)
      │── gRPC: DispatchCommand ────────────▶│ (unary)
      │── gRPC: GetSnapshot ───────────────▶│ (unary)
      │── gRPC: Terminal.* ─────────────────▶│ (streaming)
      │◀────────────────────────────────────│
```

---

## 3. Data Model

### 3.1 Existing Schema (Preserved from `models.dev.db`)

These tables are kept and extended:

```sql
CREATE TABLE provider (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  baseurl TEXT NOT NULL,
  aisdk TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE model (
  id TEXT PRIMARY KEY,
  provider_id TEXT REFERENCES provider(id),
  name TEXT NOT NULL,
  family TEXT NOT NULL,
  model_id TEXT NOT NULL,
  tool_call INTEGER NOT NULL DEFAULT 0,
  reasoning INTEGER NOT NULL DEFAULT 0,
  structured_output INTEGER NOT NULL DEFAULT 0,
  context_limit INTEGER NOT NULL,
  input_limit INTEGER NOT NULL,
  output_limit INTEGER NOT NULL,
  input_cost REAL NOT NULL DEFAULT 0,
  output_cost REAL NOT NULL DEFAULT 0,
  reasoning_cost REAL NOT NULL DEFAULT 0,
  cache_read_cost REAL NOT NULL DEFAULT 0,
  cache_write_cost REAL NOT NULL DEFAULT 0,
  audio_input_cost REAL NOT NULL DEFAULT 0,
  audio_output_cost REAL NOT NULL DEFAULT 0,
  temperature REAL NOT NULL DEFAULT 0,
  weights TEXT NOT NULL DEFAULT '',
  knowledge TEXT NOT NULL DEFAULT '',
  release_date TEXT NOT NULL DEFAULT '',
  last_updated TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE api_key (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_id TEXT REFERENCES provider(id),
  baseurl_id INTEGER REFERENCES provider_baseurl(id),
  key_value TEXT NOT NULL,
  label TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE provider_baseurl (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider_id TEXT REFERENCES provider(id),
  baseurl TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0
);
```

### 3.2 New Tables

```sql
-- Tools stored as Wasm metadata + schema
CREATE TABLE tool (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  version TEXT NOT NULL,
  description TEXT NOT NULL,
  input_schema TEXT NOT NULL,  -- JSON Schema for tool inputs
  wasm_path TEXT NOT NULL,     -- Path to .wasm file
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Event store for event sourcing
CREATE TABLE event (
  sequence INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL UNIQUE,
  thread_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload TEXT NOT NULL,  -- JSON event data
  created_at TEXT NOT NULL
);

-- Read model projections
CREATE TABLE thread (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE project (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  root_path TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE message (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,
  role TEXT NOT NULL,  -- 'user' | 'assistant' | 'system'
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE checkpoint (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,
  turn_id TEXT NOT NULL,
  file_path TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
```

---

## 4. Frontend Component Map (React → Svelte 5)

Each component is ported from `apps/web/src/components/` to Svelte 5 `.svelte` files.

| Current (React)                     | New (Svelte 5)                         | Notes                |
| ----------------------------------- | -------------------------------------- | -------------------- |
| `ChatView.browser.tsx`              | `ChatView.svelte`                      | Main orchestrator    |
| `MessagesTimeline.tsx`              | `MessagesTimeline.svelte`              | Virtualized list     |
| `ThreadTerminalDrawer.tsx`          | `ThreadTerminalDrawer.svelte`          | Terminal dock        |
| `TerminalViewport.tsx`              | `TerminalViewport.svelte`              | xterm.js integration |
| `ComposerPromptEditor.tsx`          | `ComposerPromptEditor.svelte`          | Message input        |
| `DiffPanel.tsx`                     | `DiffPanel.svelte`                     | File diff viewer     |
| `ProviderModelPicker.tsx`           | `ProviderModelPicker.svelte`           | Model selector       |
| `ComposerPendingApprovalPanel.tsx`  | `ComposerPendingApprovalPanel.svelte`  | Approval UI          |
| `ComposerPendingUserInputPanel.tsx` | `ComposerPendingUserInputPanel.svelte` | User input UI        |
| `SettingsSidebarNav.tsx`            | `SettingsSidebarNav.svelte`            | Settings nav         |
| `settings.general.tsx`              | `routes/settings.general.svelte`       | General settings     |
| `settings.agents.tsx` (new)         | `routes/settings.agents.svelte`        | Agent config         |
| `settings.tools.tsx` (new)          | `routes/settings.tools.svelte`         | Tools CRUD           |
| `settings.commands.tsx` (new)       | `routes/settings.commands.svelte`      | Commands             |
| `settings.hooks.tsx` (new)          | `routes/settings.hooks.svelte`         | Hooks                |
| `settings.mcp-servers.tsx` (new)    | `routes/settings.mcp-servers.svelte`   | MCP servers          |
| `settings.memory.tsx` (new)         | `routes/settings.memory.svelte`        | Memory config        |
| `settings.output-style.tsx` (new)   | `routes/settings.output-style.svelte`  | Output style         |
| `settings.plugins.tsx` (new)        | `routes/settings.plugins.svelte`       | Plugins              |
| `settings.skills.tsx` (new)         | `routes/settings.skills.svelte`        | Skills               |

### 4.1 Store Mapping

| Current (Zustand)       | New (Svelte 5 + gRPC)                        |
| ----------------------- | -------------------------------------------- |
| `store.ts` (useStore)   | `stores/app.svelte.ts` — `$state` rune class |
| `terminalStateStore.ts` | `stores/terminal.svelte.ts`                  |
| `composerDraftStore.ts` | `stores/composer.svelte.ts`                  |
| `uiStateStore.ts`       | `stores/ui.svelte.ts`                        |

---

## 5. Tool System

### 5.1 What Is a Tool?

A tool is a **Wasm module** that:

1. Exports a function `run(input: Vec<u8>) -> Vec<u8>` (Wasm bytes)
2. Receives a JSON input validated against the tool's schema
3. Returns a JSON result

The Rust backend loads the `.wasm` file at startup (or on-demand) and executes it in a `wasmtime` instance with:

- **No filesystem access** (sandboxed)
- **No network access** (sandboxed)
- **Bounded memory** (configurable, default 64MB)
- **Bounded execution time** (configurable, default 30s)

### 5.2 Tool Definition

```rust
pub struct Tool {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: String,
    pub input_schema: serde_json::Value,  // JSON Schema
    pub wasm_path: PathBuf,
    pub is_active: bool,
}
```

### 5.3 Built-in Tools (v1)

These are bundled Wasm modules:

| Tool         | Purpose               | Input Schema                                                   |
| ------------ | --------------------- | -------------------------------------------------------------- |
| `bash`       | Execute shell command | `{ "command": string, "cwd"?: string, "timeout_ms"?: number }` |
| `read_file`  | Read file contents    | `{ "path": string, "offset"?: number, "limit"?: number }`      |
| `write_file` | Write file contents   | `{ "path": string, "content": string }`                        |
| `glob`       | List files by pattern | `{ "pattern": string, "cwd"?: string }`                        |
| `search`     | Grep/search in files  | `{ "query": string, "path"?: string, "regex"?: boolean }`      |
| `web_fetch`  | Fetch URL content     | `{ "url": string }`                                            |
| `edit_file`  | Patch a file          | `{ "path": string, "patch": string }`                          |

### 5.4 Custom Tools

Users create custom tools via the **Tools Settings tab**:

1. Write a Wasm module (any language that compiles to Wasm — Rust, Go, C, etc.)
2. Import the `.wasm` file via the UI
3. Define the JSON input schema
4. The tool is compiled/stored in `$T3CODE_HOME/tools/<tool_id>.wasm`

### 5.5 Tool Execution Flow

```
Agent decides to call tool "bash"
         │
         ▼
Backend receives tool_call from model response
         │
         ▼
ToolRegistry looks up tool by name
         │
         ▼
Load .wasm from disk (cached in-memory)
         │
         ▼
Instantiate in wasmtime with sandbox config
         │
         ▼
Call exported "run" function with JSON input
         │
         ▼
Capture stdout as JSON result
         │
         ▼
Return result to agent as structured tool_result message
```

### 5.6 Tool Schema Editor (UI)

The **Tools Settings tab** provides:

- List view of all tools (built-in + custom)
- Add tool: upload `.wasm` + define name/description/schema
- Edit tool: update schema, toggle active
- Delete tool: remove (built-in tools cannot be deleted)
- Schema editor: visual JSON Schema editor (or raw JSON textarea)
- Test tool: paste sample input, see output

---

## 6. gRPC API

### 6.1 Service Definition

```protobuf
syntax = "proto3";

package nc.code;

service NcCode {
  // State
  rpc GetSnapshot(GetSnapshotRequest) returns (GetSnapshotResponse);
  rpc SubscribeEvents(SubscribeEventsRequest) returns (stream DomainEvent);

  // Orchestration
  rpc DispatchCommand(DispatchCommandRequest) returns (DispatchCommandResponse);

  // Terminal
  rpc TerminalOpen(TerminalOpenRequest) returns (TerminalOpenResponse);
  rpc TerminalWrite(TerminalWriteRequest) returns (TerminalWriteResponse);
  rpc TerminalResize(TerminalResizeRequest) returns (TerminalResizeResponse);
  rpc TerminalClose(TerminalCloseRequest) returns (TerminalCloseResponse);
  rpc TerminalSubscribe(TerminalSubscribeRequest) returns (stream TerminalEvent);

  // Tools
  rpc ToolList(ToolListRequest) returns (ToolListResponse);
  rpc ToolRegister(ToolRegisterRequest) returns (ToolRegisterResponse);
  rpc ToolDelete(ToolDeleteRequest) returns (ToolDeleteResponse);
  rpc ToolExecute(ToolExecuteRequest) returns (ToolExecuteResponse);

  // Providers & Models
  rpc ProviderList(ProviderListRequest) returns (ProviderListResponse);
  rpc ModelList(ModelListRequest) returns (ModelListResponse);
  rpc ApiKeyUpsert(ApiKeyUpsertRequest) returns (ApiKeyUpsertResponse);

  // Settings
  rpc SettingsGet(SettingsGetRequest) returns (SettingsGetResponse);
  rpc SettingsUpdate(SettingsUpdateRequest) returns (SettingsUpdateResponse);

  // Git
  rpc GitStatus(GitStatusRequest) returns (GitStatusResponse);
  rpc GitCommit(GitCommitRequest) returns (GitCommitResponse);
  rpc GitBranchList(GitBranchListRequest) returns (GitBranchListResponse);
}
```

---

## 7. Settings UI

The settings page gets **9 tabs**:

| Tab          | Route                    | Purpose                               |
| ------------ | ------------------------ | ------------------------------------- |
| General      | `/settings/general`      | Theme, editor, startup                |
| Agents       | `/settings/agents`       | Provider API keys, endpoints          |
| **Tools**    | `/settings/tools`        | **Tool CRUD, schema editor, testing** |
| Commands     | `/settings/commands`     | Custom slash commands                 |
| Hooks        | `/settings/hooks`        | Pre/post-action hooks                 |
| MCP Servers  | `/settings/mcp-servers`  | MCP server configuration              |
| Memory       | `/settings/memory`       | Context memory settings               |
| Output Style | `/settings/output-style` | Message formatting                    |
| Plugins      | `/settings/plugins`      | Plugin management                     |
| Skills       | `/settings/skills`       | Agent skills                          |

### 7.1 Tools Tab UI

```
┌─ Tools ─────────────────────────────────────────────────┐
│                                                         │
│  [+ Add Tool]                                           │
│                                                         │
│  ┌──────────────────────────────────────────────────┐  │
│  │ ● bash (built-in)          [Edit] [Delete]       │  │
│  │   Execute shell commands                           │  │
│  └──────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────┐  │
│  │ ● read_file (built-in)      [Edit] [Delete]       │  │
│  │   Read file contents                              │  │
│  └──────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────┐  │
│  │ ○ my-custom-tool (custom)   [Edit] [Delete]       │  │
│  │   My custom tool                                   │  │
│  └──────────────────────────────────────────────────┘  │
│                                                         │
│  ── Tool Editor (when editing/adding) ──────────────  │
│                                                         │
│  Name: [_______________]                               │
│  Description: [_______________________________]         │
│  Version: [____]                                       │
│  Wasm File: [Choose File] or [Download from registry]  │
│                                                         │
│  Input Schema (JSON Schema):                           │
│  ┌──────────────────────────────────────────────────┐  │
│  │ {                                               │  │
│  │   "type": "object",                             │  │
│  │   "properties": {                               │  │
│  │     "command": { "type": "string" }             │  │
│  │   },                                            │  │
│  │   "required": ["command"]                       │  │
│  │ }                                               │  │
│  └──────────────────────────────────────────────────┘  │
│                                                         │
│  Test:                                                  │
│  Input: { "command": "ls -la" }                        │
│  [Run Test]                                            │
│  Output: [...]                                          │
│                                                         │
│                              [Cancel]  [Save Tool]      │
└─────────────────────────────────────────────────────────┘
```

---

## 8. Implementation Phases

### Phase 1 — Foundation

- Set up Tauri 2 project with Svelte 5 frontend
- Rust gRPC server scaffold with all services
- SQLite database setup (both config + event store)
- Basic windowing, theme, navigation

### Phase 2 — Core UI (port from React)

- All route components (chat, settings tabs)
- All state stores
- gRPC client in Svelte
- Terminal component with xterm.js

### Phase 3 — Backend Core

- Orchestration engine (event sourcing, command dispatch)
- Terminal manager (PTY)
- Git manager
- Settings service

### Phase 4 — Agent + Provider System

- Provider registry (SQLite CRUD)
- Model registry
- Agent service (OpenAI-compatible API calls via HTTP)
- Chat completions streaming
- Checkpoint store

### Phase 5 — Tools System

- Wasmtime integration
- Built-in tools (bash, read_file, write_file, glob, search, web_fetch, edit_file)
- Tool registry service
- Tools settings UI (add/edit/delete/test)

### Phase 6 — Polish

- Settings page (all 9 tabs)
- Settings persistence
- Auto-update (Tauri updater)
- System tray, global shortcuts

---

## 9. File Structure

```
nc-code-svelte/
├── src/                          # Svelte 5 frontend
│   ├── lib/
│   │   ├── components/
│   │   │   ├── chat/
│   │   │   │   ├── ChatView.svelte
│   │   │   │   ├── MessagesTimeline.svelte
│   │   │   │   ├── ComposerPromptEditor.svelte
│   │   │   │   ├── DiffPanel.svelte
│   │   │   │   ├── ComposerPendingApprovalPanel.svelte
│   │   │   │   ├── ComposerPendingUserInputPanel.svelte
│   │   │   │   └── ProviderModelPicker.svelte
│   │   │   ├── terminal/
│   │   │   │   ├── ThreadTerminalDrawer.svelte
│   │   │   │   └── TerminalViewport.svelte
│   │   │   └── settings/
│   │   │       ├── SettingsSidebarNav.svelte
│   │   │       ├── ToolsSettingsPanel.svelte
│   │   │       └── ...
│   │   ├── stores/
│   │   │   ├── app.svelte.ts
│   │   │   ├── terminal.svelte.ts
│   │   │   ├── composer.svelte.ts
│   │   │   └── ui.svelte.ts
│   │   ├── grpc/
│   │   │   ├── client.ts
│   │   │   └── generated/
│   │   └── styles/
│   │       └── global.css
│   └── routes/
│       ├── _chat.svelte
│       ├── _chat.$threadId.svelte
│       └── settings/
│           ├── _layout.svelte
│           ├── general.svelte
│           ├── agents.svelte
│           ├── tools.svelte
│           └── ...
├── src-tauri/                    # Rust backend
│   ├── src/
│   │   ├── main.rs
│   │   ├── grpc/
│   │   │   ├── server.rs
│   │   │   └── generated/
│   │   │       └── nc.code.rs
│   │   ├── orchestration/
│   │   │   ├── mod.rs
│   │   │   ├── engine.rs
│   │   │   ├── event_store.rs
│   │   │   ├── projectors/
│   │   │   └── commands/
│   │   ├── agent/
│   │   │   ├── mod.rs
│   │   │   ├── chat.rs
│   │   │   └── provider/
│   │   ├── tools/
│   │   │   ├── mod.rs
│   │   │   ├── registry.rs
│   │   │   ├── runtime.rs
│   │   │   └── builtins/
│   │   │       ├── bash.rs
│   │   │       ├── read_file.rs
│   │   │       ├── write_file.rs
│   │   │       ├── glob.rs
│   │   │       ├── search.rs
│   │   │       ├── web_fetch.rs
│   │   │       └── edit_file.rs
│   │   ├── terminal/
│   │   │   ├── mod.rs
│   │   │   └── pty.rs
│   │   ├── git/
│   │   │   └── mod.rs
│   │   ├── db/
│   │   │   ├── mod.rs
│   │   │   ├── config.rs
│   │   │   └── event_store.rs
│   │   └── settings/
│   │       └── mod.rs
│   ├── proto/
│   │   └── nc.code.proto
│   ├── Cargo.toml
│   └── tauri.conf.json
├── tools/                        # Built-in tool Wasm binaries
│   ├── bash.wasm
│   ├── read_file.wasm
│   └── ...
└── package.json
```

---

## 10. Modular & Pluggable Architecture

### 10.1 Core Principle

Every system component is a **module** with:

- A **versioned interface** (明确了 what it exposes)
- A **dependency manifest** (明确了 what it requires)
- An **error catalog** (明确了 all failure modes)
- An **isolated state** (does not bleed into other modules)

### 10.2 Module Definition

```rust
// Every module implements the Module trait
pub trait Module: Send + Sync {
    fn id(&self) -> ModuleId;
    fn version(&self) -> SemanticVersion;
    fn dependencies(&self) -> Vec<ModuleDependency>;
    fn registry(&self) -> ModuleRegistryEntry;
    fn init(&self, ctx: &ModuleContext) -> Result<(), ModuleInitError>;
    fn shutdown(&self) -> Result<(), ModuleShutdownError>;
}
```

### 10.3 Module Registry

All modules are registered in a central `ModuleRegistry`:

```rust
pub struct ModuleRegistry {
    modules: HashMap<ModuleId, Box<dyn Module>>,
    dependency_graph: DiGraph<ModuleId, ()>,
    version_table: HashMap<ModuleId, SemanticVersion>,
}
```

The registry performs:

- **Dependency validation** at startup (topological sort, cycle detection)
- **Missing dependency detection** with clear error messages
- **Version compatibility checks** against declared `supported_versions`
- **Auto-wiring** of cross-module references via `ModuleContext`

### 10.4 Module Dependency Graph

Every module declares its dependencies explicitly:

```rust
impl Module for AgentModule {
    fn dependencies(&self) -> Vec<ModuleDependency> {
        vec![
            ModuleDependency::new(
                ToolRegistryModule::ID,
                SemanticVersion::range("2.0.0", "3.0.0"),
                "Agent requires ToolRegistry to enumerate available tools",
            ),
            ModuleDependency::new(
                EventStoreModule::ID,
                SemanticVersion::range("1.0.0", "2.0.0"),
                "Agent emits events that must be persisted",
            ),
            ModuleDependency::new(
                ProviderConfigModule::ID,
                SemanticVersion::range("1.0.0", "2.0.0"),
                "Agent queries provider config to route API calls",
            ),
        ]
    }
}
```

**Why this matters**: When a user adds a tool, the system immediately knows:

- Which modules depend on tools (`AgentModule`)
- Which modules provide tools (`ToolRegistryModule`)
- The dependency graph is used to validate all additions

### 10.5 Fail-Isolated Design

**No module can panic across boundaries.** Every module runs with:

```rust
// Module runner with panic capture
async fn run_module<M: Module>(module: M) {
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        tokio::runtime::Handle::current().block_on(module.run())
    }));

    match result {
        Ok(Ok(())) => { /* clean exit */ }
        Ok(Err(e)) => {
            // Module returned an error — propagate with context
            emit_module_error(module.id(), ModuleError::Inner(e));
        }
        Err(panic_info) => {
            // Module panicked — isolate, log, report, continue
            emit_module_error(module.id(), ModuleError::Panicked(panic_info));
            // Module is restarted by supervisor
        }
    }
}
```

**Supervisor** — a dedicated `Supervisor` module watches all other modules:

- If a module panics, it's marked `ModuleStatus::Failed`
- Other modules that depend on it are notified via event
- The failed module is restarted with exponential backoff
- After N failures, it's marked `ModuleStatus::Dead` and user is alerted

### 10.6 Surgical Updates

Modules can be **updated, replaced, or removed without recompiling the system**:

1. **Versioned interfaces** — Modules communicate via versioned traits. Old and new versions can coexist.
2. **Feature flags** — Modules can be toggled via `Cargo.toml` features or runtime flags.
3. **Dynamic loading** — Custom tools are `.wasm` files loaded at runtime. Provider adapters can be loaded from a `providers/` directory.
4. **Config hot-reload** — Module config changes in `config.toml` are picked up without restart.

```toml
# config.toml — surgical module configuration
[modules]
agent.enabled = true
bash_tool.enabled = true
read_file_tool.enabled = true

[modules.agent]
model = "claude-sonnet-4-5"
max_retries = 3

[modules.tool_registry]
wasm_memory_limit_mb = 64
wasm_time_limit_secs = 30
```

---

## 11. Error System

### 11.1 Core Principle

**Nothing fails silently. Every error is structured, typed, traced, and actionable.**

### 11.2 Error Structure

Every error in the system implements the `AppError` trait:

```rust
pub trait AppError: Send + Sync + std::error::Error {
    fn code(&self) -> ErrorCode;           // e.g., "TOOL_EXECUTION_FAILED"
    fn module(&self) -> ModuleId;           // e.g., "tool_registry"
    fn context(&self) -> Vec<ErrorContext>; // chain of relevant context
    fn suggestion(&self) -> Option<String>; // "try increasing wasm_memory_limit_mb"
    fn affected_files(&self) -> Vec<FilePath>; // "/path/to/tool.wasm"
}
```

Example error output:

```
ERROR [tool_registry::execute] TOOL_EXECUTION_FAILED
  Module: tool_registry (v2.1.0)
  Tool: bash (v1.4.0)
  Code: TOOL_EXECUTION_FAILED (0x4E201)

  Cause: Wasmtime runtime error: Memory limit exceeded

  Context:
    → wasm.wasm_memory_limit_mb = 64 (current)
    → bash tool requested ~128MB
    → Config: $T3CODE_HOME/config.toml:24

  Affected Files:
    → $T3CODE_HOME/tools/bash.wasm

  Suggestion:
    Increase wasm_memory_limit_mb in config.toml to 128 or higher.
    Run: nc-code config set modules.tool_registry.wasm_memory_limit_mb=128

  Trace: [full trace available at $T3CODE_HOME/logs/error-2026-04-06-001.toml]
```

### 11.3 Error Code Registry

All error codes are centralized in a single enum:

```rust
// Every module uses codes from the shared registry
pub mod errcode {
    pub const TOOL_NOT_FOUND:       ErrorCode = ErrorCode::new("TOOL", "0x001", "Tool not found in registry");
    pub const TOOL_EXECUTION_FAILED: ErrorCode = ErrorCode::new("TOOL", "0x002", "Tool execution failed");
    pub const TOOL_SCHEMA_INVALID:  ErrorCode = ErrorCode::new("TOOL", "0x003", "Tool input schema validation failed");
    pub const TOOL_WASM_LOAD_ERROR: ErrorCode = ErrorCode::new("TOOL", "0x004", "Failed to load Wasm module");
    pub const MODULE_INIT_FAILED:   ErrorCode = ErrorCode::new("MOD",  "0x001", "Module initialization failed");
    pub const MODULE_CYCLE_DETECTED: ErrorCode = ErrorCode::new("MOD",  "0x002", "Circular dependency detected");
    pub const DEPENDENCY_MISSING:   ErrorCode = ErrorCode::new("MOD",  "0x003", "Required dependency not found");
    pub const GRPC_CONNECTION_LOST:  ErrorCode = ErrorCode::new("GRPC", "0x001", "gRPC connection lost");
    pub const PROVIDER_API_ERROR:    ErrorCode = ErrorCode::new("PROV", "0x001", "Provider API returned error");
    pub const DB_QUERY_FAILED:       ErrorCode = ErrorCode::new("DB",   "0x001", "Database query failed");
    pub const ORCHESTRATION_REJECTED: ErrorCode = ErrorCode::new("ORCH", "0x001", "Command rejected by orchestrator");
}
```

### 11.4 Context Chain (Linked Errors)

Errors carry a chain of context, not just a single message:

```rust
// When ToolRegistry calls wasmtime and wasmtime fails:
AppError::new(TOOL_EXECUTION_FAILED)
    .with_module("tool_registry")
    .with_context("loading_wasm", "$T3CODE_HOME/tools/bash.wasm")
    .with_context("wasmtime_memory", "64MB")
    .with_context("requested_memory", "128MB")
    .with_context("config_path", "$T3CODE_HOME/config.toml:24")
    .with_cause(wasmtime_error)  // wrapped inner error
    .with_suggestion("Increase wasm_memory_limit_mb to 128")
    .with_affected_files(vec!["$T3CODE_HOME/tools/bash.wasm"])
```

The context chain is what enables the **dependency-aware suggestions** — the error knows it's a memory limit issue and knows the config key to change.

### 11.5 Module Interlink Validation

When a user modifies a configuration, the system traces the dependency graph:

**Example 1 — User adds a custom tool:**

```
Validating: new tool "deploy-k8s" (deploy_k8s.wasm)
  ✓ Tool schema valid (JSON Schema passed)
  ✓ Tool ABI compatible (run function signature matched)
  ✓ No name collision with existing tools
  ✓ wasmtime can instantiate module

  ⚠ Dependency notice:
    → "Agent" module uses ToolRegistry
    → Agent will automatically see "deploy-k8s" in next session
    → No config changes needed in Agent module

  ⚠ File created:
    → $T3CODE_HOME/tools/deploy_k8s.wasm (384KB)
    → $T3CODE_HOME/tools/deploy_k8s.schema.json (auto-generated)

  ℹ If you later remove this tool:
    → Check Agent module's tool list (it auto-receives updates)
    → No manual deregistration needed
```

**Example 2 — User updates a provider API key:**

```
Validating: update API key for "anthropic"
  ✓ API key format valid (sk-ant-...)
  ✓ Can reach https://api.anthropic.com/health
  ✓ Key has active status

  ⚠ Dependency notice:
    → "ProviderConfig" module updated
    → "Agent" module uses ProviderConfig for routing
    → "Orchestration" module uses ProviderConfig for session setup
    → All modules will auto-use new key on next request

  ⚠ Affected modules (will auto-recover):
    → ProviderConfig (v1.2.0)
    → Agent (v2.1.0)
    → Orchestration (v1.5.0)

  ℹ To rollback: nc-code config set providers.anthropic.api_key="<old-key>"
```

**Example 3 — User changes a module config key that doesn't exist:**

```
ERROR [config] INVALID_CONFIG_KEY
  Module: tool_registry (v2.1.0)
  Code: CONFIG_KEY_NOT_FOUND (0xCF01)

  Key: modules.tool_registry.wasm_custom_flag
  Attempted: wasm_custom_flag

  Available keys for tool_registry:
    → wasm_memory_limit_mb     (u32, default: 64)
    → wasm_time_limit_secs     (u32, default: 30)
    → wasm_compute_budget      (string, default: "default")
    → tool_directories         (path[], default: ["$T3CODE_HOME/tools"])
    → max_concurrent_tools     (u32, default: 4)

  Did you mean: wasm_memory_limit_mb (typo: "wasm_custom_flag")

  File: $T3CODE_HOME/config.toml:41
```

---

## 12. Debug Message System

### 12.1 Structured Logging

All debug output is **structured** (JSON), not plain text:

```rust
// Every log entry is typed
#[derive(Serialize)]
struct LogEntry {
    timestamp: ISO8601,
    level: LogLevel,           // DEBUG | INFO | WARN | ERROR | FATAL
    module: ModuleId,
    event: EventCode,
    message: String,
    context: Map<String, JsonValue>,  // structured context
    trace_id: Uuid,            // links to full trace
}

impl LogEntry {
    fn with_fields(self, fields: impl Serialize) -> Self { ... }
}
```

### 12.2 Log Levels by Module

Each module has an independent log level:

```toml
# config.toml
[logging]
default_level = "INFO"

[logging.modules]
tool_registry = "DEBUG"     # Verbose tool loading/execution
agent = "DEBUG"             # Verbose agent reasoning
grpc = "WARN"              # Quiet, only errors
orchestration = "INFO"
provider = "DEBUG"          # Verbose API calls
```

### 12.3 Debug Mode

When `nc-code --debug` is run, all modules emit **verbose trace events**:

```bash
$ nc-code --debug run ./my-project

[DEBUG] [tool_registry::load] TOOL_LOADING
  tool: bash
  path: $T3CODE_HOME/tools/bash.wasm
  abi_version: "1.0"
  memory_limit: 64MB
  time_limit: 30s

[DEBUG] [tool_registry::execute] TOOL_CALLED
  tool: bash
  input: {"command": "ls -la", "cwd": "/home/user/project"}
  call_id: call_7f3a9b2c

[DEBUG] [tool_registry::execute] WASMTIME_INVOKED
  call_id: call_7f3a9b2c
  instance_id: inst_4d8e1a
  memory_used_mb: 12

[DEBUG] [tool_registry::execute] TOOL_RETURNED
  call_id: call_7f3a9b2c
  duration_ms: 143
  stdout_bytes: 892
  memory_peak_mb: 18

[INFO] [agent::chat] STREAMING_DELTA
  thread_id: thread_a1b2c3
  turn_id: turn_9x8y7
  provider: anthropic
  model: claude-sonnet-4-5
  token: "func"  (partial)
  tokens_per_sec: 42.3

[WARN] [agent::provider] RATE_LIMIT_APPROACHING
  provider: openrouter
  model: anthropic/claude-3.5-sonnet
  requests_this_minute: 48
  limit_per_minute: 50

[ERROR] [tool_registry::execute] TOOL_EXECUTION_FAILED
  tool: bash
  code: TOOL_EXECUTION_FAILED (0x4E201)
  cause: "Memory limit exceeded"
  wasm_memory_limit_mb: 64
  requested_mb: 128
  suggestion: "Increase wasm_memory_limit_mb in config.toml"
  affected_file: $T3CODE_HOME/tools/bash.wasm
  trace_id: trace_abc123
```

### 12.4 Error Trace Files

Every error is written to `$T3CODE_HOME/logs/errors/`:

```
$T3CODE_HOME/logs/
  errors/
    2026-04-06/
      14-23-41_0x4E201_tool_exec_failed.toml
      14-25-03_0xCF01_config_key_not_found.toml
  traces/
    trace_abc123.json    # Full structured trace
    trace_def456.json
  debug.log              # All debug entries (rotating 10MB x 5 files)
```

Each error trace file contains the complete chain:

```toml
# 14-23-41_0x4E201_tool_exec_failed.toml
[error]
code = "TOOL_EXECUTION_FAILED"
module = "tool_registry"
version = "2.1.0"
timestamp = "2026-04-06T14:23:41.123Z"
trace_id = "trace_abc123"

[error.context]
tool_name = "bash"
tool_version = "1.4.0"
wasm_path = "$T3CODE_HOME/tools/bash.wasm"
memory_limit_mb = 64
requested_mb = 128
config_line = 24

[error.cause]
type = "WasmtimeError"
message = "Memory limit exceeded"

[suggestion]
action = "Increase memory limit"
command = "nc-code config set modules.tool_registry.wasm_memory_limit_mb=128"
config_file = "$T3CODE_HOME/config.toml"

[affected_files]
- "$T3CODE_HOME/tools/bash.wasm"
- "$T3CODE_HOME/config.toml"

[dependency_chain]
- { module = "tool_registry", version = "2.1.0" }
- { module = "agent", version = "2.1.0" }
- { module = "orchestration", version = "1.5.0" }
```

### 12.5 Dependency-Aware Change Detection

When a user changes a tool, config, or module, the system auto-reports what else is affected:

```
$ nc-code tool add ./my_tool.wasm --name my_tool

✓ Tool "my_tool" validated and registered

  Created files:
    → $T3CODE_HOME/tools/my_tool.wasm
    → $T3CODE_HOME/tools/my_tool.schema.json

  Config updated:
    → $T3CODE_HOME/config.toml [tools.my_tool]

  Automatically affected (no action needed):
    → ToolRegistry: tool now listed in registry
    → Agent: tool available in next session
    → HelpSystem: auto-generated docs for my_tool

  To use in chat:
    → The agent will see this tool automatically
    → No explicit "/tool add" needed in chat

  To verify tool works:
    → Run: nc-code tool test my_tool --input '{"key": "value"}'
    → Check: $T3CODE_HOME/logs/debug.log

  To remove:
    → Run: nc-code tool remove my_tool
    → Config auto-cleaned, no orphan references
```

### 12.6 Suggested Config Validation

Before startup, the system validates all config:

```
$ nc-code run

Validating config at $T3CODE_HOME/config.toml...

✓ All modules loaded
✓ Dependency graph valid (no cycles)
✓ All required dependencies satisfied
✓ Tool registry: 7 tools loaded (7 built-in, 0 custom)
✓ Database: orchestration.db reachable
✓ Database: config.db reachable

⚠ Warnings (non-fatal):
  [WARN] Provider "openrouter" rate limit config: requests_per_minute=50
          Anthropic-backed models on OpenRouter have shared rate limits.
          Consider: providers.openrouter.rate_limit = 45

  [WARN] Module "git_manager" is enabled but no git repository found in cwd.
          Run `git init` or set workspace.root_path to a valid repo.

✓ Ready. Starting gRPC server on unix://$T3CODE_HOME/grpc.sock
```

---

## 13. DRY Architecture

### 13.1 Single Source of Truth

| Entity            | Single Source     | Used By                                  |
| ----------------- | ----------------- | ---------------------------------------- |
| Error codes       | `errcode.rs`      | All modules                              |
| Module interfaces | `module.rs` trait | Registry + all modules                   |
| Provider schemas  | `providers.rs`    | Agent + Config + UI                      |
| Tool schemas      | `tools.rs`        | ToolRegistry + Agent + UI                |
| Event schemas     | `events.rs`       | Orchestration + EventStore + Projections |
| gRPC protobuf     | `nc.code.proto`   | frontend + backend (generated)           |
| JSON schemas      | `schemas/`        | Validation everywhere (shared)           |

### 13.2 Code Generation

The build pipeline generates code from schemas:

```
nc.code.proto  ──protoc──▶  nc.code.rs  (gRPC server + client stubs)
                        ──▶  nc.code.svelte.ts  (Svelte gRPC client types)

events.rs      ──codegen──▶  EventDeserializer.rs  (type-safe event parsing)
schemas/*.json ──codegen──▶  SchemaTypes.ts  (TypeScript types for all schemas)
schemas/*.json ──codegen──▶  SchemaTypes.rs  (Rust types for all schemas)
```

### 13.3 Shared Validation Layer

Validation happens once, at the boundary, and is reused:

```rust
// Validation is defined once in a shared module
pub fn validate_tool_schema(schema: &JsonValue) -> Result<(), ValidationError> { ... }
pub fn validate_provider_config(config: &ProviderConfig) -> Result<(), ValidationError> { ... }
pub fn validate_model_params(params: &ModelParams) -> Result<(), ValidationError> { ... }

// Both ToolRegistry AND the UI's gRPC boundary call the SAME validation function
// No duplicate validation logic
```

---

## 14. Open Questions

1. **Wasm tool authoring** — Should we provide a scaffolding tool (`nc-code tool init`) to help users create Wasm tools? Or just document the ABI?
2. **Streaming** — gRPC supports server-streaming. Should assistant tokens stream one-by-one or in micro-batches (10-50 tokens)?
3. **Checkpoint diff** — Should diffs be stored as full file snapshots or patches? (Full snapshots are simpler; patches save space.)
4. **Tool registry** — Should there be an online registry where users can download community tools?
5. **Migration** — Should we provide a migration path from the existing `orchestration.db` SQLite? Or start fresh?

---

_End of design._
