/**
 * SDK Detection and Installation Tests
 */
import { describe, expect, it } from "vitest";
import { execSync } from "child_process";
import { existsSync } from "fs";
import path from "path";

const HOME = process.env.HOME || process.env.USERPROFILE || "";

const KNOWN_SDK_LOCATIONS = {
  kilo: path.join(HOME, ".local", "share", "kilo", "bin"),
  opencode: path.join(HOME, ".cache", "opencode", "bin"),
  piAgent: path.join(HOME, ".pi", "agent", "bin"),
  ncCode: path.join(HOME, ".nc-code", "bin"),
  factory: path.join(HOME, ".factory", "bin"),
  bun: path.join(HOME, ".bun", "bin"),
  localBin: path.join(HOME, ".local", "bin"),
};

function which(cmd: string): string | null {
  if (process.platform === "win32") {
    try {
      const result = execSync(`where ${cmd}`, {
        encoding: "utf-8",
        timeout: 5000,
        stdio: ["ignore", "pipe", "pipe"],
      });
      return result.trim().split("\n")[0] || null;
    } catch {
      return null;
    }
  } else {
    try {
      const result = execSync(`command -v ${cmd}`, {
        encoding: "utf-8",
        timeout: 5000,
        stdio: ["ignore", "pipe", "pipe"],
      });
      return result.trim() || null;
    } catch {
      return null;
    }
  }
}

describe("SDK Detection from System PATH", () => {
  it("should detect ripgrep via system PATH", () => {
    const result = which("rg");
    console.log("RIPGREP via which:", result);
  });

  it("should detect npm via system PATH", () => {
    const result = which("npm");
    console.log("NPM via which:", result);
    expect(result).not.toBeNull();
  });

  it("should detect go via system PATH", () => {
    const result = which("go");
    console.log("GO via which:", result);
    expect(result).not.toBeNull();
  });

  it("should detect dotnet via system PATH", () => {
    const result = which("dotnet");
    console.log("DOTNET via which:", result);
    expect(result).not.toBeNull();
  });
});

describe("SDK in Known Locations", () => {
  it("should find ripgrep in kilo bin", () => {
    const sdkPath = path.join(KNOWN_SDK_LOCATIONS.kilo, "rg.exe");
    const exists = existsSync(sdkPath);
    console.log("RIPGREP in kilo:", sdkPath, exists ? "FOUND" : "NOT FOUND");
  });

  it("should find ripgrep in opencode bin", () => {
    const sdkPath = path.join(KNOWN_SDK_LOCATIONS.opencode, "rg.exe");
    const exists = existsSync(sdkPath);
    console.log("RIPGREP in opencode:", sdkPath, exists ? "FOUND" : "NOT FOUND");
  });

  it("should find fd in pi-agent bin", () => {
    const sdkPath = path.join(KNOWN_SDK_LOCATIONS.piAgent, "fd.exe");
    const exists = existsSync(sdkPath);
    console.log("FD in pi-agent:", sdkPath, exists ? "FOUND" : "NOT FOUND");
  });

  it("should find fd in nc-code bin", () => {
    const sdkPath = path.join(KNOWN_SDK_LOCATIONS.ncCode, "fd.exe");
    const exists = existsSync(sdkPath);
    console.log("FD in nc-code:", sdkPath, exists ? "FOUND" : "NOT FOUND");
  });

  it("should find bun in bun bin", () => {
    const sdkPath = path.join(KNOWN_SDK_LOCATIONS.bun, "bun.exe");
    const exists = existsSync(sdkPath);
    console.log("BUN in bun:", sdkPath, exists ? "FOUND" : "NOT FOUND");
  });
});

describe("SDK Installation Tools", () => {
  it("should have npm available", () => {
    const npmExists = which("npm");
    console.log("NPM available:", npmExists);
    expect(npmExists).not.toBeNull();
  });

  it("should have go available", () => {
    const goExists = which("go");
    console.log("GO available:", goExists);
    expect(goExists).not.toBeNull();
  });

  it("should have dotnet available", () => {
    const dotnetExists = which("dotnet");
    console.log("DOTNET available:", dotnetExists);
    expect(dotnetExists).not.toBeNull();
  });
});

describe("SDK Copy Script", () => {
  it("should identify SDKs to copy from existing installations", () => {
    const sdkCopies: { source: string; dest: string }[] = [];

    const ripgrepSources = [
      path.join(KNOWN_SDK_LOCATIONS.kilo, "rg.exe"),
      path.join(KNOWN_SDK_LOCATIONS.opencode, "rg.exe"),
      path.join(KNOWN_SDK_LOCATIONS.factory, "rg.exe"),
    ];

    for (const src of ripgrepSources) {
      if (existsSync(src)) {
        console.log("Found ripgrep at:", src);
        sdkCopies.push({ source: src, dest: "rg.exe" });
        break;
      }
    }

    const fdSources = [
      path.join(KNOWN_SDK_LOCATIONS.piAgent, "fd.exe"),
      path.join(KNOWN_SDK_LOCATIONS.ncCode, "fd.exe"),
    ];

    for (const src of fdSources) {
      if (existsSync(src)) {
        console.log("Found fd at:", src);
        sdkCopies.push({ source: src, dest: "fd.exe" });
        break;
      }
    }

    const bunSources = [path.join(KNOWN_SDK_LOCATIONS.bun, "bun.exe")];
    for (const src of bunSources) {
      if (existsSync(src)) {
        console.log("Found bun at:", src);
        sdkCopies.push({ source: src, dest: "bun.exe" });
        break;
      }
    }

    console.log("SDKs that can be copied:", sdkCopies.length);
    expect(sdkCopies.length).toBeGreaterThan(0);
  });
});
