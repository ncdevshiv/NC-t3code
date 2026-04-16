# NC Code Svelte — UI/UX Design Specification

**Date:** 2026-04-06
**Status:** Draft
**Purpose:** Pixel-perfect Svelte 5 reimplementation of current T3 Code frontend with enhanced real-time agent visibility

---

## 1. Design Tokens (CSS Variables)

All values must be copied exactly from `index.css`. No approximations.

### 1.1 Radius

```css
--radius: 0.625rem; /* 10px - base radius */
--radius-sm: calc(var(--radius) - 4px); /* 6px */
--radius-md: calc(var(--radius) - 2px); /* 8px */
--radius-lg: var(--radius); /* 10px */
--radius-xl: calc(var(--radius) + 4px); /* 14px */
--radius-2xl: calc(var(--radius) + 8px); /* 18px */
--radius-3xl: calc(var(--radius) + 12px); /* 22px */
--radius-4xl: calc(var(--radius) + 16px); /* 26px */
```

### 1.2 Colors — Light Mode

```css
color-scheme: light;

--background: var(--color-white);
--foreground: var(--color-neutral-800);

--card: var(--color-white);
--card-foreground: var(--color-neutral-800);

--popover: var(--color-white);
--popover-foreground: var(--color-neutral-800);

--primary: oklch(0.488 0.217 264); /* Blue-purple */
--primary-foreground: var(--color-white);

--secondary: oklch(0 0 0 / 4%); /* 4% black */
--secondary-foreground: var(--color-neutral-800);

--muted: oklch(0 0 0 / 4%);
--muted-foreground: color-mix(in srgb, var(--color-neutral-500) 90%, var(--color-black));

--accent: oklch(0 0 0 / 4%);
--accent-foreground: var(--color-neutral-800);

--destructive: var(--color-red-500);
--destructive-foreground: var(--color-red-700);

--border: oklch(0 0 0 / 8%); /* 8% black */
--input: oklch(0 0 0 / 10%); /* 10% black */
--ring: oklch(0.488 0.217 264); /* Matches primary */

--info: var(--color-blue-500);
--info-foreground: var(--color-blue-700);

--success: var(--color-emerald-500);
--success-foreground: var(--color-emerald-700);

--warning: var(--color-amber-500);
--warning-foreground: var(--color-amber-700);
```

### 1.3 Colors — Dark Mode

```css
color-scheme: dark;

--background: color-mix(in srgb, var(--color-neutral-950) 95%, var(--color-white));
--foreground: var(--color-neutral-100);

--card: color-mix(in srgb, var(--background) 98%, var(--color-white));
--card-foreground: var(--color-neutral-100);

--popover: color-mix(in srgb, var(--background) 98%, var(--color-white));
--popover-foreground: var(--color-neutral-100);

--primary: oklch(0.588 0.217 264); /* Slightly lighter blue-purple */
--primary-foreground: var(--color-white);

--secondary: oklch(0 0 0 / 4%); /* 4% white = more visible */
--secondary-foreground: var(--color-neutral-100);

--muted: oklch(0 0 0 / 4%);
--muted-foreground: color-mix(in srgb, var(--color-neutral-500) 90%, var(--color-white));

--accent: oklch(0 0 0 / 4%);
--accent-foreground: var(--color-neutral-100);

--destructive: color-mix(in srgb, var(--color-red-500) 90%, var(--color-white));
--destructive-foreground: var(--color-red-400);

--border: oklch(0 0 0 / 6%); /* 6% white */
--input: oklch(0 0 0 / 8%); /* 8% white */
--ring: oklch(0.588 0.217 264);

--info: var(--color-blue-500);
--info-foreground: var(--color-blue-400);

--success: var(--color-emerald-500);
--success-foreground: var(--color-emerald-400);

--warning: var(--color-amber-500);
--warning-foreground: var(--color-amber-400);
```

### 1.4 Typography

```css
body {
  font-family:
    "DM Sans",
    -apple-system,
    BlinkMacSystemFont,
    "Segoe UI",
    system-ui,
    sans-serif;
}

pre,
code,
textarea,
input {
  font-family: "SF Mono", "SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace;
}
```

### 1.5 Keyframe Animations

```css
/* Ultrathink rainbow - for agent "thinking" state */
@keyframes ultrathink-rainbow {
  0% {
    background-position: 0% 50%;
  }
  100% {
    background-position: 200% 50%;
  }
}

/* Chroma shift - hue rotation on thinking text */
@keyframes ultrathink-chroma-shift {
  0% {
    filter: hue-rotate(0deg) saturate(1.2);
  }
  100% {
    filter: hue-rotate(360deg) saturate(1.2);
  }
}

/* Skeleton loading */
@keyframes skeleton {
  to {
    background-position: -200% 0;
  }
}

/* Working indicator - three pulsing dots */
@keyframes pulse-dot {
  0%,
  100% {
    opacity: 0.3;
  }
  50% {
    opacity: 1;
  }
}
```

### 1.6 Layout Dimensions

```
Sidebar width:         280px (fixed)
Timeline max-width:    768px (max-w-3xl)
Message max-width:     80% of timeline (max-w-[80%])
Terminal min-height:    180px
Terminal max-height:    75% of viewport
Border radius (cards): 0.625rem (10px)
Border radius (buttons): 0.375rem (6px)
Border radius (inputs):  0.375rem (6px)
```

---

## 2. Agent Activity System — The Core of Visibility

### 2.1 Activity Tones

Every agent action has a **tone** that determines its visual treatment:

| Tone       | Color                                | Icon                  | Use Case                  |
| ---------- | ------------------------------------ | --------------------- | ------------------------- |
| `thinking` | Rainbow gradient (`ultrathink-pill`) | BotIcon               | Agent reasoning, planning |
| `tool`     | `text-muted-foreground/70`           | ToolIcon (contextual) | Tool execution            |
| `info`     | `text-muted-foreground/40`           | CheckIcon             | Status updates            |
| `error`    | `text-rose-300/50`                   | CircleAlertIcon       | Errors                    |

### 2.2 Tool Icons (contextual by item type)

```typescript
// From workEntryIcon() in MessagesTimeline.tsx
const ToolIcons = {
  command_execution: TerminalIcon, // Shell commands
  file_read: EyeIcon, // File reads
  file_change: SquarePenIcon, // File modifications
  web_search: GlobeIcon, // Web fetches
  image_view: EyeIcon, // Image operations
  mcp_tool_call: WrenchIcon, // MCP tool calls
  dynamic_tool_call: HammerIcon, // Dynamic tools
  collab_agent_tool_call: HammerIcon, // Collaboration agents
};
```

### 2.3 Agent State Machine

The UI must clearly display the agent's current **phase**:

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   IDLE      │────▶│  THINKING   │────▶│TOOL_CALLING│────▶│  WRITING    │
│             │     │             │     │            │     │             │
│  Rainbow    │     │  Rainbow    │     │ Tool card  │     │  Streaming  │
│  border     │     │  border     │     │ animated   │     │  text       │
└─────────────┘     └─────────────┘     └─────────────┘     └─────────────┘
                           │                   │                    │
                           │                   ▼                    │
                           │            ┌─────────────┐              │
                           │            │  WAITING    │              │
                           │            │  FOR_INPUT   │              │
                           │            │             │              │
                           │            │  Approval/   │              │
                           │            │  questions   │              │
                           │            └─────────────┘              │
                           │                   │                    │
                           ▼                   ▼                    ▼
                    ┌─────────────────────────────────────────────┐
                    │              ERROR (any state)                │
                    │  Rose/red styling, error icon, message       │
                    └─────────────────────────────────────────────┘
```

### 2.4 Live Activity Feed (Enhanced Timeline)

The work log is the **primary visibility mechanism**. Unlike the current implementation, the new design should:

**A. Streaming tool call cards** — When a tool is called, immediately show:

```
┌─────────────────────────────────────────────────────────┐
│ 🔧 bash                                                 │
│ Command: "ls -la src/"                                  │
│                                                         │
│ ▶ Animated: spinning indicator / processing             │
└─────────────────────────────────────────────────────────┘
```

When the tool returns:

```
┌─────────────────────────────────────────────────────────┐
│ ✓ bash                                                 │
│ Command: "ls -la src/"                                  │
│ Duration: 143ms                                         │
│                                                         │
│ Output: 28 files in src/                                │
│   src/components/  src/routes/  src/stores/             │
│                          [Expand] [Copy]                │
└─────────────────────────────────────────────────────────┘
```

**B. Thinking blocks** — When agent is reasoning:

```
┌─────────────────────────────────────────────────────────┐
│ 💭 Thinking...                                           │
│ ┌─────────────────────────────────────────────────────┐ │
│ │ I need to understand the structure first.          │ │
│ │ Let me check the existing components.              │ │
│ │ The router seems to be TanStack-based.              │ │
│ └─────────────────────────────────────────────────────┘ │
│                    [thinking indicator: ████████░░ 80%] │
└─────────────────────────────────────────────────────────┘
```

**C. Thinking phase animation** — The entire thinking block has:

- Rainbow gradient border (`ultrathink-pill` animation)
- Each reasoning step fades in with 200ms ease
- Subtle pulsing glow effect on the thinking icon

### 2.5 Activity Entry Component Spec

```svelte
<!-- ActivityEntry.svelte -->
<div class="activity-entry" class:expanded={isExpanded}>
  <!-- Header row: icon + label + duration/status -->
  <div class="activity-header">
    <span class="activity-icon" class:thinking={tone === 'thinking'}
                               class:tool={tone === 'tool'}
                               class:info={tone === 'info'}
                               class:error={tone === 'error'}>
      <svelte:component this={icon} size={12} />
    </span>

    <span class="activity-label">{label}</span>

    {#if tone === 'thinking'}
      <span class="thinking-sparkle">✨</span>
    {/if}

    <span class="activity-meta">
      {#if duration}
        <span class="duration">{duration}</span>
      {/if}
      {#if status === 'in-progress'}
        <span class="spinner" aria-label="In progress" />
      {/if}
    </span>
  </div>

  <!-- Expandable detail -->
  {#if detail || toolInput}
    <div class="activity-detail" class:visible={isExpanded || alwaysShowPreview}>
      {#if toolInput}
        <div class="tool-input">
          <span class="tool-input-label">Input:</span>
          <pre>{toolInput}</pre>
        </div>
      {/if}
      {#if detail}
        <div class="tool-output">
          {#if isStreaming}
            <span class="streaming-cursor">▊</span>
          {/if}
          {output}
        </div>
      {/if}
    </div>
  {/if}

  <!-- Changed files (for file operations) -->
  {#if changedFiles?.length > 0}
    <div class="changed-files">
      {#each changedFiles.slice(0, 4) as file}
        <span class="file-chip">{file}</span>
      {/each}
      {#if changedFiles.length > 4}
        <span class="file-chip-more">+{changedFiles.length - 4} more</span>
      {/if}
    </div>
  {/if}
</div>
```

### 2.6 Activity Entry States

```css
.activity-entry {
  transition: all 200ms ease;
}

/* Default (collapsed) */
.activity-entry {
  opacity: 0.85;
  padding: 6px 8px;
  border-radius: 8px;
}

/* Hover */
.activity-entry:hover {
  opacity: 1;
  background: var(--muted);
}

/* In-progress (tool running, thinking) */
.activity-entry.in-progress {
  opacity: 1;
  border-left: 2px solid var(--primary);
  background: var(--card);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
}

/* Completed */
.activity-entry.completed {
  opacity: 0.7;
}

/* Error */
.activity-entry.error {
  border-left: 2px solid var(--destructive);
  background: color-mix(in srgb, var(--destructive) 8%, var(--card));
}

/* Expanded (user clicked to see details) */
.activity-entry.expanded {
  opacity: 1;
  background: var(--card);
  border: 1px solid var(--border);
}
```

---

## 3. Messages Timeline — Streaming & State

### 3.1 Message Types & Layout

**User Message** (right-aligned):

```svelte
<div class="message user-message">
  <div class="message-bubble">
    <div class="message-content">{text}</div>
    <!-- Terminal context chips -->
    {#if terminalContexts.length > 0}
      <div class="terminal-contexts">
        {#each terminalContexts as ctx}
          <span class="context-chip">
            <TerminalIcon size={10} />
            {ctx.header}
          </span>
        {/each}
      </div>
    {/if}
    <!-- Image attachments -->
    {#if attachments}
      <div class="attachments">...</div>
    {/if}
  </div>
  <div class="message-meta">
    <MessageCopyButton />
    {#if canRevert}
      <RevertButton />
    {/if}
    <Timestamp />
  </div>
</div>
```

**Assistant Message** (left-aligned):

```svelte
<div class="message assistant-message">
  <!-- Avatar: BotIcon in a circle -->
  <div class="avatar">
    <BotIcon size={16} />
  </div>
  <div class="message-body">
    <!-- Completion divider (between turns) -->
    {#if showCompletionDivider}
      <div class="completion-divider">
        <span class="divider-line" />
        <span class="divider-label">Response {completionSummary}</span>
        <span class="divider-line" />
      </div>
    {/if}

    <!-- Streaming text -->
    <div class="message-content">
      {#if isStreaming}
        <!-- Text appears character by character with fade -->
        {#each streamingChars as char, i}
          <span class="streaming-char"
                style="animation-delay: {i * 5}ms">{char}</span>
        {/each}
        <span class="streaming-cursor">▊</span>
      {:else}
        <Markdown content={text} />
      {/if}
    </div>

    <!-- Turn diff summary (changed files) -->
    {#if turnDiffSummary}
      <ChangedFilesPanel files={turnDiffSummary.files} />
    {/if}

    <!-- Metadata: timestamp + duration -->
    <div class="message-meta">
      <Timestamp createdAt={createdAt} />
      {#if duration}
        <span class="duration">• {duration}</span>
      {/if}
    </div>
  </div>
</div>
```

### 3.2 Streaming Text Animation

When streaming, characters appear with a subtle fade-in:

```css
.streaming-char {
  animation: streaming-appear 100ms ease-out both;
}

@keyframes streaming-appear {
  from {
    opacity: 0;
    transform: translateY(2px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.streaming-cursor {
  display: inline-block;
  animation: cursor-blink 800ms step-end infinite;
  color: var(--primary);
}

@keyframes cursor-blink {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0;
  }
}
```

### 3.3 Completion Divider

Between assistant message turns:

```css
.completion-divider {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 16px 0;
}

.divider-line {
  flex: 1;
  height: 1px;
  background: var(--border);
}

.divider-label {
  border: 1px solid var(--border);
  border-radius: 9999px;
  background: var(--background);
  padding: 4px 10px;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.14em;
  color: var(--muted-foreground);
}
```

### 3.4 "Working" Indicator

When agent is actively processing:

```svelte
<div class="working-indicator">
  <span class="dot" style="animation-delay: 0ms" />
  <span class="dot" style="animation-delay: 200ms" />
  <span class="dot" style="animation-delay: 400ms" />
  <span class="working-text">
    {isRunning ? `Working for ${elapsed}` : 'Working...'}
  </span>
</div>
```

```css
.working-indicator {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 0;
  color: var(--muted-foreground);
  font-size: 11px;
}

.dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--muted-foreground);
  animation: pulse-dot 1.2s ease-in-out infinite;
}

@keyframes pulse-dot {
  0%,
  100% {
    opacity: 0.3;
    transform: scale(0.8);
  }
  50% {
    opacity: 1;
    transform: scale(1);
  }
}
```

---

## 4. Terminal Drawer — Real-Time Integration

### 4.1 Drawer Behavior

```typescript
const MIN_DRAWER_HEIGHT = 180; // px
const MAX_DRAWER_RATIO = 0.75; // 75% of viewport height

// Drawer states
type DrawerState =
  | { status: "closed" }
  | { status: "open"; height: number }
  | { status: "resizing"; height: number };
```

### 4.2 Terminal Tab Bar

When multiple terminals exist:

```
┌──────────────────────────────────────────────────────────┐
│ [Terminal 1] [Terminal 2] [+]        [▤] [−] [×]        │
│──────────────────────────────────────────────────────────│
│ $ ls -la src/                                           │
│ drwxr-xr-x  3 user  staff   96 Apr  6 11:20 src/        │
│ ...                                                     │
└──────────────────────────────────────────────────────────┘
  [Split horizontal] [Split vertical]
```

### 4.3 Terminal Theme (xterm.js)

Derived from app CSS at runtime:

**Dark theme:**

```typescript
const darkTheme: ITheme = {
  background: "rgb(14, 18, 24)",
  foreground: "rgb(237, 241, 247)",
  cursor: "rgb(180, 203, 255)",
  selectionBackground: "rgba(180, 203, 255, 0.25)",
  black: "rgb(24, 30, 38)",
  red: "rgb(255, 122, 142)",
  green: "rgb(134, 231, 149)",
  yellow: "rgb(244, 205, 114)",
  blue: "rgb(137, 190, 255)",
  magenta: "rgb(208, 176, 255)",
  cyan: "rgb(124, 232, 237)",
  white: "rgb(210, 218, 230)",
  brightBlack: "rgb(110, 120, 136)",
  brightRed: "rgb(255, 168, 180)",
  brightGreen: "rgb(176, 245, 186)",
  brightYellow: "rgb(255, 224, 149)",
  brightBlue: "rgb(174, 210, 255)",
  brightMagenta: "rgb(229, 203, 255)",
  brightCyan: "rgb(167, 244, 247)",
  brightWhite: "rgb(244, 247, 252)",
};
```

**Light theme:**

```typescript
const lightTheme: ITheme = {
  background: "rgb(255, 255, 255)",
  foreground: "rgb(28, 33, 41)",
  cursor: "rgb(38, 56, 78)",
  selectionBackground: "rgba(37, 63, 99, 0.2)",
  black: "rgb(44, 53, 66)",
  red: "rgb(191, 70, 87)",
  green: "rgb(60, 126, 86)",
  yellow: "rgb(146, 112, 35)",
  blue: "rgb(72, 102, 163)",
  magenta: "rgb(132, 86, 149)",
  cyan: "rgb(53, 127, 141)",
  white: "rgb(210, 215, 223)",
  // ... bright variants adjusted similarly
};
```

### 4.4 Terminal Scrollback

- 5000 lines scrollback buffer
- Auto-scroll to bottom on new output (unless user scrolled up)
- When scrolled up: show "New output" badge that scrolls down on click

---

## 5. Composer — Input Area

### 5.1 Composer Layout

```
┌──────────────────────────────────────────────────────────┐
│ [Model Picker] [Interaction Mode]                        │
│                                                          │
│ ┌────────────────────────────────────────────────────┐  │
│ │ / command menu (floating, above)                  │  │
│ ├────────────────────────────────────────────────────┤  │
│ │                                                    │  │
│ │  Type a message, or / for commands...             │  │
│ │  [terminal context chips if any]                   │  │
│ │                                                    │  │
│ └────────────────────────────────────────────────────┘  │
│                                                          │
│ [Attach] [Model info]                    [Stop] [Send]  │
└──────────────────────────────────────────────────────────┘
```

### 5.2 Interaction Modes

- **Chat** (default) — Full agent access
- **Plan** — Plan mode with Shift+Tab toggle (when composer focused)

Mode toggle button:

```svelte
<button class="mode-toggle"
        class:active={mode === 'plan'}
        title={mode === 'chat'
          ? 'Enter plan mode (Shift+Tab)'
          : 'Return to normal chat mode (Shift+Tab)'}>
  {mode === 'chat' ? 'Chat' : 'Plan'}
</button>
```

### 5.3 Slash Command Menu

Floating above composer:

```css
.command-menu {
  position: absolute;
  bottom: 100%;
  left: 0;
  right: 0;
  background: var(--popover);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: 0 -4px 24px rgba(0, 0, 0, 0.12);
  padding: 4px;
  z-index: 50;
}

.command-item {
  padding: 8px 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background 120ms ease;
}

.command-item:hover,
.command-item.selected {
  background: var(--accent);
}
```

### 5.4 Terminal Context Chips

When user adds terminal selection to chat:

```svelte
<span class="terminal-context-chip">
  <TerminalSquareIcon size={12} />
  <span class="chip-label">Terminal 1 lines 1-3</span>
  <button class="chip-remove" aria-label="Remove">
    <XIcon size={10} />
  </button>
</span>
```

```css
.terminal-context-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: var(--muted);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 2px 6px;
  font-size: 11px;
  font-family: monospace;
  color: var(--muted-foreground);
}

.terminal-context-chip:hover {
  background: var(--accent);
}
```

---

## 6. Sidebar — Real-Time State Updates

### 6.1 Sidebar Layout

```
┌─────────────────────────────────────┐
│ Project: my-project            [⚙]  │
│                                     │
│ [New Thread] button                 │
├─────────────────────────────────────┤
│ Thread 1 (selected)            [⋯]  │
│  Last message preview...      ago  │
├─────────────────────────────────────┤
│ Thread 2                      [⋯]   │
│  Another preview...          2m    │
├─────────────────────────────────────┤
│ Thread 3                      [⋯]   │
│  More preview...             1h    │
├─────────────────────────────────────┤
│ [Archived Threads] (collapsed)      │
└─────────────────────────────────────┘
```

### 6.2 Thread Row States

```css
.thread-row {
  transition: all 150ms ease;
  border-radius: var(--radius-md);
  padding: 8px 12px;
}

/* Default */
.thread-row {
  opacity: 0.7;
}

/* Hover */
.thread-row:hover {
  opacity: 1;
  background: var(--accent);
}

/* Selected (current thread) */
.thread-row.active {
  opacity: 1;
  background: var(--primary);
  color: var(--primary-foreground);
}

.thread-row.active .thread-preview,
.thread-row.active .thread-timestamp {
  color: var(--primary-foreground);
  opacity: 0.8;
}

/* Archive action visibility */
.thread-row .archive-action {
  opacity: 0;
  transition: opacity 200ms ease;
}

.thread-row:hover .archive-action {
  opacity: 1;
}
```

### 6.3 Real-Time Sidebar Updates

When agent sends an activity or message:

1. The selected thread's **preview text** updates immediately (last message content)
2. The **timestamp** shows relative time ("just now", "2s ago") updating every second
3. If agent is **working** on selected thread: show animated indicator in the thread row
4. When a **new message** arrives in selected thread: show subtle flash animation on composer area

```svelte
<!-- Thread row with live state -->
<div class="thread-row"
     class:active={isActive}
     class:has-unread={thread.hasUnread}
     class:is-working={thread.session.status === 'running'}>

  <!-- Animated working indicator -->
  {#if thread.session.status === 'running' && isActive}
    <span class="live-indicator">
      <span class="pulse-ring" />
      <BotIcon size={12} />
    </span>
  {/if}

  <div class="thread-info">
    <div class="thread-title">{thread.title}</div>
    <div class="thread-preview">{thread.lastMessagePreview}</div>
  </div>

  <div class="thread-timestamp">
    <RelativeTime timestamp={thread.updatedAt} />
  </div>

  <!-- Hover actions (visible on hover) -->
  <div class="thread-actions">
    <button class="archive-btn" title="Archive thread">
      <ArchiveIcon size={14} />
    </button>
  </div>
</div>
```

```css
.live-indicator {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  color: var(--primary);
}

.pulse-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 2px solid var(--primary);
  animation: pulse-ring 1.5s ease-out infinite;
}

@keyframes pulse-ring {
  0% {
    transform: scale(0.8);
    opacity: 1;
  }
  100% {
    transform: scale(1.4);
    opacity: 0;
  }
}
```

---

## 7. Diff Panel — Real-Time Changes

### 7.1 Diff Panel States

```
┌─ Changed Files (12) ───────────────────── [+6 -2] ─┐
│                                                       │
│ ▶ src/App.tsx                                        │
│   ▶ src/components/Chat.tsx                          │
│       ▶ src/components/Terminal.tsx                  │
│         ── src/store.ts                              │
│         ++ src/store-new.ts                          │
│                                                       │
│                    [Collapse all] [View diff]       │
└───────────────────────────────────────────────────────┘
```

### 7.2 Diff Line Styling

```css
.diff-line {
  display: flex;
  font-family: monospace;
  font-size: 12px;
  line-height: 1.5;
}

.diff-line-number {
  width: 40px;
  padding-right: 8px;
  text-align: right;
  color: var(--muted-foreground);
  user-select: none;
}

.diff-line-content {
  flex: 1;
  white-space: pre;
  overflow-x: auto;
}

.diff-line.added {
  background: color-mix(in srgb, var(--success) 12%, transparent);
}

.diff-line.added .diff-line-content {
  color: var(--success);
}

.diff-line.removed {
  background: color-mix(in srgb, var(--destructive) 12%, transparent);
}

.diff-line.removed .diff-line-content {
  color: var(--destructive);
}

.diff-line.context {
  color: var(--muted-foreground);
}
```

---

## 8. Settings Page — All Tabs

### 8.1 Settings Layout

```
┌─ Settings ──────────────────────────────────────────┐
│                                                     │
│ ┌─────────────┐                                     │
│ │ General     │  ┌────────────────────────────────┐│
│ │ Agents      │  │                                ││
│ │ Tools       │  │   Settings content area        ││
│ │ Commands    │  │                                ││
│ │ Hooks       │  │                                ││
│ │ MCP Servers │  │                                ││
│ │ Memory      │  │                                ││
│ │ Output Style│  │                                ││
│ │ Plugins     │  │                                ││
│ │ Skills      │  │                                ││
│ └─────────────┘  └────────────────────────────────┘│
└─────────────────────────────────────────────────────┘
```

### 8.2 Settings Navigation

```css
.settings-nav {
  width: 200px;
  flex-shrink: 0;
  border-right: 1px solid var(--border);
  padding-right: 12px;
}

.settings-nav-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  font-size: 14px;
  color: var(--muted-foreground);
  transition: all 150ms ease;
}

.settings-nav-item:hover {
  background: var(--accent);
  color: var(--foreground);
}

.settings-nav-item.active {
  background: var(--primary);
  color: var(--primary-foreground);
}
```

---

## 9. Ultrathink Animation — Agent Thinking

### 9.1 Rainbow Frame

When agent is reasoning/thinking, a rainbow gradient border animates around the thinking block:

```css
.ultrathink-frame {
  --ultrathink-spectrum: linear-gradient(
    120deg,
    #ff6b6b 0%,
    #f59e0b 18%,
    #22c55e 36%,
    #14b8a6 54%,
    #3b82f6 72%,
    #ec4899 90%,
    #ff6b6b 100%
  );
  background-image: var(--ultrathink-spectrum);
  background-size: 220% 220%;
  animation: ultrathink-rainbow 10s linear infinite;
  border-radius: var(--radius-lg);
  padding: 2px;
}

.ultrathink-inner {
  background: var(--card);
  border-radius: calc(var(--radius-lg) - 2px);
}
```

### 9.2 Thinking Word Animation

Individual words in thinking text animate with chroma effect:

```css
.ultrathink-word {
  display: inline-block;
  color: transparent;
  background-image: var(--ultrathink-spectrum);
  background-size: 220% 220%;
  background-position: 0% 50%;
  background-clip: text;
  -webkit-background-clip: text;
  animation: ultrathink-rainbow 10s linear infinite;
}
```

### 9.3 Thinking Pill

Used for inline thinking indicators:

```css
.ultrathink-pill {
  background:
    linear-gradient(var(--card), var(--card)) padding-box,
    var(--ultrathink-spectrum) border-box;
  background-size:
    100% 100%,
    220% 220%;
  background-position:
    0 0,
    0% 50%;
  animation: ultrathink-rainbow 10s linear infinite;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--card) 82%, transparent);
  border-radius: 9999px;
  padding: 2px 8px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
}
```

---

## 10. State Transitions & Micro-Animations

### 10.1 Global Transition Timing

```css
--transition-fast: 120ms ease;
--transition-normal: 200ms ease;
--transition-slow: 300ms ease;
```

### 10.2 Panel Open/Close

```css
.panel {
  transition:
    height var(--transition-normal),
    opacity var(--transition-normal);
  overflow: hidden;
}

.panel.closed {
  height: 0;
  opacity: 0;
}

.panel.open {
  height: var(--panel-height);
  opacity: 1;
}
```

### 10.3 Message Appear Animation

```css
.message {
  animation: message-appear 200ms ease-out both;
}

@keyframes message-appear {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* Stagger for multiple items */
.message:nth-child(2) {
  animation-delay: 50ms;
}
.message:nth-child(3) {
  animation-delay: 100ms;
}
```

### 10.4 Activity Entry Streaming

```css
.activity-entry.streaming {
  animation: entry-stream-in 200ms ease-out both;
}

@keyframes entry-stream-in {
  from {
    opacity: 0;
    transform: translateX(-8px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}
```

### 10.5 Button States

```css
button {
  transition: all var(--transition-fast);
}

button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

button:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

button.primary {
  background: var(--primary);
  color: var(--primary-foreground);
}

button.primary:hover:not(:disabled) {
  filter: brightness(1.1);
}

button.primary:active:not(:disabled) {
  filter: brightness(0.95);
}
```

### 10.6 Toast/Notification

```css
.toast {
  animation: toast-in 300ms cubic-bezier(0.34, 1.56, 0.64, 1) both;
}

@keyframes toast-in {
  from {
    opacity: 0;
    transform: translateY(16px) scale(0.95);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.toast.leaving {
  animation: toast-out 200ms ease-in both;
}

@keyframes toast-out {
  to {
    opacity: 0;
    transform: translateY(-8px) scale(0.98);
  }
}
```

---

## 11. Scrollbars

```css
::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

::-webkit-scrollbar-track {
  background: transparent;
}

::-webkit-scrollbar-thumb {
  background: rgba(0, 0, 0, 0.15);
  border-radius: 3px;
}

::-webkit-scrollbar-thumb:hover {
  background: rgba(0, 0, 0, 0.25);
}

.dark ::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.1);
}

.dark ::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.18);
}
```

---

## 12. Typography Scale

| Element   | Size | Weight | Line Height |
| --------- | ---- | ------ | ----------- |
| H1        | 24px | 600    | 1.2         |
| H2        | 20px | 600    | 1.3         |
| H3        | 16px | 600    | 1.4         |
| Body      | 14px | 400    | 1.5         |
| Small     | 12px | 400    | 1.5         |
| Tiny      | 10px | 500    | 1.4         |
| Code      | 13px | 400    | 1.5         |
| Timestamp | 10px | 400    | 1           |

### 12.1 Text Colors

```css
.text-foreground {
  color: var(--foreground);
}
.text-muted {
  color: var(--muted-foreground);
}
.text-muted-foreground\/XX% {
  color: color-mix(in srgb, var(--muted-foreground) XX%, transparent);
}
.text-primary {
  color: var(--primary);
}
.text-destructive {
  color: var(--destructive);
}
.text-success {
  color: var(--success);
}
.text-warning {
  color: var(--warning);
}
.text-info {
  color: var(--info);
}
```

---

## 13. Code Block Styling

```css
.chat-markdown pre {
  max-width: 100%;
  overflow-x: auto;
  border: 1px solid var(--border);
  border-radius: 0.75rem;
  background: var(--muted);
  padding: 0.8rem 0.9rem;
}

.chat-markdown pre code {
  border: none;
  background: transparent;
  padding: 0;
  line-height: 1.5;
  font-size: 0.875rem;
}

/* Copy button */
.chat-markdown-copy-button {
  position: absolute;
  top: 0.5rem;
  right: 0.5rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 1.5rem;
  width: 1.5rem;
  border-radius: 0.375rem;
  border: 1px solid var(--border);
  background: color-mix(in srgb, var(--background) 82%, transparent);
  color: var(--muted-foreground);
  opacity: 0;
  transition: all 120ms ease;
}

.chat-markdown pre:hover .chat-markdown-copy-button {
  opacity: 1;
}

.chat-markdown-copy-button:hover {
  color: var(--foreground);
  border-color: color-mix(in srgb, var(--border) 70%, var(--foreground));
}
```

---

## 14. Component State Checklist

Every interactive component must have all states implemented:

| Component          | Default       | Hover            | Active/Pressed   | Disabled  | Loading      | Error        | Empty          |
| ------------------ | ------------- | ---------------- | ---------------- | --------- | ------------ | ------------ | -------------- |
| Button (primary)   | ✓             | ✓                | ✓                | ✓         | +spinner     | —            | —              |
| Button (secondary) | ✓             | ✓                | ✓                | ✓         | +spinner     | —            | —              |
| Input              | ✓             | ✓                | ✓                | ✓         | —            | +red border  | placeholder    |
| Thread row         | ✓             | ✓                | selected state   | —         | live pulse   | —            | "No threads"   |
| Tool card          | collapsed     | expand hint      | expanded         | loading   | spinner      | error border | —              |
| Terminal tab       | ✓             | close visible    | active indicator | —         | reconnecting | disconnected | —              |
| Composer           | placeholder   | focus ring       | typing           | disabled  | —            | —            | —              |
| Model picker       | current model | dropdown visible | —                | no models | loading      | error        | "Select model" |
| Message            | ✓             | copy visible     | —                | —         | streaming    | error state  | "No messages"  |

---

## 15. Theme Transition Suppression

When switching themes, suppress all transitions to avoid flash:

```javascript
// On theme switch start
document.documentElement.classList.add("no-transitions");

// Apply new theme variables
document.documentElement.classList.toggle("dark", isDark);

// After paint, remove suppression
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    document.documentElement.classList.remove("no-transitions");
  });
});
```

```css
.no-transitions,
.no-transitions *,
.no-transitions *::before,
.no-transitions *::after {
  transition-duration: 0s !important;
  animation-duration: 0s !important;
}
```

---

## 16. Real-Time Agent Visibility — Implementation Notes

### 16.1 Event Streaming Architecture

```
Backend (Rust)                          Frontend (Svelte)
      │                                        │
      │── DomainEvent (activity) ──────────────▶│
      │   { kind: "tool_call", tool: "bash" }  │
      │                                        │
      │── DomainEvent (tool_result) ───────────▶│
      │   { tool: "bash", output: "...", ms } │
      │                                        │
      │── DomainEvent (thinking) ──────────────▶│
      │   { text: "Let me check..." }         │
      │                                        │
      │── DomainEvent (message_delta) ─────────▶│
      │   { text: "Here is..." }               │
      │                                        │
```

### 16.2 Live Activity Store (Svelte)

```typescript
// stores/activity.svelte.ts
class ActivityStore {
  activities = $state<ActivityEntry[]>([]);
  isStreaming = $state(false);

  // Add new activity with animation flag
  addActivity(entry: ActivityEntry) {
    entry.isNew = true;
    this.activities.push(entry);

    // Remove flag after animation completes
    setTimeout(() => {
      entry.isNew = false;
    }, 300);
  }

  // Update streaming output
  appendToActivity(id: string, chunk: string) {
    const entry = this.activities.find((a) => a.id === id);
    if (entry) {
      entry.output += chunk;
      entry.isStreaming = true;
    }
  }

  completeActivity(id: string, finalOutput: string, duration: number) {
    const entry = this.activities.find((a) => a.id === id);
    if (entry) {
      entry.output = finalOutput;
      entry.duration = duration;
      entry.status = "completed";
      entry.isStreaming = false;
    }
  }
}
```

### 16.3 Realtime Sidebar Sync

When any thread's state changes (via gRPC stream):

1. Update the thread in the sidebar store
2. Svelte's `$derived` recalculates the displayed thread list
3. Only the changed thread row re-renders (fine-grained reactivity)
4. Relative timestamps update via `requestAnimationFrame` loop

---

_End of UI/UX Design Specification._
