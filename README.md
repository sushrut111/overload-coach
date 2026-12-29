# Overload Coach

A personal, local-first progressive overload workout tracker (PWA).

**Live app:** https://sushrut111.github.io/overload-coach/

All workout history, routines, custom exercises, and settings are stored locally in your browser's IndexedDB. No backend or account is required. The hosted GitHub Pages site records anonymous page-view counts only via Google Analytics (no workout data is ever sent).

## Current status

- **Milestone 1 (implemented):** Responsive mobile-first workout tracker, IndexedDB persistence (Dexie.js), RepDB exercise catalogue (708 exercises) with search/filters, custom exercises, routine builder/editor, workout logger with set-level tracking (weight, reps, RIR, set type, notes), workout history, rest timer, per-exercise `kg`/`lb` display toggles (stored canonically in `kg`), and versioned JSON export/import with Zod validation.
- **Milestone 2 (implemented):** Standalone deterministic double-progression engine (barbell, dumbbell, machine/cable, unilateral, bodyweight, static hold, and cardio strategies), RIR-aware recommendations with tap-friendly tooltips, manual overrides, Recharts analytics dashboard, PR and plateau tracking, and saved recommendation vs actual comparisons.
- **Milestone 3 (planned):** Numerical ML model (PyTorch -> ONNX Runtime Web).
- **Milestone 4 (in progress):** Optional on-device conversational AI coach (`@huggingface/transformers` loaded dynamically inside a Web Worker), verified candidate models (`Qwen2.5 0.5B Instruct`, `Qwen3 0.6B`, `Qwen2.5 1.5B Instruct`), WebGPU adapter/shader-f16 & WASM capability detection, benchmark screen, persistent worker store, cache detection, and strictly grounded structured workout context are wired up (weights are never bundled in the app or PWA precache). Real-device testing on mobile found WebGPU unavailable and WASM inference crashing the tab, plus weak output quality on `0.5B` — deterministic Q&A and desktop/model strategy remain under review.
- **Milestone 5 (in progress):** GitHub Pages deployment, GitHub Actions workflow, PWA offline caching (`vite-plugin-pwa`, manifest scoped to `/overload-coach/`, update prompt, `navigator.storage.persist()`), and timestamp-accurate rest timer with chime/vibration/notification alerts are implemented; Playwright E2E tests and real-device testing remain.

## Development

```bash
npm install
npm run dev
npm test
npm run build
```

## Attribution

Exercise data by [RepDB](https://repdb.co) (free-tier schema v3, bundled for in-app use only under the RepDB Free Tier License v1.0). Paid-tier preview animations are not included.
