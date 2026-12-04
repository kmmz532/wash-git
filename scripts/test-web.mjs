// vscode-washを用意し、本拡張と合わせてVS Code for the Webでテストする。
// WASH_EXTENSION_PATH にビルド済みのvscode-washのフォルダーを指定すると、取得とビルドを省略する。
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const cache = join(root, ".wash-test");
const run = (command, args, cwd) => execFileSync(command, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });

let wash = process.env.WASH_EXTENSION_PATH;
if (!wash) {
  wash = join(cache, "vscode-wash");
  if (!existsSync(wash)) {
    run("git", ["clone", "--depth=1", "--recurse-submodules", "--shallow-submodules", "https://github.com/kmmz532/vscode-wash.git", wash], root);
  }
  // vscode-washはサブモジュールのwashをソースのまま取り込むため、washの依存も入れる。
  run("npm", ["ci", "--ignore-scripts"], join(wash, "wash"));
  run("npm", ["ci", "--ignore-scripts"], wash);
  run("npm", ["run", "build"], wash);
}

// --extensionPath には、拡張機能のフォルダーを含むフォルダーを渡す。
const extensions = join(cache, "extensions");
rmSync(extensions, { recursive: true, force: true });
mkdirSync(join(extensions, "vscode-wash"), { recursive: true });
for (const entry of ["package.json", "dist"]) cpSync(join(wash, entry), join(extensions, "vscode-wash", entry), { recursive: true });

const workspace = join(root, ".vscode-test-workspace");
mkdirSync(workspace, { recursive: true });
run("npx", [
  "vscode-test-web", "--port=3020", "--headless", "--browserType=chromium",
  "--extensionDevelopmentPath=.", `--extensionPath=${extensions}`, "--extensionTestsPath=dist/test.js", workspace,
], root);
