import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const MAX_PDF_BYTES = 20 * 1024 * 1024;

export class BrowserPDFIngestionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BrowserPDFIngestionError";
  }
}

export interface ExtractedPdfPages {
  documentName: string;
  fileHash: string;
  pageCount: number;
  pages: Array<{ pageNumber: number; text: string }>;
}

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function extractPdfPages(file: File): Promise<ExtractedPdfPages> {
  if (!file || file.size === 0) {
    throw new BrowserPDFIngestionError("Uploaded file is empty.");
  }

  if (file.size > MAX_PDF_BYTES) {
    throw new BrowserPDFIngestionError("PDF exceeds the 20 MB size limit.");
  }

  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  const headerProbe = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  if (!headerProbe.includes("%PDF-")) {
    throw new BrowserPDFIngestionError(
      "File is corrupt or not a valid PDF document.",
    );
  }

  let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
  let doc: pdfjsLib.PDFDocumentProxy | null = null;

  try {
    loadingTask = pdfjsLib.getDocument({
      data: bytes,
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
      throw new BrowserPDFIngestionError(
        "PDF is password-protected or encrypted. Remove protection and try again.",
      );
    }
    throw new BrowserPDFIngestionError(
      "File is corrupt or could not be parsed as a PDF.",
    );
  }

  try {
    const pageCount = doc.numPages;
    if (pageCount === 0) {
      throw new BrowserPDFIngestionError("PDF contains zero pages.");
    }

    const pages: Array<{ pageNumber: number; text: string }> = [];
    let totalChars = 0;

    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const rawPageText = textContent.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

      totalChars += rawPageText.length;
      pages.push({ pageNumber, text: rawPageText });
    }

    if (totalChars < 20) {
      throw new BrowserPDFIngestionError(
        "No extractable text found. The PDF appears to be scanned images without embedded text.",
      );
    }

    const fileHash = await sha256Hex(arrayBuffer);

    return {
      documentName: file.name || "document.pdf",
      fileHash,
      pageCount,
      pages,
    };
  } finally {
    if (doc) {
      await doc.cleanup().catch(() => undefined);
    }
    if (loadingTask) {
      await loadingTask.destroy().catch(() => undefined);
    }
  }
}
