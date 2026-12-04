# Wash Git

[Wash](https://github.com/kmmz532/vscode-wash)のターミナルに `git` コマンドを追加するVS Code拡張機能です。`git` を導入していない環境や、VS Code for the Webでローカルフォルダーを開いた環境で、ローカルのリポジトリを操作できます。

Git本体の代わりに [isomorphic-git](https://isomorphic-git.org/) を使用します。インストールすると、依存先のWash（`kmmz1127.vscode-wash`）も導入されます。

## 対応するコマンド

| コマンド | 内容 |
| --- | --- |
| `git init [-b <branch>] [<dir>]` | リポジトリを作成する。既定のブランチは `main` |
| `git status [-s]` | 作業ツリーの状態を表示する |
| `git add <path>...`、`git add -A` | 変更をインデックスに追加する。削除したファイルも反映する |
| `git rm [--cached] [-r] <path>...` | ファイルを削除し、インデックスから除く |
| `git restore [--staged] <path>...` | 作業ツリーの変更を取り消す。`--staged` ではインデックスから除く |
| `git reset [<path>...]` | インデックスから除く |
| `git commit -m <message> [-a]` | コミットする |
| `git log [--oneline] [-n <count>]` | コミットの履歴を表示する |
| `git diff [--cached] [<path>...]` | 差分を表示する |
| `git branch [<name>]`、`git branch -d <name>` | ブランチを一覧表示・作成・削除する |
| `git switch [-c] <branch>`、`git checkout [-b] <branch>` | ブランチを切り替える |
| `git config <name> [<value>]` | リポジトリの設定を取得・変更する |

コミットには作者の名前とメールアドレスが必要です。リポジトリごとに `git config user.name` と `git config user.email` で設定するか、環境変数 `GIT_AUTHOR_NAME`、`GIT_AUTHOR_EMAIL` で指定します。

## 制約

- `clone`、`fetch`、`pull`、`push` などのリモート操作には対応していません。GitHubのリポジトリは、VS Code for the WebでGitHub Repositories拡張を使用して操作してください。
- `git config --global` には対応していません。
- `merge`、`rebase`、`stash` には対応していません。
- シンボリックリンクは扱えません。

## 開発

```sh
npm ci
npm test
npm run build
```

`src/git/` はWashApiの型だけを参照し、VS Codeの実行時APIに依存しません。`src/extension.ts` は、コマンドをWashへ登録する処理だけを持ちます。`src/api.ts` はvscode-washの同名のファイルを複製したものです。

## ライセンス

MIT
