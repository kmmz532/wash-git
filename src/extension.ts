import * as vscode from "vscode";
import type { WashApi } from "./api";
import { createGitCommand } from "./git/git";

/** Washに git コマンドを登録する。登録以外の処理は src/git に置き、VS Codeに依存させない。 */
export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const api = await vscode.extensions.getExtension<WashApi>("kmmz1127.vscode-wash")?.activate();
  if (!api) throw new Error("Wash (kmmz1127.vscode-wash) is not installed.");
  context.subscriptions.push(api.registerCommand(createGitCommand()));
}
