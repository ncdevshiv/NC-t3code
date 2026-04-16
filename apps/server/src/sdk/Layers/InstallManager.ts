/**
 * SdkInstallManager - Implementation of SDK install sessions with progress streaming.
 * Uses Node.js built-in fetch for downloads and PowerShell Expand-Archive for extraction.
 *
 * @module SdkInstallManager
 */
import { Effect, FileSystem, Layer, SynchronizedRef } from "effect";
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
import { platform, arch } from "os";
import path from "path";
import { execSync } from "child_process";

import {
  SdkInstallCancelError,
  SdkInstallGetResultError,
  SdkInstallManager,
  SdkInstallManagerShape,
  SdkInstallSession,
  SdkInstallStartError,
} from "../Services/InstallManager";

function makeInstallId(sdkId: string): string {
  return `${sdkId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getSdkBinDir(): string {
  const home =
    process.env.T3CODE_HOME || path.join(process.env.HOME || "", ".local", "share", "t3code");
  return path.join(home, "bin", "sdk");
}

const isWin = platform() === "win32";
const currentArch = arch() === "x64" ? "x86_64" : arch();
const currentPlat = platform() === "win32" ? "win32" : platform() === "darwin" ? "darwin" : "linux";

interface SdkDownloadConfig {
  id: string;
  repo: string;
  binaryName: string;
  tagPrefix: string;
  defaultVersion: string;
  getAssetName: (version: string, plat: string, arch: string) => string | null;
  isStandaloneExe?: boolean;
  installMethod?: "npm-tarball";
}

const SDK_DOWNLOAD_CONFIGS: SdkDownloadConfig[] = [
  {
    id: "ripgrep",
    repo: "BurntSushi/ripgrep",
    binaryName: "rg",
    tagPrefix: "",
    defaultVersion: "14.1.1",
    getAssetName: (version, plat, a) => {
      const archStr = a === "arm64" ? "aarch64" : "x86_64";
      if (plat === "darwin") return `ripgrep-${version}-${archStr}-apple-darwin.tar.gz`;
      if (plat === "linux") return `ripgrep-${version}-${archStr}-unknown-linux-musl.tar.gz`;
      if (plat === "win32") return `ripgrep-${version}-${archStr}-pc-windows-msvc.zip`;
      return null;
    },
  },
  {
    id: "fd",
    repo: "sharkdp/fd",
    binaryName: "fd",
    tagPrefix: "v",
    defaultVersion: "10.2.0",
    getAssetName: (version, plat, a) => {
      const archStr = a === "arm64" ? "aarch64" : "x86_64";
      if (plat === "darwin") return `fd-v${version}-${archStr}-apple-darwin.tar.gz`;
      if (plat === "linux") return `fd-v${version}-${archStr}-unknown-linux-gnu.tar.gz`;
      if (plat === "win32") return `fd-v${version}-${archStr}-pc-windows-msvc.zip`;
      return null;
    },
  },
  {
    id: "gh",
    repo: "cli/cli",
    binaryName: "gh",
    tagPrefix: "v",
    defaultVersion: "2.63.2",
    getAssetName: (version, plat, a) => {
      const archStr = a === "arm64" ? "arm64" : "amd64";
      if (plat === "darwin") return `gh_${version}_macOS_${archStr}.zip`;
      if (plat === "linux") return `gh_${version}_linux_${archStr}.tar.gz`;
      if (plat === "win32") return `gh_${version}_windows_${archStr}.zip`;
      return null;
    },
  },
  {
    id: "zls",
    repo: "zigtools/zls",
    binaryName: "zls",
    tagPrefix: "",
    defaultVersion: "0.13.0",
    getAssetName: (version, plat, a) => {
      if (plat === "darwin")
        return a === "arm64" ? `zls-aarch64-macos.tar.xz` : `zls-x86_64-macos.tar.xz`;
      if (plat === "linux")
        return a === "arm64" ? `zls-aarch64-linux.tar.xz` : `zls-x86_64-linux.tar.xz`;
      if (plat === "win32") return `zls-x86_64-windows.zip`;
      return null;
    },
  },
  {
    id: "lua-language-server",
    repo: "LuaLS/lua-language-server",
    binaryName: "lua-language-server",
    tagPrefix: "",
    defaultVersion: "3.18.2",
    getAssetName: (version, plat, a) => {
      const archStr = a === "arm64" ? "arm64" : "x64";
      if (plat === "darwin") return `lua-language-server-${version}-darwin-${archStr}.tar.gz`;
      if (plat === "linux") return `lua-language-server-${version}-linux-${archStr}.tar.gz`;
      if (plat === "win32") return `lua-language-server-${version}-win32-${archStr}.zip`;
      return null;
    },
  },
  {
    id: "terraform-ls",
    repo: "hashicorp/terraform-ls",
    binaryName: "terraform-ls",
    tagPrefix: "v",
    defaultVersion: "0.38.0",
    getAssetName: (version, plat, a) => {
      const archStr = a === "arm64" ? "arm64" : "amd64";
      if (plat === "darwin") return `terraform-ls_${version}_darwin_${archStr}.zip`;
      if (plat === "linux") return `terraform-ls_${version}_linux_${archStr}.zip`;
      if (plat === "win32") return `terraform-ls_${version}_windows_${archStr}.zip`;
      return null;
    },
  },
  {
    id: "biome",
    repo: "biomejs/biome",
    binaryName: "biome",
    tagPrefix: "@biomejs/biome@",
    defaultVersion: "2.4.12",
    getAssetName: (_version, plat, _arch) => {
      if (plat === "darwin") return `biome-darwin-x64`;
      if (plat === "linux") return `biome-linux-x64`;
      if (plat === "win32") return `biome-win32-x64.exe`;
      return null;
    },
    isStandaloneExe: true,
  },
  {
    id: "deno",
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
    repo: "oven-sh/bun",
    binaryName: "bun",
    tagPrefix: "bun-v",
    defaultVersion: "1.2.4",
    getAssetName: (_version, plat, arch) => {
      if (plat === "darwin")
        return arch === "arm64" ? `bun-aarch64-darwin.zip` : `bun-x86_64-darwin.zip`;
      if (plat === "linux")
        return arch === "arm64" ? `bun-aarch64-linux.zip` : `bun-x86_64-linux.zip`;
      if (plat === "win32") return `bun-windows-x64.zip`;
      return null;
    },
  },
  {
    id: "kotlin-language-server",
    repo: "fwcd/kotlin-language-server",
    binaryName: "kotlin-language-server",
    tagPrefix: "",
    defaultVersion: "1.3.13",
    getAssetName: (_version, _plat, _arch) => `server.zip`,
  },
  {
    id: "pyright",
    repo: "npm:pyright",
    binaryName: "pyright",
    tagPrefix: "",
    defaultVersion: "1.1.408",
    getAssetName: (version, _plat, _arch) => `pyright-${version}.tgz`,
    installMethod: "npm-tarball",
  },
  {
    id: "typescript-language-server",
    repo: "npm:typescript-language-server",
    binaryName: "typescript-language-server",
    tagPrefix: "",
    defaultVersion: "5.1.3",
    getAssetName: (version, _plat, _arch) => `typescript-language-server-${version}.tgz`,
    installMethod: "npm-tarball",
  },
  {
    id: "vscode-eslint",
    repo: "npm:vscode-langservers-extracted",
    binaryName: "vscode-eslint",
    tagPrefix: "",
    defaultVersion: "4.10.0",
    getAssetName: (version, _plat, _arch) => `vscode-langservers-extracted-${version}.tgz`,
    installMethod: "npm-tarball",
  },
  {
    id: "yaml-language-server",
    repo: "npm:yaml-language-server",
    binaryName: "yaml-language-server",
    tagPrefix: "",
    defaultVersion: "1.21.0",
    getAssetName: (version, _plat, _arch) => `yaml-language-server-${version}.tgz`,
    installMethod: "npm-tarball",
  },
  {
    id: "dockerfile-language-server",
    repo: "npm:dockerfile-language-server-nodejs",
    binaryName: "dockerfile-language-server",
    tagPrefix: "",
    defaultVersion: "0.15.0",
    getAssetName: (version, _plat, _arch) => `dockerfile-language-server-nodejs-${version}.tgz`,
    installMethod: "npm-tarball",
  },
  {
    id: "vue-language-server",
    repo: "npm:vue-language-server",
    binaryName: "vue-language-server",
    tagPrefix: "",
    defaultVersion: "0.0.67",
    getAssetName: (version, _plat, _arch) => `vue-language-server-${version}.tgz`,
    installMethod: "npm-tarball",
  },
  {
    id: "svelte-language-server",
    repo: "npm:svelte-language-server",
    binaryName: "svelte-language-server",
    tagPrefix: "",
    defaultVersion: "0.17.30",
    getAssetName: (version, _plat, _arch) => `svelte-language-server-${version}.tgz`,
    installMethod: "npm-tarball",
  },
  {
    id: "intelephense",
    repo: "npm:intelephense",
    binaryName: "intelephense",
    tagPrefix: "",
    defaultVersion: "1.16.5",
    getAssetName: (version, _plat, _arch) => `intelephense-${version}.tgz`,
    installMethod: "npm-tarball",
  },
  {
    id: "clangd",
    repo: "clangd/clangd",
    binaryName: "clangd",
    tagPrefix: "",
    defaultVersion: "22.1.0",
    getAssetName: (_version, plat, _arch) => {
      if (plat === "darwin") return `clangd-mac-22.1.0.zip`;
      if (plat === "linux") return `clangd-linux-22.1.0.zip`;
      if (plat === "win32") return `clangd-windows-22.1.0.zip`;
      return null;
    },
  },
  {
    id: "elixir-ls",
    repo: "elixir-lsp/elixir-ls",
    binaryName: "language_server",
    tagPrefix: "v",
    defaultVersion: "0.20.0",
    getAssetName: (version, _plat, _arch) => `elixir-ls-${version}.zip`,
  },
  {
    id: "rust-analyzer",
    repo: "rust-lang/rust-analyzer",
    binaryName: "rust-analyzer",
    tagPrefix: "",
    defaultVersion: "2026-04-13",
    getAssetName: (_version, plat, _arch) => {
      if (plat === "darwin") return `rust-analyzer-aarch64-apple-darwin.gz`;
      if (plat === "linux") return `rust-analyzer-x86_64-unknown-linux-gnu.gz`;
      if (plat === "win32") return `rust-analyzer-x86_64-pc-windows-msvc.zip`;
      return null;
    },
  },
];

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

async function downloadFile(url: string, destPath: string): Promise<void> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }
  const fileStream = createWriteStream(destPath);
  await pipeline(Readable.fromWeb(response.body as any), fileStream);
}

function unzipWithPowerShell(zipPath: string, extractDir: string): void {
  execSync(
    `powershell -NoProfile -Command "Expand-Archive -Path '${zipPath}' -DestinationPath '${extractDir}' -Force"`,
    { stdio: "pipe", env: process.env as NodeJS.ProcessEnv },
  );
}

function extractTarGz(tarPath: string, extractDir: string): void {
  execSync(`tar -xzf "${tarPath}" -C "${extractDir}"`, { stdio: "pipe" });
}

function extractTarXz(tarPath: string, extractDir: string): void {
  execSync(`tar -xf "${tarPath}" -C "${extractDir}"`, { stdio: "pipe" });
}

function extractGunzip(gzPath: string, destPath: string): void {
  const { createReadStream, createWriteStream } = require("fs");
  const { createGunzip } = require("zlib");
  const readStream = createReadStream(gzPath);
  const writeStream = createWriteStream(destPath);
  const gzip = createGunzip();
  readStream.pipe(gzip).pipe(writeStream);
}

async function installSdkViaDownload(sdkId: string, version?: string): Promise<string> {
  const config = SDK_DOWNLOAD_CONFIGS.find((c) => c.id === sdkId);
  if (!config) {
    throw new Error(`SDK ${sdkId} not supported for direct download`);
  }

  const resolvedVersion = version || config.defaultVersion;
  const assetName = config.getAssetName(resolvedVersion, currentPlat, currentArch);
  if (!assetName) {
    throw new Error(`No asset for ${currentPlat}/${currentArch}`);
  }

  const sdkBinDir = getSdkBinDir();
  mkdirSync(sdkBinDir, { recursive: true });

  let downloadUrl: string;
  let ext: string;

  if (config.installMethod === "npm-tarball") {
    // NPM tarball URL format: https://registry.npmjs.org/{package}/-/{package}-{version}.tgz
    const packageName = config.repo.replace("npm:", "");
    downloadUrl = `https://registry.npmjs.org/${packageName}/-/${assetName}`;
    ext = ".tgz";
  } else {
    // GitHub release URL
    downloadUrl = `https://github.com/${config.repo}/releases/download/${encodeURIComponent(config.tagPrefix)}${encodeURIComponent(resolvedVersion)}/${assetName}`;
    ext = assetName.endsWith(".xz")
      ? ".tar.xz"
      : assetName.endsWith(".tar.gz")
        ? ".tar.gz"
        : assetName.endsWith(".zip")
          ? ".zip"
          : "";
  }

  const archivePath = path.join(sdkBinDir, `${sdkId}-archive${ext}`);
  const extractDir = path.join(sdkBinDir, `extract_${sdkId}_${Date.now()}`);

  try {
    mkdirSync(extractDir, { recursive: true });

    await downloadFile(downloadUrl, archivePath);

    const isStandaloneExe = config.isStandaloneExe && assetName.endsWith(".exe");
    const isZip = assetName.endsWith(".zip");
    const isTarXz = assetName.endsWith(".tar.xz");
    const isTarGz = assetName.endsWith(".tar.gz");
    const isGz =
      assetName.endsWith(".gz") && !assetName.endsWith(".tar.gz") && !assetName.endsWith(".tgz");

    if (isStandaloneExe) {
      const finalPath = path.join(sdkBinDir, config.binaryName + (isWin ? ".exe" : ""));
      renameSync(archivePath, finalPath);
      if (!isWin) chmodSync(finalPath, 0o755);
      return finalPath;
    }

    if (isGz) {
      const binaryName = config.binaryName + (isWin ? ".exe" : "");
      const finalPath = path.join(sdkBinDir, binaryName);
      extractGunzip(archivePath, finalPath);
      if (!isWin) chmodSync(finalPath, 0o755);
      return finalPath;
    }

    if (isZip) {
      unzipWithPowerShell(archivePath, extractDir);
    } else if (isTarXz) {
      extractTarXz(archivePath, extractDir);
    } else if (isTarGz || assetName.endsWith(".tgz")) {
      extractTarGz(archivePath, extractDir);
    }

    const binaryName = config.binaryName + (isWin ? ".exe" : "");
    let binaryPath = findBinary(extractDir, binaryName);
    if (!binaryPath) {
      binaryPath = findBinary(extractDir, config.binaryName);
    }

    if (!binaryPath) {
      throw new Error(`Binary ${config.binaryName} not found in archive`);
    }

    const finalPath = path.join(sdkBinDir, path.basename(binaryPath));
    renameSync(binaryPath, finalPath);
    if (!isWin) chmodSync(finalPath, 0o755);
    return finalPath;
  } finally {
    try {
      rmSync(archivePath, { force: true });
      rmSync(extractDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  }
}

const makeSdkInstallManager = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;

  const sessionsRef = yield* SynchronizedRef.make(new Map<string, SdkInstallSession>());
  const eventListeners = new Set<(event: SdkInstallSession) => Effect.Effect<void>>();

  const sdkBinDir = getSdkBinDir();
  yield* fileSystem.makeDirectory(sdkBinDir, { recursive: true }).pipe(Effect.orDie);

  const publishEvent = (event: SdkInstallSession): Effect.Effect<void> =>
    Effect.gen(function* () {
      for (const listener of eventListeners) {
        yield* listener(event).pipe(Effect.ignoreCause({ log: true }));
      }
    });

  const updateSession = (
    installId: string,
    updater: (session: SdkInstallSession) => SdkInstallSession,
  ): Effect.Effect<void> =>
    Effect.gen(function* () {
      const sessions = yield* SynchronizedRef.get(sessionsRef);
      const session = sessions.get(installId);
      if (!session) return;
      const updated = updater(session);
      const newSessions = new Map(sessions);
      newSessions.set(installId, updated);
      yield* SynchronizedRef.set(sessionsRef, newSessions);
    });

  const getSession = (installId: string): Effect.Effect<SdkInstallSession | undefined> =>
    Effect.map(SynchronizedRef.get(sessionsRef), (sessions) => sessions.get(installId));

  const start = (sdkId: string, version?: string): Effect.Effect<string, SdkInstallStartError> =>
    Effect.gen(function* () {
      const installId = makeInstallId(sdkId);
      const now = new Date().toISOString();

      const session: SdkInstallSession = {
        installId,
        sdkId,
        version: version ?? null,
        status: "pending",
        progress: 0,
        output: "",
        installedPath: null,
        error: null,
        startedAt: now,
        completedAt: null,
      };

      yield* SynchronizedRef.update(sessionsRef, (sessions) => {
        const newSessions = new Map(sessions);
        newSessions.set(installId, session);
        return newSessions;
      });

      yield* publishEvent(session);

      yield* updateSession(installId, (s) => ({ ...s, status: "preparing" }));
      yield* publishEvent({ ...session, status: "preparing" });

      yield* updateSession(installId, (s) => ({ ...s, status: "downloading", progress: 10 }));
      yield* publishEvent({ ...session, status: "downloading", progress: 10 });

      const installedPath = yield* Effect.tryPromise({
        try: () => installSdkViaDownload(sdkId, version),
        catch: (error) => {
          const msg = error instanceof Error ? error.message : String(error);
          return new SdkInstallStartError({ message: msg, sdkId, cause: error });
        },
      });

      yield* updateSession(installId, (s) => ({
        ...s,
        status: "completed",
        progress: 100,
        installedPath,
        completedAt: new Date().toISOString(),
      }));
      yield* publishEvent({
        ...session,
        status: "completed",
        progress: 100,
        installedPath,
        completedAt: new Date().toISOString(),
      });

      return installId;
    });

  const cancel = (installId: string): Effect.Effect<boolean, SdkInstallCancelError> =>
    Effect.gen(function* () {
      const session = yield* getSession(installId);
      if (!session) {
        return yield* new SdkInstallCancelError({
          message: "Install session not found",
          installId,
        });
      }
      if (
        session.status === "completed" ||
        session.status === "failed" ||
        session.status === "cancelled"
      ) {
        return false;
      }
      yield* updateSession(installId, (s) => ({
        ...s,
        status: "cancelled",
        completedAt: new Date().toISOString(),
      }));
      yield* publishEvent({
        ...session,
        status: "cancelled",
        completedAt: new Date().toISOString(),
      });
      return true;
    });

  const getResult = (
    installId: string,
  ): Effect.Effect<SdkInstallSession, SdkInstallGetResultError> =>
    Effect.gen(function* () {
      const session = yield* getSession(installId);
      if (!session) {
        return yield* new SdkInstallGetResultError({
          message: "Install session not found",
          installId,
        });
      }
      return session;
    });

  const subscribe = (
    listener: (event: SdkInstallSession) => Effect.Effect<void>,
  ): Effect.Effect<() => void> =>
    Effect.sync(() => {
      eventListeners.add(listener);
      return () => {
        eventListeners.delete(listener);
      };
    });

  return {
    start,
    cancel,
    getResult,
    subscribe,
  } satisfies SdkInstallManagerShape;
});

export const SdkInstallManagerLive = Layer.effect(SdkInstallManager, makeSdkInstallManager);
