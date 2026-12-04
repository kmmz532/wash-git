# Wash Git for npm

```sh
npm install @kmmz1127/wash @kmmz1127/wash-git
```

```js
import { createJustBashShell } from "@kmmz1127/wash";
import { createGitCommand } from "@kmmz1127/wash-git";

const shell = await createJustBashShell({ commands: [createGitCommand()] });
await shell.exec("git init");
const { stdout } = await shell.exec("git status");
console.log(stdout);
```

Git operations use the Wash shell's filesystem. See the [command list and limitations](https://github.com/kmmz532/wash-git#supported-commands).

## Packaging

Run `npm run pack:npm` from the repository root to build the npm tarball. Publish that tarball with `npm publish ./kmmz1127-wash-git-<version>.tgz --access public`.
