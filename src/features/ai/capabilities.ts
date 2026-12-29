import type { InferenceBackend, QuantDtype } from "./models";

export interface DeviceCapabilities {
  checkedAt: string;
  hasNavigatorGpu: boolean;
  webGpuAdapterAvailable: boolean;
  webGpuHasF16: boolean;
  webGpuMaxBufferMb: number | null;
  webGpuAdapterLabel: string | null;
  webGpuError: string | null;
  hasWasm: boolean;
  deviceMemoryGb: number | null;
  hardwareConcurrency: number | null;
  storageQuotaMb: number | null;
  storageUsageMb: number | null;
  availableBackends: InferenceBackend[];
  recommendedBackend: InferenceBackend | null;
  recommendedModelId: string | null;
  recommendedDtype: QuantDtype | null;
  tierLabel: string;
  notes: string[];
}

interface GpuAdapterLike {
  features?: { has: (name: string) => boolean };
  limits?: { maxStorageBufferBindingSize?: number };
  info?: { vendor?: string; architecture?: string; description?: string; device?: string };
  requestAdapterInfo?: () => Promise<{
    vendor?: string;
    architecture?: string;
    description?: string;
    device?: string;
  }>;
}

interface NavigatorGpuLike {
  requestAdapter: (options?: {
    powerPreference?: "high-performance" | "low-power";
  }) => Promise<GpuAdapterLike | null>;
}

/**
 * Pure heuristic selector separated so it can be unit-tested independently.
 * Never relies on RAM alone; actual benchmarks are required to confirm viability.
 */
export function selectRecommendedConfig(input: {
  webGpuAdapterAvailable: boolean;
  webGpuHasF16: boolean;
  webGpuMaxBufferMb: number | null;
  hasWasm: boolean;
  deviceMemoryGb: number | null;
}): {
  recommendedBackend: InferenceBackend | null;
  recommendedModelId: string | null;
  recommendedDtype: QuantDtype | null;
  tierLabel: string;
  notes: string[];
} {
  const notes: string[] = [];

  if (input.webGpuAdapterAvailable) {
    const largeBuffer =
      input.webGpuMaxBufferMb !== null && input.webGpuMaxBufferMb >= 1024;
    const adequateRam = input.deviceMemoryGb === null || input.deviceMemoryGb >= 8;

    if (input.webGpuHasF16 && largeBuffer && adequateRam) {
      notes.push(
        "Usable WebGPU adapter with shader-f16 detected. Start with 0.5B to verify stability, or benchmark the 1.5B Q4F16 candidate."
      );
      return {
        recommendedBackend: "webgpu",
        recommendedModelId: "qwen2.5-0.5b",
        recommendedDtype: "q4f16",
        tierLabel: "Strong WebGPU candidate (benchmark to confirm)",
        notes,
      };
    }

    if (input.webGpuHasF16) {
      notes.push(
        "WebGPU adapter with shader-f16 detected. Prefer the lightweight 0.5B–0.6B q4f16 model and run the benchmark before relying on it."
      );
      return {
        recommendedBackend: "webgpu",
        recommendedModelId: "qwen2.5-0.5b",
        recommendedDtype: "q4f16",
        tierLabel: "Moderate WebGPU candidate",
        notes,
      };
    }

    notes.push(
      "WebGPU adapter detected, but shader-f16 is unavailable. Use q8 (smaller than q4) or q4 on WebGPU, or fall back to WASM."
    );
    return {
      recommendedBackend: "webgpu",
      recommendedModelId: "qwen2.5-0.5b",
      recommendedDtype: "q8",
      tierLabel: "WebGPU (no shader-f16)",
      notes,
    };
  }

  if (input.hasWasm) {
    notes.push(
      "No usable WebGPU adapter obtained — WASM CPU inference is the only available backend. Expect slower generation; the lightweight 0.5B q8 model is the safest test candidate."
    );
    return {
      recommendedBackend: "wasm",
      recommendedModelId: "qwen2.5-0.5b",
      recommendedDtype: "q8",
      tierLabel: "WASM-only (CPU fallback)",
      notes,
    };
  }

  notes.push(
    "Neither WebGPU nor WebAssembly is available. Use deterministic progression and analytics only."
  );
  return {
    recommendedBackend: null,
    recommendedModelId: null,
    recommendedDtype: null,
    tierLabel: "Unsupported — deterministic mode only",
    notes,
  };
}

export async function detectDeviceCapabilities(): Promise<DeviceCapabilities> {
  const nav =
    typeof navigator !== "undefined"
      ? (navigator as Navigator & {
          gpu?: NavigatorGpuLike;
          deviceMemory?: number;
        })
      : null;

  const hasNavigatorGpu = Boolean(nav?.gpu);
  const hasWasm = typeof WebAssembly === "object" && WebAssembly !== null;
  const deviceMemoryGb =
    typeof nav?.deviceMemory === "number" ? nav.deviceMemory : null;
  const hardwareConcurrency =
    typeof nav?.hardwareConcurrency === "number" ? nav.hardwareConcurrency : null;

  let webGpuAdapterAvailable = false;
  let webGpuHasF16 = false;
  let webGpuMaxBufferMb: number | null = null;
  let webGpuAdapterLabel: string | null = null;
  let webGpuError: string | null = null;

  if (hasNavigatorGpu && nav?.gpu) {
    try {
      const adapter = await nav.gpu.requestAdapter({
        powerPreference: "high-performance",
      });
      if (adapter) {
        webGpuAdapterAvailable = true;
        webGpuHasF16 = Boolean(adapter.features?.has("shader-f16"));
        if (typeof adapter.limits?.maxStorageBufferBindingSize === "number") {
          webGpuMaxBufferMb = Math.round(
            adapter.limits.maxStorageBufferBindingSize / (1024 * 1024)
          );
        }
        const info =
          adapter.info ??
          (typeof adapter.requestAdapterInfo === "function"
            ? await adapter.requestAdapterInfo().catch(() => null)
            : null);
        if (info) {
          const parts = [info.vendor, info.architecture, info.description || info.device]
            .filter(Boolean)
            .map((p) => String(p).trim());
          webGpuAdapterLabel = parts.length > 0 ? parts.join(" · ") : "WebGPU adapter";
        }
      } else {
        webGpuError = "navigator.gpu is present, but requestAdapter() returned null.";
      }
    } catch (err) {
      webGpuError =
        err instanceof Error ? err.message : "Failed to request WebGPU adapter.";
    }
  }

  let storageQuotaMb: number | null = null;
  let storageUsageMb: number | null = null;
  if (nav?.storage?.estimate) {
    try {
      const est = await nav.storage.estimate();
      if (typeof est.quota === "number") {
        storageQuotaMb = Math.round(est.quota / (1024 * 1024));
      }
      if (typeof est.usage === "number") {
        storageUsageMb = Math.round(est.usage / (1024 * 1024));
      }
    } catch {
      // Ignore estimate errors
    }
  }

  const availableBackends: InferenceBackend[] = [];
  if (webGpuAdapterAvailable) availableBackends.push("webgpu");
  if (hasWasm) availableBackends.push("wasm");

  const rec = selectRecommendedConfig({
    webGpuAdapterAvailable,
    webGpuHasF16,
    webGpuMaxBufferMb,
    hasWasm,
    deviceMemoryGb,
  });

  const notes = [...rec.notes];
  if (deviceMemoryGb !== null) {
    notes.push(
      `Browser reports ~${deviceMemoryGb} GB device memory (capped/coarse hint — not a guarantee of free RAM).`
    );
  }
  if (storageQuotaMb !== null && storageUsageMb !== null) {
    const freeMb = Math.max(0, storageQuotaMb - storageUsageMb);
    if (freeMb < 1200) {
      notes.push(
        `Low estimated browser storage available (~${freeMb} MB free). Larger models may fail to cache.`
      );
    }
  }

  return {
    checkedAt: new Date().toISOString(),
    hasNavigatorGpu,
    webGpuAdapterAvailable,
    webGpuHasF16,
    webGpuMaxBufferMb,
    webGpuAdapterLabel,
    webGpuError,
    hasWasm,
    deviceMemoryGb,
    hardwareConcurrency,
    storageQuotaMb,
    storageUsageMb,
    availableBackends,
    ...rec,
    notes,
  };
}
