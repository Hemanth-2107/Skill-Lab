export const CONFIG = {
  embeddingModel: "Xenova/bge-small-en-v1.5",
  qaModel: "onnx-community/roberta-base-squad2-ONNX",
  chunkTokens: 450,
  chunkOverlap: 75,
  topK: 4,
  defaultSimilarityThreshold: (() => {
    const raw = Number(process.env.SIMILARITY_THRESHOLD ?? "0.45");
    if (Number.isFinite(raw) && raw >= 0 && raw <= 0.95) {
      return raw;
    }
    return 0.45;
  })(),
  qaConfidenceThreshold: 0.02,
  maxPdfBytes: 20 * 1024 * 1024, // 20 MB
  refusalText: "Not found in document",
} as const;
