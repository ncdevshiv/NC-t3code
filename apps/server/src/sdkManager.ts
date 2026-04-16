/**
 * SDK Manager - Server-side SDK detection and installation service.
 *
 * Provides RPC methods for detecting installed SDKs and managing
 * their installation/uninstallation.
 *
 * @module SdkManager
 */
import {
  type SdkDetectionResult,
  type SdkInstallResult,
  type SdkUninstallResult,
} from "@t3tools/contracts";
import { Effect, Layer, ServiceMap } from "effect";
import { execSync } from "child_process";
import { existsSync, mkdirSync, chmodSync, rmSync, renameSync, readdirSync } from "fs";
import { arch, platform } from "os";
import path from "path";
import whichPkg from "which";

const PLATFORM_MAP = {
  "arm64-darwin": { platform: "aarch64-apple-darwin", ext: "tar.gz" },
  "x64-darwin": { platform: "x86_64-apple-darwin", ext: "tar.gz" },
  "arm64-linux": { platform: "aarch64-unknown-linux-gnu", ext: "tar.gz" },
  "x64-linux": { platform: "x86_64-unknown-linux-musl", ext: "tar.gz" },
  "x64-win32": { platform: "x86_64-pc-windows-msvc", ext: "zip" },
} as const;

type PlatformKey = keyof typeof PLATFORM_MAP;

interface SdkInfo {
  id: string;
  name: string;
  description: string;
  category: "runtime" | "lsp" | "tool" | "cli";
  repo?: string;
  binaryName: string;
  tagPrefix: string;
  installMethod: "github" | "npm" | "gem" | "go" | "dotnet" | "curl" | "path";
  defaultVersion?: string;
}

const SDK_LIST: SdkInfo[] = [
  {
    id: "ripgrep",
    name: "Ripgrep",
    description: "Ultra-fast search tool, a replacement for grep",
    category: "tool",
    repo: "BurntSushi/ripgrep",
    binaryName: "rg",
    tagPrefix: "",
    installMethod: "github",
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
    defaultVersion: "10.2.0",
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
    defaultVersion: "2.63.2",
  },
  {
    id: "gopls",
    name: "gopls",
    description: "Official Go language server",
    category: "lsp",
    binaryName: "gopls",
    tagPrefix: "v",
    installMethod: "go",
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
    defaultVersion: "4.3.3",
  },
  {
    id: "clangd",
    name: "Clangd",
    description: "C/C++ language server based on clang",
    category: "lsp",
    repo: "llvm/llvm-project",
    binaryName: "clangd",
    tagPrefix: "llvmorg-",
    installMethod: "github",
    defaultVersion: "18.1.8",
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
    defaultVersion: "4.21.0",
  },
  {
    id: "biome",
    name: "Biome",
    description: "Fast formatter and linter for web",
    category: "lsp",
    repo: "biomejs/biome",
    binaryName: "biome",
    tagPrefix: "",
    installMethod: "github",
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
    defaultVersion: "0.14.2",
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
    defaultVersion: "1.2.4",
  },
  {
    id: "deno",
    name: "Deno",
    description: "JavaScript/TypeScript runtime with language server",
    category: "runtime",
    binaryName: "deno",
    tagPrefix: "v",
    installMethod: "curl",
    defaultVersion: "2.0.5",
  },
  {
    id: "rust-analyzer",
    name: "rust-analyzer",
    description: "Rust language server",
    category: "lsp",
    binaryName: "rust-analyzer",
    tagPrefix: "",
    installMethod: "path",
    defaultVersion: "2024-10-28",
  },
  {
    id: "node",
    name: "Node.js",
    description: "JavaScript runtime",
    category: "runtime",
    binaryName: "node",
    tagPrefix: "v",
    installMethod: "path",
    defaultVersion: "22.13.1",
  },
  {
    id: "python",
    name: "Python",
    description: "Python programming language",
    category: "runtime",
    binaryName: "python",
    tagPrefix: "",
    installMethod: "path",
    defaultVersion: "3.12.7",
  },
];

function _getPlatformKey(): PlatformKey {
  const p = platform();
  const a = arch();
  return `${a}-${p}` as PlatformKey;
}

function getSdkBinDir(): string {
  const home =
    process.env.T3CODE_HOME || path.join(process.env.HOME || "", ".local", "share", "t3code");
  return path.join(home, "bin", "sdk");
}

function getManagedSdkPath(sdk: SdkInfo): string {
  const binDir = getSdkBinDir();
  const ext = platform() === "win32" ? ".exe" : "";
  return path.join(binDir, sdk.binaryName + ext);
}

function which(cmd: string, extraPath?: string): string | null {
  const base = process.env.PATH || "";
  const searchPath = extraPath ? base + path.delimiter + extraPath : base;
  const result = whichPkg.sync(cmd, { nothrow: true, path: searchPath });
  return typeof result === "string" ? result : null;
}

async function getInstalledVersion(sdk: SdkInfo, sdkPath: string): Promise<string | null> {
  try {
    const output = execSync(`"${sdkPath}" --version`, {
      encoding: "utf-8",
      timeout: 5000,
      stdio: ["ignore", "pipe", "pipe"],
    }) as string;
    const firstLine = output.split("\n")[0] || "";
    const versionMatch = firstLine.match(/(?:v|version[:\s]*)((\d+\.)*\d+[\w.-]*)/i);
    return versionMatch && versionMatch[1] ? versionMatch[1] : firstLine.slice(0, 50).trim();
  } catch {
    return null;
  }
}

async function getLatestVersion(repo: string): Promise<string> {
  const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { "User-Agent": "t3code-sdk-manager" },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`GitHub API error: ${response.status}`);
  const data = (await response.json()) as { tag_name: string };
  return data.tag_name.replace(/^v/, "");
}

function findBinaryRecursively(rootDir: string, binaryFileName: string): string | null {
  const stack: string[] = [rootDir];
  while (stack.length > 0) {
    const currentDir = stack.pop();
    if (!currentDir) continue;
    try {
      const entries = readdirSync(currentDir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isFile() && entry.name === binaryFileName) return fullPath;
        if (entry.isDirectory()) stack.push(fullPath);
      }
    } catch {
      // Ignore permission errors
    }
  }
  return null;
}

async function detectSdk(sdk: SdkInfo): Promise<SdkDetectionResult> {
  const managedPath = getManagedSdkPath(sdk);
  const managedExists = existsSync(managedPath);

  if (managedExists) {
    const version = await getInstalledVersion(sdk, managedPath);
    return {
      sdk: {
        id: sdk.id,
        name: sdk.name,
        description: sdk.description,
        category: sdk.category,
        installMethod: sdk.installMethod,
        binaryName: sdk.binaryName,
      },
      status: "installed",
      installedPath: managedPath,
      installedVersion: version,
      managedPath,
      isManaged: true,
    };
  }

  const systemPath = which(sdk.binaryName);
  if (systemPath) {
    const version = await getInstalledVersion(sdk, systemPath);
    return {
      sdk: {
        id: sdk.id,
        name: sdk.name,
        description: sdk.description,
        category: sdk.category,
        installMethod: sdk.installMethod,
        binaryName: sdk.binaryName,
      },
      status: systemPath.includes("t3code") ? "installed" : "path_only",
      installedPath: systemPath,
      installedVersion: version,
      managedPath: null,
      isManaged: false,
    };
  }

  return {
    sdk: {
      id: sdk.id,
      name: sdk.name,
      description: sdk.description,
      category: sdk.category,
      installMethod: sdk.installMethod,
      binaryName: sdk.binaryName,
    },
    status: "missing",
    installedPath: null,
    installedVersion: null,
    managedPath: null,
    isManaged: false,
  };
}

async function installViaGithub(sdk: SdkInfo, version?: string): Promise<string> {
  const plat = platform();
  const architecture = arch();
  const resolvedVersion = version || sdk.defaultVersion || (await getLatestVersion(sdk.repo!));

  const platformKey = `${architecture}-${plat}` as PlatformKey;
  const _platformConfig = PLATFORM_MAP[platformKey];

  const assetExtensions: Record<string, (v: string, p: string, a: string) => string | null> = {
    ripgrep: (v, p, a) => {
      if (p === "darwin")
        return `ripgrep-${v}-${a === "arm64" ? "aarch64" : "x86_64"}-apple-darwin.tar.gz`;
      if (p === "linux")
        return `ripgrep-${v}-${a === "arm64" ? "aarch64" : "x86_64"}-${a === "arm64" ? "unknown-linux-gnu" : "x86_64-unknown-linux-musl"}.tar.gz`;
      if (p === "win32")
        return `ripgrep-${v}-${a === "arm64" ? "aarch64" : "x86_64"}-pc-windows-msvc.zip`;
      return null;
    },
    fd: (v, p, a) => {
      if (p === "darwin")
        return `fd-v${v}-${a === "arm64" ? "aarch64" : "x86_64"}-apple-darwin.tar.gz`;
      if (p === "linux")
        return `fd-v${v}-${a === "arm64" ? "aarch64" : "x86_64"}-unknown-linux-gnu.tar.gz`;
      if (p === "win32")
        return `fd-v${v}-${a === "arm64" ? "aarch64" : "x86_64"}-pc-windows-msvc.zip`;
      return null;
    },
    gh: (v, p, a) => {
      if (p === "darwin") return `gh_${v}_macOS_${a === "arm64" ? "arm64" : "amd64"}.zip`;
      if (p === "linux") return `gh_${v}_linux_${a === "arm64" ? "arm64" : "amd64"}.tar.gz`;
      if (p === "win32") return `gh_${v}_windows_${a === "arm64" ? "arm64" : "amd64"}.zip`;
      return null;
    },
    clangd: () => null,
    zls: (v, p, a) => {
      if (p === "darwin") return `zls-x86_64-macos.zip`;
      if (p === "linux") return `zls-${a === "arm64" ? "aarch64" : "x86_64"}-linux.tar.gz`;
      if (p === "win32") return `zls-x86_64-windows-msvc.zip`;
      return null;
    },
    "lua-language-server": (v, p, a) => {
      return `lua-language-server-${v}-${p === "darwin" ? "darwin" : p === "linux" ? "linux" : "win32"}-${a}.zip`;
    },
    "terraform-ls": (v, p, a) => {
      return `terraform-ls_${v}_${p === "darwin" ? "darwin" : p === "linux" ? "linux" : "windows"}_${a}.zip`;
    },
    biome: (v, p) => {
      if (p === "darwin") return `biome-${v}-x86_64-apple-darwin.zip`;
      if (p === "linux") return `biome-${v}-x86_64-unknown-linux-musl.tar.gz`;
      if (p === "win32") return `biome-${v}-x86_64-pc-windows-msvc.zip`;
      return null;
    },
  };

  const assetNameGenerator = assetExtensions[sdk.id];
  const assetName = assetNameGenerator
    ? assetNameGenerator(resolvedVersion, plat, architecture)
    : null;

  if (!assetName) throw new Error(`Unsupported platform: ${plat}/${architecture}`);

  const sdkBinDir = getSdkBinDir();
  mkdirSync(sdkBinDir, { recursive: true });

  const downloadUrl = `https://github.com/${sdk.repo}/releases/download/${sdk.tagPrefix}${resolvedVersion}/${assetName}`;
  const archivePath = path.join(sdkBinDir, assetName);

  const response = await fetch(downloadUrl, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`Failed to download: ${response.status}`);
  if (!response.body) throw new Error("No response body");

  const { pipeline } = await import("stream/promises");
  const { createWriteStream } = await import("fs");
  const { Readable } = await import("stream");
  const fileStream = createWriteStream(archivePath);
  await pipeline(Readable.fromWeb(response.body as any), fileStream);

  const extractDir = path.join(
    sdkBinDir,
    `extract_tmp_${sdk.id}_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  );
  mkdirSync(extractDir, { recursive: true });

  try {
    if (assetName.endsWith(".tar.gz")) {
      execSync(`tar -xzf "${archivePath}" -C "${extractDir}"`, { stdio: "pipe" });
    } else if (assetName.endsWith(".zip")) {
      execSync(`unzip -o "${archivePath}" -d "${extractDir}"`, { stdio: "pipe" });
    }

    const binaryExt = plat === "win32" ? ".exe" : "";
    const binaryFileName = sdk.binaryName + binaryExt;
    const extractedBinary = findBinaryRecursively(extractDir, binaryFileName);

    if (!extractedBinary)
      throw new Error(`Binary not found in archive: expected ${binaryFileName}`);

    const binaryPath = path.join(sdkBinDir, binaryFileName);
    renameSync(extractedBinary, binaryPath);

    if (plat !== "win32") chmodSync(binaryPath, 0o755);
    return binaryPath;
  } finally {
    rmSync(archivePath, { force: true });
    rmSync(extractDir, { recursive: true, force: true });
  }
}

async function installViaNpm(sdk: SdkInfo): Promise<string> {
  const sdkBinDir = getSdkBinDir();
  mkdirSync(sdkBinDir, { recursive: true });
  const npmGlobalDir = path.join(sdkBinDir, "npm_global");
  mkdirSync(npmGlobalDir, { recursive: true });
  execSync(`npm install -g ${sdk.id}`, {
    env: { ...process.env, npm_config_prefix: npmGlobalDir },
    stdio: "inherit",
  });
  const binaryPath = path.join(npmGlobalDir, "bin", sdk.binaryName);
  if (!existsSync(binaryPath)) throw new Error(`npm install succeeded but binary not found`);
  return binaryPath;
}

async function installViaGo(sdk: SdkInfo): Promise<string> {
  const sdkBinDir = getSdkBinDir();
  mkdirSync(sdkBinDir, { recursive: true });
  execSync(`go install ${sdk.id}@latest`, {
    env: { ...process.env, GOBIN: sdkBinDir },
    stdio: "inherit",
  });
  const binaryPath = path.join(sdkBinDir, sdk.binaryName);
  if (!existsSync(binaryPath)) throw new Error(`go install succeeded but binary not found`);
  return binaryPath;
}

async function installViaGem(sdk: SdkInfo): Promise<string> {
  const sdkBinDir = getSdkBinDir();
  mkdirSync(sdkBinDir, { recursive: true });
  execSync(`gem install ${sdk.id}`, {
    env: {
      ...process.env,
      GEM_HOME: path.join(sdkBinDir, "gem"),
      PATH: sdkBinDir + path.delimiter + process.env.PATH,
    },
    stdio: "inherit",
  });
  const binaryPath = path.join(sdkBinDir, "gem", "bin", sdk.binaryName);
  if (!existsSync(binaryPath)) throw new Error(`gem install succeeded but binary not found`);
  return binaryPath;
}

async function installViaDotnet(sdk: SdkInfo): Promise<string> {
  const sdkBinDir = getSdkBinDir();
  mkdirSync(sdkBinDir, { recursive: true });
  execSync(`dotnet tool install -g ${sdk.id} --tool-path "${sdkBinDir}"`, { stdio: "inherit" });
  const binaryPath = path.join(sdkBinDir, sdk.binaryName);
  if (!existsSync(binaryPath))
    throw new Error(`dotnet tool install succeeded but binary not found`);
  return binaryPath;
}

async function installViaCurl(sdk: SdkInfo): Promise<string> {
  const sdkBinDir = getSdkBinDir();
  mkdirSync(sdkBinDir, { recursive: true });
  const isWin = platform() === "win32";
  const shellCmd = isWin ? "cmd" : "sh";

  if (sdk.id === "deno") {
    execSync(`curl -fsSL https://deno.land/install.sh | ${shellCmd}`, { stdio: "inherit" });
    const denoBin = path.join(process.env.HOME || "", ".deno", "bin", "deno");
    const binaryPath = getManagedSdkPath(sdk);
    if (existsSync(denoBin)) {
      renameSync(denoBin, binaryPath);
      if (!isWin) chmodSync(binaryPath, 0o755);
      return binaryPath;
    }
  } else if (sdk.id === "bun") {
    const installCmd = isWin
      ? `curl -fsSL https://bun.sh/install | cmd`
      : `curl -fsSL https://bun.sh/install | bash`;
    execSync(installCmd, { stdio: "inherit" });
    const bunBin = path.join(process.env.HOME || "", ".bun", "bin", "bun");
    const binaryPath = getManagedSdkPath(sdk);
    if (existsSync(bunBin)) {
      renameSync(bunBin, binaryPath);
      if (!isWin) chmodSync(binaryPath, 0o755);
      return binaryPath;
    }
  }

  throw new Error(`curl install not supported for ${sdk.id}`);
}

export interface SdkManagerShape {
  readonly detectAll: Effect.Effect<SdkDetectionResult[], never>;
  readonly install: (sdkId: string, version?: string) => Effect.Effect<SdkInstallResult>;
  readonly uninstall: (sdkId: string) => Effect.Effect<SdkUninstallResult>;
}

export class SdkManagerService extends ServiceMap.Service<SdkManagerService, SdkManagerShape>()(
  "t3/sdk/SdkManagerService",
) {}

const makeSdkManager = Effect.gen(function* () {
  return {
    detectAll: Effect.promise(() => Promise.all(SDK_LIST.map(detectSdk))),
    install: (sdkId, version) =>
      Effect.promise(async (): Promise<SdkInstallResult> => {
        const sdk = SDK_LIST.find((s) => s.id === sdkId);
        if (!sdk) {
          return {
            sdk: {
              id: sdkId,
              name: "",
              description: "",
              category: "tool" as const,
              installMethod: "path" as const,
              binaryName: "",
            },
            success: false,
            installedPath: null,
            error: "SDK not found",
          };
        }

        const managedPath = getManagedSdkPath(sdk);
        if (existsSync(managedPath)) {
          return { sdk: { ...sdk }, success: true, installedPath: managedPath, error: null };
        }

        try {
          let installedPath: string;
          switch (sdk.installMethod) {
            case "github":
              installedPath = await installViaGithub(sdk, version);
              break;
            case "npm":
              installedPath = await installViaNpm(sdk);
              break;
            case "go":
              installedPath = await installViaGo(sdk);
              break;
            case "gem":
              installedPath = await installViaGem(sdk);
              break;
            case "dotnet":
              installedPath = await installViaDotnet(sdk);
              break;
            case "curl":
              installedPath = await installViaCurl(sdk);
              break;
            case "path":
              return {
                sdk: { ...sdk },
                success: false,
                installedPath: null,
                error: "Must be installed via system package manager",
              };
            default:
              return {
                sdk: { ...sdk },
                success: false,
                installedPath: null,
                error: `Unknown install method`,
              };
          }
          return { sdk: { ...sdk }, success: true, installedPath, error: null };
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : String(error);
          return { sdk: { ...sdk }, success: false, installedPath: null, error: errorMessage };
        }
      }),
    uninstall: (sdkId) =>
      Effect.promise(async (): Promise<SdkUninstallResult> => {
        const sdk = SDK_LIST.find((s) => s.id === sdkId);
        if (!sdk) {
          return {
            sdk: {
              id: sdkId,
              name: "",
              description: "",
              category: "tool" as const,
              installMethod: "path" as const,
              binaryName: "",
            },
            success: false,
            error: "SDK not found",
          };
        }

        const managedPath = getManagedSdkPath(sdk);
        if (!existsSync(managedPath)) {
          return { sdk: { ...sdk }, success: false, error: "Not installed in managed path" };
        }

        try {
          rmSync(managedPath, { force: true });
          return { sdk: { ...sdk }, success: true, error: null };
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : String(error);
          return { sdk: { ...sdk }, success: false, error: errorMessage };
        }
      }),
  } satisfies SdkManagerShape;
});

export const SdkManagerLive = Layer.effect(SdkManagerService, makeSdkManager);
