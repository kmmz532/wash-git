# Wash Git
English | [日本語](README.ja.md)

Adds a `git` command to the [Wash](https://github.com/kmmz532/vscode-wash) terminal.<br />
Use it to work with local repositories where Git is not installed, or in VSCode for Web (vscode.dev) with a local folder open. No Git installation is required.

- https://marketplace.visualstudio.com/items?itemName=kmmz1127.wash-git
- https://open-vsx.org/extension/kmmz1127/wash-git

<img width="788" height="339" alt="image" src="https://github.com/user-attachments/assets/faef3439-66db-47e5-882f-75aa6a412374" />

## Usage
1. Install this extension. Wash (`kmmz1127.vscode-wash`) is installed with it
2. Open a Wash terminal from the terminal profile list, or run `Wash: Open Terminal` from the Command Palette
3. Run `git` commands in the folder of your project

```sh
git init
git config user.name "Your Name"
git config user.email "you@example.com"
git add .
git commit -m "First commit"
```

A commit needs an author name and email address. Set them for each repository with `git config`, or with the `GIT_AUTHOR_NAME` and `GIT_AUTHOR_EMAIL` environment variables.

## Supported commands
| Command | Description |
| --- | --- |
| `git init [-b <branch>] [<dir>]` | Create a repository. The default branch is `main` |
| `git status [-s]` | Show the working tree status |
| `git add <path>...`, `git add -A` | Add changes to the index, including deleted files |
| `git rm [--cached] [-r] <path>...` | Remove files from the working tree and the index |
| `git restore [--staged] <path>...` | Discard changes in the working tree, or unstage with `--staged` |
| `git reset [<path>...]` | Unstage files |
| `git commit -m <message> [-a]` | Record changes |
| `git log [--oneline] [-n <count>]` | Show the commit history |
| `git diff [--cached] [<path>...]` | Show changes |
| `git branch [<name>]`, `git branch -d <name>` | List, create, or delete branches |
| `git switch [-c] <branch>`, `git checkout [-b] <branch>` | Switch branches |
| `git config <name> [<value>]` | Get or set repository options |

## Limitations
- Some browsers restrict writes to `.git` in local folders opened in VS Code for the Web. If initialization is blocked, run `git init` in a local terminal. The browser may still restrict operations such as changing repository configuration.
- Remote operations such as `clone`, `fetch`, `pull`, and `push` are not supported. For GitHub repositories, use the GitHub Repositories extension in VSCode for Web
- `git config --global` is not supported
- `merge`, `rebase`, and `stash` are not supported
- Symbolic links are not supported

## Bug reports and feature requests
- https://github.com/kmmz532/wash-git/issues

For developers, see [docs/README.md](docs/README.md).

## License
- MIT
