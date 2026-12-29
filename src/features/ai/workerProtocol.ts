import type { InferenceBackend, QuantDtype } from "./models";

export type ChatRole = "system" | "user" | "assistant";

export interface WorkerChatMessage {
  role: ChatRole;
  content: string;
}

export interface BenchmarkMetrics {
  modelId: string;
  repoId: string;
  backend: InferenceBackend;
  dtype: QuantDtype;
  loadTimeMs: number | null;
  ttftMs: number | null;
  totalTimeMs: number;
  generatedTokens: number;
  tokensPerSec: number;
  sampleOutput: string;
}

export type WorkerInboundMessage =
  | {
      type: "load";
      modelId: string;
      repoId: string;
      backend: InferenceBackend;
      dtype: QuantDtype;
      enableThinkingOption?: boolean;
    }
  | {
      type: "generate";
      requestId: string;
      messages: WorkerChatMessage[];
      maxNewTokens?: number;
      temperature?: number;
    }
  | {
      type: "benchmark";
      requestId: string;
    }
  | {
      type: "abort";
    }
  | {
      type: "unload";
    };

export type WorkerOutboundMessage =
  | {
      type: "progress";
      file: string;
      status: string;
      loaded?: number;
      total?: number;
      progress?: number;
    }
  | {
      type: "ready";
      modelId: string;
      repoId: string;
      backend: InferenceBackend;
      dtype: QuantDtype;
      loadTimeMs: number;
    }
  | {
      type: "token";
      requestId: string;
      text: string;
    }
  | {
      type: "complete";
      requestId: string;
      fullText: string;
      totalTimeMs: number;
      ttftMs: number | null;
      generatedTokens: number;
      tokensPerSec: number;
    }
  | {
      type: "benchmark_complete";
      requestId: string;
      metrics: BenchmarkMetrics;
    }
  | {
      type: "unloaded";
    }
  | {
      type: "error";
      stage: "load" | "generate" | "benchmark";
      message: string;
      raw?: string;
    };
