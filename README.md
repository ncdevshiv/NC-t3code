# T3 Code

T3 Code is a minimal web GUI for coding agents (currently Codex and Claude, more coming soon).

## Installation

> [!WARNING]
> T3 Code currently supports Codex and Claude.
> Install and authenticate at least one provider before use:
>
> - Codex: install [Codex CLI](https://github.com/openai/codex) and run `codex login`
> - Claude: install Claude Code and run `claude auth login`

### Run without installing

```bash
npx t3
```

### Desktop app

Install the latest version of the desktop app from [GitHub Releases](https://github.com/pingdotgg/t3code/releases), or from your favorite package registry:

#### Windows (`winget`)

```bash
winget install T3Tools.T3Code
```

#### macOS (Homebrew)

```bash
brew install --cask t3-code
```

#### Arch Linux (AUR)

```bash
yay -S t3code-bin
```

## Features

### Third-Party Provider Support

T3 Code automatically detects when Claude Code is configured to use a third-party API provider (such as OpenRouter, MiniMax, GLM/Zhipu, SiliconFlow, DeepSeek, or custom proxies) and dynamically fetches the available models from that provider instead of showing hardcoded Anthropic model names.

**How it works:**

- T3 Code reuses Claude CLI's existing authentication — no separate login needed
- Detects third-party providers via environment variables (`OPENROUTER_BASE_URL`, `MINIMAX_BASE_URL`, `GLM_BASE_URL`, etc.)
- Detects custom proxies when `ANTHROPIC_BASE_URL` points to a non-Anthropic endpoint
- Reads Claude's `~/.claude/settings.json` for `env` and `modelOverrides` overrides
- Fetches available models from the provider's OpenAI-compatible `/models` endpoint
- Shows the upstream provider name and icon in the model picker dropdown

**Supported providers:**

| Provider     | Env Var                                  | Detection |
| ------------ | ---------------------------------------- | --------- |
| OpenRouter   | `OPENROUTER_BASE_URL`                    | Automatic |
| MiniMax      | `MINIMAX_BASE_URL`                       | Automatic |
| GLM (Zhipu)  | `GLM_BASE_URL`                           | Automatic |
| SiliconFlow  | `SILICONFLOW_BASE_URL`                   | Automatic |
| DeepSeek     | `DEEPSEEK_BASE_URL`                      | Automatic |
| Custom Proxy | `ANTHROPIC_BASE_URL` (non-anthropic URL) | Automatic |

### Reliable Session Stop

T3 Code includes a robust session stop mechanism with multiple safeguards:

- **Graceful interrupt** with 5-second timeout, falling back to force-stop
- **Session tombstone** — stopped sessions are marked (not deleted) to prevent auto-recovery
- **No auto-restart** — stopped sessions stay stopped, even after server restart
- **Orphaned process cleanup** — stopped session bindings are cleaned up on server startup
- **Race condition guards** — prevents late-arriving events from resurrecting stopped sessions

## Some notes

We are very very early in this project. Expect bugs.

We are not accepting contributions yet.

Observability guide: [docs/observability.md](./docs/observability.md)

## If you REALLY want to contribute still.... read this first

Read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening an issue or PR.

Need support? Join the [Discord](https://discord.gg/jn4EGJjrvv).
