// Test remaining LSP packages
const LSP_PACKAGES = [
  { id: "pyright", npm: "pyright" },
  { id: "typescript-language-server", npm: "typescript-language-server" },
  { id: "clangd", npm: "clangd" },
  { id: "vscode-eslint", npm: "vscode-langservers-extracted" },
  { id: "yaml-language-server", npm: "yaml-language-server" },
  { id: "dockerfile-language-server", npm: "dockerfile-language-server-nodejs" },
  { id: "vue-language-server", npm: "vue-language-server" },
  { id: "svelte-language-server", npm: "svelte-language-server" },
  { id: "intelephense", npm: "intelephense" },
  { id: "rubocop", gem: "rubocop" },
  { id: "csharp-ls", dotnet: "csharp-ls" },
];

async function checkNpmVersion(packageName) {
  try {
    const r = await fetch(`https://registry.npmjs.org/${packageName}/latest`);
    const data = await r.json();
    return { version: data.version, error: null };
  } catch (e) {
    return { version: null, error: e.message };
  }
}

async function checkGithubReleases(repo) {
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`);
    if (r.status === 404) return { tag: null, error: "not found" };
    const data = await r.json();
    return { tag: data.tag_name, assets: data.assets?.map((a) => a.name) || [] };
  } catch (e) {
    return { tag: null, error: e.message };
  }
}

async function main() {
  console.log("Checking NPM packages for LSPs...\n");

  for (const pkg of LSP_PACKAGES) {
    if (pkg.npm) {
      const result = await checkNpmVersion(pkg.npm);
      if (result.version) {
        console.log(`[npm] ${pkg.id}: ${result.version}`);
      } else {
        console.log(`[npm] ${pkg.id}: ERROR - ${result.error}`);
      }
    } else if (pkg.gem) {
      console.log(`[gem] ${pkg.id}: rubocop (need gem check)`);
    } else if (pkg.dotnet) {
      const result = await checkGithubReleases("razzmatazz/csharp-language-server");
      if (result.tag) {
        console.log(`[github] ${pkg.id}: ${result.tag}`);
      } else {
        console.log(`[github] ${pkg.id}: ERROR - ${result.error}`);
      }
    }
  }
}

main().catch(console.error);
