export async function fetchJson<T>(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(input, init);
  const rawText = await response.text();

  const contentType = response.headers.get("content-type") ?? "";
  const looksHtml =
    contentType.includes("text/html") ||
    rawText.trimStart().toLowerCase().startsWith("<!doctype") ||
    rawText.trimStart().toLowerCase().startsWith("<html");

  if (looksHtml) {
    throw new Error(
      `API endpoint returned HTML instead of JSON (HTTP ${response.status}). Refresh the page or restart the server.`,
    );
  }

  let data: unknown;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    throw new Error(
      `Server returned an invalid response (HTTP ${response.status}).`,
    );
  }

  if (!response.ok) {
    const errObj = data as { error?: unknown } | null;
    const msg =
      errObj && typeof errObj.error === "string"
        ? errObj.error
        : `Request failed (HTTP ${response.status}).`;
    throw new Error(msg);
  }

  return data as T;
}
