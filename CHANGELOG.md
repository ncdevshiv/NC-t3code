# Changelog

All notable changes to T3 Code will be documented in this file.

## [Unreleased]

### Added

- **Third-party provider detection for Claude Code**
  - Automatically detects when Claude is configured to use a third-party API provider
  - Supported providers: OpenRouter, MiniMax, GLM (Zhipu), SiliconFlow, DeepSeek, and custom proxies
  - Detection via environment variables (`OPENROUTER_BASE_URL`, `MINIMAX_BASE_URL`, `GLM_BASE_URL`, etc.)
  - Detection via `ANTHROPIC_BASE_URL` when pointing to a non-Anthropic endpoint
  - Reads Claude's `~/.claude/settings.json` for `env` and `modelOverrides` overrides
  - Checks `ANTHROPIC_AUTH_TOKEN` as an alternative API key environment variable

- **Dynamic model fetching**
  - Fetches available models from the provider's OpenAI-compatible `/models` endpoint
  - Shows actual provider models in the dropdown instead of hardcoded Anthropic model names
  - Falls back to built-in Claude models if fetch fails or using Anthropic direct
  - Displays upstream provider name and icon in the model picker

- **Session stop reliability improvements**
  - Added 5-second timeout on Claude SDK `interrupt()` with fallback to force-stop
  - Session tombstone pattern: stopped sessions write `status: "stopped"` instead of deleting the binding
  - `resolveRoutableSession` now checks for stopped status before attempting session recovery
  - Startup cleanup removes stopped session bindings on server restart
  - Guards in `processTurnStartRequested` and `ensureSessionForThread` prevent restarting stopped sessions
  - Ingestion layer guard prevents late-arriving `session.state.changed` events from resurrecting stopped sessions
  - Frontend store guard prevents non-terminal states from overwriting stopped session state

### Changed

- `ServerProvider` schema now includes optional `upstreamProvider` and `upstreamProviderLabel` fields
- `ProviderModelPicker` component shows upstream provider label and icon when using a third-party provider
- Settings panels show "via {Provider}" badge when Claude is routed through a third-party provider

### Fixed

- Stop button now reliably stops sessions without auto-resuming
- Session state no longer reverts from "stopped" back to "Working" after clicking stop
- Orphaned Claude processes are cleaned up on server restart
- Third-party provider models now appear correctly in the model selection dropdown
