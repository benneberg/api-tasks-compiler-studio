# API TaskApp Compiler Studio

[![Node.js >=20](https://img.shields.io/badge/Node.js-%E2%89%A520-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![TypeScript 5.8](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=0f172a)](https://react.dev/)
[![Vite 6](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![Express](https://img.shields.io/badge/Express-4.21-1C1917?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![Tests: Vitest](https://img.shields.io/badge/Tests-Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white)](https://vitest.dev/)
[![GitInfoGraphics](https://img.shields.io/badge/Infographic-gitinfographics-0F172A?style=flat-square)](https://www.npmjs.com/package/gitinfographics)

API TaskApp Compiler Studio is a deterministic, schema-constrained compiler that transforms OpenAPI 3.x, AsyncAPI 2.x, and raw HTTP/`curl` traffic logs into transaction-safe micro-interfaces (`jdCard` artifacts) with out-of-band dry-run verification, a Saga compensation sandbox, and standalone React/JSON export.

![API TaskApp Compiler Studio Infographic](./docs/infographic.svg)

## Key Features

- **Ingest & Drift Detection**: Normalizes OpenAPI, AsyncAPI, and HTTP/`curl` logs into a Normalized Capability Graph with line-accurate validation and side-by-side schema drift diffs.
- **Server Intent Parsing**: Translates operational goals into target entities, constraints, and staged query/path/body parameters via Gemini, Groq, or OpenRouter at zero temperature.
- **Deterministic DAG Compiler**: Lowers confirmed intents into `query`, `filter`, and approval-gated `mutation` nodes with interactive tree inspection and optional AI copy enrichment.
- **Out-of-Band Dry-Run Suite**: Runs structural, auth-scope, and Saga safety checks against synthetic schema datasets, showing exact before/after diffs with zero side effects.
- **Saga Chaos & Breakpoints**: Steps through DAG nodes with toggleable breakpoints and simulates HTTP 503 failures to verify reverse-order rollback to the exact baseline snapshot.
- **Live jdCard Export**: Renders schema-driven UI primitives (`Metric-Card`, `Filter-Group`, `Data-Table`, `Action-Trigger-Button`) and exports `jdCard` JSON or standalone React TSX runners.

## Compiler Pipeline

| Stage | Workspace Tab | Purpose |
| :--- | :--- | :--- |
| 01 | Ingest | Auto-detect spec format, inspect validation diagnostics, and sync schema drift diffs |
| 02 | Intent | Enter natural-language goal, resolve ambiguities, and calibrate staged parameters |
| 03 | Compile | Explore the interactive XYFlow DAG, inspect the NCG tree, and enrich UI labels |
| 04 | Verify | Execute non-mutating dry-run verification checks and inspect projected record diffs |
| 05 | Lab | Set breakpoints, step/resume Saga execution, and test Chaos Fault Injection rollbacks |
| 06 | Preview | Interact with the live `jdCard` projection, save snapshots, and export JSON or React TSX |

## Tech Stack

- **Frontend**: React 19, TypeScript 5.8, Zustand, Tailwind CSS v4, `@xyflow/react`, Lucide Icons
- **Backend Proxy**: Express 4, `@google/genai`, Zod schema validation, `js-yaml`
- **Build & Tooling**: Vite 6, esbuild, `tsx`, Vitest, GitHub Actions, `gitinfographics`

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Server Environment Variables

Copy `.env.example` to `.env` and set at least one server-side AI provider key:

```env
GEMINI_API_KEY=your_gemini_api_key_here
# Optional additional server-proxied providers:
GROQ_API_KEY=your_groq_api_key_here
OPENROUTER_API_KEY=your_openrouter_api_key_here
APP_URL=http://localhost:3000
```

### 3. Start Development Server

```bash
npm run dev
```

The Express and Vite server starts on `http://localhost:3000`.

## Scripts & CI/CD

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Express + Vite development server on port `3000` |
| `npm test` | Run the Vitest compiler and Saga runtime test suite |
| `npm run lint` | Run TypeScript typechecking (`tsc --noEmit`) |
| `npm run build` | Build frontend assets (`dist/`) and bundle server (`dist/server.cjs`) |
| `npm start` | Start the compiled production server |
| `npm run infographic` | Regenerate `docs/infographic.svg` from `README.md` using `gitinfographics` |

Automated GitHub Actions workflows live in `.github/workflows/`:

- **CI (`.github/workflows/ci.yml`)**: Runs `npm ci`, `npm run lint`, `npm test`, and `npm run build` on every push and pull request.
- **Infographic Sync (`.github/workflows/infographic.yml`)**: Automatically regenerates and commits `docs/infographic.svg` via `gitinfographics` when `README.md` changes on the default branch.

## Known Limitations (v1)

- **Sandbox Execution Only**: Dry-Run checks and the Saga Lab simulate execution against deterministic schema-derived datasets rather than dispatching live network calls to external production APIs.
- **Local Workspace Persistence**: Saved `jdCard` snapshots persist locally in browser storage (`api2ui_saved_jdcards`).
- **Server-Side AI Credentials**: AI provider keys must be configured in server environment variables; unconfigured providers remain disabled in the studio selector.

## Documentation

- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — System architecture, API endpoints, and compiler/runtime data flow
- [`REQS.md`](./REQS.md) — Core compiler specification and canonical fleet management scenario
