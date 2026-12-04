// WashFileSystemを、isomorphic-gitが要求するファイルシステム（FsClient）へ変換する。
import type { PromiseFsClient } from "isomorphic-git";
import type { WashFileSystem } from "../api.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function withCode(code: string, path: string): Error {
  return Object.assign(new Error(`${code}: ${path}`), { code });
}

/** isomorphic-gitが渡す "/repo/." などのパスを正規化する。 */
function normalize(path: string): string {
  const parts: string[] = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return "/" + parts.join("/");
}

export function createFsClient(raw: WashFileSystem): PromiseFsClient {
  const fs: WashFileSystem = {
    readOnly: raw.readOnly,
    stat: (path) => raw.stat(normalize(path)),
    chmod: raw.chmod && ((path, mode) => raw.chmod!(normalize(path), mode)),
    readFile: (path) => raw.readFile(normalize(path)),
    writeFile: (path, data) => raw.writeFile(normalize(path), data),
    readDirectory: (path) => raw.readDirectory(normalize(path)),
    createDirectory: (path) => raw.createDirectory(normalize(path)),
    delete: (path, options) => raw.delete(normalize(path), options),
    rename: (from, to) => raw.rename(normalize(from), normalize(to)),
  };
  const stat = async (path: string) => {
    const entry = await fs.stat(path);
    const directory = entry.type === "directory";
    const mtimeMs = entry.mtime.getTime();
    return {
      type: directory ? "dir" : "file",
      mode: directory ? 0o40755 : (entry.mode ?? 0o100644) | 0o100000,
      size: entry.size,
      ino: 0,
      mtimeMs,
      ctimeMs: mtimeMs,
      uid: 1,
      gid: 1,
      dev: 1,
      isFile: () => !directory,
      isDirectory: () => directory,
      isSymbolicLink: () => false,
    };
  };
  return {
    promises: {
      async readFile(path: string, options?: string | { encoding?: string }) {
        const bytes = await fs.readFile(path);
        const encoding = typeof options === "string" ? options : options?.encoding;
        return encoding ? decoder.decode(bytes) : bytes;
      },
      async writeFile(path: string, data: string | Uint8Array) {
        await fs.writeFile(path, typeof data === "string" ? encoder.encode(data) : data);
      },
      async unlink(path: string) {
        await fs.delete(path, { recursive: false });
      },
      async readdir(path: string) {
        return (await fs.readDirectory(path)).map(([name]) => name);
      },
      async mkdir(path: string) {
        // isomorphic-gitは、既に存在する場合の EEXIST を前提に処理する。
        const exists = await fs.stat(path).then(() => true, () => false);
        if (exists) throw withCode("EEXIST", path);
        await fs.createDirectory(path);
      },
      async rmdir(path: string) {
        await fs.delete(path, { recursive: false });
      },
      stat,
      lstat: stat,
      async readlink(path: string) {
        throw withCode("ENOENT", path);
      },
      async symlink(_target: string, path: string) {
        throw withCode("EACCES", path);
      },
      async chmod(path: string, mode: number) {
        await fs.chmod?.(path, mode & 0o777);
      },
    },
  };
}
