export interface DocumentChunk {
  chunkId: string;
  pageNumber: number;
  text: string;
  tokenCount: number;
}

export interface CitedSource {
  chunkId: string;
  pageNumber: number;
  quote: string;
  score: number;
}

export interface DocumentSummary {
  documentName: string;
  fileHash: string;
  pageCount: number;
  chunkCount: number;
  chunkTokens: number;
  chunkOverlap: number;
}

export interface AskResponse {
  found: boolean;
  answer: string;
  sources: CitedSource[];
  retrievedCount: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  found?: boolean;
  sources?: CitedSource[];
  retrievedCount?: number;
  error?: string;
}

export interface EvalQuestionInput {
  id: string;
  question: string;
  expectedFound: boolean;
  expectedPage?: string;
  expectedKeywords?: string;
}

export type EvalItemStatus =
  | "ANSWERED"
  | "CORRECT_REFUSAL"
  | "WRONG_REFUSAL"
  | "HALLUCINATION"
  | "ERROR";

export interface EvalQuestionResult {
  id: string;
  question: string;
  expectedFound: boolean;
  actualFound: boolean;
  answer: string;
  citedPages: number[];
  status: EvalItemStatus;
  error?: string;
}

export interface EvalSummary {
  totalQuestions: number;
  totalAnswerable: number;
  totalUnanswerable: number;
  correctAnswers: number;
  correctRefusals: number;
  wrongRefusals: number;
  hallucinations: number;
  hallucinationRate: number;
  correctRefusalRate: number;
  wrongRefusalRate: number;
  results: EvalQuestionResult[];
}
