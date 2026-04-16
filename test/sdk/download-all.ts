/**
 * SDK Download Test Script
 * Tests downloading ALL SDK binaries using Node.js built-ins
 */

import {
  createWriteStream,
  existsSync,
  mkdirSync,
  chmodSync,
  rmSync,
  readdirSync,
  renameSync,
} from "fs";
import { pipeline } from "stream/promises";
import { Readable } from "stream";
import path from "path";
import { platform, arch } from "os";

const SDK_BIN_DIR = path.join(__dirname, "bin");
mkdirSync(SDK_BIN_DIR, { recursive: true });

const isWin = platform() === "win32";
const currentArch = arch() === "x64" ? "x86_64" : arch();
const currentPlat = platform() === "win32" ? "win32" : platform() === "darwin" ? "darwin" : "linux";

interface SdkInfo {
  id: string;
  name: string;
  repo: string;
  binaryName: string;
  tagPrefix: string;
  defaultVersion: string;
  getAssetName: (version: string, plat: string, arch: string) => string | null;
  isStandaloneExe?: boolean;
}

const SDKS: SdkInfo[] = [
  {
    id: "ripgrep",
    name: "Ripgrep",
    repo: "BurntSushi/ripgrep",
    binaryName: "rg",
    tagPrefix: "",
    defaultVersion: "14.1.1",
    getAssetName: (version, plat, arch) => {
      const a = arch === "arm64" ? "aarch64" : "x86_64";
      if (plat === "darwin") return `ripgrep-${version}-${a}-apple-darwin.tar.gz`;
      if (plat === "linux") return `ripgrep-${version}-${a}-unknown-linux-musl.tar.gz`;
      if (plat === "win32") return `ripgrep-${version}-${a}-pc-windows-msvc.zip`;
      return null;
    },
  },
  {
    id: "fd",
    name: "fd",
    repo: "sharkdp/fd",
    binaryName: "fd",
    tagPrefix: "v",
    defaultVersion: "10.2.0",
    getAssetName: (version, plat, arch) => {
      const a = arch === "arm64" ? "aarch64" : "x86_64";
      if (plat === "darwin") return `fd-v${version}-${a}-apple-darwin.tar.gz`;
      if (plat === "linux") return `fd-v${version}-${a}-unknown-linux-gnu.tar.gz`;
      if (plat === "win32") return `fd-v${version}-${a}-pc-windows-msvc.zip`;
      return null;
    },
  },
  {
    id: "gh",
    name: "GitHub CLI",
    repo: "cli/cli",
    binaryName: "gh",
    tagPrefix: "v",
    defaultVersion: "2.63.2",
    getAssetName: (version, plat, arch) => {
      const a = arch === "arm64" ? "arm64" : "amd64";
      if (plat === "darwin") return `gh_${version}_macOS_${a}.zip`;
      if (plat === "linux") return `gh_${version}_linux_${a}.tar.gz`;
      if (plat === "win32") return `gh_${version}_windows_${a}.zip`;
      return null;
    },
  },
  {
    id: "zls",
    name: "ZLS",
    repo: "zigtools/zls",
    binaryName: "zls",
    tagPrefix: "",
    defaultVersion: "0.13.0",
    getAssetName: (version, plat, arch) => {
      if (plat === "darwin") {
        return arch === "arm64" ? `zls-aarch64-macos.tar.xz` : `zls-x86_64-macos.tar.xz`;
      }
      if (plat === "linux") {
        return arch === "arm64" ? `zls-aarch64-linux.tar.xz` : `zls-x86_64-linux.tar.xz`;
      }
      if (plat === "win32") return `zls-x86_64-windows.zip`;
      return null;
    },
  },
  {
    id: "lua-language-server",
    name: "Lua Language Server",
    repo: "LuaLS/lua-language-server",
    binaryName: "lua-language-server",
    tagPrefix: "",
    defaultVersion: "3.18.2",
    getAssetName: (version, plat, arch) => {
      const a = arch === "arm64" ? "arm64" : "x64";
      if (plat === "darwin") return `lua-language-server-${version}-darwin-${a}.tar.gz`;
      if (plat === "linux") return `lua-language-server-${version}-linux-${a}.tar.gz`;
      if (plat === "win32") return `lua-language-server-${version}-win32-${a}.zip`;
      return null;
    },
  },
  {
    id: "terraform-ls",
    name: "Terraform LS",
    repo: "hashicorp/terraform-ls",
    binaryName: "terraform-ls",
    tagPrefix: "v",
    defaultVersion: "0.38.6",
    getAssetName: (version, plat, arch) => {
      const a = arch === "arm64" ? "arm64" : "amd64";
      if (plat === "darwin") return `terraform-ls_${version}_darwin_${a}.zip`;
      if (plat === "linux") return `terraform-ls_${version}_linux_${a}.zip`;
      if (plat === "win32") return `terraform-ls_${version}_windows_${a}.zip`;
      return null;
    },
  },
  {
    id: "biome",
    name: "Biome",
    repo: "biomejs/biome",
    binaryName: "biome",
    tagPrefix: "@biomejs/biome@",
    defaultVersion: "2.4.12",
    getAssetName: (_version, plat, _arch) => {
      if (plat === "darwin") return `biome-darwin-x64`;
      if (plat === "linux") return `biome-linux-x64`;
      if (plat === "win32") return `biome-win32-x64.exe`; // Standalone exe, not zip
      return null;
    },
    isStandaloneExe: true, // Flag to indicate this is a direct exe download
  },
  {
    id: "deno",
    name: "Deno",
    repo: "denoland/deno",
    binaryName: "deno",
    tagPrefix: "v",
    defaultVersion: "2.2.10",
    getAssetName: (_version, plat, _arch) => {
      if (plat === "darwin") return `deno-aarch64-apple-darwin.zip`;
      if (plat === "linux") return `deno-aarch64-unknown-linux-gnu.zip`;
      if (plat === "win32") return `deno-x86_64-pc-windows-msvc.zip`;
      return null;
    },
  },
  {
    id: "bun",
    name: "Bun",
    repo: "oven-sh/bun",
    binaryName: "bun",
    tagPrefix: "bun-v",
    defaultVersion: "1.2.4",
    getAssetName: (_version, plat, arch) => {
      if (plat === "darwin") {
        return arch === "arm64" ? `bun-aarch64-darwin.zip` : `bun-x86_64-darwin.zip`;
      }
      if (plat === "linux") {
        return arch === "arm64" ? `bun-aarch64-linux.zip` : `bun-x86_64-linux.zip`;
      }
      if (plat === "win32") return `bun-windows-x64.zip`;
      return null;
    },
  },
  {
    id: "kotlin-language-server",
    name: "Kotlin Language Server",
    repo: "fwcd/kotlin-language-server",
    binaryName: "kotlin-language-server",
    tagPrefix: "",
    defaultVersion: "1.3.13",
    getAssetName: (_version, _plat, _arch) => {
      return `server.zip`;
    },
  },
  {
    id: "elixir-ls",
    name: "ElixirLS",
    repo: "elixir-lsp/elixir-ls",
    binaryName: "elixir-ls",
    tagPrefix: "v",
    defaultVersion: "0.30.0",
    getAssetName: (version, _plat, _arch) => {
      return `elixir-ls-v${version}.zip`;
    },
  },
];

async function downloadFile(url: string, destPath: string): Promise<void> {
  console.log(`  Downloading ${url}...`);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }
  const fileStream = createWriteStream(destPath);
  await pipeline(Readable.fromWeb(response.body as any), fileStream);
}

function findBinary(dir: string, name: string): string | null {
  try {
    const entries = readdirSync(dir, { recursive: true });
    for (const entry of entries) {
      const entryName = typeof entry === "string" ? entry : entry.toString();
      if (
        entryName.includes(name) &&
        !entryName.endsWith(".zip") &&
        !entryName.endsWith(".tar.gz") &&
        !entryName.endsWith(".xz")
      ) {
        const fullPath = path.join(dir, entryName);
        if (existsSync(fullPath)) {
          return fullPath;
        }
      }
    }
  } catch {
    // ignore
  }
  return null;
}

async function unzipWithPowerShell(zipPath: string, extractDir: string): Promise<void> {
  const { execSync } = await import("child_process");
  execSync(
    `powershell -NoProfile -Command "Expand-Archive -Path '${zipPath}' -DestinationPath '${extractDir}' -Force"`,
    {
      stdio: "pipe",
      env: process.env as NodeJS.ProcessEnv,
    },
  );
}

async function extractTarGz(tarPath: string, extractDir: string): Promise<void> {
  const { execSync } = await import("child_process");
  try {
    execSync(`tar -xzf "${tarPath}" -C "${extractDir}"`, { stdio: "pipe" });
  } catch {
    throw new Error("tar extraction failed");
  }
}

async function extractTarXz(tarPath: string, extractDir: string): Promise<void> {
  const { execSync } = await import("child_process");
  try {
    execSync(`tar -xf "${tarPath}" -C "${extractDir}"`, { stdio: "pipe" });
  } catch {
    throw new Error("tar.xz extraction failed");
  }
}

async function testSdkDownload(sdk: SdkInfo): Promise<boolean> {
  const version = sdk.defaultVersion;
  const extractDir = path.join(SDK_BIN_DIR, `extract_${sdk.id}`);

  try {
    mkdirSync(extractDir, { recursive: true });

    const assetName = sdk.getAssetName(version, currentPlat, currentArch);
    if (!assetName) {
      console.log(`  SKIP: No asset name for ${currentPlat}/${currentArch}`);
      return false;
    }

    const downloadUrl = `https://github.com/${sdk.repo}/releases/download/${encodeURIComponent(sdk.tagPrefix)}${encodeURIComponent(version)}/${assetName}`;
    const ext = assetName.endsWith(".xz")
      ? ".tar.xz"
      : assetName.endsWith(".tar.gz")
        ? ".tar.gz"
        : assetName.endsWith(".zip")
          ? ".zip"
          : "";
    const archivePath = path.join(SDK_BIN_DIR, `${sdk.id}-archive${ext}`);

    console.log(`\n[${sdk.name}] Testing download...`);
    console.log(`  Version: ${version}`);
    console.log(`  URL: ${downloadUrl}`);

    await downloadFile(downloadUrl, archivePath);

    const isZip = assetName.endsWith(".zip");
    const isTarXz = assetName.endsWith(".tar.xz");
    const isTarGz = assetName.endsWith(".tar.gz");
    const isStandaloneExe = sdk.isStandaloneExe && assetName.endsWith(".exe");

    if (isStandaloneExe) {
      // No extraction needed, use the file directly
      const finalPath = path.join(SDK_BIN_DIR, assetName);
      renameSync(archivePath, finalPath);
      if (!isWin) chmodSync(finalPath, 0o755);
      console.log(`  SUCCESS: ${finalPath}`);
      return true;
    }

    if (isZip) {
      await unzipWithPowerShell(archivePath, extractDir);
    } else if (isTarXz) {
      await extractTarXz(archivePath, extractDir);
    } else if (isTarGz) {
      await extractTarGz(archivePath, extractDir);
    }

    // Find the binary
    const binaryName = sdk.binaryName + (isWin ? ".exe" : "");
    let binaryPath = findBinary(extractDir, binaryName);

    if (!binaryPath) {
      binaryPath = findBinary(extractDir, sdk.binaryName);
    }

    if (binaryPath) {
      const finalPath = path.join(SDK_BIN_DIR, path.basename(binaryPath));
      renameSync(binaryPath, finalPath);
      if (!isWin) chmodSync(finalPath, 0o755);
      console.log(`  SUCCESS: ${finalPath}`);
      return true;
    }

    console.log(`  ERROR: Binary ${sdk.binaryName} not found in archive`);
    console.log(`  Archive contents: ${JSON.stringify(readdirSync(extractDir))}`);
    return false;
  } catch (error: any) {
    console.log(`  ERROR: ${error.message}`);
    return false;
  } finally {
    try {
      const archives = readdirSync(SDK_BIN_DIR).filter(
        (f) => f.startsWith(sdk.id) && (f.includes(".zip") || f.includes(".tar")),
      );
      for (const a of archives) {
        rmSync(path.join(SDK_BIN_DIR, a), { force: true });
      }
      rmSync(extractDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

async function main() {
  console.log(`Platform: ${platform()} ${arch()}`);
  console.log(`SDK bin dir: ${SDK_BIN_DIR}`);
  console.log(`Current config: ${currentArch}-${currentPlat}\n`);

  const results: { name: string; success: boolean }[] = [];

  for (const sdk of SDKS) {
    const success = await testSdkDownload(sdk);
    results.push({ name: sdk.name, success });
  }

  console.log("\n" + "=".repeat(60));
  console.log("SUMMARY");
  console.log("=".repeat(60));

  for (const r of results) {
    const status = r.success ? "PASS" : "FAIL";
    console.log(`[${status}] ${r.name}`);
  }

  const passed = results.filter((r) => r.success).length;
  console.log(`\n${passed}/${results.length} SDKs downloaded successfully`);

  console.log("\n" + "=".repeat(60));
  console.log("BIN DIRECTORY CONTENTS");
  console.log("=".repeat(60));
  const files = readdirSync(SDK_BIN_DIR).filter(
    (f) => !f.startsWith("extract_") && !f.includes("-archive"),
  );
  for (const f of files) {
    console.log(`  ${f}`);
  }
}

main().catch(console.error);
