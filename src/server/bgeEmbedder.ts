import {
  AutoTokenizer,
  pipeline,
  type FeatureExtractionPipeline,
  type PreTrainedTokenizer,
  type QuestionAnsweringPipeline,
} from "@huggingface/transformers";

import { CONFIG } from "./config.ts";

export const BGE_QUERY_PREFIX =
  "Represent this sentence for searching relevant passages: ";

let bgePromise: Promise<{
  tokenizer: PreTrainedTokenizer;
  extractor: FeatureExtractionPipeline;
}> | null = null;

let qaPromise: Promise<QuestionAnsweringPipeline> | null = null;

export async function getBgeResources(): Promise<{
  tokenizer: PreTrainedTokenizer;
  extractor: FeatureExtractionPipeline;
}> {
  if (!bgePromise) {
    bgePromise = (async () => {
      const [tokenizer, extractor] = await Promise.all([
        AutoTokenizer.from_pretrained(CONFIG.embeddingModel),
        pipeline("feature-extraction", CONFIG.embeddingModel, {
          dtype: "q8",
        }),
      ]);
      return { tokenizer, extractor };
    })();
  }
  return bgePromise;
}

export async function getQaPipeline(): Promise<QuestionAnsweringPipeline> {
  if (!qaPromise) {
    qaPromise = pipeline("question-answering", CONFIG.qaModel, {
      dtype: "q8",
    });
  }
  return qaPromise;
}

export function warmUpLocalModels(): void {
  void getBgeResources().catch((err) => {
    console.error("Background BGE model warmup failed:", err);
    bgePromise = null;
  });
  void getQaPipeline().catch((err) => {
    console.error("Background QA model warmup failed:", err);
    qaPromise = null;
  });
}

export async function chunkTextWithBgeTokenizer(
  text: string,
  chunkSize: number = CONFIG.chunkTokens,
  overlap: number = CONFIG.chunkOverlap,
): Promise<Array<{ text: string; tokenCount: number }>> {
  if (chunkSize <= overlap) {
    throw new Error("chunkSize must be greater than overlap.");
  }

  const { tokenizer } = await getBgeResources();
  const tokenIds = tokenizer.encode(text, { add_special_tokens: false });
  if (tokenIds.length === 0) {
    return [];
  }

  const chunks: Array<{ text: string; tokenCount: number }> = [];
  const step = chunkSize - overlap;

  for (let start = 0; start < tokenIds.length; start += step) {
    const windowIds = tokenIds.slice(start, start + chunkSize);
    const decoded = tokenizer
      .decode(windowIds, { skip_special_tokens: true })
      .trim();
    if (decoded.length > 0) {
      chunks.push({
        text: decoded,
        tokenCount: windowIds.length,
      });
    }
    if (start + chunkSize >= tokenIds.length) {
      break;
    }
  }

  return chunks;
}

export async function embedPassagesLocal(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) {
    return [];
  }
  const { extractor } = await getBgeResources();
  const vectors: number[][] = [];
  const batchSize = 16;

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const output = await extractor(batch, {
      pooling: "cls",
      normalize: true,
    });
    const rows = output.tolist() as number[][];
    vectors.push(...rows);
  }

  return vectors;
}

export async function embedQueryLocal(question: string): Promise<number[]> {
  const { extractor } = await getBgeResources();
  const prefixed = `${BGE_QUERY_PREFIX}${question.trim()}`;
  const output = await extractor([prefixed], {
    pooling: "cls",
    normalize: true,
  });
  const rows = output.tolist() as number[][];
  return rows[0] ?? [];
}
