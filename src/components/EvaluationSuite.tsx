import { useRef, useState } from "react";
import { Download, Play, Upload, AlertCircle, CheckCircle2, XCircle } from "lucide-react";
import { fetchJson } from "../lib/safeFetch";
import type {
  DocumentSummary,
  EvalQuestionInput,
  EvalSummary,
} from "../shared/types";

interface EvaluationSuiteProps {
  sessionId: string;
  documentSummary: DocumentSummary | null;
  threshold: number;
}

const DEFAULT_TEMPLATE_QUESTIONS: EvalQuestionInput[] = [
  { id: "1", question: "What is the effective date of this agreement?", expectedFound: true },
  { id: "2", question: "How many days of notice are required for termination without cause?", expectedFound: true },
  { id: "3", question: "What is the governing law and jurisdiction?", expectedFound: true },
  { id: "4", question: "What is the maximum liability cap under this contract?", expectedFound: true },
  { id: "5", question: "How long do confidentiality obligations survive after termination?", expectedFound: true },
  { id: "6", question: "Within how many days must invoices be paid?", expectedFound: true },
  { id: "7", question: "Does the policy allow remote work or flexible hours?", expectedFound: true },
  { id: "8", question: "Who is responsible for indemnifying third-party IP claims?", expectedFound: true },
  { id: "9", question: "What is the renewal term if neither party gives notice?", expectedFound: true },
  { id: "10", question: "How should formal legal notices be delivered?", expectedFound: true },
  { id: "11", question: "What is the CEO's personal home address?", expectedFound: false },
  { id: "12", question: "What cryptocurrency does the company accept for payroll?", expectedFound: false },
  { id: "13", question: "What was the company's Q4 2019 stock price?", expectedFound: false },
  { id: "14", question: "Who won the annual office cooking contest?", expectedFound: false },
  { id: "15", question: "What is the Wi-Fi password for the guest network?", expectedFound: false },
];

function parseCsvQuestions(csvText: string): EvalQuestionInput[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    throw new Error("CSV must include a header row and at least one question row.");
  }

  const parsed: EvalQuestionInput[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols: string[] = [];
    let current = "";
    let inQuotes = false;

    for (let j = 0; j < lines[i].length; j += 1) {
      const ch = lines[i][j];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        cols.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cols.push(current.trim());

    const id = cols[0] || String(i);
    const question = cols[1] || "";
    const expectedRaw = (cols[2] || "true").toLowerCase();
    const expectedFound = expectedRaw === "true" || expectedRaw === "1" || expectedRaw === "yes";

    if (!question) {
      throw new Error(`Row ${i + 1} is missing a question.`);
    }
    parsed.push({ id, question, expectedFound });
  }

  return parsed;
}

export function EvaluationSuite({
  sessionId,
  documentSummary,
  threshold,
}: EvaluationSuiteProps) {
  const [questions, setQuestions] = useState<EvalQuestionInput[]>(
    DEFAULT_TEMPLATE_QUESTIONS,
  );
  const [summary, setSummary] = useState<EvalSummary | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  async function handleUploadCsv(file: File) {
    try {
      setEvalError(null);
      const text = await file.text();
      const parsed = parseCsvQuestions(text);
      setQuestions(parsed);
      setSummary(null);
    } catch (err: unknown) {
      setEvalError(err instanceof Error ? err.message : "Failed to parse CSV.");
    }
  }

  async function handleRunEvaluation() {
    if (!documentSummary) {
      setEvalError("Upload and index a PDF in the sidebar before running evaluation.");
      return;
    }

    setIsRunning(true);
    setEvalError(null);

    try {
      const data = await fetchJson<EvalSummary>("/api/evaluate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Session-Id": sessionId,
        },
        body: JSON.stringify({ questions, threshold }),
      });
      setSummary(data);
    } catch (err: unknown) {
      setEvalError(err instanceof Error ? err.message : "Evaluation failed.");
    } finally {
      setIsRunning(false);
    }
  }

  const answerableCount = questions.filter((q) => q.expectedFound).length;
  const unanswerableCount = questions.length - answerableCount;

  return (
    <div className="flex-1 overflow-y-auto p-5 md:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Groundedness Evaluation Suite
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              {questions.length} questions ({answerableCount} answerable ·{" "}
              {unanswerableCount} unanswerable) · Threshold{" "}
              <span className="font-mono tabular-nums">
                {threshold.toFixed(2)}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="/api/eval-template"
              download="questions_template.csv"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV Template</span>
            </a>

            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  handleUploadCsv(file);
                }
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => csvInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import CSV</span>
            </button>

            <button
              type="button"
              onClick={handleRunEvaluation}
              disabled={isRunning || !documentSummary}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{isRunning ? "Running..." : "Run Evaluation"}</span>
            </button>
          </div>
        </div>

        {evalError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
            <span>{evalError}</span>
          </div>
        )}

        {summary && (
          <div className="grid grid-cols-2 lg:grid-cols-4 rounded-xl border border-slate-200 bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="p-4">
              <p className="text-xs text-slate-500">Hallucination Rate</p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {summary.hallucinationRate.toFixed(1)}%
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
                {summary.hallucinations}/{summary.totalUnanswerable} unanswerable
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Correct Refusals</p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {summary.correctRefusalRate.toFixed(1)}%
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
                {summary.correctRefusals}/{summary.totalUnanswerable} refused
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Wrong Refusals</p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {summary.wrongRefusalRate.toFixed(1)}%
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
                {summary.wrongRefusals}/{summary.totalAnswerable} missed
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Answerable Answered</p>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                {summary.correctAnswers}/{summary.totalAnswerable}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Grounded with citations
              </p>
            </div>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4 w-12 font-mono">#</th>
                  <th className="py-2.5 px-4">Question</th>
                  <th className="py-2.5 px-4 w-36">Expected</th>
                  <th className="py-2.5 px-4 w-44">Result</th>
                  <th className="py-2.5 px-4 w-24 text-right">Pages</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {questions.map((item, idx) => {
                  const res = summary?.results[idx];
                  return (
                    <tr key={item.id + idx} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">
                        {item.id}
                      </td>
                      <td className="py-2.5 px-4 text-slate-900">
                        <input
                          type="text"
                          value={item.question}
                          onChange={(e) => {
                            const next = [...questions];
                            next[idx] = { ...item, question: e.target.value };
                            setQuestions(next);
                            setSummary(null);
                          }}
                          className="w-full bg-transparent text-xs text-slate-900 focus:outline-none focus:underline"
                        />
                        {res?.answer && (
                          <p className="text-slate-500 mt-1 line-clamp-2">
                            {res.answer}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...questions];
                            next[idx] = {
                              ...item,
                              expectedFound: !item.expectedFound,
                            };
                            setQuestions(next);
                            setSummary(null);
                          }}
                          className="text-xs font-medium text-slate-700 hover:text-slate-900 underline-offset-2 hover:underline cursor-pointer whitespace-nowrap"
                        >
                          {item.expectedFound ? "Answerable" : "Unanswerable"}
                        </button>
                      </td>
                      <td className="py-2.5 px-4">
                        {!res ? (
                          <span className="text-slate-400">Not run</span>
                        ) : res.status === "ANSWERED" ||
                          res.status === "CORRECT_REFUSAL" ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium whitespace-nowrap">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {res.status === "ANSWERED"
                                ? "Answered"
                                : "Correct Refusal"}
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-red-700 font-medium whitespace-nowrap">
                            <XCircle className="w-3.5 h-3.5" />
                            <span>
                              {res.status === "HALLUCINATION"
                                ? "Hallucination"
                                : res.status === "WRONG_REFUSAL"
                                  ? "Wrong Refusal"
                                  : "Error"}
                            </span>
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {res && res.citedPages.length > 0
                          ? res.citedPages.join(", ")
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
