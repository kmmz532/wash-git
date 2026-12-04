# Wash Git
[English](README.md) | 日本語

[Wash](https://github.com/kmmz532/vscode-wash)のターミナルに `git` コマンドを追加するVS Code拡張機能<br />
Gitを導入していない環境や、Web版（vscode.dev）でローカルフォルダーを開いた環境で、ローカルのリポジトリを操作できる。Gitのインストールは不要


- https://marketplace.visualstudio.com/items?itemName=kmmz1127.wash-git
- https://open-vsx.org/extension/kmmz1127/wash-git

<img width="788" height="339" alt="image" src="https://github.com/user-attachments/assets/faef3439-66db-47e5-882f-75aa6a412374" />

## 使い方
1. この拡張機能をインストールする。Wash（`kmmz1127.vscode-wash`）も同時にインストールされる
2. ターミナルのプロファイル一覧、またはコマンドパレットの `Wash: Open Terminal` からWashのターミナルを開く
3. プロジェクトのフォルダーで `git` コマンドを実行する

```sh
git init
git config user.name "Your Name"
git config user.email "you@example.com"
git add .
git commit -m "First commit"
```

コミットには作者の名前とメールアドレスが必要。リポジトリごとに `git config` で設定するか、環境変数 `GIT_AUTHOR_NAME`、`GIT_AUTHOR_EMAIL` で指定する。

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

## 制限
- ブラウザによっては、VS Code for the Web で開いたローカルフォルダーの `.git` に書き込めない場合があります。初期化が拒否された場合は、ローカル端末で `git init` を実行してください。初期化後も、リポジトリ設定の変更などはブラウザの制限を受ける場合があります。
- `clone`、`fetch`、`pull`、`push` などのリモート操作には対応しない。GitHubのリポジトリは、Web版のGitHub Repositories拡張で操作する
- `git config --global` には対応しない
- `merge`、`rebase`、`stash` には対応しない
- シンボリックリンクは扱えない

## バグ報告、要望
- https://github.com/kmmz532/wash-git/issues

開発者向けドキュメントは [docs/README.md](docs/README.md) を参照。

## License
- MIT
