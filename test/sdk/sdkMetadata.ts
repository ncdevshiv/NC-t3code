/**
 * SDK Metadata Definitions
 *
 * Comprehensive list of all SDKs/tools detected and managed across
 * kilo, opencode, and pi-mono codebases.
 */

// Platform mappings for GitHub releases
export const PLATFORM_MAP = {
  "arm64-darwin": { platform: "aarch64-apple-darwin", ext: "tar.gz" },
  "x64-darwin": { platform: "x86_64-apple-darwin", ext: "tar.gz" },
  "arm64-linux": { platform: "aarch64-unknown-linux-gnu", ext: "tar.gz" },
  "x64-linux": { platform: "x86_64-unknown-linux-musl", ext: "tar.gz" },
  "x64-win32": { platform: "x86_64-pc-windows-msvc", ext: "zip" },
} as const;

export type PlatformKey = keyof typeof PLATFORM_MAP;
export type PlatformConfig = (typeof PLATFORM_MAP)[PlatformKey];

export interface SdkInfo {
  id: string;
  name: string;
  description: string;
  category: "runtime" | "lsp" | "tool" | "cli";
  repo?: string; // GitHub repo for auto-download
  binaryName: string;
  tagPrefix: string;
  installMethod: "github" | "npm" | "gem" | "go" | "dotnet" | "path" | "curl";
  getAssetName?: (version: string, plat: string, arch: string) => string | null;
  latestVersionUrl?: string;
  defaultVersion?: string;
}

// Comprehensive SDK list from kilo, opencode, and pi-mono
export const SDK_LIST: SdkInfo[] = [
  // Core tools (from pi-mono)
  {
    id: "ripgrep",
    name: "Ripgrep",
    description: "Ultra-fast search tool, a replacement for grep",
    category: "tool",
    repo: "BurntSushi/ripgrep",
    binaryName: "rg",
    tagPrefix: "",
    installMethod: "github",
    getAssetName: (version, plat, _arch) => {
      if (plat === "darwin") {
        const a = arch === "arm64" ? "aarch64" : "x86_64";
        return `ripgrep-${version}-${a}-apple-darwin.tar.gz`;
      }
      if (plat === "linux") {
        if (arch === "arm64") return `ripgrep-${version}-aarch64-unknown-linux-gnu.tar.gz`;
        return `ripgrep-${version}-x86_64-unknown-linux-musl.tar.gz`;
      }
      if (plat === "win32") {
        const a = arch === "arm64" ? "aarch64" : "x86_64";
        return `ripgrep-${version}-${a}-pc-windows-msvc.zip`;
      }
      return null;
    },
    latestVersionUrl: "https://api.github.com/repos/BurntSushi/ripgrep/releases/latest",
    defaultVersion: "14.1.1",
  },
  {
    id: "fd",
    name: "fd",
    description: "Fast and user-friendly alternative to find",
    category: "tool",
    repo: "sharkdp/fd",
    binaryName: "fd",
    tagPrefix: "v",
    installMethod: "github",
    getAssetName: (version, plat, _arch) => {
      if (plat === "darwin") {
        const a = arch === "arm64" ? "aarch64" : "x86_64";
        return `fd-v${version}-${a}-apple-darwin.tar.gz`;
      }
      if (plat === "linux") {
        const a = arch === "arm64" ? "aarch64" : "x86_64";
        return `fd-v${version}-${a}-unknown-linux-gnu.tar.gz`;
      }
      if (plat === "win32") {
        const a = arch === "arm64" ? "aarch64" : "x86_64";
        return `fd-v${version}-${a}-pc-windows-msvc.zip`;
      }
      return null;
    },
    latestVersionUrl: "https://api.github.com/repos/sharkdp/fd/releases/latest",
    defaultVersion: "10.2.0",
  },

  // LSP Servers
  {
    id: "clangd",
    name: "Clangd",
    description: "C/C++ language server based on clang",
    category: "lsp",
    repo: "llvm/llvm-project",
    binaryName: "clangd",
    tagPrefix: "llvmorg-",
    installMethod: "github",
    getAssetName: (version, plat, _arch) => {
      if (plat === "darwin") {
        return `clangd-mac-${version}.zip`;
      }
      if (plat === "linux") {
        return `clangd-linux-${version}.zip`;
      }
      if (plat === "win32") {
        return `clangd-win64-${version}.zip`;
      }
      return null;
    },
    latestVersionUrl: "https://api.github.com/repos/llvm/llvm-project/releases/latest",
    defaultVersion: "18.1.8",
  },
  {
    id: "gopls",
    name: "gopls",
    description: "Official Go language server",
    category: "lsp",
    binaryName: "gopls",
    tagPrefix: "v",
    installMethod: "go",
    latestVersionUrl: "https://api.github.com/repos/golang/tools/releases/latest",
    defaultVersion: "0.16.1",
  },
  {
    id: "pyright",
    name: "Pyright",
    description: "Static type checker for Python",
    category: "lsp",
    binaryName: "pyright",
    tagPrefix: "",
    installMethod: "npm",
    latestVersionUrl: "https://registry.npmjs.org/pyright/latest",
    defaultVersion: "1.1.370",
  },
  {
    id: "typescript-language-server",
    name: "TypeScript Language Server",
    description: "Language server for TypeScript and JavaScript",
    category: "lsp",
    binaryName: "typescript-language-server",
    tagPrefix: "",
    installMethod: "npm",
    latestVersionUrl: "https://registry.npmjs.org/typescript-language-server/latest",
    defaultVersion: "4.3.3",
  },
  {
    id: "zls",
    name: "ZLS",
    description: "Zig language server",
    category: "lsp",
    repo: "zigtools/zls",
    binaryName: "zls",
    tagPrefix: "",
    installMethod: "github",
    getAssetName: (version, plat, _arch) => {
      if (plat === "darwin") {
        return `zls-x86_64-macos.zip`;
      }
      if (plat === "linux") {
        const a = _arch === "arm64" ? "aarch64" : "x86_64";
        return `zls-${a}-linux.tar.gz`;
      }
      if (plat === "win32") {
        return `zls-x86_64-windows-msvc.zip`;
      }
      return null;
    },
    latestVersionUrl: "https://api.github.com/repos/zigtools/zls/releases/latest",
    defaultVersion: "0.13.0",
  },
  {
    id: "lua-language-server",
    name: "Lua Language Server",
    description: "Language server for Lua",
    category: "lsp",
    repo: "LuaLS/lua-language-server",
    binaryName: "lua-language-server",
    tagPrefix: "",
    installMethod: "github",
    getAssetName: (version, plat, _arch) => {
      if (plat === "darwin") {
        return `lua-language-server-${version}-darwin-${arch}.zip`;
      }
      if (plat === "linux") {
        return `lua-language-server-${version}-linux-${arch}.zip`;
      }
      if (plat === "win32") {
        return `lua-language-server-${version}-win32-${arch}.zip`;
      }
      return null;
    },
    latestVersionUrl: "https://api.github.com/repos/LuaLS/lua-language-server/releases/latest",
    defaultVersion: "3.13.1",
  },
  {
    id: "terraform-ls",
    name: "Terraform Language Server",
    description: "Language server for Terraform/HCL",
    category: "lsp",
    repo: "hashicorp/terraform-ls",
    binaryName: "terraform-ls",
    tagPrefix: "v",
    installMethod: "github",
    getAssetName: (version, plat, _arch) => {
      if (plat === "darwin") {
        return `terraform-ls_${version}_darwin_${arch}.zip`;
      }
      if (plat === "linux") {
        return `terraform-ls_${version}_linux_${arch}.zip`;
      }
      if (plat === "win32") {
        return `terraform-ls_${version}_windows_${arch}.zip`;
      }
      return null;
    },
    latestVersionUrl: "https://api.github.com/repos/hashicorp/terraform-ls/releases/latest",
    defaultVersion: "0.32.8",
  },
  {
    id: "yaml-language-server",
    name: "YAML Language Server",
    description: "Language server for YAML",
    category: "lsp",
    binaryName: "yaml-language-server",
    tagPrefix: "",
    installMethod: "npm",
    latestVersionUrl: "https://registry.npmjs.org/yaml-language-server/latest",
    defaultVersion: "1.15.0",
  },
  {
    id: "dockerfile-language-server",
    name: "Dockerfile Language Server",
    description: "Language server for Dockerfile",
    category: "lsp",
    binaryName: "dockerfile-language-server",
    tagPrefix: "",
    installMethod: "npm",
    latestVersionUrl: "https://registry.npmjs.org/dockerfile-language-server-nodejs/latest",
    defaultVersion: "0.14.0",
  },
  {
    id: "vue-language-server",
    name: "Vue Language Server",
    description: "Language server for Vue.js",
    category: "lsp",
    binaryName: "vue-language-server",
    tagPrefix: "",
    installMethod: "npm",
    latestVersionUrl: "https://registry.npmjs.org/vue-language-server/latest",
    defaultVersion: "2.0.28",
  },
  {
    id: "svelte-language-server",
    name: "Svelte Language Server",
    description: "Language server for Svelte",
    category: "lsp",
    binaryName: "svelte-language-server",
    tagPrefix: "",
    installMethod: "npm",
    latestVersionUrl: "https://registry.npmjs.org/svelte-language-server/latest",
    defaultVersion: "4.21.0",
  },
  {
    id: "biome",
    name: "Biome",
    description: "Fast formatter and linter for web",
    category: "lsp",
    binaryName: "biome",
    tagPrefix: "",
    installMethod: "github",
    repo: "biomejs/biome",
    getAssetName: (version, plat, _arch) => {
      if (plat === "darwin") {
        return `biome-${version}-x86_64-apple-darwin.zip`;
      }
      if (plat === "linux") {
        return `biome-${version}-x86_64-unknown-linux-musl.tar.gz`;
      }
      if (plat === "win32") {
        return `biome-${version}-x86_64-pc-windows-msvc.zip`;
      }
      return null;
    },
    latestVersionUrl: "https://api.github.com/repos/biomejs/biome/releases/latest",
    defaultVersion: "1.9.4",
  },
  {
    id: "vscode-eslint",
    name: "VSCode ESLint",
    description: "ESLint language server",
    category: "lsp",
    binaryName: "vscode-eslint",
    tagPrefix: "",
    installMethod: "npm",
    latestVersionUrl: "https://registry.npmjs.org/vscode-eslint/latest",
    defaultVersion: "3.2.2",
  },
  {
    id: "rubocop",
    name: "RuboCop",
    description: "Ruby linter and formatter",
    category: "lsp",
    binaryName: "rubocop",
    tagPrefix: "",
    installMethod: "gem",
    latestVersionUrl: "https://api.github.com/repos/rubocop/rubocop/releases/latest",
    defaultVersion: "1.66.1",
  },
  {
    id: "intelephense",
    name: "Intelephense",
    description: "PHP language server",
    category: "lsp",
    binaryName: "intelephense",
    tagPrefix: "",
    installMethod: "npm",
    latestVersionUrl: "https://registry.npmjs.org/intelephense/latest",
    defaultVersion: "1.12.3",
  },
  {
    id: "csharp-ls",
    name: "C# Language Server",
    description: "C# language server using Roslyn",
    category: "lsp",
    binaryName: "csharp-ls",
    tagPrefix: "",
    installMethod: "dotnet",
    latestVersionUrl:
      "https://api.github.com/repos/razzmatazz/csharp-language-server/releases/latest",
    defaultVersion: "0.14.2",
  },
  {
    id: "kotlin-language-server",
    name: "Kotlin Language Server",
    description: "Language server for Kotlin",
    category: "lsp",
    repo: "fwcd/kotlin-language-server",
    binaryName: "kotlin-language-server",
    tagPrefix: "",
    installMethod: "github",
    latestVersionUrl: "https://api.github.com/repos/fwcd/kotlin-language-server/releases/latest",
    defaultVersion: "1.3.61",
  },
  {
    id: "elixir-ls",
    name: "ElixirLS",
    description: "Elixir language server with debugger support",
    category: "lsp",
    repo: "elixir-lsp/elixir-ls",
    binaryName: "elixir-ls",
    tagPrefix: "v",
    installMethod: "github",
    latestVersionUrl: "https://api.github.com/repos/elixir-lsp/elixir-ls/releases/latest",
    defaultVersion: "0.20.0",
  },
  {
    id: "astro-language-server",
    name: "Astro Language Server",
    description: "Language server for Astro",
    category: "lsp",
    binaryName: "astro-language-server",
    tagPrefix: "",
    installMethod: "npm",
    latestVersionUrl: "https://registry.npmjs.org/@astrojs/language-server/latest",
    defaultVersion: "2.16.3",
  },
  {
    id: "rust-analyzer",
    name: "rust-analyzer",
    description: "Rust language server",
    category: "lsp",
    binaryName: "rust-analyzer",
    tagPrefix: "",
    installMethod: "path", // No auto-install, must be in PATH
    latestVersionUrl: "https://api.github.com/repos/rust-lang/rust-analyzer/releases/latest",
    defaultVersion: "2024-10-28",
  },
  {
    id: "deno",
    name: "Deno",
    description: "JavaScript/TypeScript runtime with language server",
    category: "runtime",
    binaryName: "deno",
    tagPrefix: "v",
    installMethod: "curl",
    latestVersionUrl: "https://api.github.com/repos/denoland/deno/releases/latest",
    defaultVersion: "2.0.5",
  },
  {
    id: "gh",
    name: "GitHub CLI",
    description: "GitHub command line tool",
    category: "cli",
    repo: "cli/cli",
    binaryName: "gh",
    tagPrefix: "v",
    installMethod: "github",
    getAssetName: (version, plat, _arch) => {
      if (plat === "darwin") {
        const a = arch === "arm64" ? "arm64" : "amd64";
        return `gh_${version}_macOS_${a}.zip`;
      }
      if (plat === "linux") {
        const a = arch === "arm64" ? "arm64" : "amd64";
        return `gh_${version}_linux_${a}.tar.gz`;
      }
      if (plat === "win32") {
        const a = arch === "arm64" ? "arm64" : "amd64";
        return `gh_${version}_windows_${a}.zip`;
      }
      return null;
    },
    latestVersionUrl: "https://api.github.com/repos/cli/cli/releases/latest",
    defaultVersion: "2.63.2",
  },
  // Runtimes
  {
    id: "node",
    name: "Node.js",
    description: "JavaScript runtime",
    category: "runtime",
    binaryName: "node",
    tagPrefix: "v",
    installMethod: "path", // Should be installed via system package manager
    latestVersionUrl: "https://nodejs.org/api/latest.json",
    defaultVersion: "22.13.1",
  },
  {
    id: "python",
    name: "Python",
    description: "Python programming language",
    category: "runtime",
    binaryName: "python",
    tagPrefix: "",
    installMethod: "path", // Should be installed via system package manager
    latestVersionUrl: "https://api.python.org/3/json",
    defaultVersion: "3.12.7",
  },
  {
    id: "go",
    name: "Go",
    description: "Go programming language",
    category: "runtime",
    binaryName: "go",
    tagPrefix: "go",
    installMethod: "path", // Should be installed via official installer
    latestVersionUrl: "https://go.dev/dl/?mode=json",
    defaultVersion: "1.23.4",
  },
  {
    id: "bun",
    name: "Bun",
    description: "JavaScript runtime, package manager, and bundler",
    category: "runtime",
    repo: "oven-sh/bun",
    binaryName: "bun",
    tagPrefix: "bun-v",
    installMethod: "curl",
    getAssetName: (version, plat, _arch) => {
      if (plat === "darwin") {
        const a = arch === "arm64" ? "aarch64" : "x86_64";
        return `bun-${a}-darwin.zip`;
      }
      if (plat === "linux") {
        const a = arch === "arm64" ? "aarch64" : "x86_64";
        return `bun-${a}-linux.zip`;
      }
      if (plat === "win32") {
        return `bun-windows-x64.zip`;
      }
      return null;
    },
    latestVersionUrl: "https://api.github.com/repos/oven-sh/bun/releases/latest",
    defaultVersion: "1.2.4",
  },
  {
    id: "ruby",
    name: "Ruby",
    description: "Ruby programming language",
    category: "runtime",
    binaryName: "ruby",
    tagPrefix: "",
    installMethod: "path",
    latestVersionUrl: "https://www.ruby-lang.org/en/downloads/",
    defaultVersion: "3.3.5",
  },
  {
    id: "java",
    name: "Java JDK",
    description: "Java Development Kit",
    category: "runtime",
    binaryName: "java",
    tagPrefix: "",
    installMethod: "path",
    latestVersionUrl: "https://api.adoptium.net/v3/info/available_releases",
    defaultVersion: "21.0.5",
  },
];

export interface SdkDetectionResult {
  sdk: SdkInfo;
  status: "installed" | "missing" | "path_only";
  installedPath: string | null;
  installedVersion: string | null;
  managedPath: string | null; // Path in our SDK bin directory
  isManaged: boolean; // True if installed via our SDK manager
}

export interface SdkInstallResult {
  sdk: SdkInfo;
  success: boolean;
  installedPath?: string;
  error?: string;
}

export interface SdkUninstallResult {
  sdk: SdkInfo;
  success: boolean;
  error?: string;
}
