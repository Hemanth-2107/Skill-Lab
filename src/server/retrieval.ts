import { embedPassagesLocal, embedQueryLocal } from "./bgeEmbedder.ts";
import { CONFIG } from "./config.ts";
import type { DocumentChunk } from "../shared/types.ts";

export interface RetrievedChunk {
  chunk: DocumentChunk;
  score: number;
}

function dotProduct(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i += 1) {
    sum += a[i] * b[i];
  }
  return sum;
}

export class DocumentIndex {
  public readonly documentName: string;
  public readonly fileHash: string;
  public readonly pageCount: number;
  public readonly chunks: DocumentChunk[];
  private readonly vectors: number[][];

  private constructor(
    documentName: string,
    fileHash: string,
    pageCount: number,
    chunks: DocumentChunk[],
    vectors: number[][],
  ) {
    this.documentName = documentName;
    this.fileHash = fileHash;
    this.pageCount = pageCount;
    this.chunks = chunks;
    this.vectors = vectors;
  }

  public static async build(params: {
    documentName: string;
    fileHash: string;
    pageCount: number;
    chunks: DocumentChunk[];
  }): Promise<DocumentIndex> {
    if (params.chunks.length === 0) {
      throw new Error("Cannot build index from empty chunk list.");
    }

    const texts = params.chunks.map((c) => c.text);
    const vectors = await embedPassagesLocal(texts);

    return new DocumentIndex(
      params.documentName,
      params.fileHash,
      params.pageCount,
      params.chunks,
      vectors,
    );
  }

  public async search(
    question: string,
    topK: number = CONFIG.topK,
    threshold: number = CONFIG.defaultSimilarityThreshold,
  ): Promise<RetrievedChunk[]> {
    const cleaned = question.trim();
    if (!cleaned) {
      throw new Error("Question cannot be empty.");
    }

    const queryVec = await embedQueryLocal(cleaned);
    const scored: RetrievedChunk[] = this.chunks.map((chunk, idx) => ({
      chunk,
      score: dotProduct(queryVec, this.vectors[idx]),
    }));

    scored.sort((a, b) => b.score - a.score);
    const k = Math.min(topK, scored.length);

    return scored
      .slice(0, k)
      .filter((item) => item.score >= threshold);
  }
}
