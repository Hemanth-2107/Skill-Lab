import { getQaPipeline } from "./bgeEmbedder.ts";
import { CONFIG } from "./config.ts";
import type { RetrievedChunk } from "./retrieval.ts";
import type { AskResponse, CitedSource } from "../shared/types.ts";

function findContainingSentence(chunkText: string, span: string): string | null {
  const cleanSpan = span.trim();
  if (!cleanSpan) {
    return null;
  }

  const sentences = chunkText.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) ?? [
    chunkText,
  ];
  const lowerSpan = cleanSpan.toLowerCase();

  for (const sentence of sentences) {
    if (sentence.toLowerCase().includes(lowerSpan)) {
      return sentence.trim();
    }
  }

  // Fallback: match ignoring punctuation spacing differences
  const alnumSpan = lowerSpan.replace(/[^a-z0-9]+/g, " ").trim();
  if (alnumSpan.length >= 3) {
    for (const sentence of sentences) {
      const alnumSentence = sentence
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
      if (alnumSentence.includes(alnumSpan)) {
        return sentence.trim();
      }
    }
  }

  return null;
}

export async function answerQuestion(
  question: string,
  retrieved: RetrievedChunk[],
): Promise<AskResponse> {
  const cleanedQuestion = question.trim();
  if (!cleanedQuestion) {
    throw new Error("Question cannot be empty.");
  }

  // Gate 1: No retrieved passages passed the BGE similarity threshold
  if (retrieved.length === 0) {
    return {
      found: false,
      answer: CONFIG.refusalText,
      sources: [],
      retrievedCount: 0,
    };
  }

  const qa = await getQaPipeline();

  const evaluated: Array<{
    item: RetrievedChunk;
    span: string;
    qaScore: number;
  }> = [];

  for (const item of retrieved) {
    const output = await qa(cleanedQuestion, item.chunk.text);
    const single = Array.isArray(output) ? output[0] : output;
    const span = (single?.answer ?? "").trim();
    const qaScore = Number(single?.score ?? 0);
    const hasAlnum = /[a-z0-9]/i.test(span);

    if (hasAlnum && qaScore >= CONFIG.qaConfidenceThreshold) {
      evaluated.push({ item, span, qaScore });
    }
  }

  // Gate 2: SQuAD 2.0 confidence threshold refused all candidate passages
  if (evaluated.length === 0) {
    return {
      found: false,
      answer: CONFIG.refusalText,
      sources: [],
      retrievedCount: retrieved.length,
    };
  }

  evaluated.sort((a, b) => b.qaScore - a.qaScore);
  const best = evaluated[0];
  const sentence = findContainingSentence(best.item.chunk.text, best.span);

  const formattedAnswer = sentence
    ? `${best.span} — ${sentence}`
    : best.span;

  const sources: CitedSource[] = evaluated.map((entry) => ({
    chunkId: entry.item.chunk.chunkId,
    pageNumber: entry.item.chunk.pageNumber,
    quote: entry.item.chunk.text,
    score: entry.item.score,
  }));

  return {
    found: true,
    answer: formattedAnswer,
    sources,
    retrievedCount: retrieved.length,
  };
}
