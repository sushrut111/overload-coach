import * as React from "react";
import {
  AlertCircle,
  Cpu,
  Gauge,
  MessageSquare,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select } from "@/components/ui/form";
import {
  useCompletedWorkouts,
  useExerciseCatalogue,
  useSettings,
} from "@/app/useAppData";
import {
  CANDIDATE_MODELS,
  findCandidateModel,
  type InferenceBackend,
  type QuantDtype,
} from "@/features/ai/models";
import {
  detectDeviceCapabilities,
  type DeviceCapabilities,
} from "@/features/ai/capabilities";
import {
  QUICK_PROMPTS,
  buildCoachContext,
  buildSystemPromptWithContext,
} from "@/features/ai/context";
import type {
  BenchmarkMetrics,
  WorkerInboundMessage,
  WorkerOutboundMessage,
} from "@/features/ai/workerProtocol";
import { createId, formatNumber } from "@/lib/utils";

interface ChatEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta?: string;
}

interface DownloadProgress {
  file: string;
  status: string;
  progress: number;
}

export function CoachPage() {
  const completed = useCompletedWorkouts() ?? [];
  const { exerciseMap } = useExerciseCatalogue();
  const settings = useSettings();

  const workerRef = React.useRef<Worker | null>(null);
  const activeReqRef = React.useRef<string | null>(null);

  const [capabilities, setCapabilities] = React.useState<DeviceCapabilities | null>(null);
  const [probing, setProbing] = React.useState(false);

  const [modelId, setModelId] = React.useState<string>(CANDIDATE_MODELS[0].id);
  const [dtype, setDtype] = React.useState<QuantDtype>(CANDIDATE_MODELS[0].defaultDtype);
  const [backend, setBackend] = React.useState<InferenceBackend>("webgpu");

  const [status, setStatus] = React.useState<
    "idle" | "loading" | "ready" | "generating" | "benchmarking" | "error"
  >("idle");
  const [progressMap, setProgressMap] = React.useState<Record<string, DownloadProgress>>({});
  const [loadTimeMs, setLoadTimeMs] = React.useState<number | null>(null);
  const [loadedInfo, setLoadedInfo] = React.useState<{
    modelId: string;
    backend: InferenceBackend;
    dtype: QuantDtype;
  } | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [webGpuFallbackUsed, setWebGpuFallbackUsed] = React.useState(false);
  const [benchmark, setBenchmark] = React.useState<BenchmarkMetrics | null>(null);

  const [chat, setChat] = React.useState<ChatEntry[]>([]);
  const [draft, setDraft] = React.useState("");
  const [showContext, setShowContext] = React.useState(false);
  const chatEndRef = React.useRef<HTMLDivElement | null>(null);

  const selectedModel = findCandidateModel(modelId);
  const selectedDtypeInfo =
    selectedModel.dtypes.find((d) => d.dtype === dtype) ?? selectedModel.dtypes[0];

  const coachContext = React.useMemo(
    () =>
      buildCoachContext({
        workouts: completed,
        exerciseMap,
        exerciseUnits: settings.exerciseUnits,
        defaultUnit: settings.weightUnit,
        defaultIncrementKg: settings.defaultWeightIncrementKg,
      }),
    [completed, exerciseMap, settings]
  );

  const systemPrompt = React.useMemo(
    () => buildSystemPromptWithContext(coachContext),
    [coachContext]
  );

  // Run lightweight capability probe (no downloads)
  const runProbe = React.useCallback(async () => {
    setProbing(true);
    try {
      const res = await detectDeviceCapabilities();
      setCapabilities(res);
      if (res.recommendedBackend) setBackend(res.recommendedBackend);
      if (res.recommendedModelId) setModelId(res.recommendedModelId);
      if (res.recommendedDtype) setDtype(res.recommendedDtype);
    } finally {
      setProbing(false);
    }
  }, []);

  React.useEffect(() => {
    runProbe();
  }, [runProbe]);

  // Clean up worker on unmount
  React.useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, []);

  React.useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chat]);

  const ensureWorker = (): Worker => {
    if (workerRef.current) return workerRef.current;

    const worker = new Worker(
      new URL("../../workers/llm.worker.ts", import.meta.url),
      { type: "module" }
    );

    worker.addEventListener("message", (ev: MessageEvent<WorkerOutboundMessage>) => {
      const msg = ev.data;

      if (msg.type === "progress") {
        if (!msg.file) return;
        setProgressMap((prev) => ({
          ...prev,
          [msg.file]: {
            file: msg.file,
            status: msg.status,
            progress:
              typeof msg.progress === "number"
                ? Math.round(msg.progress)
                : msg.status === "done"
                  ? 100
                  : prev[msg.file]?.progress ?? 0,
          },
        }));
        return;
      }

      if (msg.type === "ready") {
        setStatus("ready");
        setLoadTimeMs(msg.loadTimeMs);
        setLoadedInfo({
          modelId: msg.modelId,
          backend: msg.backend,
          dtype: msg.dtype,
        });
        setErrorMsg(null);
        setProgressMap({});
        return;
      }

      if (msg.type === "unloaded") {
        setStatus("idle");
        setLoadedInfo(null);
        setLoadTimeMs(null);
        setProgressMap({});
        return;
      }

      if (msg.type === "token") {
        if (msg.requestId !== activeReqRef.current) return;
        setChat((prev) =>
          prev.map((entry) =>
            entry.id === msg.requestId
              ? { ...entry, content: entry.content + msg.text }
              : entry
          )
        );
        return;
      }

      if (msg.type === "complete") {
        if (msg.requestId !== activeReqRef.current) return;
        activeReqRef.current = null;
        setStatus("ready");
        setChat((prev) =>
          prev.map((entry) =>
            entry.id === msg.requestId
              ? {
                  ...entry,
                  content: msg.fullText || entry.content,
                  meta: `${msg.generatedTokens} tok · ${msg.tokensPerSec} tok/s · ${(
                    msg.totalTimeMs / 1000
                  ).toFixed(1)}s`,
                }
              : entry
          )
        );
        return;
      }

      if (msg.type === "benchmark_complete") {
        activeReqRef.current = null;
        setBenchmark(msg.metrics);
        setStatus("ready");
        return;
      }

      if (msg.type === "error") {
        activeReqRef.current = null;
        setErrorMsg(msg.message);
        setStatus(msg.stage === "load" ? "error" : loadedInfo ? "ready" : "error");
      }
    });

    workerRef.current = worker;
    return worker;
  };

  const sendToWorker = (msg: WorkerInboundMessage) => {
    const w = ensureWorker();
    w.postMessage(msg);
  };

  const handleLoadModel = (override?: {
    backend: InferenceBackend;
    dtype: QuantDtype;
    isFallback?: boolean;
  }) => {
    const useBackend = override?.backend ?? backend;
    const useDtype = override?.dtype ?? dtype;
    if (override?.isFallback) {
      setWebGpuFallbackUsed(true);
      setBackend(useBackend);
      setDtype(useDtype);
    } else {
      setWebGpuFallbackUsed(false);
    }
    setErrorMsg(null);
    setProgressMap({});
    setBenchmark(null);
    setStatus("loading");
    sendToWorker({
      type: "load",
      modelId: selectedModel.id,
      repoId: selectedModel.repoId,
      backend: useBackend,
      dtype: useDtype,
      enableThinkingOption: selectedModel.enableThinkingOption,
    });
  };

  const handleUnload = () => {
    if (workerRef.current) {
      sendToWorker({ type: "unload" });
    } else {
      setStatus("idle");
      setLoadedInfo(null);
    }
    setErrorMsg(null);
  };

  const handleBenchmark = () => {
    if (!loadedInfo || status !== "ready") return;
    const reqId = createId("bench");
    activeReqRef.current = reqId;
    setErrorMsg(null);
    setStatus("benchmarking");
    sendToWorker({ type: "benchmark", requestId: reqId });
  };

  const handleSend = (promptText?: string) => {
    const text = (promptText ?? draft).trim();
    if (!text || !loadedInfo || status !== "ready") return;

    const userEntry: ChatEntry = { id: createId("u"), role: "user", content: text };
    const assistantId = createId("a");
    const assistantEntry: ChatEntry = { id: assistantId, role: "assistant", content: "" };

    const historyMessages = [
      {
        role: "system" as const,
        content: buildSystemPromptWithContext(coachContext, text),
      },
      ...chat.slice(-2).map((m) => ({ role: m.role, content: m.content })),
      { role: "user" as const, content: text },
    ];

    setChat((prev) => [...prev, userEntry, assistantEntry]);
    setDraft("");
    setErrorMsg(null);
    activeReqRef.current = assistantId;
    setStatus("generating");

    sendToWorker({
      type: "generate",
      requestId: assistantId,
      messages: historyMessages,
      maxNewTokens: 220,
      temperature: 0.45,
    });
  };

  const handleAbort = () => {
    sendToWorker({ type: "abort" });
  };

  const handleModelChange = (nextId: string) => {
    const m = findCandidateModel(nextId);
    setModelId(m.id);
    if (!m.supportedBackends.includes(backend)) {
      setBackend(m.supportedBackends[0]);
    }
    if (!m.dtypes.some((d) => d.dtype === dtype)) {
      setDtype(m.defaultDtype);
    }
  };

  const progressEntries = Object.values(progressMap).filter(
    (p) => p.progress > 0 && p.progress < 100
  );
  const canRetryWasm =
    status === "error" &&
    backend === "webgpu" &&
    !webGpuFallbackUsed &&
    selectedModel.supportedBackends.includes("wasm") &&
    Boolean(capabilities?.hasWasm);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <Sparkles className="h-6 w-6 text-primary" />
          Local AI Coach
          <Badge variant="outline" className="text-[10px]">
            Optional
          </Badge>
        </h1>
        <p className="text-sm text-muted-foreground">
          Ask questions about your training history and deterministic recommendations.
          Runs strictly in your browser via Transformers.js — zero external AI APIs.
        </p>
      </div>

      {/* Grounded Deterministic Snapshot (works immediately with NO model download) */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <ShieldCheck className="h-4 w-4 text-success" />
            Deterministic Summary (always available, no download needed)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          <div className="grid grid-cols-3 gap-2 tabular-nums">
            <div className="rounded-lg border bg-muted/30 p-2.5">
              <div className="text-muted-foreground">Last 4 weeks</div>
              <div className="text-base font-bold">
                {coachContext.summaryLast4Weeks.sessions} sessions
              </div>
            </div>
            <div className="rounded-lg border bg-muted/30 p-2.5">
              <div className="text-muted-foreground">Week streak</div>
              <div className="text-base font-bold">
                {coachContext.summaryLast4Weeks.weekStreak}w
              </div>
            </div>
            <div className="rounded-lg border bg-muted/30 p-2.5">
              <div className="text-muted-foreground">4W volume</div>
              <div className="text-base font-bold">
                {formatNumber(coachContext.summaryLast4Weeks.totalVolumeKg, 0)} kg
              </div>
            </div>
          </div>
          {coachContext.plateaus.length > 0 && (
            <div className="text-muted-foreground">
              Plateau flags:{" "}
              <span className="font-medium text-foreground">
                {coachContext.plateaus.map((p) => p.exercise).join(", ")}
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Device Capability & Model Benchmark */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Cpu className="h-4 w-4 text-primary" />
                Device Capabilities & Model
              </CardTitle>
              <CardDescription>
                Model weights are downloaded only when you click Load and cached by the
                browser. Not bundled in the app install.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={runProbe}
              disabled={probing}
            >
              {probing ? "Checking..." : "Re-check"}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {capabilities && (
            <div className="space-y-2 rounded-xl border bg-muted/25 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge
                  variant={capabilities.webGpuAdapterAvailable ? "success" : "secondary"}
                >
                  WebGPU:{" "}
                  {capabilities.webGpuAdapterAvailable
                    ? capabilities.webGpuHasF16
                      ? "Usable (shader-f16)"
                      : "Usable (no f16)"
                    : "Unavailable"}
                </Badge>
                <Badge variant={capabilities.hasWasm ? "success" : "destructive"}>
                  WASM: {capabilities.hasWasm ? "Available" : "Unavailable"}
                </Badge>
                {capabilities.deviceMemoryGb !== null && (
                  <Badge variant="outline">
                    ~{capabilities.deviceMemoryGb} GB hint
                  </Badge>
                )}
                {capabilities.hardwareConcurrency !== null && (
                  <Badge variant="outline">
                    {capabilities.hardwareConcurrency} cores
                  </Badge>
                )}
                {capabilities.storageQuotaMb !== null &&
                  capabilities.storageUsageMb !== null && (
                    <Badge variant="outline" className="tabular-nums">
                      ~{Math.max(0, capabilities.storageQuotaMb - capabilities.storageUsageMb)}{" "}
                      MB storage free
                    </Badge>
                  )}
              </div>
              <div className="font-medium text-foreground">
                Assessment: {capabilities.tierLabel}
              </div>
              {capabilities.webGpuAdapterLabel && (
                <div className="text-muted-foreground">
                  Adapter: {capabilities.webGpuAdapterLabel}
                </div>
              )}
              {capabilities.webGpuError && (
                <div className="text-warning-foreground dark:text-warning">
                  WebGPU note: {capabilities.webGpuError}
                </div>
              )}
              <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
                {capabilities.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="ai-model">Candidate model</Label>
              <Select
                id="ai-model"
                value={modelId}
                onChange={(e) => handleModelChange(e.target.value)}
                disabled={status === "loading" || status === "generating" || status === "benchmarking"}
              >
                {CANDIDATE_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.parameters})
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ai-dtype">Quantization (verified size)</Label>
              <Select
                id="ai-dtype"
                value={dtype}
                onChange={(e) => setDtype(e.target.value as QuantDtype)}
                disabled={status === "loading" || status === "generating" || status === "benchmarking"}
              >
                {selectedModel.dtypes.map((d) => (
                  <option key={d.dtype} value={d.dtype}>
                    {d.dtype} — ~{d.approxDownloadMb} MB
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ai-backend">Execution backend</Label>
              <Select
                id="ai-backend"
                value={backend}
                onChange={(e) => setBackend(e.target.value as InferenceBackend)}
                disabled={status === "loading" || status === "generating" || status === "benchmarking"}
              >
                {selectedModel.supportedBackends.map((b) => (
                  <option key={b} value={b}>
                    {b === "webgpu" ? "WebGPU (GPU)" : "WASM (CPU fallback)"}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <p className="text-[11px] text-muted-foreground">
            {selectedModel.role} · ONNX file ~{selectedDtypeInfo.approxDownloadMb} MB (
            {selectedDtypeInfo.notes}) Runtime memory is higher than download size (weights
            + KV cache + intermediate tensors + browser overhead).
          </p>

          <div className="flex flex-wrap items-center gap-2">
            {!loadedInfo ? (
              <Button
                type="button"
                onClick={() => handleLoadModel()}
                disabled={status === "loading" || !capabilities?.availableBackends.length}
              >
                {status === "loading"
                  ? "Downloading & loading..."
                  : `Download & Load (~${selectedDtypeInfo.approxDownloadMb} MB)`}
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleBenchmark}
                  disabled={status !== "ready"}
                >
                  <Gauge className="h-4 w-4" />
                  {status === "benchmarking" ? "Benchmarking..." : "Run Benchmark"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleUnload}
                  disabled={status === "generating" || status === "benchmarking"}
                >
                  Unload / Disable LLM
                </Button>
              </>
            )}

            {loadedInfo && (
              <Badge variant="success" className="tabular-nums">
                Loaded: {findCandidateModel(loadedInfo.modelId).parameters} (
                {loadedInfo.backend}/{loadedInfo.dtype}
                {loadTimeMs !== null ? ` · ${(loadTimeMs / 1000).toFixed(1)}s` : ""})
              </Badge>
            )}
          </div>

          {status === "loading" && (
            <div className="space-y-2 rounded-lg border bg-muted/20 p-3 text-xs">
              <div className="font-medium">
                Loading in Web Worker (UI stays responsive)...
              </div>
              {progressEntries.length === 0 ? (
                <div className="text-muted-foreground">
                  Preparing pipeline and checking browser cache...
                </div>
              ) : (
                progressEntries.map((p) => (
                  <div key={p.file} className="space-y-1">
                    <div className="flex justify-between gap-2 text-[11px] tabular-nums">
                      <span className="truncate text-muted-foreground">{p.file}</span>
                      <span>{p.progress}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full bg-primary transition-all duration-200"
                        style={{ width: `${p.progress}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {errorMsg && (
            <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              {canRetryWasm && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    handleLoadModel({
                      backend: "wasm",
                      dtype: "q8",
                      isFallback: true,
                    })
                  }
                >
                  Retry once on WASM (q8)
                </Button>
              )}
            </div>
          )}

          {benchmark && (
            <div className="rounded-xl border border-success/35 bg-success/5 p-3 text-xs space-y-2">
              <div className="font-semibold">
                Benchmark result ({benchmark.modelId} · {benchmark.backend}/
                {benchmark.dtype})
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 tabular-nums">
                <div>
                  <div className="text-muted-foreground">Load time</div>
                  <div className="font-semibold">
                    {benchmark.loadTimeMs !== null
                      ? `${(benchmark.loadTimeMs / 1000).toFixed(1)}s`
                      : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">First token</div>
                  <div className="font-semibold">
                    {benchmark.ttftMs !== null ? `${benchmark.ttftMs} ms` : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">Speed</div>
                  <div className="font-semibold">{benchmark.tokensPerSec} tok/s</div>
                </div>
                <div>
                  <div className="text-muted-foreground">Output</div>
                  <div className="font-semibold">
                    {benchmark.generatedTokens} tokens
                  </div>
                </div>
              </div>
              <div className="rounded-lg bg-background/70 p-2 text-[11px] text-muted-foreground">
                Sample: &ldquo;{benchmark.sampleOutput}&rdquo;
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Conversational Chat */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageSquare className="h-4 w-4 text-primary" />
                Ask About Your Training
              </CardTitle>
              <CardDescription>
                Grounded strictly in your local workout history and progression engine
                outputs.
              </CardDescription>
            </div>
            {chat.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setChat([])}
                aria-label="Clear conversation"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {/* Quick Prompts */}
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={!loadedInfo || status !== "ready"}
                onClick={() => handleSend(q)}
                className="rounded-full border bg-muted/40 px-3 py-1 text-left text-[11px] transition-colors hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Messages */}
          <div className="max-h-96 space-y-2.5 overflow-y-auto rounded-xl border bg-muted/15 p-3">
            {chat.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                {loadedInfo
                  ? "Model ready. Tap a quick prompt above or type a question below."
                  : "Load a local model above to start chatting, or use the deterministic summary and Analytics page with zero downloads."}
              </p>
            ) : (
              chat.map((entry) => (
                <div
                  key={entry.id}
                  className={`flex ${entry.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                      entry.role === "user"
                        ? "bg-primary text-primary-foreground"
                        : "border bg-card text-card-foreground"
                    }`}
                  >
                    {entry.content || (
                      <span className="text-xs text-muted-foreground">Thinking...</span>
                    )}
                    {entry.meta && (
                      <div className="mt-1.5 text-[10px] opacity-70 tabular-nums">
                        {entry.meta}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2"
          >
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                loadedInfo
                  ? "Ask about your workouts, PRs, or progression..."
                  : "Load a local model first..."
              }
              disabled={!loadedInfo || status !== "ready"}
            />
            {status === "generating" ? (
              <Button type="button" variant="destructive" onClick={handleAbort}>
                <Square className="h-4 w-4 fill-current" />
                Stop
              </Button>
            ) : (
              <Button
                type="submit"
                disabled={!loadedInfo || status !== "ready" || !draft.trim()}
              >
                <Send className="h-4 w-4" />
                Ask
              </Button>
            )}
          </form>

          {/* Grounding Context Inspector */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowContext((v) => !v)}
              className="text-[11px] font-medium text-muted-foreground underline hover:text-foreground cursor-pointer"
            >
              {showContext
                ? "Hide structured workout context"
                : "Inspect structured workout context sent to local model"}
            </button>
            {showContext && (
              <pre className="mt-2 max-h-60 overflow-auto rounded-lg border bg-muted/40 p-2.5 text-[10px] leading-relaxed whitespace-pre-wrap">
                {systemPrompt}
              </pre>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
