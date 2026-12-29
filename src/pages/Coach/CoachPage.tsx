import * as React from "react";
import {
  AlertCircle,
  Cpu,
  Gauge,
  HardDrive,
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
import {
  abortLlmGeneration,
  checkModelCached,
  clearLlmChat,
  clearTransformersCache,
  getLlmState,
  listCachedModelsSummary,
  startLlmBenchmark,
  startLlmGenerate,
  startLlmLoad,
  subscribeLlmState,
  unloadLlmModel,
} from "@/features/ai/workerStore";
import { createId, formatNumber } from "@/lib/utils";

export function CoachPage() {
  const completed = useCompletedWorkouts() ?? [];
  const { exerciseMap } = useExerciseCatalogue();
  const settings = useSettings();

  const llm = React.useSyncExternalStore(subscribeLlmState, getLlmState);

  const [capabilities, setCapabilities] = React.useState<DeviceCapabilities | null>(null);
  const [probing, setProbing] = React.useState(false);

  const [modelId, setModelId] = React.useState<string>(
    llm.loadedInfo?.modelId ?? CANDIDATE_MODELS[0].id
  );
  const [dtype, setDtype] = React.useState<QuantDtype>(
    llm.loadedInfo?.dtype ?? CANDIDATE_MODELS[0].defaultDtype
  );
  const [backend, setBackend] = React.useState<InferenceBackend>(
    llm.loadedInfo?.backend ?? "webgpu"
  );
  const [webGpuFallbackUsed, setWebGpuFallbackUsed] = React.useState(false);

  const [isSelectedCached, setIsSelectedCached] = React.useState(false);
  const [cacheSummary, setCacheSummary] = React.useState<{
    entryCount: number;
    repoIds: string[];
  }>({ entryCount: 0, repoIds: [] });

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

  const refreshCacheInfo = React.useCallback(async () => {
    const [cached, summary] = await Promise.all([
      checkModelCached(selectedModel.repoId, dtype),
      listCachedModelsSummary(),
    ]);
    setIsSelectedCached(cached);
    setCacheSummary(summary);
  }, [selectedModel.repoId, dtype]);

  React.useEffect(() => {
    refreshCacheInfo();
  }, [refreshCacheInfo, llm.status]);

  const runProbe = React.useCallback(async () => {
    setProbing(true);
    try {
      const res = await detectDeviceCapabilities();
      setCapabilities(res);
      if (!getLlmState().loadedInfo) {
        if (res.recommendedBackend) setBackend(res.recommendedBackend);
        if (res.recommendedModelId) setModelId(res.recommendedModelId);
        if (res.recommendedDtype) setDtype(res.recommendedDtype);
      }
    } finally {
      setProbing(false);
    }
  }, []);

  React.useEffect(() => {
    runProbe();
  }, [runProbe]);

  React.useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [llm.chat]);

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
    startLlmLoad({
      modelId: selectedModel.id,
      repoId: selectedModel.repoId,
      backend: useBackend,
      dtype: useDtype,
      enableThinkingOption: selectedModel.enableThinkingOption,
    });
  };

  const handleClearCache = async () => {
    if (
      !window.confirm(
        "Delete all downloaded AI model files from browser Cache Storage (transformers-cache)? Your workouts will NOT be affected."
      )
    ) {
      return;
    }
    if (llm.loadedInfo) unloadLlmModel();
    await clearTransformersCache();
    await refreshCacheInfo();
  };

  const handleBenchmark = () => {
    if (!llm.loadedInfo || llm.status !== "ready") return;
    startLlmBenchmark(createId("bench"));
  };

  const handleSend = (promptText?: string) => {
    const text = (promptText ?? draft).trim();
    if (!text || !llm.loadedInfo || llm.status !== "ready") return;

    const assistantId = createId("a");
    const messages = [
      {
        role: "system" as const,
        content: buildSystemPromptWithContext(coachContext, text),
      },
      ...llm.chat.slice(-2).map((m) => ({ role: m.role, content: m.content })),
      { role: "user" as const, content: text },
    ];

    startLlmGenerate({
      requestId: assistantId,
      userEntry: { id: createId("u"), role: "user", content: text },
      assistantEntry: { id: assistantId, role: "assistant", content: "" },
      messages,
      maxNewTokens: 220,
      temperature: 0.45,
    });
    setDraft("");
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

  const progressEntries = Object.values(llm.progressMap).filter(
    (p) => p.progress > 0 && p.progress < 100
  );
  const canRetryWasm =
    llm.status === "error" &&
    backend === "webgpu" &&
    !webGpuFallbackUsed &&
    selectedModel.supportedBackends.includes("wasm") &&
    Boolean(capabilities?.hasWasm);

  const controlsLocked =
    llm.status === "loading" ||
    llm.status === "generating" ||
    llm.status === "benchmarking";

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
                Models download once into your browser&rsquo;s Cache Storage (
                <code>transformers-cache</code>) and stay loaded while you switch pages.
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
                disabled={controlsLocked}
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
                disabled={controlsLocked}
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
                disabled={controlsLocked}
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
            {!llm.loadedInfo ? (
              <>
                <Button
                  type="button"
                  onClick={() => handleLoadModel()}
                  disabled={
                    llm.status === "loading" || !capabilities?.availableBackends.length
                  }
                >
                  {llm.status === "loading"
                    ? isSelectedCached
                      ? "Loading from cache..."
                      : "Downloading & loading..."
                    : isSelectedCached
                      ? "Load from cache (already downloaded)"
                      : `Download & Load (~${selectedDtypeInfo.approxDownloadMb} MB)`}
                </Button>
                {isSelectedCached && (
                  <Badge variant="success" className="gap-1">
                    <HardDrive className="h-3 w-3" />
                    Cached locally
                  </Badge>
                )}
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleBenchmark}
                  disabled={llm.status !== "ready"}
                >
                  <Gauge className="h-4 w-4" />
                  {llm.status === "benchmarking" ? "Benchmarking..." : "Run Benchmark"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={unloadLlmModel}
                  disabled={llm.status === "generating" || llm.status === "benchmarking"}
                >
                  Unload from RAM
                </Button>
              </>
            )}

            {llm.loadedInfo && (
              <Badge variant="success" className="tabular-nums">
                Loaded: {findCandidateModel(llm.loadedInfo.modelId).parameters} (
                {llm.loadedInfo.backend}/{llm.loadedInfo.dtype}
                {llm.loadTimeMs !== null ? ` · ${(llm.loadTimeMs / 1000).toFixed(1)}s` : ""})
              </Badge>
            )}
          </div>

          {cacheSummary.entryCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground">
              <span>
                Cached in browser: {cacheSummary.repoIds.join(", ") || "model files"} (
                {cacheSummary.entryCount} cached files)
              </span>
              <button
                type="button"
                onClick={handleClearCache}
                className="font-medium text-destructive hover:underline cursor-pointer"
              >
                Delete cached models
              </button>
            </div>
          )}

          {llm.status === "loading" && (
            <div className="space-y-2 rounded-lg border bg-muted/20 p-3 text-xs">
              <div className="font-medium">
                {isSelectedCached
                  ? "Reading weights from browser cache in Web Worker..."
                  : "Downloading & loading in Web Worker (UI stays responsive)..."}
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

          {llm.errorMsg && (
            <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{llm.errorMsg}</span>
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

          {llm.benchmark && (
            <div className="rounded-xl border border-success/35 bg-success/5 p-3 text-xs space-y-2">
              <div className="font-semibold">
                Benchmark result ({llm.benchmark.modelId} · {llm.benchmark.backend}/
                {llm.benchmark.dtype})
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 tabular-nums">
                <div>
                  <div className="text-muted-foreground">Load time</div>
                  <div className="font-semibold">
                    {llm.benchmark.loadTimeMs !== null
                      ? `${(llm.benchmark.loadTimeMs / 1000).toFixed(1)}s`
                      : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">First token</div>
                  <div className="font-semibold">
                    {llm.benchmark.ttftMs !== null ? `${llm.benchmark.ttftMs} ms` : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">Speed</div>
                  <div className="font-semibold">{llm.benchmark.tokensPerSec} tok/s</div>
                </div>
                <div>
                  <div className="text-muted-foreground">Output</div>
                  <div className="font-semibold">
                    {llm.benchmark.generatedTokens} tokens
                  </div>
                </div>
              </div>
              <div className="rounded-lg bg-background/70 p-2 text-[11px] text-muted-foreground">
                Sample: &ldquo;{llm.benchmark.sampleOutput}&rdquo;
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
            {llm.chat.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={clearLlmChat}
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
                disabled={!llm.loadedInfo || llm.status !== "ready"}
                onClick={() => handleSend(q)}
                className="rounded-full border bg-muted/40 px-3 py-1 text-left text-[11px] transition-colors hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Messages */}
          <div className="max-h-96 space-y-2.5 overflow-y-auto rounded-xl border bg-muted/15 p-3">
            {llm.chat.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                {llm.loadedInfo
                  ? "Model ready. Tap a quick prompt above or type a question below."
                  : "Load a local model above to start chatting, or use the deterministic summary and Analytics page with zero downloads."}
              </p>
            ) : (
              llm.chat.map((entry) => (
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
                llm.loadedInfo
                  ? "Ask about your workouts, PRs, or progression..."
                  : "Load a local model first..."
              }
              disabled={!llm.loadedInfo || llm.status !== "ready"}
            />
            {llm.status === "generating" ? (
              <Button type="button" variant="destructive" onClick={abortLlmGeneration}>
                <Square className="h-4 w-4 fill-current" />
                Stop
              </Button>
            ) : (
              <Button
                type="submit"
                disabled={!llm.loadedInfo || llm.status !== "ready" || !draft.trim()}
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
