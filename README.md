# Overload Coach

A personal, local-first progressive overload workout tracker.

All workout history, routines, custom exercises, and settings are stored locally in your browser's IndexedDB. No backend, account, or telemetry is used.

## Current status

- **Milestone 1 (implemented):** Responsive mobile-first workout tracker, IndexedDB persistence (Dexie.js), RepDB exercise catalogue (708 exercises) with search/filters, custom exercises, routine builder/editor, workout logger with set-level tracking (weight, reps, RIR, set type, notes), workout history, rest timer, and versioned JSON export/import with Zod validation.
- **Milestone 2 (planned):** Deterministic double-progression engine, RIR-aware recommendations, explanations, analytics dashboard, PR and plateau tracking.
- **Milestone 3 (planned):** Numerical ML model (PyTorch -> ONNX Runtime Web).
- **Milestone 4 (planned):** Optional on-device conversational LLM (Transformers.js + WebGPU/WASM in a Web Worker).
- **Milestone 5 (planned):** GitHub Pages deployment, GitHub Actions, and PWA offline caching.

## Development

```bash
npm install
npm run dev
npm test
npm run build
```

## Attribution

Exercise data by [RepDB](https://repdb.co) (free-tier schema v3, bundled for in-app use only under the RepDB Free Tier License v1.0). Paid-tier preview animations are not included.
