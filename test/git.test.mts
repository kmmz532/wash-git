import assert from "node:assert/strict";
import { test } from "node:test";
import type { WashCommandContext, WashFileSystem, WashFileType } from "../src/api.ts";
import { createGitCommand } from "../src/git/git.ts";

/** テスト用のメモリ上のファイルシステム。パスは絶対パスで受け取る。 */
function memoryFs(): WashFileSystem {
  const files = new Map<string, Uint8Array>();
  const times = new Map<string, number>();
  let clock = 1000;
  const dirs = new Set(["/"]);
  const fail = (code: string) => Object.assign(new Error(code), { code });
  const parent = (path: string) => path.slice(0, path.lastIndexOf("/")) || "/";
  return {
    async stat(path) {
      if (dirs.has(path)) return { type: "directory", size: 0, mtime: new Date(0) };
      const data = files.get(path);
      if (!data) throw fail("ENOENT");
      return { type: "file", size: data.length, mtime: new Date(times.get(path) ?? 0) };
    },
    async readFile(path) {
      const data = files.get(path);
      if (!data) throw fail(dirs.has(path) ? "EISDIR" : "ENOENT");
      return data;
    },
    async writeFile(path, data) {
      if (!dirs.has(parent(path))) throw fail("ENOENT");
      files.set(path, data);
      times.set(path, clock += 1000);
    },
    async readDirectory(path) {
      if (!dirs.has(path)) throw fail("ENOENT");
      const prefix = path === "/" ? "/" : path + "/";
      const entries: [string, WashFileType][] = [];
      for (const dir of dirs) if (dir !== path && parent(dir) === path) entries.push([dir.slice(prefix.length), "directory"]);
      for (const file of files.keys()) if (parent(file) === path) entries.push([file.slice(prefix.length), "file"]);
      return entries;
    },
    async createDirectory(path) {
      for (let current = path; current !== "/"; current = parent(current)) dirs.add(current);
    },
    async delete(path) {
      if (!files.delete(path) && !dirs.delete(path)) throw fail("ENOENT");
    },
    async rename(from, to) {
      const data = files.get(from);
      if (!data) throw fail("ENOENT");
      files.delete(from);
      files.set(to, data);
      times.set(to, clock += 1000);
    },
  };
}

function setup() {
  const fs = memoryFs();
  const command = createGitCommand();
  const env = { GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@example.invalid" };
  const git = async (line: string, cwd = "/repo") => {
    const ctx = { fs, cwd, env, stdin: "", exec: async () => ({ stdout: "", stderr: "", exitCode: 0 }), toUri: () => undefined } as unknown as WashCommandContext;
    return command.run(line.split(" "), ctx);
  };
  const write = (path: string, text: string) => fs.writeFile(path, new TextEncoder().encode(text));
  return { fs, git, write };
}

test("records commits and reports status relative to the working directory", async () => {
  const { fs, git, write } = setup();
  await fs.createDirectory("/repo/sub");
  assert.match((await git("init")).stdout, /Initialized empty Git repository in \/repo\/\.git\//);
  await write("/repo/a.txt", "a\nb\n");
  await write("/repo/sub/x.txt", "x\n");
  assert.equal((await git("status -s")).stdout, "?? a.txt\n?? sub/x.txt\n");
  await git("add .");
  assert.match((await git("commit -m first")).stdout, /^\[main \(root-commit\) [0-9a-f]{7}\] first\n 2 files changed\n$/);
  await write("/repo/a.txt", "a\nB\n");
  assert.equal((await git("status -s", "/repo/sub")).stdout, " M ../a.txt\n");
  assert.equal((await git("diff")).stdout, "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1,2 +1,2 @@\n a\n-b\n+B\n");
  await git("commit -a -m second");
  assert.match((await git("log --oneline")).stdout, /^[0-9a-f]{7} second\n[0-9a-f]{7} first\n$/);
});

test("switches branches and restores files", async () => {
  const { fs, git, write } = setup();
  await fs.createDirectory("/repo");
  await git("init");
  await write("/repo/a.txt", "main\n");
  await git("add a.txt");
  await git("commit -m first");
  assert.equal((await git("switch -c topic")).exitCode, 0);
  await write("/repo/a.txt", "topic\n");
  await git("commit -a -m topic");
  assert.equal((await git("branch")).stdout, "  main\n* topic\n");
  await git("switch main");
  assert.equal(new TextDecoder().decode(await fs.readFile("/repo/a.txt")), "main\n");
  await write("/repo/a.txt", "dirty\n");
  await git("restore a.txt");
  assert.equal(new TextDecoder().decode(await fs.readFile("/repo/a.txt")), "main\n");
});

test("initializes without creating a hooks directory", async () => {
  const { fs, git } = setup();
  const createDirectory = fs.createDirectory;
  fs.createDirectory = async (path) => {
    if (path.endsWith("/.git/hooks")) {
      throw Object.assign(new Error("hooks directory blocked"), { code: "EIO" });
    }
    await createDirectory(path);
  };
  const result = await git("init");
  assert.equal(result.exitCode, 0, result.stderr);
  assert.match((await git("status")).stdout, /^On branch main/);
});

test("explains when the filesystem rejects writes to Git metadata", async () => {
  const { fs, git } = setup();
  fs.writeFile = async (path) => {
    throw Object.assign(new Error(`EIO: cannot write ${path}`), { code: "EIO" });
  };
  const result = await git("init");
  assert.equal(result.exitCode, 128);
  assert.match(result.stderr, /\.git\/config/);
  assert.match(result.stderr, /initialize the repository with Git in a local terminal/);
});

test("explains unsupported and invalid uses", async () => {
  const { fs, git } = setup();
  await fs.createDirectory("/repo");
  assert.equal((await git("status")).exitCode, 128);
  assert.match((await git("push")).stderr, /not supported in Wash/);
  await git("init");
  assert.match((await git("frobnicate")).stderr, /is not a git command/);
});


test("refuses to delete an unmerged branch unless forced", async () => {
  const { fs, git, write } = setup();
  await fs.createDirectory("/repo");
  await git("init");
  await write("/repo/a.txt", "base\\n");
  await git("add a.txt");
  await git("commit -m base");
  await git("switch -c topic");
  await write("/repo/a.txt", "topic\\n");
  await git("commit -a -m topic");
  await git("switch main");

  const refused = await git("branch -d topic");
  assert.equal(refused.exitCode, 1);
  assert.match(refused.stderr, /not fully merged/);
  assert.deepEqual((await git("branch")).stdout, "  main\\n  topic\\n");

  const forced = await git("branch -D topic");
  assert.equal(forced.exitCode, 0, forced.stderr);
  assert.deepEqual((await git("branch")).stdout, "* main\\n");
});
