"use client";
// The way back from /words/[id]: to the list with the filters it last showed (see last-query.ts).
import { useRouter } from "next/navigation";
import { WordsHeader } from "./WordsHeader";
import { lastWordsQuery } from "./last-query";

export function BackToWords() {
  const router = useRouter();
  return (
    <WordsHeader
      title={null}
      backHref="/words"
      backLabel="กลับไปคลังคำ"
      back="arrow"
      onBack={(e) => {
        const query = lastWordsQuery();
        if (!query) return;
        e.preventDefault();
        router.push(`/words${query}`);
      }}
    />
  );
}
