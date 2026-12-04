import * as vscode from "vscode";
import type { WashCommand } from "./api";
import { createGitCommand } from "./git/git";

// WashApiの型。vscode-washの src/api.ts を複製したもの。変更する場合はvscode-wash側を先に更新する。
// 仕様はvscode-washの docs/api.md を参照。

/** 他の拡張機能へ公開するAPI。vscode.extensions.getExtension("kmmz1127.vscode-wash") の activate() で取得する。 */
interface WashApi {
  /** APIの版。機能を追加するたびに1つ増やす。 */
  readonly version: number;
  /** コマンドを登録する。開いているターミナルにも次の入力行から反映する。名前が重複または不正な場合はエラーを投げる。 */
  registerCommand(command: WashCommand): vscode.Disposable;
  /**
   * 既定の別名を登録する。expansion が undefined を返す間は無効とする。名前が重複または不正な場合はエラーを投げる。
   * 同名の別名やコマンドがターミナルに既にある場合、そのターミナルには別名を作らない。
   */
  registerAlias(name: string, expansion: () => string | undefined): vscode.Disposable;
}

/** Washに git コマンドを登録する。登録以外の処理は src/git に置き、VS Codeに依存させない。 */
export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const api = await vscode.extensions.getExtension<WashApi>("kmmz1127.vscode-wash")?.activate();
  if (!api) throw new Error("Wash (kmmz1127.vscode-wash) is not installed.");
  context.subscriptions.push(api.registerCommand(createGitCommand()));
}
