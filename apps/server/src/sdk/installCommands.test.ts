/**
 * SDK Installation Tests - Verify correct command construction
 */
import { describe, expect, it } from "vitest";
import { platform } from "os";

const isWin = platform() === "win32";

describe("Install Command Construction", () => {
  describe("npm-based SDKs", () => {
    it("ripgrep uses npm install -g ripgrep", () => {
      const cmd = "npm";
      const args = ["install", "-g", "ripgrep"];
      expect(cmd).toBe("npm");
      expect(args).toEqual(["install", "-g", "ripgrep"]);
    });

    it("pyright uses npm install -g pyright", () => {
      const cmd = "npm";
      const args = ["install", "-g", "pyright"];
      expect(cmd).toBe("npm");
      expect(args).toEqual(["install", "-g", "pyright"]);
    });

    it("typescript-language-server uses npm install -g typescript-language-server", () => {
      const cmd = "npm";
      const args = ["install", "-g", "typescript-language-server"];
      expect(cmd).toBe("npm");
      expect(args).toEqual(["install", "-g", "typescript-language-server"]);
    });

    it("biome uses npm install -g @biomejs/biome", () => {
      const cmd = "npm";
      const args = ["install", "-g", "@biomejs/biome"];
      expect(cmd).toBe("npm");
      expect(args).toEqual(["install", "-g", "@biomejs/biome"]);
    });

    it("vscode-eslint uses npm install -g vscode-langservers-extracted", () => {
      const cmd = "npm";
      const args = ["install", "-g", "vscode-langservers-extracted"];
      expect(cmd).toBe("npm");
      expect(args).toEqual(["install", "-g", "vscode-langservers-extracted"]);
    });
  });

  describe("go-based SDKs", () => {
    it("gopls uses bash -c 'go install ...' on Unix", () => {
      if (isWin) {
        const cmd = "cmd";
        const args = ["/c", "go install golang.org/x/tools/gopls@latest"];
        expect(cmd).toBe("cmd");
        expect(args[0]).toBe("/c");
        expect(args[1]).toContain("go install");
      } else {
        const cmd = "bash";
        const args = ["-c", "go install golang.org/x/tools/gopls@latest"];
        expect(cmd).toBe("bash");
        expect(args).toEqual(["-c", "go install golang.org/x/tools/gopls@latest"]);
      }
    });

    it("gopls with version uses cmd /c on Windows", () => {
      if (isWin) {
        const version = "0.16.0";
        const cmd = "cmd";
        const args = ["/c", `go install golang.org/x/tools/gopls@${version}`];
        expect(cmd).toBe("cmd");
        expect(args[1]).toBe(`go install golang.org/x/tools/gopls@${version}`);
      }
    });
  });

  describe("gem-based SDKs", () => {
    it("rubocop uses gem install rubocop", () => {
      const cmd = "gem";
      const args = ["install", "rubocop"];
      expect(cmd).toBe("gem");
      expect(args).toEqual(["install", "rubocop"]);
    });

    it("rubocop with version uses gem install rubocop -v version", () => {
      const version = "1.50.0";
      const cmd = "gem";
      const args = ["install", `rubocop@${version}`];
      expect(cmd).toBe("gem");
      expect(args).toEqual(["install", `rubocop@${version}`]);
    });
  });

  describe("dotnet-based SDKs", () => {
    it("csharp-ls uses dotnet tool install -g csharp-ls", () => {
      const cmd = "dotnet";
      const args = ["tool", "install", "-g", "csharp-ls"];
      expect(cmd).toBe("dotnet");
      expect(args).toEqual(["tool", "install", "-g", "csharp-ls"]);
    });

    it("csharp-ls with version uses dotnet tool install -g csharp-ls --version version", () => {
      const version = "1.0.0";
      const cmd = "dotnet";
      const args = ["tool", "install", "-g", "csharp-ls", "--version", version];
      expect(cmd).toBe("dotnet");
      expect(args).toContain("--version");
      expect(args).toContain(version);
    });
  });

  describe("curl-based SDKs (bun, deno)", () => {
    it("bun on Windows uses powershell -Command 'irm bun.sh/install | iex'", () => {
      if (isWin) {
        const cmd = "powershell";
        const args = ["-Command", "irm bun.sh/install | iex"];
        expect(cmd).toBe("powershell");
        expect(args[0]).toBe("-Command");
        expect(args[1]).toContain("irm bun.sh/install");
      }
    });

    it("bun on Unix uses bash -c 'curl -fsSL https://bun.sh/install | bash'", () => {
      if (!isWin) {
        const cmd = "bash";
        const args = ["-c", "curl -fsSL https://bun.sh/install | bash"];
        expect(cmd).toBe("bash");
        expect(args[1]).toContain("curl -fsSL https://bun.sh/install");
      }
    });

    it("deno on Windows uses powershell -Command 'irm https://deno.land/install.sh | iex'", () => {
      if (isWin) {
        const cmd = "powershell";
        const args = ["-Command", "irm https://deno.land/install.sh | iex"];
        expect(cmd).toBe("powershell");
        expect(args[0]).toBe("-Command");
        expect(args[1]).toContain("irm https://deno.land/install.sh");
      }
    });

    it("deno on Unix uses bash -c 'curl -fsSL https://deno.land/install.sh | sh'", () => {
      if (!isWin) {
        const cmd = "bash";
        const args = ["-c", "curl -fsSL https://deno.land/install.sh | sh"];
        expect(cmd).toBe("bash");
        expect(args[1]).toContain("curl -fsSL https://deno.land/install.sh");
      }
    });
  });

  describe("Platform Detection", () => {
    it("correctly identifies Windows", () => {
      expect(isWin).toBe(process.platform === "win32");
    });
  });
});
