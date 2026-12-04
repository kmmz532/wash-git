// ビルドしたバンドルに含まれるパッケージのライセンスを THIRD_PARTY_NOTICES にまとめる。
//   npm run build && node scripts/notices.mjs
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const map = JSON.parse(readFileSync(join(root, "dist/extension.js.map"), "utf8"));
const names = new Set();
for (const source of map.sources) {
  const match = source.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/);
  if (match) names.add(match[1]);
}

const sections = [];
for (const name of [...names].sort()) {
  const directory = join(root, "node_modules", name);
  const pkg = JSON.parse(readFileSync(join(directory, "package.json"), "utf8"));
  const { version, license } = pkg;
  const file = readdirSync(directory).find((entry) => /^(licen[cs]e|copying)([.-]|$)/i.test(entry));
  let text;
  if (file) {
    text = readFileSync(join(directory, file), "utf8").trim();
  } else if (name === "clean-git-ref" && license === "Apache-2.0") {
    // ライセンスファイルを同梱しないパッケージは、著作者の表示とApache License 2.0の全文を記載する。
    const author = typeof pkg.author === "string" ? pkg.author.replace(/\s*<[^>]*>/, "") : pkg.author?.name;
    text = `Author: ${author}

${readFileSync(join(root, "node_modules/typescript/LICENSE"), "utf8").trim()}`;
  } else if (name === "diff3") {
    // diff3 ships its MIT terms in the source headers.
    const diff3 = readFileSync(join(directory, "diff3.js"), "utf8").match(/^(?:\/\/[^\r\n]*\r?\n)+/)?.[0];
    const onp = readFileSync(join(directory, "onp.js"), "utf8").match(/^\/\*([\s\S]*?)\*\//)?.[1];
    if (!diff3?.includes("Permission is hereby granted") || !onp?.includes("Permission is hereby granted")) {
      throw new Error("Could not read the MIT license headers for diff3");
    }
    text = [diff3.replace(/^\/\/ ?/gm, "").trim(), onp.replace(/^ *\* ?/gm, "").trim()].join("\n\n");
  } else {
    throw new Error(`No license file for ${name}`);
  }
  sections.push(`${"=".repeat(72)}\n${name} ${version} (${license})\n${"=".repeat(72)}\n\n${text}\n`);
}
const header = "Third-party notices for the wash-git browser extension\n\nThe browser bundle includes the components below.\n\n";
writeFileSync(join(root, "THIRD_PARTY_NOTICES"), header + sections.join("\n"));
console.log(`Wrote notices for ${sections.length} packages.`);
