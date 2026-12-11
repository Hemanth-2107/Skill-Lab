import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";

import { chunkTextWithBgeTokenizer } from "./bgeEmbedder.ts";
import { CONFIG } from "./config.ts";
import type { DocumentChunk } from "../shared/types.ts";

const require = createRequire(import.meta.url);
const workerPath = require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs");
pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;

export class PDFIngestionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PDFIngestionError";
  }
}

export interface PageTextInput {
  pageNumber: number;
  text: string;
}

function cleanText(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

export async function chunkPagesWithBge(
  pages: PageTextInput[],
  options?: {
    chunkTokens?: number;
    chunkOverlap?: number;
  },
): Promise<DocumentChunk[]> {
  const chunkTokens = options?.chunkTokens ?? CONFIG.chunkTokens;
  const chunkOverlap = options?.chunkOverlap ?? CONFIG.chunkOverlap;
  const allChunks: DocumentChunk[] = [];
  let totalChars = 0;

  for (const page of pages) {
    const cleaned = cleanText(page.text);
    totalChars += cleaned.length;
    if (!cleaned) {
      continue;
    }

    const pageChunks = await chunkTextWithBgeTokenizer(
      cleaned,
      chunkTokens,
      chunkOverlap,
    );
    pageChunks.forEach((chunk, index) => {
      allChunks.push({
        chunkId: `p${page.pageNumber}_c${index + 1}`,
        pageNumber: page.pageNumber,
        text: chunk.text,
        tokenCount: chunk.tokenCount,
      });
    });
  }

  if (totalChars < 20 || allChunks.length === 0) {
    throw new PDFIngestionError(
      "No extractable text found. The PDF appears to be scanned images without embedded text.",
    );
  }

  return allChunks;
}

export interface IngestionResult {
  pageCount: number;
  chunks: DocumentChunk[];
}

export async function extractAndChunkPdf(
  pdfBuffer: Buffer,
  options?: {
    maxPdfBytes?: number;
    chunkTokens?: number;
    chunkOverlap?: number;
  },
): Promise<IngestionResult> {
  const maxPdfBytes = options?.maxPdfBytes ?? CONFIG.maxPdfBytes;

  if (!pdfBuffer || pdfBuffer.length === 0) {
    throw new PDFIngestionError("Uploaded file is empty.");
  }

  if (pdfBuffer.length > maxPdfBytes) {
    const limitMb = Math.floor(maxPdfBytes / (1024 * 1024));
    throw new PDFIngestionError(`PDF exceeds the ${limitMb} MB size limit.`);
  }

  const headerProbe = pdfBuffer.subarray(0, 1024).toString("latin1");
  if (!headerProbe.includes("%PDF-")) {
    throw new PDFIngestionError("File is corrupt or not a valid PDF document.");
  }

  let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
  let doc: pdfjsLib.PDFDocumentProxy | null = null;
  try {
    loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(pdfBuffer),
      verbosity: 0,
      disableFontFace: true,
      useSystemFonts: true,
    });
    doc = await loadingTask.promise;
  } catch (err: unknown) {
    if (loadingTask) {
      await loadingTask.destroy().catch(() => undefined);
    }
    const errObj = err as { name?: string; message?: string } | null;
    const name = errObj?.name ?? "";
    const msg = (errObj?.message ?? "").toLowerCase();
    if (name === "PasswordException" || msg.includes("password")) {
      throw new PDFIngestionError(
        "PDF is password-protected or encrypted. Remove protection and try again.",
      );
    }
    throw new PDFIngestionError("File is corrupt or could not be parsed as a PDF.");
  }

  try {
    const pageCount = doc.numPages;
    if (pageCount === 0) {
      throw new PDFIngestionError("PDF contains zero pages.");
    }

    const pages: PageTextInput[] = [];
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const rawPageText = textContent.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ");
      pages.push({ pageNumber, text: rawPageText });
    }

    const chunks = await chunkPagesWithBge(pages, options);
    return { pageCount, chunks };
  } finally {
    if (doc) {
      await doc.cleanup().catch(() => undefined);
    }
    if (loadingTask) {
      await loadingTask.destroy().catch(() => undefined);
    }
  }
}
