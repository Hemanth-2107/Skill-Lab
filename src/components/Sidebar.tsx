import { useState } from "react";
import { FileText, Trash2, Upload, AlertTriangle } from "lucide-react";
import type { DocumentSummary } from "../shared/types";

interface SidebarProps {
  documentSummary: DocumentSummary | null;
  isUploading: boolean;
  uploadError: string | null;
  threshold: number;
  onThresholdChange: (value: number) => void;
  onUploadFile: (file: File) => void;
  onClearDocument: () => void;
}

export function Sidebar({
  documentSummary,
  isUploading,
  uploadError,
  threshold,
  onThresholdChange,
  onUploadFile,
  onClearDocument,
}: SidebarProps) {
  const [isDragging, setIsDragging] = useState(false);

  function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) {
      return;
    }
    onUploadFile(files[0]);
  }

  return (
    <aside className="w-full lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white p-5 flex flex-col gap-6">
      <div>
        <h2 className="text-sm font-semibold text-slate-900 mb-3">
          Document Source
        </h2>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (!isUploading) {
              handleFiles(e.dataTransfer.files);
            }
          }}
          className={`relative rounded-lg border border-dashed p-4 text-center transition-colors ${
            isDragging
              ? "border-slate-900 bg-slate-100"
              : "border-slate-300 bg-slate-50 hover:border-slate-400 hover:bg-slate-100/70"
          } ${isUploading ? "opacity-60 pointer-events-none" : ""}`}
        >
          <input
            type="file"
            aria-label="Upload PDF document"
            accept=".pdf,application/pdf,application/x-pdf"
            disabled={isUploading}
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = "";
            }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
          />
          <Upload className="w-5 h-5 mx-auto mb-2 text-slate-700" />
          <p className="text-sm font-medium text-slate-900">
            {isUploading
              ? "Indexing PDF..."
              : documentSummary
                ? "Replace Active PDF"
                : "Upload Policy or Contract"}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Drag &amp; drop or browse · Max 20 MB
          </p>
        </div>

        {uploadError && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
            <span>{uploadError}</span>
          </div>
        )}
      </div>

      {documentSummary && (
        <div className="border-t border-slate-200 pt-5">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="w-4 h-4 shrink-0 text-slate-700" />
              <span
                className="text-sm font-medium text-slate-900 truncate"
                title={documentSummary.documentName}
              >
                {documentSummary.documentName}
              </span>
            </div>
            <button
              type="button"
              onClick={onClearDocument}
              title="Remove active document"
              className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-slate-900 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          <dl className="space-y-2 text-xs">
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <dt className="text-slate-500">Pages indexed</dt>
              <dd className="font-mono tabular-nums text-slate-900 font-medium">
                {documentSummary.pageCount}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <dt className="text-slate-500">Chunks created</dt>
              <dd className="font-mono tabular-nums text-slate-900 font-medium">
                {documentSummary.chunkCount}
              </dd>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-slate-100">
              <dt className="text-slate-500">Chunk window</dt>
              <dd className="font-mono tabular-nums text-slate-700">
                {documentSummary.chunkTokens} / {documentSummary.chunkOverlap} tok
              </dd>
            </div>
            <div className="flex items-center justify-between py-1">
              <dt className="text-slate-500">Embeddings</dt>
              <dd className="font-mono text-slate-700">bge-small-en-v1.5</dd>
            </div>
          </dl>
        </div>
      )}

      <div className="border-t border-slate-200 pt-5">
        <div className="flex items-center justify-between mb-2">
          <label
            htmlFor="similarity-threshold"
            className="text-sm font-semibold text-slate-900"
          >
            Similarity Threshold
          </label>
          <span className="font-mono tabular-nums text-xs font-semibold text-slate-900">
            {threshold.toFixed(2)}
          </span>
        </div>

        <input
          id="similarity-threshold"
          type="range"
          min={0}
          max={0.9}
          step={0.05}
          value={threshold}
          onChange={(e) => onThresholdChange(Number(e.target.value))}
          className="w-full accent-slate-900 cursor-pointer"
        />

        <div className="flex items-center justify-between text-xs text-slate-500 mt-1.5">
          <span>Broader recall</span>
          <span>Stricter match</span>
        </div>

        <p className="text-xs text-slate-500 mt-3 leading-relaxed">
          Top 4 passages meeting this BGE cosine similarity score are inspected.
          Lower-scoring queries return &ldquo;Not found in document&rdquo;.
        </p>
      </div>
    </aside>
  );
}
