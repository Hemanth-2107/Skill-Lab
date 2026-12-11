import type { DocumentIndex } from "./retrieval.ts";

const MAX_SESSIONS = 40;
const store = new Map<string, DocumentIndex>();

export function isValidSessionId(sessionId: string | undefined): sessionId is string {
  if (!sessionId) {
    return false;
  }
  return /^[a-zA-Z0-9-]{8,64}$/.test(sessionId);
}

export function setSessionDocument(sessionId: string, docIndex: DocumentIndex): void {
  if (store.has(sessionId)) {
    store.delete(sessionId);
  } else if (store.size >= MAX_SESSIONS) {
    const oldestKey = store.keys().next().value;
    if (oldestKey) {
      store.delete(oldestKey);
    }
  }
  store.set(sessionId, docIndex);
}

export function getSessionDocument(sessionId: string): DocumentIndex | undefined {
  const existing = store.get(sessionId);
  if (existing) {
    store.delete(sessionId);
    store.set(sessionId, existing);
  }
  return existing;
}

export function clearSessionDocument(sessionId: string): void {
  store.delete(sessionId);
}
