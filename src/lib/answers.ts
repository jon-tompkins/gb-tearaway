import type { PrintJob } from "./types";
import { signedLinkToken } from "./linkToken";

export interface AnswerItem {
  title: string;
  answer: string;
}

export interface StoryLink {
  headline: string;
  url: string;
  outlet?: string;
}

export interface AnswersPayload {
  kidName: string;
  date: string;
  items: AnswerItem[];
  /** The original articles behind today's news cards. */
  stories?: StoryLink[];
  generatedAt: string;
}

/** Stable, unguessable token for a dispatch's answers (same kid+day+nonce → same token). */
export function answersToken(kidId: string, date: string, nonce: number): string {
  return signedLinkToken(`${kidId}|${date}|${nonce}|answers`);
}

/** Pull the answer keys out of a generated job (riddle/scramble/sequence text + sudoku solution). */
export function collectAnswers(job: PrintJob): AnswerItem[] {
  const items: AnswerItem[] = [];
  for (const s of job.sections) {
    if (s.kind === "header" || s.kind === "footer") continue;
    if (typeof s.answer === "string" && s.answer.trim()) {
      items.push({ title: s.title, answer: s.answer.trim() });
    } else if (s.kind === "sudoku" && s.sudoku?.solution) {
      items.push({
        title: s.title,
        answer: s.sudoku.solution.map((row) => row.join(" ")).join("\n"),
      });
    }
  }
  return items;
}

/** The original articles behind the news cards, for the QR page. */
export function collectStories(job: PrintJob): StoryLink[] {
  return job.sections.flatMap((s) =>
    (s.news ?? []).flatMap((n) => (n.url ? [{ headline: n.headline, url: n.url, outlet: n.outlet }] : [])),
  );
}
