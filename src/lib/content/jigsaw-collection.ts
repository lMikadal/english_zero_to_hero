// The rules of the word-picture collection as a whole (docs/CONTENT_SCHEMA.md "ภาพจิ๊กซอว์"). Pure. Used by the content
// validator (rule jigsaw, src/lib/content/rules/jigsaw.ts) and by the server reader (getJigsawCollection in repo.ts), which
// refuses to serve a collection that breaks them.

export type CollectionEntry = { file: string; picture: { n: number; word: string; fromDay: number } };

/**
 * n is unique and runs 1, 2, 3 ... with no gap; a word is pictured once; fromDay never goes down in n order, so the
 * collection never offers a word that is not taught yet while an earlier picture waits. One message per problem, on the
 * file it is about (a missing number is reported on the folder).
 */
export function collectionProblems(entries: readonly CollectionEntry[], folder = "content/jigsaw"): { file: string; message: string }[] {
  const out: { file: string; message: string }[] = [];
  const byN = new Map<number, CollectionEntry[]>();
  for (const e of entries) byN.set(e.picture.n, [...(byN.get(e.picture.n) ?? []), e]);
  for (const [n, list] of byN) {
    if (list.length > 1) for (const e of list) out.push({ file: e.file, message: `picture ${n} appears ${list.length} times (${list.map((x) => x.file.split("/").pop()).join(", ")}); n must be unique` });
  }
  const max = Math.max(0, ...byN.keys());
  for (let n = 1; n <= max; n++) if (!byN.has(n)) out.push({ file: folder, message: `picture ${n} is missing: n must run 1, 2, 3 ... with no gap (highest is ${max})` });

  const ordered = [...entries].sort((a, b) => a.picture.n - b.picture.n || (a.file < b.file ? -1 : 1));
  const firstOf = new Map<string, CollectionEntry>();
  let prev: CollectionEntry | undefined;
  for (const e of ordered) {
    const same = firstOf.get(e.picture.word);
    if (same) out.push({ file: e.file, message: `"${e.picture.word}" is already picture ${same.picture.n}; a word is pictured once` });
    else firstOf.set(e.picture.word, e);
    if (prev && prev.picture.n !== e.picture.n && e.picture.fromDay < prev.picture.fromDay) {
      out.push({ file: e.file, message: `fromDay ${e.picture.fromDay} is earlier than picture ${prev.picture.n} (fromDay ${prev.picture.fromDay}); fromDay must never go down as n goes up (reorder the pictures)` });
    }
    prev = e;
  }
  return out;
}
