# System Architecture — API TaskApp Compiler Studio

## 1. Architectural Principles

1. **Deterministic Compilation Core**: Specification ingestion, normalization, schema diffing, workflow planning, IR generation, dry-run evaluation, and Saga rollback execute deterministically in TypeScript without runtime AI dependencies.
2. **Bounded Server-Side AI Proxy**: Natural-language intent extraction, goal refinement, and optional UI copy enrichment are proxied through Express (`server.ts`) at `temperature: 0` with strict Zod validation. API keys remain exclusively in server environment variables (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`) and are never sent to or collected in the browser.
3. **Read/Write Separation & Saga Safety**: Read (`GET`) endpoints compile to `query` + `filter` steps; state-mutating operations compile to `approval_gated` `mutation` nodes carrying explicit inverse `CompensationSpec` definitions.

## 2. Module Breakdown

* **`server.ts`** — Express backend & Vite dev middleware entry point:
  * `GET /api/providers`: Reports configured state (`boolean`) and model catalogs for Gemini, Groq, and OpenRouter without exposing secrets.
  * `POST /api/compiler/parse-intent`: Parses natural-language operational goals against a summarized NCG into typed `IntentGraph` JSON (entities, actions, constraints, query/path/body parameters).
  * `POST /api/compiler/refine-goal`: Evaluates ambiguity in operational goals and returns clarifying questions plus a refined goal statement.
  * `POST /api/compiler/enrich`: Generates optional plain-language UI labels, descriptions, and tooltips for compiled IR nodes.
* **`src/lib/compiler/ingestor.ts`** — Multi-format parser supporting OpenAPI 3.x (YAML/JSON), AsyncAPI 2.x, and HTTP/`curl` logs; outputs `NCG` with line/column `SpecValidationError[]`, security schemes, inferred entity properties, compensation linkages, and `many_to_one` / `one_to_many` / `many_to_many` relations.
* **`src/lib/compiler/diff.ts`** — Compares active `ncg` against `baselineNcg` for entity, action, and parameter drift.
* **`src/lib/compiler/planner.ts`** — Converts confirmed `IntentGraph` + `NCG` into `WorkflowPlan` and `IRGraph` (`query` → `filter` → `mutation`) with `IREdge` bindings and `CompensationSpec`.
* **`src/lib/compiler/export.ts`** — Produces versioned `JdCardArtifact` JSON (embedding semantic `uiProjection` primitives plus full `ir`/`intent` for round-trip restore) and standalone `JdCardRunner` React TSX components.
* **`src/lib/runtime/saga-executor.ts`** — Deterministic verification & simulation engine:
  * `createSandboxDataset`: Builds realistic sandbox records (including the Fleet Management canonical scenario or schema-derived records).
  * `runVerificationSuite`: Runs `SCHEMA_VAL`, `SAGA_COMPENSATION`/`DAG_INTEGRITY`, `AUTH_SCOPES`, and `DRY_RUN_OP` checks with zero side effects.
  * `runSagaSimulation`: Executes IR nodes sequentially, honors per-node breakpoints (preserving filtered datasets across pause/resume), and injects Chaos HTTP 503 faults to verify reverse-order compensation back to `beforeSnapshot`.
* **`src/store.ts`** — Zustand state container managing spec undo/redo history, active/baseline NCGs, staged parameters, AI provider selection, enrichment labels, breakpoints, Saga run state, localStorage card library, and light/dark theme state.
* **`src/components/`**:
  * `GraphView.tsx` (`@xyflow/react`): Interactive DAG canvas with edge connections, breakpoint toggles (`B`), and live node execution status highlights.
  * `NcgInspector.tsx`: Interactive NCG capability tree alongside the selected IR node detail inspector.
  * `JdCardPreview.tsx`: Live Stage 06 `jdCard` UI projection (`Metric-Card`, `Filter-Group`, `Data-Table`, `Action-Trigger-Button`) with inline transactional confirmation dialog.

## 3. Compiler & Runtime Data Flow

```
[OpenAPI / AsyncAPI / HTTP Spec]
        |
        v (ingestor.ts)
[NCG + Validation Diagnostics] ---> (diff.ts vs Baseline NCG) ---> [Visual Drift Panel]
        |
        +---> [POST /api/compiler/parse-intent | refine-goal] (server.ts, temp=0, Zod)
                        |
                        v
        [Staged Parameter Calibration] ---> (User Confirm & Finalize)
                                                    |
                                                    v (planner.ts)
                                            [Execution IR DAG]
                                                    |
          +-----------------------+-----------------+---------------------+
          |                       |                                       |
          v (Stage 03)            v (Stage 04)                            v (Stage 05)
[GraphView + NCG Inspector]  [runVerificationSuite]               [runSagaSimulation]
  + optional /api/enrich      (Dry-Run Before/After)              (Breakpoints + Chaos Rollback)
                                                                          |
                                                                          v (Stage 06)
                                                             [JdCardPreview + JSON/TSX Export]
```
