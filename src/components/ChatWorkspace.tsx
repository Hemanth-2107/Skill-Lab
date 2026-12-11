import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  FileSearch,
  Send,
  Upload,
} from "lucide-react";
import type { ChatMessage, CitedSource, DocumentSummary } from "../shared/types";

interface ChatWorkspaceProps {
  documentSummary: DocumentSummary | null;
  isUploading: boolean;
  uploadError: string | null;
  messages: ChatMessage[];
  isAsking: boolean;
  onAsk: (question: string) => void;
  onTriggerUpload: (file: File) => void;
}

function SourcesPanel({ sources }: { sources: CitedSource[] }) {
  const [open, setOpen] = useState(false);

  if (sources.length === 0) {
    return null;
  }

  return (
    <div className="mt-3 pt-3 border-t border-slate-200">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 transition-colors focus-visible:outline-2 focus-visible:outline-slate-900 rounded cursor-pointer"
      >
        {open ? (
          <ChevronDown className="w-3.5 h-3.5" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5" />
        )}
        <span>
          View Sources ({sources.length} passage
          {sources.length === 1 ? "" : "s"})
        </span>
      </button>

      {open && (
        <div className="mt-3 space-y-2.5">
          {sources.map((src) => (
            <div
              key={src.chunkId}
              className="rounded-lg border border-slate-200 bg-slate-50 p-3.5"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mb-2 font-mono tabular-nums">
                <span className="font-semibold text-slate-900">
                  Page {src.pageNumber}
                </span>
                <span aria-hidden="true">·</span>
                <span>{src.chunkId}</span>
                <span aria-hidden="true">·</span>
                <span>Similarity {src.score.toFixed(3)}</span>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                {src.quote}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ChatWorkspace({
  documentSummary,
  isUploading,
  uploadError,
  messages,
  isAsking,
  onAsk,
  onTriggerUpload,
}: ChatWorkspaceProps) {
  const [question, setQuestion] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isAsking]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) {
      setValidationError("Enter a question before submitting.");
      return;
    }
    setValidationError(null);
    onAsk(trimmed);
    setQuestion("");
  }

  if (!documentSummary) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 md:p-10">
        <div className="max-w-lg w-full rounded-xl border border-slate-200 bg-white p-8 text-center">
          <div className="w-11 h-11 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center mx-auto mb-4">
            <FileSearch className="w-5 h-5 text-slate-800" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900">
            Upload a Policy or Contract PDF
          </h2>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            Every question is answered strictly from retrieved 450-token
            passages with exact page numbers and verbatim source quotes. If the
            answer is absent, the system replies{" "}
            <span className="font-mono text-slate-900">
              &ldquo;Not found in document&rdquo;
            </span>
            .
          </p>

          <label
            className={`relative mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isUploading ? "opacity-60 pointer-events-none" : ""
            }`}
          >
            <input
              type="file"
              aria-label="Select PDF document"
              accept=".pdf,application/pdf,application/x-pdf"
              disabled={isUploading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onTriggerUpload(file);
                }
                e.target.value = "";
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            <Upload className="w-4 h-4" />
            <span>{isUploading ? "Indexing PDF..." : "Select PDF Document"}</span>
          </label>

          {uploadError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 flex items-start gap-2 text-left"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
              <span>{uploadError}</span>
            </div>
          )}

          <div className="mt-6 pt-5 border-t border-slate-100 text-xs text-slate-500 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <span>Page-scoped chunking</span>
            <span aria-hidden="true">·</span>
            <span>Rejects scanned or encrypted PDFs</span>
            <span aria-hidden="true">·</span>
            <span>20 MB limit</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex-1 overflow-y-auto p-5 md:p-8 space-y-5">
        {messages.length === 0 && (
          <div className="max-w-2xl mx-auto rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-sm font-semibold text-slate-900">
              Document Ready for Q&amp;A
            </h3>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Ask specific questions about clauses, notice periods, liability
              caps, obligations, or definitions in{" "}
              <span className="font-medium text-slate-900">
                {documentSummary.documentName}
              </span>
              .
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {[
                "What is the termination notice period?",
                "What is the governing law?",
                "What are the confidentiality obligations?",
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => onAsk(sample)}
                  disabled={isAsking}
                  className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="max-w-3xl mx-auto space-y-5">
          {messages.map((msg) => {
            if (msg.role === "user") {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-xl rounded-xl bg-slate-900 text-white px-4 py-3 text-sm leading-relaxed">
                    {msg.content}
                  </div>
                </div>
              );
            }

            if (msg.error) {
              return (
                <div
                  key={msg.id}
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
                  <span>{msg.error}</span>
                </div>
              );
            }

            const isRefusal = msg.found === false;

            return (
              <div
                key={msg.id}
                className="rounded-xl border border-slate-200 bg-white p-5"
              >
                <div className="flex items-center justify-between gap-3 mb-2 text-xs text-slate-500">
                  <span className="font-medium text-slate-900">
                    {isRefusal ? "Not Found" : "Grounded Answer"}
                  </span>
                  {typeof msg.retrievedCount === "number" && (
                    <span className="font-mono tabular-nums">
                      {msg.retrievedCount} candidate passage
                      {msg.retrievedCount === 1 ? "" : "s"} checked
                    </span>
                  )}
                </div>

                <p
                  className={`text-sm leading-relaxed ${
                    isRefusal
                      ? "font-mono text-amber-800"
                      : "text-slate-800"
                  }`}
                >
                  {msg.content}
                </p>

                <SourcesPanel sources={msg.sources ?? []} />
              </div>
            );
          })}

          {isAsking && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-medium text-slate-500 mb-2">
                Searching top 4 passages and verifying answer...
              </p>
              <div className="space-y-2">
                <div className="h-3.5 bg-slate-100 rounded w-3/4" />
                <div className="h-3.5 bg-slate-100 rounded w-1/2" />
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      <div className="border-t border-slate-200 bg-white p-4 md:px-8">
        <form
          onSubmit={handleSubmit}
          className="max-w-3xl mx-auto flex flex-col gap-2"
        >
          {validationError && (
            <p className="text-xs text-red-600">{validationError}</p>
          )}
          <div className="flex items-center gap-2.5">
            <input
              type="text"
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                if (validationError) {
                  setValidationError(null);
                }
              }}
              placeholder="Ask a question about this document..."
              disabled={isAsking}
              className="flex-1 min-w-0 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isAsking}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{isAsking ? "Checking..." : "Ask"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
