export type InferenceBackend = "webgpu" | "wasm";
export type QuantDtype = "q4f16" | "q8" | "q4";

export interface ModelDtypeOption {
  dtype: QuantDtype;
  label: string;
  approxDownloadMb: number;
  requiresWebGpuF16?: boolean;
  notes: string;
}

export interface CandidateModel {
  id: string;
  label: string;
  repoId: string;
  role: string;
  parameters: string;
  defaultDtype: QuantDtype;
  supportedBackends: InferenceBackend[];
  dtypes: ModelDtypeOption[];
  minRecommendedMemoryGb: number;
  /** Disable thinking tokens for Qwen3 where supported so answers stay concise */
  enableThinkingOption?: boolean;
}

/**
 * Verified ONNX / Transformers.js exports from Hugging Face Hub API
 * (checked directly against /api/models/<repo>/tree/main/onnx).
 * Actual runtime memory is higher than download size (weights + KV cache + tensors + browser overhead).
 */
export const CANDIDATE_MODELS: readonly CandidateModel[] = [
  {
    id: "qwen2.5-0.5b",
    label: "Qwen2.5 0.5B Instruct",
    repoId: "onnx-community/Qwen2.5-0.5B-Instruct",
    role: "Lightweight default candidate",
    parameters: "0.5B",
    defaultDtype: "q4f16",
    supportedBackends: ["webgpu", "wasm"],
    minRecommendedMemoryGb: 4,
    dtypes: [
      {
        dtype: "q4f16",
        label: "q4f16 (smallest, WebGPU + shader-f16)",
        approxDownloadMb: 461,
        requiresWebGpuF16: true,
        notes: "Fastest and smallest download when the GPU adapter supports shader-f16.",
      },
      {
        dtype: "q8",
        label: "q8 / int8 (WASM & WebGPU compatible)",
        approxDownloadMb: 488,
        notes: "Broadest compatibility including WASM CPU fallback.",
      },
      {
        dtype: "q4",
        label: "q4 (WebGPU without shader-f16)",
        approxDownloadMb: 750,
        notes: "Larger than q4f16 because non-quantized tensors stay fp32.",
      },
    ],
  },
  {
    id: "qwen3-0.6b",
    label: "Qwen3 0.6B",
    repoId: "onnx-community/Qwen3-0.6B-ONNX",
    role: "Lightweight alternative",
    parameters: "0.6B",
    defaultDtype: "q4f16",
    supportedBackends: ["webgpu", "wasm"],
    minRecommendedMemoryGb: 4,
    enableThinkingOption: true,
    dtypes: [
      {
        dtype: "q4f16",
        label: "q4f16 (smallest, WebGPU + shader-f16)",
        approxDownloadMb: 543,
        requiresWebGpuF16: true,
        notes: "Compact export for WebGPU devices with shader-f16.",
      },
      {
        dtype: "q8",
        label: "q8 / int8 (WASM & WebGPU compatible)",
        approxDownloadMb: 589,
        notes: "Higher compatibility across WebGPU and WASM.",
      },
      {
        dtype: "q4",
        label: "q4 (WebGPU without shader-f16)",
        approxDownloadMb: 877,
        notes: "Non-f16 quantized build.",
      },
    ],
  },
  {
    id: "qwen2.5-1.5b",
    label: "Qwen2.5 1.5B Instruct",
    repoId: "onnx-community/Qwen2.5-1.5B-Instruct",
    role: "Higher-quality candidate",
    parameters: "1.5B",
    defaultDtype: "q4f16",
    supportedBackends: ["webgpu"],
    minRecommendedMemoryGb: 8,
    dtypes: [
      {
        dtype: "q4f16",
        label: "q4f16 (WebGPU + shader-f16)",
        approxDownloadMb: 1165,
        requiresWebGpuF16: true,
        notes: "Best tested on desktop or strong mobile WebGPU; may OOM on constrained phones.",
      },
      {
        dtype: "q8",
        label: "q8 / int8",
        approxDownloadMb: 1506,
        notes: "High memory footprint — recommended for desktop only.",
      },
      {
        dtype: "q4",
        label: "q4",
        approxDownloadMb: 1705,
        notes: "Largest download; desktop recommended.",
      },
    ],
  },
] as const;

export function findCandidateModel(id: string): CandidateModel {
  return CANDIDATE_MODELS.find((m) => m.id === id) ?? CANDIDATE_MODELS[0];
}
