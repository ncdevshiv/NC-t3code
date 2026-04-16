/**
 * SDK Installation Utilities
 *
 * Download and install SDKs from various sources:
 * - GitHub releases (ripgrep, fd, clangd, etc.)
 * - npm (pyright, typescript-language-server, etc.)
 * - go install (gopls)
 * - gem install (rubocop)
 * - dotnet tool install (csharp-ls)
 * - curl (deno, bun)
 */

import { execSync } from "child_process";
import { createWriteStream, existsSync, mkdirSync, chmodSync, rmSync, renameSync } from "fs";
import { arch, platform } from "os";
import path from "path";
import { pipeline } from "stream/promises";
import { Readable } from "stream";
import extractZip from "extract-zip";
import type { SdkInfo, SdkInstallResult, SdkUninstallResult } from "./sdkMetadata";
import { SDK_LIST } from "./sdkMetadata";
import { getSdkBinDir, getManagedSdkPath } from "./sdkDetection";

const NETWORK_TIMEOUT_MS = 10_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;

interface ToolConfig {
  name: string;
  repo: string;
  binaryName: string;
  tagPrefix: string;
  getAssetName: (version: string, plat: string, architecture: string) => string | null;
}

const TOOL_CONFIGS: Record<string, ToolConfig> = {
  ripgrep: {
    name: "ripgrep",
    repo: "BurntSushi/ripgrep",
    binaryName: "rg",
    tagPrefix: "",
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
  },
  fd: {
    name: "fd",
    repo: "sharkdp/fd",
    binaryName: "fd",
    tagPrefix: "v",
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
  },
  gh: {
    name: "gh",
    repo: "cli/cli",
    binaryName: "gh",
    tagPrefix: "v",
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
  },
  clangd: {
    name: "clangd",
    repo: "llvm/llvm-project",
    binaryName: "clangd",
    tagPrefix: "llvmorg-",
    getAssetName: (version, plat, _arch) => {
      // LLVM releases have complex naming
      if (plat === "darwin") return null;
      if (plat === "linux") return `clangd-${version}.zip`;
      if (plat === "win32") return `clangd-win64-${version}.zip`;
      return null;
    },
  },
  bun: {
    name: "bun",
    repo: "oven-sh/bun",
    binaryName: "bun",
    tagPrefix: "bun-v",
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
  },
};

// Fetch latest version from GitHub
async function getLatestVersion(repo: string): Promise<string> {
  const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { "User-Agent": "t3code-sdk-manager" },
    signal: AbortSignal.timeout(NETWORK_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`GitHub API error: ${response.status}`);
  }

  const data = (await response.json()) as { tag_name: string };
  return data.tag_name.replace(/^v/, "");
}

// Download a file
async function downloadFile(url: string, dest: string): Promise<void> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Failed to download: ${response.status}`);
  }

  if (!response.body) {
    throw new Error("No response body");
  }

  const fileStream = createWriteStream(dest);
  await pipeline(Readable.fromWeb(response.body as any), fileStream);
}

// Extract tar.gz archive
function extractTarGz(archivePath: string, destDir: string): void {
  const result = execSync(`tar -xzf "${archivePath}" -C "${destDir}"`, {
    stdio: "pipe",
  });
  if (result.status !== 0) {
    throw new Error(`Failed to extract: ${result.stderr?.toString()}`);
  }
}

// Find binary in extracted directory
function findBinaryRecursively(rootDir: string, binaryFileName: string): string | null {
  const { readdirSync } = require("fs");
  const stack: string[] = [rootDir];

  while (stack.length > 0) {
    const currentDir = stack.pop();
    if (!currentDir) continue;

    try {
      const entries = readdirSync(currentDir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isFile() && entry.name === binaryFileName) {
          return fullPath;
        }
        if (entry.isDirectory()) {
          stack.push(fullPath);
        }
      }
    } catch {
      // Ignore permission errors
    }
  }
  return null;
}

// Install via GitHub releases
async function installViaGithub(sdk: SdkInfo, version?: string): Promise<string> {
  const config = TOOL_CONFIGS[sdk.id];
  if (!config) {
    throw new Error(`No tool config for ${sdk.id}`);
  }

  const plat = platform();
  const architecture = arch();
  const resolvedVersion = version || (await getLatestVersion(config.repo));
  const assetName = config.getAssetName(resolvedVersion, plat, architecture);

  if (!assetName) {
    throw new Error(`Unsupported platform: ${plat}/${architecture}`);
  }

  // Create SDK bin directory
  const sdkBinDir = getSdkBinDir();
  mkdirSync(sdkBinDir, { recursive: true });

  const downloadUrl = `https://github.com/${config.repo}/releases/download/${config.tagPrefix}${resolvedVersion}/${assetName}`;
  const archivePath = path.join(sdkBinDir, assetName);
  const binaryExt = plat === "win32" ? ".exe" : "";
  const binaryPath = path.join(sdkBinDir, config.binaryName + binaryExt);

  // Download
  console.log(`Downloading ${sdk.name} ${resolvedVersion} from ${downloadUrl}...`);
  await downloadFile(downloadUrl, archivePath);

  // Extract
  const extractDir = path.join(
    sdkBinDir,
    `extract_tmp_${sdk.id}_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  );
  mkdirSync(extractDir, { recursive: true });

  try {
    if (assetName.endsWith(".tar.gz")) {
      extractTarGz(archivePath, extractDir);
    } else if (assetName.endsWith(".zip")) {
      await extractZip(archivePath, { dir: extractDir });
    } else {
      throw new Error(`Unsupported archive format: ${assetName}`);
    }

    // Find the binary
    const binaryFileName = config.binaryName + binaryExt;
    const extractedBinary = findBinaryRecursively(extractDir, binaryFileName);

    if (!extractedBinary) {
      throw new Error(`Binary not found in archive: expected ${binaryFileName}`);
    }

    // Move binary to final location
    renameSync(extractedBinary, binaryPath);

    // Make executable (Unix only)
    if (plat !== "win32") {
      chmodSync(binaryPath, 0o755);
    }
  } finally {
    // Cleanup
    rmSync(archivePath, { force: true });
    rmSync(extractDir, { recursive: true, force: true });
  }

  return binaryPath;
}

// Install via npm
async function installViaNpm(sdk: SdkInfo): Promise<string> {
  const sdkBinDir = getSdkBinDir();
  mkdirSync(sdkBinDir, { recursive: true });

  const npmGlobalDir = path.join(sdkBinDir, "npm_global");
  mkdirSync(npmGlobalDir, { recursive: true });

  // Install globally to our SDK directory
  console.log(`Installing ${sdk.name} via npm...`);
  execSync(`npm install -g ${sdk.id}`, {
    env: {
      ...process.env,
      npm_config_prefix: npmGlobalDir,
    },
    stdio: "inherit",
  });

  // Find the installed binary
  const binaryPath = path.join(npmGlobalDir, "bin", sdk.binaryName);
  if (!existsSync(binaryPath)) {
    throw new Error(`npm install succeeded but binary not found at ${binaryPath}`);
  }

  return binaryPath;
}

// Install via go
async function installViaGo(sdk: SdkInfo): Promise<string> {
  const sdkBinDir = getSdkBinDir();
  mkdirSync(sdkBinDir, { recursive: true });

  console.log(`Installing ${sdk.name} via go install...`);
  execSync(`go install ${sdk.id}@latest`, {
    env: {
      ...process.env,
      GOBIN: sdkBinDir,
    },
    stdio: "inherit",
  });

  const binaryPath = path.join(sdkBinDir, sdk.binaryName);
  if (!existsSync(binaryPath)) {
    throw new Error(`go install succeeded but binary not found at ${binaryPath}`);
  }

  return binaryPath;
}

// Install via gem
async function installViaGem(sdk: SdkInfo): Promise<string> {
  const sdkBinDir = getSdkBinDir();
  mkdirSync(sdkBinDir, { recursive: true });

  console.log(`Installing ${sdk.name} via gem...`);
  execSync(`gem install ${sdk.id}`, {
    env: {
      ...process.env,
      GEM_HOME: path.join(sdkBinDir, "gem"),
      PATH: sdkBinDir + path.delimiter + process.env.PATH,
    },
    stdio: "inherit",
  });

  const binaryPath = path.join(sdkBinDir, "gem", "bin", sdk.binaryName);
  if (!existsSync(binaryPath)) {
    throw new Error(`gem install succeeded but binary not found at ${binaryPath}`);
  }

  return binaryPath;
}

// Install via dotnet tool
async function installViaDotnet(sdk: SdkInfo): Promise<string> {
  const sdkBinDir = getSdkBinDir();
  mkdirSync(sdkBinDir, { recursive: true });

  console.log(`Installing ${sdk.name} via dotnet tool...`);
  execSync(`dotnet tool install -g ${sdk.id} --tool-path "${sdkBinDir}"`, {
    stdio: "inherit",
  });

  const binaryPath = path.join(sdkBinDir, sdk.binaryName);
  if (!existsSync(binaryPath)) {
    throw new Error(`dotnet tool install succeeded but binary not found at ${binaryPath}`);
  }

  return binaryPath;
}

// Install via curl (for deno, etc.)
async function installViaCurl(sdk: SdkInfo): Promise<string> {
  const sdkBinDir = getSdkBinDir();
  mkdirSync(sdkBinDir, { recursive: true });

  const binaryPath = getManagedSdkPath(sdk);
  const installScript =
    sdk.id === "deno"
      ? `curl -fsSL https://deno.land/install.sh | sh`
      : `curl -fsSL https://bun.sh/install | bash`;

  console.log(`Installing ${sdk.name} via curl...`);
  execSync(installScript, {
    stdio: "inherit",
    shell: true,
  });

  // deno installs to ~/.deno/bin, bun to ~/bun
  const denoBin = path.join(process.env.HOME || "", ".deno", "bin", "deno");
  const bunBin = path.join(process.env.HOME || "", ".bun", "bin", "bun");
  const sourcePath = sdk.id === "deno" ? denoBin : bunBin;

  if (existsSync(sourcePath)) {
    renameSync(sourcePath, binaryPath);
    if (process.platform !== "win32") {
      chmodSync(binaryPath, 0o755);
    }
    return binaryPath;
  }

  throw new Error(`curl install succeeded but binary not found`);
}

// Install an SDK
export async function installSdk(sdkId: string, version?: string): Promise<SdkInstallResult> {
  const sdk = SDK_LIST.find((s) => s.id === sdkId);
  if (!sdk) {
    return { sdk: { id: sdkId } as SdkInfo, success: false, error: "SDK not found" };
  }

  // Check if already installed in managed path
  const managedPath = getManagedSdkPath(sdk);
  if (existsSync(managedPath)) {
    return { sdk, success: true, installedPath: managedPath };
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
          sdk,
          success: false,
          error: "This SDK must be installed via system package manager",
        };
      default:
        return { sdk, success: false, error: `Unknown install method: ${sdk.installMethod}` };
    }

    return { sdk, success: true, installedPath };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return { sdk, success: false, error: errorMessage };
  }
}

// Uninstall an SDK
export async function uninstallSdk(sdkId: string): Promise<SdkUninstallResult> {
  const sdk = SDK_LIST.find((s) => s.id === sdkId);
  if (!sdk) {
    return { sdk: { id: sdkId } as SdkInfo, success: false, error: "SDK not found" };
  }

  const managedPath = getManagedSdkPath(sdk);

  if (!existsSync(managedPath)) {
    return { sdk, success: false, error: "SDK is not installed in managed path" };
  }

  try {
    rmSync(managedPath, { force: true });
    return { sdk, success: true };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return { sdk, success: false, error: errorMessage };
  }
}

// Get installation progress
export function getInstallProgress(_sdkId: string): { downloading: boolean; progress: number } {
  // Placeholder - would need to implement progress tracking
  return { downloading: false, progress: 0 };
}
