// VS Code for the Webにvscode-washと本拡張を読み込み、Washのターミナルから git を実行する。
import * as vscode from "vscode";

const DONE = "WASH_GIT_DONE";

/** Washのターミナルで1行を実行し、DONE が表示されるまでの出力を返す。 */
async function runInTerminal(line: string): Promise<string> {
  let terminal: vscode.Terminal | undefined;
  let output: vscode.Disposable | undefined;
  let opened: vscode.Disposable | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let seen = "";
  try {
    const result = new Promise<string>((resolve, reject) => {
      timeout = setTimeout(() => reject(new Error(`No completion marker: ${JSON.stringify(seen)}`)), 20000);
      opened = vscode.window.onDidOpenTerminal((candidate) => {
        if (candidate.name !== "Wash") return;
        const pty = (candidate.creationOptions as vscode.ExtensionTerminalOptions).pty;
        if (!pty?.handleInput) return;
        terminal = candidate;
        let submitted = false;
        output = pty.onDidWrite((data) => {
          seen += data;
          if (submitted && seen.includes(DONE + "\r\n")) resolve(seen);
          if (!submitted && data.includes("$ ")) {
            submitted = true;
            pty.handleInput!(line + "; echo " + DONE + "\r");
          }
        });
      });
    });
    const [text] = await Promise.all([result, vscode.commands.executeCommand("wash.openTerminal")]);
    return text;
  } finally {
    clearTimeout(timeout);
    opened?.dispose();
    output?.dispose();
    terminal?.dispose();
  }
}

export async function run(): Promise<void> {
  await vscode.extensions.getExtension("kmmz1127.wash-git")!.activate();
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) throw new Error("Expected a workspace folder.");
  const name = `wash-git-${Date.now()}`;
  try {
    const text = await runInTerminal([
      `mkdir ${name} && cd ${name}`,
      "git init",
      "git config user.name Test && git config user.email test@example.invalid",
      "echo hello > a.txt && git add a.txt && git commit -m first",
      "echo more >> a.txt && git status -s && git diff",
      "git commit -a -m second && git log --oneline",
    ].join(" && "));
    for (const expected of ["Initialized empty Git repository", "] first", " M a.txt", "+more", "second\r\n"]) {
      if (!text.includes(expected)) throw new Error(`Missing ${JSON.stringify(expected)} in ${JSON.stringify(text)}`);
    }
    // ワークスペースのフォルダーに実際のリポジトリが作られたことを確認する。
    const head = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(folder.uri, name, ".git", "HEAD"));
    if (new TextDecoder().decode(head).trim() !== "ref: refs/heads/main") throw new Error("Unexpected .git/HEAD");
  } finally {
    await vscode.workspace.fs.delete(vscode.Uri.joinPath(folder.uri, name), { recursive: true }).then(undefined, () => {});
  }
  console.log("WASH_GIT_WEB_OK");
}
