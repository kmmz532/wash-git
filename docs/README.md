# 開発者向けドキュメント

## 構成

| パス | 内容 |
| --- | --- |
| `src/extension.ts` | Washの `WashApi` で `git` コマンドを登録する |
| `src/git/git.ts` | 各サブコマンドの処理 |
| `src/git/diff.ts` | 行単位の差分 |
| `src/git/fs-client.ts` | Washのファイルシステムを、`isomorphic-git` が要求するファイルシステムに変換する |
| `src/api.ts` | vscode-washの `src/api.ts` の複製。変更する場合はvscode-wash側を先に更新する |
| `src/shims/buffer.ts` | `isomorphic-git` が参照するBufferを、ブラウザ向けのビルドに注入する |

`src/git/` はWashApiの型だけを参照し、VS Codeの実行時APIに依存しない。ファイル操作はWashのコマンドが受け取る `ctx.fs` で行うため、Washのマウントと読み取り専用の設定に従う。

## 開発

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run test:web
```

`npm test` は、メモリ上のファイルシステムでコマンドを実行して確認する。

`npm run test:web` は、VS Code for the Webにvscode-washと本拡張を読み込み、Washのターミナルから `git` を実行して確認する。vscode-washはGitHubから取得してビルドする。環境変数 `WASH_EXTENSION_PATH` にビルド済みのvscode-washのフォルダーを指定すると、取得とビルドを省略する。

CIでは型チェック、テスト、ビルド、`npm run test:web` を実行する。
