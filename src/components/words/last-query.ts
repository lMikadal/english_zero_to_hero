// The filters /words last showed, kept for the tab so the way back from a word returns to the same list.
const KEY = "words:lastQuery";

export function rememberWordsQuery(query: string): void {
  try {
    window.sessionStorage.setItem(KEY, query);
  } catch {
    // private mode or storage off: the way back opens the unfiltered list
  }
}

export function lastWordsQuery(): string {
  try {
    const q = window.sessionStorage.getItem(KEY) ?? "";
    return q.startsWith("?") ? q : "";
  } catch {
    return "";
  }
}
