// git コマンド。WashApiのコマンドの型だけを利用し、VS Codeの実行時APIには依存しない。
import git, { STAGE, TREE, type PromiseFsClient, type WalkerEntry } from "isomorphic-git";
import type { ExecResult, WashCommand, WashCommandContext } from "../api.js";
import { unifiedDiff } from "./diff.js";
import { createFsClient } from "./fs-client.js";

const USAGE = `usage: git <command> [<args>]

Supported commands:
   init       Create an empty Git repository
   status     Show the working tree status
   add        Add file contents to the index
   rm         Remove files from the working tree and from the index
   restore    Restore working tree files, or unstage with --staged
   reset      Unstage files
   commit     Record changes to the repository
   log        Show commit logs
   diff       Show changes between the index and the working tree, or with --cached
   branch     List, create, or delete branches
   switch     Switch branches
   checkout   Switch branches
   config     Get and set repository options

Remote operations (clone, fetch, pull, push) are not supported.
`;

const COMMANDS = ["init", "status", "add", "rm", "restore", "reset", "commit", "log", "diff", "branch", "switch", "checkout", "config", "help", "version"];

class GitError extends Error {
  constructor(message: string, readonly exitCode = 128) {
    super(message);
  }
}

interface Repo {
  fs: PromiseFsClient;
  dir: string;
  /** cwd を基準にしたパスを、リポジトリのルートからの相対パスに変換する。 */
  relative(path: string): string;
  /** リポジトリのルートからの相対パスを、cwd を基準にした表示用のパスに変換する。 */
  display(path: string): string;
}

export function createGitCommand(): WashCommand {
  return {
    name: "git",
    description: "Version control for local repositories",
    run: (args, ctx) => runGit(args, ctx),
    async complete(args, ctx) {
      const current = args.at(-1) ?? "";
      if (args.length === 1) return COMMANDS.filter((name) => name.startsWith(current));
      if (["switch", "checkout", "branch"].includes(args[0]) && !current.startsWith("-")) {
        try {
          const repo = await openRepo(ctx);
          return (await git.listBranches({ fs: repo.fs, dir: repo.dir })).filter((name) => name.startsWith(current));
        } catch {
          return [];
        }
      }
      throw new Error("use path completion");
    },
  };
}

function normalize(path: string): string {
  const parts: string[] = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return "/" + parts.join("/");
}

function absolute(ctx: WashCommandContext, path: string): string {
  return normalize(path.startsWith("/") ? path : `${ctx.cwd}/${path}`);
}

async function openRepo(ctx: WashCommandContext): Promise<Repo> {
  const fs = createFsClient(ctx.fs);
  let dir: string;
  try {
    dir = await git.findRoot({ fs, filepath: absolute(ctx, ".") });
  } catch {
    throw new GitError("fatal: not a git repository (or any of the parent directories): .git");
  }
  const cwd = absolute(ctx, ".");
  const relative = (path: string) => {
    const full = absolute(ctx, path);
    if (full === dir) return ".";
    if (!full.startsWith(dir === "/" ? "/" : dir + "/")) throw new GitError(`fatal: ${path}: '${path}' is outside repository at '${dir}'`);
    return full.slice(dir === "/" ? 1 : dir.length + 1);
  };
  const display = (path: string) => {
    const full = normalize(`${dir}/${path}`);
    const base = cwd === "/" ? "" : cwd;
    if (full.startsWith(base + "/")) return full.slice(base.length + 1);
    // cwd より上のファイルは ../ を付けて示す。
    const from = base.split("/").filter(Boolean);
    const to = full.split("/").filter(Boolean);
    let common = 0;
    while (common < from.length && common < to.length && from[common] === to[common]) common++;
    return [...Array(from.length - common).fill(".."), ...to.slice(common)].join("/");
  };
  return { fs, dir, relative, display };
}

async function runGit(args: string[], ctx: WashCommandContext): Promise<ExecResult> {
  const [command, ...rest] = args;
  try {
    switch (command) {
      case undefined:
      case "help":
      case "--help":
      case "-h":
        return { stdout: USAGE, stderr: "", exitCode: command === undefined ? 1 : 0 };
      case "version":
      case "--version":
        return { stdout: `git version isomorphic-git ${git.version()} (wash-git)\n`, stderr: "", exitCode: 0 };
      case "init":
        return await init(rest, ctx);
      case "clone":
      case "fetch":
      case "pull":
      case "push":
      case "remote":
        throw new GitError(`git: '${command}' is not supported in Wash. Use the Source Control view or GitHub for remote operations.`, 1);
    }
    const repo = await openRepo(ctx);
    switch (command) {
      case "status": return await status(rest, repo);
      case "add": return await add(rest, repo);
      case "rm": return await rm(rest, repo);
      case "restore": return await restore(rest, repo);
      case "reset": return await reset(rest, repo);
      case "commit": return await commit(rest, repo, ctx);
      case "log": return await log(rest, repo);
      case "diff": return await diff(rest, repo);
      case "branch": return await branch(rest, repo);
      case "switch":
      case "checkout": return await checkout(command, rest, repo);
      case "config": return await config(rest, repo);
      default:
        throw new GitError(`git: '${command}' is not a git command. See 'git help'.`, 1);
    }
  } catch (error) {
    if (error instanceof GitError) return { stdout: "", stderr: error.message + "\n", exitCode: error.exitCode };
    return { stdout: "", stderr: `fatal: ${error instanceof Error ? error.message : String(error)}\n`, exitCode: 128 };
  }
}

function ok(stdout = ""): ExecResult {
  return { stdout, stderr: "", exitCode: 0 };
}

/** -m などの値を取るオプションと、それ以外の引数を分ける。 */
function parse(args: string[], withValue: string[] = []): { flags: Set<string>; values: Map<string, string[]>; rest: string[] } {
  const flags = new Set<string>();
  const values = new Map<string, string[]>();
  const rest: string[] = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === "--") {
      rest.push(...args.slice(index + 1));
      break;
    }
    const equals = arg.startsWith("--") ? arg.indexOf("=") : -1;
    const name = equals > 0 ? arg.slice(0, equals) : arg;
    if (withValue.includes(name)) {
      const value = equals > 0 ? arg.slice(equals + 1) : args[++index];
      if (value === undefined) throw new GitError(`error: switch '${name.replace(/^-+/, "")}' requires a value`, 129);
      values.set(name, [...(values.get(name) ?? []), value]);
    } else if (/^-[a-zA-Z]{2,}$/.test(arg)) {
      for (const char of arg.slice(1)) flags.add("-" + char);
    } else if (arg.startsWith("-") && arg !== "-") {
      flags.add(arg);
    } else {
      rest.push(arg);
    }
  }
  return { flags, values, rest };
}

async function init(args: string[], ctx: WashCommandContext): Promise<ExecResult> {
  const { values, rest } = parse(args, ["-b", "--initial-branch"]);
  const dir = absolute(ctx, rest[0] ?? ".");
  const fs = createFsClient(ctx.fs);
  const existed = await ctx.fs.stat(`${dir}/.git`).then(() => true, () => false);
  await ctx.fs.createDirectory(dir);
  const defaultBranch = values.get("-b")?.[0] ?? values.get("--initial-branch")?.[0] ?? "main";
  try {
    await git.init({ fs, dir, defaultBranch, noHooks: true });
  } catch (error) {
    if (error instanceof Error && "code" in error && ["EACCES", "EPERM", "EROFS", "EIO"].includes(String(error.code))) {
      throw new GitError(`fatal: ${error.message}\nhint: Git needs write access to .git metadata. If your browser restricts those writes, initialize the repository with Git in a local terminal.`);
    }
    throw error;
  }
  return ok(`${existed ? "Reinitialized existing" : "Initialized empty"} Git repository in ${dir === "/" ? "" : dir}/.git/\n`);
}

type Row = [string, 0 | 1, 0 | 1 | 2, 0 | 1 | 2 | 3];

async function matrix(repo: Repo, filepaths?: string[]): Promise<Row[]> {
  return await git.statusMatrix({ fs: repo.fs, dir: repo.dir, filepaths }) as Row[];
}

/** statusMatrix の1行を、git status --short の2文字に変換する。 */
function shortCode([, head, workdir, stage]: Row): string {
  if (head === 0 && workdir === 2 && stage === 0) return "??";
  const index = head === 0 ? (stage === 0 ? " " : "A") : stage === 0 ? "D" : stage === 1 ? " " : "M";
  let tree = " ";
  if (workdir === 0) tree = stage === 0 ? " " : "D";
  else if (stage === 0) tree = " ";
  else if (stage === 1 ? workdir === 2 : stage === 2 ? workdir === 1 : workdir !== 2 || stage === 3) tree = "M";
  return index + tree;
}

async function currentBranch(repo: Repo): Promise<string | undefined> {
  return (await git.currentBranch({ fs: repo.fs, dir: repo.dir })) ?? undefined;
}

async function hasCommits(repo: Repo): Promise<boolean> {
  return git.resolveRef({ fs: repo.fs, dir: repo.dir, ref: "HEAD" }).then(() => true, () => false);
}

async function status(args: string[], repo: Repo): Promise<ExecResult> {
  const { flags } = parse(args);
  const rows = (await matrix(repo)).map((row) => [row, shortCode(row)] as const).filter(([, code]) => code !== "  ");
  if (flags.has("-s") || flags.has("--short") || flags.has("--porcelain")) {
    return ok(rows.map(([row, code]) => `${code} ${repo.display(row[0])}\n`).join(""));
  }
  const branch = await currentBranch(repo);
  const lines = [branch ? `On branch ${branch}` : "HEAD detached"];
  if (!(await hasCommits(repo))) lines.push("", "No commits yet");
  const staged = rows.filter(([, code]) => code !== "??" && code[0] !== " ");
  const unstaged = rows.filter(([, code]) => code !== "??" && code[1] !== " ");
  const untracked = rows.filter(([, code]) => code === "??");
  const label = (char: string) => char === "A" ? "new file:   " : char === "D" ? "deleted:    " : "modified:   ";
  if (staged.length > 0) {
    lines.push("", "Changes to be committed:", '  (use "git restore --staged <file>..." to unstage)');
    lines.push(...staged.map(([row, code]) => `\t${label(code[0])}${repo.display(row[0])}`));
  }
  if (unstaged.length > 0) {
    lines.push("", "Changes not staged for commit:", '  (use "git add <file>..." to update what will be committed)', '  (use "git restore <file>..." to discard changes in working directory)');
    lines.push(...unstaged.map(([row, code]) => `\t${label(code[1])}${repo.display(row[0])}`));
  }
  if (untracked.length > 0) {
    lines.push("", "Untracked files:", '  (use "git add <file>..." to include in what will be committed)');
    lines.push(...untracked.map(([row]) => `\t${repo.display(row[0])}`));
  }
  if (rows.length === 0) lines.push((await hasCommits(repo)) ? "nothing to commit, working tree clean" : "\nnothing to commit (create/copy files and use \"git add\" to track)");
  else if (staged.length === 0) lines.push("", 'no changes added to commit (use "git add" and/or "git commit -a")');
  return ok(lines.join("\n") + "\n");
}

/** 引数のパスに一致する statusMatrix の行。"." やディレクトリはその配下すべてに一致する。 */
async function matching(repo: Repo, paths: string[]): Promise<Row[]> {
  const prefixes = paths.map(repo.relative);
  const rows = await matrix(repo);
  const matched = rows.filter(([file]) => prefixes.some((prefix) => prefix === "." || file === prefix || file.startsWith(prefix + "/")));
  for (const [index, prefix] of prefixes.entries()) {
    if (!matched.some(([file]) => prefix === "." || file === prefix || file.startsWith(prefix + "/"))) {
      throw new GitError(`fatal: pathspec '${paths[index]}' did not match any files`);
    }
  }
  return matched;
}

async function add(args: string[], repo: Repo): Promise<ExecResult> {
  const { flags, rest } = parse(args);
  const paths = flags.has("-A") || flags.has("--all") ? ["/" + repo.dir.replace(/^\//, "")] : rest;
  if (paths.length === 0) return { stdout: "", stderr: "Nothing specified, nothing added.\nhint: Maybe you wanted to say 'git add .'?\n", exitCode: 0 };
  for (const [file, , workdir] of await matching(repo, paths)) {
    if (workdir === 0) await git.remove({ fs: repo.fs, dir: repo.dir, filepath: file });
    else await git.add({ fs: repo.fs, dir: repo.dir, filepath: file });
  }
  return ok();
}

async function rm(args: string[], repo: Repo): Promise<ExecResult> {
  const { flags, rest } = parse(args);
  if (rest.length === 0) throw new GitError("usage: git rm [--cached] [-r] <file>...", 129);
  const cached = flags.has("--cached");
  const recursive = flags.has("-r");
  const lines: string[] = [];
  for (const path of rest) {
    const prefix = repo.relative(path);
    const files = (await git.listFiles({ fs: repo.fs, dir: repo.dir })).filter((file) => file === prefix || (recursive && file.startsWith(prefix + "/")));
    if (files.length === 0) {
      const directory = (await git.listFiles({ fs: repo.fs, dir: repo.dir })).some((file) => file.startsWith(prefix + "/"));
      throw new GitError(directory ? `fatal: not removing '${path}' recursively without -r` : `fatal: pathspec '${path}' did not match any files`);
    }
    for (const file of files) {
      await git.remove({ fs: repo.fs, dir: repo.dir, filepath: file });
      if (!cached) await repo.fs.promises.unlink(`${repo.dir}/${file}`).catch(() => {});
      lines.push(`rm '${file}'\n`);
    }
  }
  return ok(lines.join(""));
}

async function unstage(repo: Repo, paths: string[]): Promise<void> {
  const files = paths.length === 0 ? (await matrix(repo)).map(([file]) => file) : (await matching(repo, paths)).map(([file]) => file);
  for (const file of files) await git.resetIndex({ fs: repo.fs, dir: repo.dir, filepath: file });
}

async function restore(args: string[], repo: Repo): Promise<ExecResult> {
  const { flags, rest } = parse(args);
  if (rest.length === 0) throw new GitError("fatal: you must specify path(s) to restore");
  if (flags.has("--staged") || flags.has("-S")) {
    await unstage(repo, rest);
    if (!flags.has("--worktree") && !flags.has("-W")) return ok();
  }
  const files = (await matching(repo, rest)).filter(([, head, , stage]) => head === 1 || stage !== 0).map(([file]) => file);
  if (files.length > 0) await git.checkout({ fs: repo.fs, dir: repo.dir, filepaths: files, force: true });
  return ok();
}

async function reset(args: string[], repo: Repo): Promise<ExecResult> {
  const { flags, rest } = parse(args);
  if (flags.has("--hard") || flags.has("--soft")) throw new GitError("fatal: only 'git reset [<path>...]' is supported", 1);
  await unstage(repo, rest.filter((arg) => arg !== "HEAD"));
  return ok();
}

async function author(repo: Repo, ctx: WashCommandContext): Promise<{ name: string; email: string }> {
  const name = ctx.env.GIT_AUTHOR_NAME || await git.getConfig({ fs: repo.fs, dir: repo.dir, path: "user.name" });
  const email = ctx.env.GIT_AUTHOR_EMAIL || await git.getConfig({ fs: repo.fs, dir: repo.dir, path: "user.email" });
  if (!name || !email) {
    throw new GitError(`Author identity unknown

*** Please tell me who you are.

Run

  git config user.email "you@example.com"
  git config user.name "Your Name"

to set your identity for this repository.

fatal: unable to auto-detect email address`);
  }
  return { name, email };
}

async function commit(args: string[], repo: Repo, ctx: WashCommandContext): Promise<ExecResult> {
  const { flags, values } = parse(args, ["-m", "--message"]);
  const messages = [...(values.get("-m") ?? []), ...(values.get("--message") ?? [])];
  if (messages.length === 0) throw new GitError("error: a commit message is required. Use git commit -m <message>.", 1);
  if (flags.has("-a") || flags.has("--all")) {
    for (const [file, head, workdir] of await matrix(repo)) {
      if (head === 0) continue;
      if (workdir === 0) await git.remove({ fs: repo.fs, dir: repo.dir, filepath: file });
      else await git.add({ fs: repo.fs, dir: repo.dir, filepath: file });
    }
  }
  const rows = await matrix(repo);
  const changed = rows.filter((row) => shortCode(row)[0] !== " " && shortCode(row) !== "??");
  if (changed.length === 0 && !flags.has("--allow-empty")) {
    const result = await status([], repo);
    return { stdout: result.stdout, stderr: "", exitCode: 1 };
  }
  const message = messages.join("\n\n");
  const identity = await author(repo, ctx);
  const root = !(await hasCommits(repo));
  const oid = await git.commit({ fs: repo.fs, dir: repo.dir, message, author: identity });
  const branch = (await currentBranch(repo)) ?? "HEAD";
  const summary = `${changed.length} file${changed.length === 1 ? "" : "s"} changed`;
  return ok(`[${branch}${root ? " (root-commit)" : ""} ${oid.slice(0, 7)}] ${message.split("\n")[0]}\n ${summary}\n`);
}

function formatDate(timestamp: number, offset: number): string {
  // isomorphic-gitの timezoneOffset は分単位で、UTCより東が負になる。
  const date = new Date((timestamp - offset * 60) * 1000);
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pad = (value: number) => String(value).padStart(2, "0");
  const sign = offset <= 0 ? "+" : "-";
  const zone = `${sign}${pad(Math.floor(Math.abs(offset) / 60))}${pad(Math.abs(offset) % 60)}`;
  return `${days[date.getUTCDay()]} ${months[date.getUTCMonth()]} ${date.getUTCDate()} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} ${date.getUTCFullYear()} ${zone}`;
}

async function log(args: string[], repo: Repo): Promise<ExecResult> {
  const { flags, values, rest } = parse(args, ["-n", "--max-count"]);
  let depth = Number(values.get("-n")?.[0] ?? values.get("--max-count")?.[0] ?? NaN);
  for (const flag of flags) if (/^-\d+$/.test(flag)) depth = Number(flag.slice(1));
  if (!(await hasCommits(repo))) {
    throw new GitError(`fatal: your current branch '${(await currentBranch(repo)) ?? "HEAD"}' does not have any commits yet`);
  }
  const commits = await git.log({ fs: repo.fs, dir: repo.dir, ref: rest[0] ?? "HEAD", depth: Number.isFinite(depth) ? depth : undefined });
  if (flags.has("--oneline")) {
    return ok(commits.map(({ oid, commit: entry }) => `${oid.slice(0, 7)} ${entry.message.split("\n")[0]}\n`).join(""));
  }
  return ok(commits.map(({ oid, commit: entry }) => [
    `commit ${oid}`,
    `Author: ${entry.author.name} <${entry.author.email}>`,
    `Date:   ${formatDate(entry.author.timestamp, entry.author.timezoneOffset)}`,
    "",
    ...entry.message.replace(/\n$/, "").split("\n").map((line) => "    " + line),
    "",
  ].join("\n")).join("\n"));
}

/** HEADまたはインデックスにある各ファイルの blob の oid。 */
async function blobs(repo: Repo, walker: ReturnType<typeof TREE>): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  await git.walk({
    fs: repo.fs,
    dir: repo.dir,
    trees: [walker],
    map: async (filepath: string, [entry]: Array<WalkerEntry | null>) => {
      if (!entry || filepath === ".") return true;
      if ((await entry.type()) === "blob") result.set(filepath, await entry.oid());
      return true;
    },
  });
  return result;
}

async function diff(args: string[], repo: Repo): Promise<ExecResult> {
  const { flags, rest } = parse(args);
  const cached = flags.has("--cached") || flags.has("--staged");
  const rows = rest.length > 0 ? await matching(repo, rest) : await matrix(repo);
  const read = async (oid: string | undefined) => oid ? (await git.readBlob({ fs: repo.fs, dir: repo.dir, oid })).blob : undefined;
  const index = await blobs(repo, STAGE());
  const head = cached && await hasCommits(repo) ? await blobs(repo, TREE({ ref: "HEAD" })) : new Map<string, string>();
  const output: string[] = [];
  for (const row of rows) {
    const code = shortCode(row);
    const [file] = row;
    if (cached) {
      if (code[0] === " " || code === "??") continue;
      output.push(unifiedDiff(file, await read(head.get(file)), await read(index.get(file))));
    } else {
      if (code[1] === " " || code === "??") continue;
      const next = row[2] === 0 ? undefined : new Uint8Array(await repo.fs.promises.readFile(`${repo.dir}/${file}`) as Uint8Array);
      output.push(unifiedDiff(file, await read(index.get(file)), next));
    }
  }
  return ok(output.join(""));
}

async function branch(args: string[], repo: Repo): Promise<ExecResult> {
  const { flags, rest } = parse(args);
  if (flags.has("-d") || flags.has("-D") || flags.has("--delete")) {
    if (rest.length === 0) throw new GitError("fatal: branch name required");
    const current = await currentBranch(repo);
    const force = flags.has("-D");
    const lines: string[] = [];
    for (const name of rest) {
      if (name === current) throw new GitError(`error: cannot delete branch '${name}' used by worktree`, 1);
      const oid = await git.resolveRef({ fs: repo.fs, dir: repo.dir, ref: name }).catch(() => undefined);
      if (!oid) throw new GitError(`error: branch '${name}' not found`, 1);
      if (!force && current && await hasCommits(repo)) {
        const reachable = await git.log({ fs: repo.fs, dir: repo.dir, ref: current });
        if (!reachable.some(({ oid: commitOid }) => commitOid === oid)) {
          throw new GitError(`error: the branch '${name}' is not fully merged`, 1);
        }
      }
      await git.deleteBranch({ fs: repo.fs, dir: repo.dir, ref: name });
      lines.push(`Deleted branch ${name} (was ${oid.slice(0, 7)}).\n`);
    }
    return ok(lines.join(""));
  }
  if (rest.length > 0) {
    if (!(await hasCommits(repo))) throw new GitError(`fatal: not a valid object name: '${(await currentBranch(repo)) ?? "HEAD"}'`);
    await git.branch({ fs: repo.fs, dir: repo.dir, ref: rest[0], object: rest[1] });
    return ok();
  }
  const current = await currentBranch(repo);
  const names = await git.listBranches({ fs: repo.fs, dir: repo.dir });
  return ok(names.map((name) => `${name === current ? "*" : " "} ${name}\n`).join(""));
}

async function checkout(command: string, args: string[], repo: Repo): Promise<ExecResult> {
  const create = command === "switch" ? ["-c", "--create"] : ["-b"];
  const { values, rest } = parse(args, create);
  const created = create.map((flag) => values.get(flag)?.[0]).find(Boolean);
  if (created) {
    await git.branch({ fs: repo.fs, dir: repo.dir, ref: created, object: rest[0], checkout: true });
    return { stdout: "", stderr: `Switched to a new branch '${created}'\n`, exitCode: 0 };
  }
  const [target, ...paths] = rest;
  if (!target) throw new GitError(command === "switch" ? "fatal: missing branch or commit argument" : "fatal: you must specify a branch to checkout", 128);
  const branches = await git.listBranches({ fs: repo.fs, dir: repo.dir });
  if (command === "checkout" && (!branches.includes(target) || paths.length > 0)) {
    // git checkout <path> は作業ツリーの変更を取り消す。
    return restore(target === "--" ? paths : [target, ...paths], repo);
  }
  if (!branches.includes(target)) throw new GitError(`fatal: invalid reference: ${target}`);
  if ((await currentBranch(repo)) === target) return { stdout: "", stderr: `Already on '${target}'\n`, exitCode: 0 };
  // 変更が失われる場合は isomorphic-git が CheckoutConflictError を投げる。
  try {
    await git.checkout({ fs: repo.fs, dir: repo.dir, ref: target });
  } catch (error) {
    if (error instanceof Error && error.name === "CheckoutConflictError") {
      const files = (error as Error & { data?: { filepaths?: string[] } }).data?.filepaths ?? [];
      throw new GitError(`error: Your local changes to the following files would be overwritten by checkout:\n${files.map((file) => "\t" + file).join("\n")}\nPlease commit your changes or stash them before you switch branches.\nAborting`, 1);
    }
    throw error;
  }
  return { stdout: "", stderr: `Switched to branch '${target}'\n`, exitCode: 0 };
}

async function config(args: string[], repo: Repo): Promise<ExecResult> {
  const { flags, rest } = parse(args);
  if (flags.has("--global") || flags.has("--system")) {
    throw new GitError("error: only repository configuration is supported in Wash. Run git config without --global.", 1);
  }
  const [path, value] = rest;
  if (!path) throw new GitError("usage: git config <name> [<value>]", 129);
  if (value === undefined) {
    const current = await git.getConfig({ fs: repo.fs, dir: repo.dir, path });
    return current === undefined ? { stdout: "", stderr: "", exitCode: 1 } : ok(`${current}\n`);
  }
  await git.setConfig({ fs: repo.fs, dir: repo.dir, path, value });
  return ok();
}
