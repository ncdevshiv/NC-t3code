/**
 * SDK Detection Utilities
 *
 * Utilities for detecting installed SDKs/tools on the system
 * and checking if they're managed by T3 Code.
 */

import { execSync } from "child_process";
import { existsSync } from "fs";
import path from "path";
import whichPkg from "which";
import type { SdkInfo, SdkDetectionResult } from "./sdkMetadata";
import { SDK_LIST } from "./sdkMetadata";

// Get the platform key for current system
export function getPlatformKey(): string {
  const platform = process.platform;
  const arch = process.arch;
  return `${arch}-${platform}` as const;
}

// Get T3 Code's SDK bin directory
export function getSdkBinDir(): string {
  const home =
    process.env.T3CODE_HOME || path.join(process.env.HOME || "", ".local", "share", "t3code");
  return path.join(home, "bin", "sdk");
}

// Get the managed path for an SDK
export function getManagedSdkPath(sdk: SdkInfo): string {
  const binDir = getSdkBinDir();
  const ext = process.platform === "win32" ? ".exe" : "";
  return path.join(binDir, sdk.binaryName + ext);
}

// Check if a command exists in PATH
export function which(cmd: string, extraPath?: string): string | null {
  const base = process.env.PATH || "";
  const pathExt = process.env.PATHEXT || (process.platform === "win32" ? ".exe;.bat;.cmd" : "");

  // Add extra path to search
  const searchPath = extraPath ? base + path.delimiter + extraPath : base;

  const result = whichPkg.sync(cmd, {
    nothrow: true,
    path: searchPath,
    pathExt: process.platform === "win32" ? pathExt : undefined,
  });

  return typeof result === "string" ? result : null;
}

// Get the version of an installed SDK by running --version
export async function getInstalledVersion(sdk: SdkInfo, sdkPath: string): Promise<string | null> {
  try {
    const output = execSync(`"${sdkPath}" --version`, {
      encoding: "utf-8",
      timeout: 5000,
      stdio: ["ignore", "pipe", "pipe"],
    });

    // Parse version from output - different tools have different formats
    const version = parseVersionFromOutput(output, sdk.id);
    return version;
  } catch {
    return null;
  }
}

// Parse version string from --version output
function parseVersionFromOutput(output: string, _sdkId: string): string | null {
  const firstLine = output.split("\n").find(Boolean) || "";

  // Try different patterns
  // Pattern 1: toolname version x.y.z or vx.y.z
  const versionMatch = firstLine.match(/(?:v|version[:\s]*)((\d+\.)*\d+[\w.-]*)/i);
  if (versionMatch) {
    return versionMatch[1];
  }

  // Pattern 2: toolname x.y.z format
  const simpleMatch = firstLine.match(/(\d+\.\d+\.\d+[\w.-]*)/);
  if (simpleMatch) {
    return simpleMatch[1];
  }

  // For date-based versions like rust-analyzer
  if (sdkId === "rust-analyzer") {
    const dateMatch = firstLine.match(/(\d{4}-\d{2}-\d{2})/);
    if (dateMatch) return dateMatch[1];
  }

  // Return first line if it looks like a version
  if (firstLine && /\d/.test(firstLine)) {
    return firstLine.trim().slice(0, 50);
  }

  return null;
}

// Detect a single SDK's installation status
export async function detectSdk(sdk: SdkInfo): Promise<SdkDetectionResult> {
  const managedPath = getManagedSdkPath(sdk);
  const managedExists = existsSync(managedPath);

  // First check managed path
  if (managedExists) {
    const version = await getInstalledVersion(sdk, managedPath);
    return {
      sdk,
      status: "installed",
      installedPath: managedPath,
      installedVersion: version,
      managedPath,
      isManaged: true,
    };
  }

  // Check system PATH
  const systemPath = which(sdk.binaryName);
  if (systemPath) {
    const version = await getInstalledVersion(sdk, systemPath);
    return {
      sdk,
      status:
        systemPath.includes("t3code") || systemPath.includes(".local/share/t3code")
          ? "installed"
          : "path_only",
      installedPath: systemPath,
      installedVersion: version,
      managedPath: null,
      isManaged: false,
    };
  }

  // Not found
  return {
    sdk,
    status: "missing",
    installedPath: null,
    installedVersion: null,
    managedPath: null,
    isManaged: false,
  };
}

// Detect all SDKs
export async function detectAllSdks(): Promise<SdkDetectionResult[]> {
  const results = await Promise.all(SDK_LIST.map(detectSdk));
  return results;
}

// Get SDKs by category
export function getSdksByCategory(category: SdkInfo["category"]): SdkInfo[] {
  return SDK_LIST.filter((sdk) => sdk.category === category);
}

// Get SDKs by install method
export function getSdksByInstallMethod(method: SdkInfo["installMethod"]): SdkInfo[] {
  return SDK_LIST.filter((sdk) => sdk.installMethod === method);
}

// Find SDK by ID
export function findSdkById(id: string): SdkInfo | undefined {
  return SDK_LIST.find((sdk) => sdk.id === id);
}
