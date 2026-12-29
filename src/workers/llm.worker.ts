/// <reference lib="webworker" />
import type {
  InferenceBackend,
  QuantDtype,
} from "@/features/ai/models";
import type {
  WorkerChatMessage,
  WorkerInboundMessage,
  WorkerOutboundMessage,
} from "@/features/ai/workerProtocol";

type TransformersModule = typeof import("@huggingface/transformers");

let transformersMod: TransformersModule | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let activePipeline: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let activeStopper: any = null;

let loadedMeta: {
  modelId: string;
  repoId: string;
  backend: InferenceBackend;
  dtype: QuantDtype;
  loadTimeMs: number;
  enableThinkingOption?: boolean;
} | null = null;

function post(msg: WorkerOutboundMessage) {
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg);
}

function classifyError(err: unknown): { message: string; raw: string } {
  const raw =
    err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  const lower = raw.toLowerCase();

  if (
    lower.includes("out of memory") ||
    lower.includes("oom") ||
    lower.includes("allocation failed") ||
    lower.includes("aborted(oom")
  ) {
    return {
      message:
        "Out of memory while loading or running this model. Try a smaller model (e.g. Qwen2.5 0.5B q4f16/q8) or disable the local LLM.",
      raw,
    };
  }
  if (lower.includes("shader-f16") || lower.includes("f16")) {
    return {
      message:
        "This GPU adapter does not support shader-f16. Retry with q8 or q4 quantization, or switch to the WASM backend.",
      raw,
    };
  }
  if (lower.includes("failed to fetch") || lower.includes("networkerror")) {
    return {
      message:
        "Could not download model weights. Check your internet connection (once downloaded, the browser caches them for offline reuse).",
      raw,
    };
  }
  if (lower.includes("webgpu") || lower.includes("device lost")) {
    return {
      message:
        "WebGPU execution failed on this device/browser. You can try the WASM backend once or stay on deterministic progression.",
      raw,
    };
  }
  return {
    message: raw.slice(0, 260),
    raw,
  };
}

async function ensureTransformers(): Promise<TransformersModule> {
  if (!transformersMod) {
    transformersMod = await import("@huggingface/transformers");
    transformersMod.env.allowLocalModels = false;
    transformersMod.env.useBrowserCache = true;
  }
  return transformersMod;
}

async function disposeActive() {
  if (activePipeline && typeof activePipeline.dispose === "function") {
    try {
      await activePipeline.dispose();
    } catch {
      // Ignore disposal errors
    }
  }
  activePipeline = null;
  activeStopper = null;
  loadedMeta = null;
}

function hasRepetitionLoop(text: string): boolean {
  const cleaned = text.trim();
  if (cleaned.length < 90) return false;
  // Detect a trailing 18–60 char phrase repeated 3 times in a row
  const tail = cleaned.slice(-220);
  return /(.{16,60}?)\s*\1\s*\1/.test(tail);
}

async function runGeneration(
  messages: WorkerChatMessage[],
  maxNewTokens: number,
  temperature: number,
  onToken: (delta: string) => void
) {
  if (!activePipeline || !transformersMod || !loadedMeta) {
    throw new Error("No model is currently loaded.");
  }

  const { InterruptableStoppingCriteria, TextStreamer } = transformersMod;
  const stopper = new InterruptableStoppingCriteria();
  activeStopper = stopper;

  const startMs = performance.now();
  let ttftMs: number | null = null;
  let tokenCount = 0;
  let fullText = "";
  let loopStopped = false;

  const streamer = new TextStreamer(activePipeline.tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function: (piece: string) => {
      if (!piece || loopStopped) return;
      if (ttftMs === null) {
        ttftMs = Math.round(performance.now() - startMs);
      }
      tokenCount += 1;
      fullText += piece;
      onToken(piece);
      if (tokenCount >= 24 && hasRepetitionLoop(fullText)) {
        loopStopped = true;
        stopper.interrupt();
      }
    },
  });

  // Format chat prompt with Qwen3 non-thinking option when supported
  const formattedPrompt = activePipeline.tokenizer.apply_chat_template(
    messages,
    {
      tokenize: false,
      add_generation_prompt: true,
      ...(loadedMeta.enableThinkingOption ? { enable_thinking: false } : {}),
    }
  );

  await activePipeline(formattedPrompt, {
    max_new_tokens: maxNewTokens,
    do_sample: temperature > 0,
    temperature: temperature > 0 ? temperature : undefined,
    top_p: temperature > 0 ? 0.9 : undefined,
    repetition_penalty: 1.18,
    no_repeat_ngram_size: 4,
    return_full_text: false,
    streamer,
    stopping_criteria: [stopper],
  });

  activeStopper = null;
  const totalTimeMs = Math.max(1, Math.round(performance.now() - startMs));
  const tokensPerSec =
    tokenCount > 0 ? Math.round((tokenCount / (totalTimeMs / 1000)) * 10) / 10 : 0;

  return {
    fullText: loopStopped
      ? `${fullText.trim()}\n\n[Stopped early: model entered a repetition loop. Try Qwen3 0.6B, q8 quantization, or Qwen2.5 1.5B.]`
      : fullText.trim(),
    totalTimeMs,
    ttftMs,
    generatedTokens: tokenCount,
    tokensPerSec,
  };
}

self.addEventListener("message", async (ev: MessageEvent<WorkerInboundMessage>) => {
  const msg = ev.data;

  if (msg.type === "abort") {
    if (activeStopper && typeof activeStopper.interrupt === "function") {
      activeStopper.interrupt();
    }
    return;
  }

  if (msg.type === "unload") {
    await disposeActive();
    post({ type: "unloaded" });
    return;
  }

  if (msg.type === "load") {
    await disposeActive();
    const startMs = performance.now();
    try {
      const { pipeline } = await ensureTransformers();
      activePipeline = await pipeline("text-generation", msg.repoId, {
        device: msg.backend,
        dtype: msg.dtype,
        progress_callback: (info: {
          file?: string;
          status?: string;
          loaded?: number;
          total?: number;
          progress?: number;
        }) => {
          post({
            type: "progress",
            file: info.file ?? "",
            status: info.status ?? "loading",
            loaded: info.loaded,
            total: info.total,
            progress: info.progress,
          });
        },
      });
      const loadTimeMs = Math.round(performance.now() - startMs);
      loadedMeta = {
        modelId: msg.modelId,
        repoId: msg.repoId,
        backend: msg.backend,
        dtype: msg.dtype,
        loadTimeMs,
        enableThinkingOption: msg.enableThinkingOption,
      };
      post({
        type: "ready",
        modelId: msg.modelId,
        repoId: msg.repoId,
        backend: msg.backend,
        dtype: msg.dtype,
        loadTimeMs,
      });
    } catch (err) {
      await disposeActive();
      const { message, raw } = classifyError(err);
      post({ type: "error", stage: "load", message, raw });
    }
    return;
  }

  if (msg.type === "benchmark") {
    if (!loadedMeta) {
      post({
        type: "error",
        stage: "benchmark",
        message: "Load a model first before running the benchmark.",
      });
      return;
    }
    try {
      const result = await runGeneration(
        [
          {
            role: "system",
            content: "Reply in one short sentence.",
          },
          {
            role: "user",
            content:
              "In one sentence, explain double progression in strength training.",
          },
        ],
        64,
        0,
        () => {}
      );
      post({
        type: "benchmark_complete",
        requestId: msg.requestId,
        metrics: {
          modelId: loadedMeta.modelId,
          repoId: loadedMeta.repoId,
          backend: loadedMeta.backend,
          dtype: loadedMeta.dtype,
          loadTimeMs: loadedMeta.loadTimeMs,
          ttftMs: result.ttftMs,
          totalTimeMs: result.totalTimeMs,
          generatedTokens: result.generatedTokens,
          tokensPerSec: result.tokensPerSec,
          sampleOutput: result.fullText,
        },
      });
    } catch (err) {
      const { message, raw } = classifyError(err);
      post({ type: "error", stage: "benchmark", message, raw });
    }
    return;
  }

  if (msg.type === "generate") {
    try {
      const result = await runGeneration(
        msg.messages,
        msg.maxNewTokens ?? 256,
        msg.temperature ?? 0.2,
        (delta) => {
          post({ type: "token", requestId: msg.requestId, text: delta });
        }
      );
      post({
        type: "complete",
        requestId: msg.requestId,
        ...result,
      });
    } catch (err) {
      const { message, raw } = classifyError(err);
      post({ type: "error", stage: "generate", message, raw });
    }
  }
});
