import { useEffect, useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";

import { ChatWorkspace } from "./components/ChatWorkspace";
import { EvaluationSuite } from "./components/EvaluationSuite";
import { Sidebar } from "./components/Sidebar";
import { extractPdfPages } from "./lib/pdfIngestion";
import { fetchJson } from "./lib/safeFetch";
import type { AskResponse, ChatMessage, DocumentSummary } from "./shared/types";

type ActiveView = "chat" | "evaluate";

export default function App() {
  const sessionId = useMemo(() => crypto.randomUUID(), []);

  const [activeView, setActiveView] = useState<ActiveView>("chat");
  const [documentSummary, setDocumentSummary] =
    useState<DocumentSummary | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [threshold, setThreshold] = useState(0.45);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isAsking, setIsAsking] = useState(false);

  useEffect(() => {
    fetchJson<{ defaultThreshold?: number }>("/api/health")
      .then((data) => {
        if (typeof data.defaultThreshold === "number") {
          setThreshold(data.defaultThreshold);
        }
      })
      .catch(() => undefined);
  }, []);

  async function handleUploadFile(file: File) {
    setIsUploading(true);
    setUploadError(null);
    setDocumentSummary(null);
    setMessages([]);

    try {
      const extracted = await extractPdfPages(file);
      const summary = await fetchJson<DocumentSummary>("/api/index", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Session-Id": sessionId,
        },
        body: JSON.stringify(extracted),
      });
      setDocumentSummary(summary);
    } catch (err: unknown) {
      setUploadError(
        err instanceof Error ? err.message : "Could not process uploaded PDF.",
      );
      setDocumentSummary(null);
    } finally {
      setIsUploading(false);
    }
  }

  function handleClearDocument() {
    setDocumentSummary(null);
    setMessages([]);
    setUploadError(null);

    fetch("/api/document", {
      method: "DELETE",
      headers: {
        "X-Session-Id": sessionId,
      },
    }).catch(() => undefined);
  }

  async function handleAsk(question: string) {
    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: question,
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsAsking(true);

    try {
      const payload = await fetchJson<AskResponse>("/api/ask", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Session-Id": sessionId,
        },
        body: JSON.stringify({ question, threshold }),
      });

      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: payload.answer,
          found: payload.found,
          sources: payload.sources,
          retrievedCount: payload.retrievedCount,
        },
      ]);
    } catch (err: unknown) {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: "",
          error:
            err instanceof Error
              ? err.message
              : "Unexpected error contacting server.",
        },
      ]);
    } finally {
      setIsAsking(false);
    }
  }

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="h-14 shrink-0 border-b border-slate-200 bg-white px-5 flex items-center justify-between gap-8">
        <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          Policy &amp; Contract Q&amp;A
        </span>

        <nav
          aria-label="Workspace views"
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
        >
          <button
            type="button"
            onClick={() => setActiveView("chat")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === "chat"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Q&amp;A Workspace
          </button>
          <button
            type="button"
            onClick={() => setActiveView("evaluate")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === "evaluate"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Evaluation Suite
          </button>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={handleClearDocument}
            disabled={!documentSummary && messages.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Session</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        <Sidebar
          documentSummary={documentSummary}
          isUploading={isUploading}
          uploadError={uploadError}
          threshold={threshold}
          onThresholdChange={setThreshold}
          onUploadFile={handleUploadFile}
          onClearDocument={handleClearDocument}
        />

        <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-50">
          {activeView === "chat" ? (
            <ChatWorkspace
              documentSummary={documentSummary}
              isUploading={isUploading}
              uploadError={uploadError}
              messages={messages}
              isAsking={isAsking}
              onAsk={handleAsk}
              onTriggerUpload={handleUploadFile}
            />
          ) : (
            <EvaluationSuite
              sessionId={sessionId}
              documentSummary={documentSummary}
              threshold={threshold}
            />
          )}
        </main>
      </div>
    </div>
  );
}
