// 行単位の差分を unified 形式で作る。

const CONTEXT = 3;
/** これを超える組み合わせの比較は行わず、差分があることだけを示す。 */
const LIMIT = 4_000_000;

type Edit = { kind: " " | "-" | "+"; text: string };

function splitLines(text: string): string[] {
  if (text === "") return [];
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

function edits(a: string[], b: string[]): Edit[] | undefined {
  // 先頭と末尾の共通部分を除いてから、最長共通部分列で比較する。
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const n = endA - start;
  const m = endB - start;
  if (n * m > LIMIT) return undefined;
  const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i][j] = a[start + i] === b[start + j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const result: Edit[] = a.slice(0, start).map((text) => ({ kind: " ", text }));
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[start + i] === b[start + j]) {
      result.push({ kind: " ", text: a[start + i] });
      i++;
      j++;
    } else if (i < n && (j >= m || table[i + 1][j] >= table[i][j + 1])) {
      // gitと同じく、置き換えでは削除行を追加行より先に示す。
      result.push({ kind: "-", text: a[start + i++] });
    } else {
      result.push({ kind: "+", text: b[start + j++] });
    }
  }
  result.push(...a.slice(endA).map((text) => ({ kind: " " as const, text })));
  return result;
}

function isBinary(bytes: Uint8Array): boolean {
  return bytes.subarray(0, 8000).includes(0);
}

/** 2つの内容の差分を返す。old・next が undefined の場合は、ファイルの追加・削除として扱う。 */
export function unifiedDiff(path: string, old: Uint8Array | undefined, next: Uint8Array | undefined): string {
  const header = [`diff --git a/${path} b/${path}`];
  if (!old) header.push("new file mode 100644");
  if (!next) header.push("deleted file mode 100644");
  if ((old && isBinary(old)) || (next && isBinary(next))) return [...header, `Binary files ${old ? "a/" + path : "/dev/null"} and ${next ? "b/" + path : "/dev/null"} differ`, ""].join("\n");

  const decoder = new TextDecoder();
  const a = splitLines(old ? decoder.decode(old) : "");
  const b = splitLines(next ? decoder.decode(next) : "");
  const list = edits(a, b);
  header.push(`--- ${old ? "a/" + path : "/dev/null"}`, `+++ ${next ? "b/" + path : "/dev/null"}`);
  if (!list) return [...header, "@@ the files are too large to compare @@", ""].join("\n");

  const lines = [...header];
  let index = 0;
  while (index < list.length) {
    while (index < list.length && list[index].kind === " ") index++;
    if (index >= list.length) break;
    // 変更の前後 CONTEXT 行を含め、近い変更は1つの塊にまとめる。
    const first = Math.max(0, index - CONTEXT);
    let last = index;
    let scan = index;
    while (scan < list.length) {
      if (list[scan].kind !== " ") last = scan;
      else if (scan - last > CONTEXT * 2) break;
      scan++;
    }
    const end = Math.min(list.length, last + CONTEXT + 1);
    let oldStart = 1;
    let newStart = 1;
    for (let k = 0; k < first; k++) {
      if (list[k].kind !== "+") oldStart++;
      if (list[k].kind !== "-") newStart++;
    }
    const hunk = list.slice(first, end);
    const oldCount = hunk.filter((edit) => edit.kind !== "+").length;
    const newCount = hunk.filter((edit) => edit.kind !== "-").length;
    lines.push(`@@ -${oldCount === 0 ? oldStart - 1 : oldStart},${oldCount} +${newCount === 0 ? newStart - 1 : newStart},${newCount} @@`);
    lines.push(...hunk.map((edit) => edit.kind + edit.text));
    index = end;
  }
  return lines.join("\n") + "\n";
}
