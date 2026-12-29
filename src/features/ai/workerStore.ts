import type { InferenceBackend, QuantDtype } from "./models";
import type {
  BenchmarkMetrics,
  WorkerInboundMessage,
  WorkerOutboundMessage,
} from "./workerProtocol";

export interface LlmChatEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta?: string;
}

export interface DownloadProgress {
  file: string;
  status: string;
  progress: number;
}

export interface LlmSessionState {
  status: "idle" | "loading" | "ready" | "generating" | "benchmarking" | "error";
  loadedInfo: {
    modelId: string;
    repoId: string;
    backend: InferenceBackend;
    dtype: QuantDtype;
  } | null;
  loadTimeMs: number | null;
  progressMap: Record<string, DownloadProgress>;
  errorMsg: string | null;
  benchmark: BenchmarkMetrics | null;
  chat: LlmChatEntry[];
  activeRequestId: string | null;
}

const initialState: LlmSessionState = {
  status: "idle",
  loadedInfo: null,
  loadTimeMs: null,
  progressMap: {},
  errorMsg: null,
  benchmark: null,
  chat: [],
  activeRequestId: null,
};

let state: LlmSessionState = { ...initialState };
let worker: Worker | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const l of listeners) l();
}

function patchState(patch: Partial<LlmSessionState>) {
  state = { ...state, ...patch };
  notify();
}

export function subscribeLlmState(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getLlmState(): LlmSessionState {
  return state;
}

function ensureWorker(): Worker {
  if (worker) return worker;

  worker = new Worker(
    new URL("../../workers/llm.worker.ts", import.meta.url),
    { type: "module" }
  );

  worker.addEventListener("message", (ev: MessageEvent<WorkerOutboundMessage>) => {
    const msg = ev.data;

    if (msg.type === "progress") {
      if (!msg.file) return;
      const prev = state.progressMap[msg.file];
      patchState({
        progressMap: {
          ...state.progressMap,
          [msg.file]: {
            file: msg.file,
            status: msg.status,
            progress:
              typeof msg.progress === "number"
                ? Math.round(msg.progress)
                : msg.status === "done"
                  ? 100
                  : prev?.progress ?? 0,
          },
        },
      });
      return;
    }

    if (msg.type === "ready") {
      patchState({
        status: "ready",
        loadTimeMs: msg.loadTimeMs,
        loadedInfo: {
          modelId: msg.modelId,
          repoId: msg.repoId,
          backend: msg.backend,
          dtype: msg.dtype,
        },
        errorMsg: null,
        progressMap: {},
      });
      return;
    }

    if (msg.type === "unloaded") {
      patchState({
        status: "idle",
        loadedInfo: null,
        loadTimeMs: null,
        progressMap: {},
        activeRequestId: null,
      });
      return;
    }

    if (msg.type === "token") {
      if (msg.requestId !== state.activeRequestId) return;
      patchState({
        chat: state.chat.map((entry) =>
          entry.id === msg.requestId
            ? { ...entry, content: entry.content + msg.text }
            : entry
        ),
      });
      return;
    }

    if (msg.type === "complete") {
      if (msg.requestId !== state.activeRequestId) return;
      patchState({
        status: "ready",
        activeRequestId: null,
        chat: state.chat.map((entry) =>
          entry.id === msg.requestId
            ? {
                ...entry,
                content: msg.fullText || entry.content,
                meta: `${msg.generatedTokens} tok · ${msg.tokensPerSec} tok/s · ${(
                  msg.totalTimeMs / 1000
                ).toFixed(1)}s`,
              }
            : entry
        ),
      });
      return;
    }

    if (msg.type === "benchmark_complete") {
      patchState({
        status: "ready",
        activeRequestId: null,
        benchmark: msg.metrics,
      });
      return;
    }

    if (msg.type === "error") {
      patchState({
        activeRequestId: null,
        errorMsg: msg.message,
        status: msg.stage === "load" ? "error" : state.loadedInfo ? "ready" : "error",
      });
    }
  });

  return worker;
}

export function postLlmMessage(msg: WorkerInboundMessage) {
  ensureWorker().postMessage(msg);
}

export function startLlmLoad(args: {
  modelId: string;
  repoId: string;
  backend: InferenceBackend;
  dtype: QuantDtype;
  enableThinkingOption?: boolean;
}) {
  patchState({
    status: "loading",
    errorMsg: null,
    progressMap: {},
    benchmark: null,
  });
  postLlmMessage({ type: "load", ...args });
}

export function startLlmGenerate(args: {
  requestId: string;
  userEntry: LlmChatEntry;
  assistantEntry: LlmChatEntry;
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  maxNewTokens?: number;
  temperature?: number;
}) {
  patchState({
    status: "generating",
    errorMsg: null,
    activeRequestId: args.requestId,
    chat: [...state.chat, args.userEntry, args.assistantEntry],
  });
  postLlmMessage({
    type: "generate",
    requestId: args.requestId,
    messages: args.messages,
    maxNewTokens: args.maxNewTokens ?? 220,
    temperature: args.temperature ?? 0.45,
  });
}

export function startLlmBenchmark(requestId: string) {
  patchState({
    status: "benchmarking",
    errorMsg: null,
    activeRequestId: requestId,
  });
  postLlmMessage({ type: "benchmark", requestId });
}

export function abortLlmGeneration() {
  if (worker) worker.postMessage({ type: "abort" });
}

export function unloadLlmModel() {
  if (worker) {
    worker.postMessage({ type: "unload" });
  } else {
    patchState({ status: "idle", loadedInfo: null, loadTimeMs: null });
  }
  patchState({ errorMsg: null });
}

export function clearLlmChat() {
  patchState({ chat: [] });
}

const TRANSFORMERS_CACHE_NAME = "transformers-cache";

function dtypeFilenameHint(dtype: QuantDtype): string {
  switch (dtype) {
    case "q4f16":
      return "model_q4f16.onnx";
    case "q4":
      return "model_q4.onnx";
    case "q8":
    default:
      return "model_quantized.onnx";
  }
}

export async function checkModelCached(
  repoId: string,
  dtype: QuantDtype
): Promise<boolean> {
  if (typeof window === "undefined" || !("caches" in window)) return false;
  try {
    const cache = await window.caches.open(TRANSFORMERS_CACHE_NAME);
    const keys = await cache.keys();
    const targetFile = dtypeFilenameHint(dtype);
    return keys.some((req) => {
      const url = req.url;
      return url.includes(repoId) && (url.includes(targetFile) || (dtype === "q8" && url.includes("model_int8.onnx")));
    });
  } catch {
    return false;
  }
}

export async function listCachedModelsSummary(): Promise<{
  entryCount: number;
  repoIds: string[];
}> {
  if (typeof window === "undefined" || !("caches" in window)) {
    return { entryCount: 0, repoIds: [] };
  }
  try {
    const cache = await window.caches.open(TRANSFORMERS_CACHE_NAME);
    const keys = await cache.keys();
    const repos = new Set<string>();
    for (const req of keys) {
      const m = req.url.match(/huggingface\.co\/([^/]+\/[^/]+)/);
      if (m) repos.add(m[1]);
    }
    return { entryCount: keys.length, repoIds: [...repos] };
  } catch {
    return { entryCount: 0, repoIds: [] };
  }
}

export async function clearTransformersCache(): Promise<boolean> {
  if (typeof window === "undefined" || !("caches" in window)) return false;
  try {
    return await window.caches.delete(TRANSFORMERS_CACHE_NAME);
  } catch {
    return false;
  }
}
