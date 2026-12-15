# API TaskApp Compiler Studio (API2UI Studio)

API TaskApp Compiler Studio is a deterministic, schema-constrained compiler that transforms OpenAPI, AsyncAPI, and raw HTTP traffic logs into transaction-safe micro-interfaces (`jdCard` artifacts) with out-of-band dry-run verification, a Saga compensation sandbox, and React/JSON export.

## Core Capabilities

1. **Stage 01 — Ingest & Drift Detection**:
   - Auto-detects and normalizes OpenAPI 3.x (YAML/JSON), AsyncAPI, and raw HTTP / `curl` traffic logs into a Normalized Capability Graph (NCG).
   - Performs line- and column-accurate syntax validation and reports blocking errors or warnings inline (`autoRepair` toggle supported).
   - Detects API schema drift against the compiled baseline and renders a side-by-side Entity, Action, and Parameter diff before syncing.

2. **Stage 02 — Intent Compilation & Parameter Staging**:
   - Server-proxied AI parsing supports **Google Gemini** (`gemini-4-hydrogen`, `gemini-3.5-flash-lite`), **Groq**, and **OpenRouter** configured strictly via server environment variables.
   - Extracts operational goals into target entities, actions, constraints, and suggested query/path/body parameters with an interactive staging confirmation panel and ambiguity refinement loop.

3. **Stage 03 — Compile, Interactive DAG & NCG Tree Inspector**:
   - Deterministically lowers the finalized Intent Graph into an Intermediate Representation (IR) DAG separating `query`, `filter`, and `mutation` steps with explicit Saga compensation paths.
   - Inspect NCG entities, schema fields, relations, endpoints, and selected IR node details, plus optional AI UI label/tooltip enrichment.

4. **Stage 04 — Verify (Out-of-Band Dry Run)**:
   - Runs structural, compensation, auth-scope, and non-mutating dataset checks against a synthetic sandbox seeded from your schema (including the canonical Fleet Management scenario), presenting exact before/after record diffs before any write step runs.

5. **Stage 05 — Lab (Breakpoint Debugger & Saga Chaos Sandbox)**:
   - Toggle breakpoints on individual DAG nodes, step/resume execution, inspect step-level logs, and enable **Chaos Fault Injection (HTTP 503)** to verify reverse-order Saga compensation restoring the exact baseline snapshot.

6. **Stage 06 — Preview & Export (`jdCard`)**:
   - Renders the live schema-driven `jdCard` UI projection (`Metric-Card`, `Filter-Group`, `Data-Table`, `Action-Trigger-Button`) with inline confirmation gating, downloadable `jdCard` JSON artifacts, standalone React `JdCardRunner` TSX export, and local workspace save/load snapshots.

## Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Server Environment Variables
Copy `.env.example` to `.env` and add at least one AI provider key:
```env
GEMINI_API_KEY=your_gemini_api_key_here
# Optional additional server-proxied providers:
GROQ_API_KEY=your_groq_api_key_here
OPENROUTER_API_KEY=your_openrouter_api_key_here
APP_URL=http://localhost:3000
```

### 3. Run Development Server
```bash
npm run dev
```
The Express + Vite application serves on `http://localhost:3000`.

## Verification & Scripts

* **Run Unit Tests**: `npm test` (Vitest suite covering ingestion, syntax errors, relations, planner IR, dry-run verification, breakpoint resume, chaos Saga rollback, and export)
* **Typecheck**: `npm run lint` (`tsc --noEmit`)
* **Build Production Bundle**: `npm run build` (builds client assets into `dist/` and bundles `server.ts` into `dist/server.cjs`)
* **Start Production Server**: `npm start`

## Known Limitations (v1)

* **Sandbox Execution Only**: Stage 04 Dry-Run and Stage 05 Saga Lab execute against deterministic client-side sandbox datasets inferred from the specification rather than dispatching live network calls to external production APIs.
* **Local Workspace Persistence**: Saved `jdCard` snapshots are persisted in browser `localStorage` (`api2ui_saved_cards`).
* **AI Provider Keys**: Configured AI providers must be supplied via server-side environment variables (`.env`); providers without a configured key display as unconfigured in the studio selector.
