import "dotenv/config";
import crypto from "node:crypto";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { createServer as createViteServer } from "vite";

import { answerQuestion } from "./src/server/answering.ts";
import { warmUpLocalModels } from "./src/server/bgeEmbedder.ts";
import { CONFIG } from "./src/server/config.ts";
import { EVAL_CSV_TEMPLATE } from "./src/server/evalTemplate.ts";
import {
  chunkPagesWithBge,
  extractAndChunkPdf,
  PDFIngestionError,
  type PageTextInput,
} from "./src/server/ingestion.ts";
import { DocumentIndex } from "./src/server/retrieval.ts";
import {
  clearSessionDocument,
  getSessionDocument,
  isValidSessionId,
  setSessionDocument,
} from "./src/server/sessionStore.ts";
import type {
  DocumentSummary,
  EvalQuestionInput,
  EvalQuestionResult,
  EvalSummary,
} from "./src/shared/types.ts";

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

app.use(express.json({ limit: "10mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: CONFIG.maxPdfBytes },
});

function requireSessionId(req: Request, res: Response): string | null {
  const raw = req.header("x-session-id");
  if (!isValidSessionId(raw)) {
    res.status(400).json({ error: "Missing or invalid X-Session-Id header." });
    return null;
  }
  return raw;
}

function clampThreshold(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    return CONFIG.defaultSimilarityThreshold;
  }
  return Math.min(0.95, Math.max(0, num));
}

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    qaModel: CONFIG.qaModel,
    embeddingModel: CONFIG.embeddingModel,
    defaultThreshold: CONFIG.defaultSimilarityThreshold,
    requiresApiKey: false,
  });
});

app.get("/api/eval-template", (_req: Request, res: Response) => {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    'attachment; filename="questions_template.csv"',
  );
  res.send(EVAL_CSV_TEMPLATE);
});

app.post("/api/index", async (req: Request, res: Response) => {
  const sessionId = requireSessionId(req, res);
  if (!sessionId) {
    return;
  }

  clearSessionDocument(sessionId);

  try {
    const body = req.body as {
      documentName?: unknown;
      fileHash?: unknown;
      pageCount?: unknown;
      pages?: unknown;
    };

    const documentName =
      typeof body?.documentName === "string" && body.documentName.trim()
        ? path.basename(body.documentName.trim())
        : "document.pdf";
    const fileHash =
      typeof body?.fileHash === "string" && body.fileHash.trim()
        ? body.fileHash.trim()
        : crypto.randomUUID();
    const pageCount = Number(body?.pageCount);

    if (
      !Array.isArray(body?.pages) ||
      body.pages.length === 0 ||
      !Number.isInteger(pageCount) ||
      pageCount < 1
    ) {
      res.status(400).json({ error: "Invalid extracted PDF pages payload." });
      return;
    }

    const pages: PageTextInput[] = [];
    for (const p of body.pages) {
      if (!p || typeof p !== "object") {
        res.status(400).json({ error: "Invalid page entry." });
        return;
      }
      const pObj = p as Record<string, unknown>;
      const num = Number(pObj.pageNumber);
      const text = typeof pObj.text === "string" ? pObj.text : "";
      if (!Number.isInteger(num) || num < 1) {
        res
          .status(400)
          .json({ error: "Each page requires a positive pageNumber." });
        return;
      }
      pages.push({ pageNumber: num, text });
    }

    const chunks = await chunkPagesWithBge(pages);
    const docIndex = await DocumentIndex.build({
      documentName,
      fileHash,
      pageCount,
      chunks,
    });

    setSessionDocument(sessionId, docIndex);

    const summary: DocumentSummary = {
      documentName: docIndex.documentName,
      fileHash: docIndex.fileHash,
      pageCount: docIndex.pageCount,
      chunkCount: docIndex.chunks.length,
      chunkTokens: CONFIG.chunkTokens,
      chunkOverlap: CONFIG.chunkOverlap,
    };
    res.json(summary);
  } catch (err: unknown) {
    clearSessionDocument(sessionId);
    if (err instanceof PDFIngestionError) {
      res.status(400).json({ error: err.message });
      return;
    }
    res
      .status(500)
      .json({ error: "Unexpected error indexing document locally." });
  }
});

app.post(
  "/api/upload",
  (req: Request, res: Response, next: NextFunction) => {
    const sessionId = requireSessionId(req, res);
    if (!sessionId) {
      return;
    }
    clearSessionDocument(sessionId);

    upload.single("file")(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          const limitMb = Math.floor(CONFIG.maxPdfBytes / (1024 * 1024));
          res
            .status(413)
            .json({ error: `PDF exceeds the ${limitMb} MB size limit.` });
          return;
        }
        res.status(400).json({ error: `Upload error: ${err.message}` });
        return;
      }
      if (err) {
        res.status(400).json({ error: "Failed to read uploaded file." });
        return;
      }
      next();
    });
  },
  async (req: Request, res: Response) => {
    const sessionId = req.header("x-session-id")!;
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: "No PDF file was uploaded." });
        return;
      }

      const fileName = path.basename(file.originalname || "document.pdf");
      const fileHash = crypto
        .createHash("sha256")
        .update(file.buffer)
        .digest("hex");

      const { pageCount, chunks } = await extractAndChunkPdf(file.buffer);
      const docIndex = await DocumentIndex.build({
        documentName: fileName,
        fileHash,
        pageCount,
        chunks,
      });

      setSessionDocument(sessionId, docIndex);

      const summary: DocumentSummary = {
        documentName: docIndex.documentName,
        fileHash: docIndex.fileHash,
        pageCount: docIndex.pageCount,
        chunkCount: docIndex.chunks.length,
        chunkTokens: CONFIG.chunkTokens,
        chunkOverlap: CONFIG.chunkOverlap,
      };
      res.json(summary);
    } catch (err: unknown) {
      clearSessionDocument(sessionId);
      if (err instanceof PDFIngestionError) {
        res.status(400).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: "Unexpected error while indexing PDF." });
    }
  },
);

app.delete("/api/document", (req: Request, res: Response) => {
  const sessionId = requireSessionId(req, res);
  if (!sessionId) {
    return;
  }
  clearSessionDocument(sessionId);
  res.json({ ok: true });
});

app.post("/api/ask", async (req: Request, res: Response) => {
  const sessionId = requireSessionId(req, res);
  if (!sessionId) {
    return;
  }

  const docIndex = getSessionDocument(sessionId);
  if (!docIndex) {
    res.status(400).json({ error: "Please upload and index a PDF first." });
    return;
  }

  const body = req.body as {
    question?: unknown;
    threshold?: unknown;
  };
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (!question) {
    res.status(400).json({ error: "Question cannot be empty." });
    return;
  }
  if (question.length > 2000) {
    res.status(400).json({ error: "Question exceeds 2,000 characters." });
    return;
  }

  const threshold = clampThreshold(body?.threshold);

  try {
    const retrieved = await docIndex.search(question, CONFIG.topK, threshold);
    const result = await answerQuestion(question, retrieved);
    res.json(result);
  } catch (err: unknown) {
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : "Unexpected error answering question.",
    });
  }
});

app.post("/api/evaluate", async (req: Request, res: Response) => {
  const sessionId = requireSessionId(req, res);
  if (!sessionId) {
    return;
  }

  const docIndex = getSessionDocument(sessionId);
  if (!docIndex) {
    res
      .status(400)
      .json({ error: "Please upload and index a PDF before evaluating." });
    return;
  }

  const body = req.body as {
    questions?: unknown;
    threshold?: unknown;
  };
  if (!Array.isArray(body?.questions) || body.questions.length === 0) {
    res.status(400).json({ error: "Provide at least one evaluation question." });
    return;
  }
  if (body.questions.length > 30) {
    res
      .status(400)
      .json({ error: "Maximum 30 questions per evaluation run." });
    return;
  }

  const threshold = clampThreshold(body?.threshold);
  const inputs: EvalQuestionInput[] = [];

  for (let i = 0; i < body.questions.length; i += 1) {
    const item = body.questions[i] as Record<string, unknown> | null;
    if (!item || typeof item.question !== "string" || !item.question.trim()) {
      res.status(400).json({ error: `Row ${i + 1} has an empty question.` });
      return;
    }

    inputs.push({
      id:
        typeof item.id === "string" && item.id.trim()
          ? item.id.trim()
          : String(i + 1),
      question: item.question.trim(),
      expectedFound: Boolean(item.expectedFound),
      expectedPage:
        typeof item.expectedPage === "string" ? item.expectedPage : undefined,
      expectedKeywords:
        typeof item.expectedKeywords === "string"
          ? item.expectedKeywords
          : undefined,
    });
  }

  let totalAnswerable = 0;
  let totalUnanswerable = 0;
  let correctAnswers = 0;
  let correctRefusals = 0;
  let wrongRefusals = 0;
  let hallucinations = 0;
  const results: EvalQuestionResult[] = [];

  for (const row of inputs) {
    try {
      const retrieved = await docIndex.search(
        row.question,
        CONFIG.topK,
        threshold,
      );
      const ans = await answerQuestion(row.question, retrieved);
      const refused = !ans.found && ans.answer === CONFIG.refusalText;

      let status: EvalQuestionResult["status"];
      if (row.expectedFound) {
        totalAnswerable += 1;
        if (refused) {
          wrongRefusals += 1;
          status = "WRONG_REFUSAL";
        } else {
          correctAnswers += 1;
          status = "ANSWERED";
        }
      } else {
        totalUnanswerable += 1;
        if (refused) {
          correctRefusals += 1;
          status = "CORRECT_REFUSAL";
        } else {
          hallucinations += 1;
          status = "HALLUCINATION";
        }
      }

      results.push({
        id: row.id,
        question: row.question,
        expectedFound: row.expectedFound,
        actualFound: ans.found,
        answer: ans.answer,
        citedPages: Array.from(new Set(ans.sources.map((s) => s.pageNumber))),
        status,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Evaluation request failed.";
      results.push({
        id: row.id,
        question: row.question,
        expectedFound: row.expectedFound,
        actualFound: false,
        answer: "",
        citedPages: [],
        status: "ERROR",
        error: message,
      });
    }
  }

  const summary: EvalSummary = {
    totalQuestions: inputs.length,
    totalAnswerable,
    totalUnanswerable,
    correctAnswers,
    correctRefusals,
    wrongRefusals,
    hallucinations,
    hallucinationRate:
      totalUnanswerable > 0 ? (hallucinations / totalUnanswerable) * 100 : 0,
    correctRefusalRate:
      totalUnanswerable > 0 ? (correctRefusals / totalUnanswerable) * 100 : 0,
    wrongRefusalRate:
      totalAnswerable > 0 ? (wrongRefusals / totalAnswerable) * 100 : 0,
    results,
  };

  res.json(summary);
});

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://localhost:${PORT}`);
    warmUpLocalModels();
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
