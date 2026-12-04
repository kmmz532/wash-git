import { copyFile, readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const output = new URL("dist/npm/", root);
const extension = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
const manifest = {
  name: "@kmmz1127/wash-git",
  version: extension.version,
  description: extension.description,
  license: extension.license,
  repository: extension.repository,
  bugs: extension.bugs,
  homepage: extension.homepage,
  keywords: extension.keywords.filter((keyword) => keyword !== "vscode.dev"),
  type: "module",
  main: "./lib/git/git.js",
  types: "./lib/git/git.d.ts",
  exports: {
    ".": {
      types: "./lib/git/git.d.ts",
      default: "./lib/git/git.js",
    },
  },
  files: ["lib/api.d.ts", "lib/git/*.js", "lib/git/*.d.ts"],
  publishConfig: { access: "public" },
  dependencies: { "isomorphic-git": extension.dependencies["isomorphic-git"] },
};

await Promise.all([
  writeFile(new URL("package.json", output), JSON.stringify(manifest, null, 2) + "\n"),
  copyFile(new URL("LICENSE", root), new URL("LICENSE", output)),
  copyFile(new URL("docs/npm.md", root), new URL("README.md", output)),
]);
