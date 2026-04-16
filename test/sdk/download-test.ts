/**
 * SDK Download Test Script
 * Tests downloading SDK binaries directly using Node.js built-ins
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
import { createGunzip } from "zlib";
import path from "path";
import { platform, arch } from "os";

const SDK_BIN_DIR = path.join(__dirname, "bin");
mkdirSync(SDK_BIN_DIR, { recursive: true });

const isWin = platform() === "win32";

interface SdkDownload {
  id: string;
  name: string;
  url: string;
  binaryName: string;
}

async function downloadFile(url: string, destPath: string): Promise<void> {
  console.log(`Downloading ${url}...`);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }
  const fileStream = createWriteStream(destPath);
  await pipeline(Readable.fromWeb(response.body as any), fileStream);
  console.log(`  -> Saved to ${destPath}`);
}

function findBinary(dir: string, name: string): string | null {
  try {
    const entries = readdirSync(dir, { recursive: true });
    for (const entry of entries) {
      if (entry.endsWith(name) || entry.includes(name)) {
        const fullPath = path.join(dir, entry);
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
  console.log(`  Extracting with Expand-Archive...`);
  const { execSync } = await import("child_process");
  try {
    execSync(
      `powershell -NoProfile -Command "Expand-Archive -Path '${zipPath}' -DestinationPath '${extractDir}' -Force"`,
      {
        stdio: "pipe",
        env: process.env as NodeJS.ProcessEnv,
      },
    );
    console.log(`  -> Extracted to ${extractDir}`);
  } catch (error: any) {
    throw new Error(`Expand-Archive failed: ${error.message}`);
  }
}

async function testGithubDownload(sdk: SdkDownload): Promise<boolean> {
  const zipName = path.basename(sdk.url);
  const zipPath = path.join(SDK_BIN_DIR, zipName);
  const extractDir = path.join(SDK_BIN_DIR, `extract_${sdk.id}`);

  try {
    mkdirSync(extractDir, { recursive: true });
    await downloadFile(sdk.url, zipPath);
    await unzipWithPowerShell(zipPath, extractDir);

    const binaryPath = findBinary(extractDir, sdk.binaryName);
    if (binaryPath) {
      const finalPath = path.join(SDK_BIN_DIR, sdk.binaryName);
      renameSync(binaryPath, finalPath);
      if (!isWin) chmodSync(finalPath, 0o755);
      console.log(`  -> Binary found at: ${finalPath}`);
      return true;
    }
    console.log(`  -> ERROR: Binary ${sdk.binaryName} not found in archive`);
    return false;
  } catch (error) {
    console.log(`  -> ERROR: ${error.message}`);
    return false;
  } finally {
    rmSync(zipPath, { force: true });
    rmSync(extractDir, { recursive: true, force: true });
  }
}

async function testDenoInstall(): Promise<boolean> {
  console.log("\nTesting deno from GitHub releases...");

  // Try downloading deno binary directly from GitHub releases
  const denoUrl =
    "https://github.com/denoland/deno/releases/download/v2.2.10/deno-x86_64-pc-windows-msvc.zip";
  const zipPath = path.join(SDK_BIN_DIR, "deno.zip");
  const extractDir = path.join(SDK_BIN_DIR, "extract_deno");

  try {
    mkdirSync(extractDir, { recursive: true });

    console.log(`Downloading ${denoUrl}...`);
    const response = await fetch(denoUrl);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const fileStream = createWriteStream(zipPath);
    await pipeline(Readable.fromWeb(response.body as any), fileStream);
    console.log(`  -> Saved to ${zipPath}`);

    await unzipWithPowerShell(zipPath, extractDir);

    const binaryPath = findBinary(extractDir, "deno.exe");
    if (binaryPath) {
      const finalPath = path.join(SDK_BIN_DIR, "deno.exe");
      renameSync(binaryPath, finalPath);
      console.log(`  -> Binary found at: ${finalPath}`);
      return true;
    }
    console.log(`  -> ERROR: deno.exe not found in archive`);
    return false;
  } catch (error) {
    console.log(`  -> ERROR: ${error.message}`);
    return false;
  } finally {
    rmSync(zipPath, { force: true });
    rmSync(extractDir, { recursive: true, force: true });
  }
}

async function main() {
  console.log(`Platform: ${platform()} ${arch()}`);
  console.log(`SDK bin dir: ${SDK_BIN_DIR}\n`);

  // Test ripgrep
  console.log("Testing ripgrep...");
  await testGithubDownload({
    id: "ripgrep",
    name: "ripgrep",
    url: "https://github.com/BurntSushi/ripgrep/releases/download/14.1.0/ripgrep-14.1.0-x86_64-pc-windows-msvc.zip",
    binaryName: "rg.exe",
  });

  // Test fd
  console.log("\nTesting fd...");
  await testGithubDownload({
    id: "fd",
    name: "fd",
    url: "https://github.com/sharkdp/fd/releases/download/v9.0.0/fd-v9.0.0-x86_64-pc-windows-msvc.zip",
    binaryName: "fd.exe",
  });

  // Test deno
  console.log("\nTesting deno...");
  await testDenoInstall();

  // List what we got
  console.log("\n--- Final bin directory contents ---");
  const files = readdirSync(SDK_BIN_DIR);
  for (const f of files) {
    console.log(`  ${f}`);
  }
}

main().catch(console.error);
