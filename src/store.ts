import { create } from "zustand";
import {
  NCG,
  IntentGraph,
  WorkflowPlan,
  IRGraph,
  GoalRefinement,
  SpecFormat,
  AIProvider,
  ProviderStatus,
  UIEnrichmentMap,
  DryRunReport,
  SagaExecutionResult,
} from "./types";
import { ingestSpec } from "./lib/compiler/ingestor";
import { planWorkflow, buildIR } from "./lib/compiler/planner";
import { buildJdCardArtifact, JdCardArtifact } from "./lib/compiler/export";
import {
  createSandboxDataset,
  runVerificationSuite,
  runSagaSimulation,
} from "./lib/runtime/saga-executor";

export type ThemePreset = "light" | "dark";

interface StudioState {
  // Core Compiler Graph State
  ncg: NCG | null;
  intent: IntentGraph | null;
  plan: WorkflowPlan | null;
  ir: IRGraph | null;
  goal: string;
  refinement: GoalRefinement | null;

  // Ingestion & History
  sourceSpec: string;
  specFormat: SpecFormat;
  autoRepair: boolean;
  compiledNcg: NCG | null;
  specHistoryPast: string[];
  specHistoryFuture: string[];

  // Provider / Model Routing
  providers: ProviderStatus[];
  provider: AIProvider;
  model: string;

  // UI & Theme
  themePreset: ThemePreset;
  isCompiling: boolean;
  isRefining: boolean;
  isEnriching: boolean;
  error: string | null;

  // Staging & Enrichment
  stagingIntent: IntentGraph | null;
  hasConfirmedIntent: boolean;
  uiEnrichment: UIEnrichmentMap;

  // Verification, Debugger & Saga Runtime
  dryRunReport: DryRunReport | null;
  breakpoints: string[];
  chaosEnabled: boolean;
  sandboxDataset: Record<string, any>[];
  sagaResult: SagaExecutionResult | null;

  // Saved jdCard Micro-Apps
  savedCards: JdCardArtifact[];

  // Actions
  setGoal: (goal: string) => void;
  setSpecFormat: (format: SpecFormat) => void;
  setAutoRepair: (autoRepair: boolean) => void;
  ingestSpec: (content: string, recordHistory?: boolean) => void;
  undoSpec: () => void;
  redoSpec: () => void;
  fetchProviders: () => Promise<void>;
  setProvider: (provider: AIProvider) => void;
  setModel: (model: string) => void;
  setThemePreset: (preset: ThemePreset) => void;
  refineGoal: () => Promise<void>;
  applyRefinedGoal: (goal: string) => void;
  compile: () => Promise<void>;
  finalizeIntent: () => void;
  enrichUI: () => Promise<void>;
  updateStagingParameter: (actionId: string, paramName: string, value: string) => void;
  syncCompiledNcg: () => void;
  runDryRun: () => void;
  toggleBreakpoint: (nodeId: string) => void;
  setChaosEnabled: (enabled: boolean) => void;
  runSaga: (startFromIndex?: number) => void;
  resetSaga: () => void;
  saveCurrentCard: (title?: string) => JdCardArtifact | null;
  deleteSavedCard: (id: string) => void;
  loadSavedCard: (card: JdCardArtifact) => void;
  reset: (defaultSpec?: string) => void;
}

const STORAGE_KEY = "api2ui_saved_jdcards";

function loadCardsFromStorage(): JdCardArtifact[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveCardsToStorage(cards: JdCardArtifact[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
  } catch (e) {
    console.error("Failed to save to localStorage", e);
  }
}

export const useStudioStore = create<StudioState>((set, get) => ({
  ncg: null,
  intent: null,
  plan: null,
  ir: null,
  goal: "",
  refinement: null,

  sourceSpec: "",
  specFormat: "auto",
  autoRepair: true,
  compiledNcg: null,
  specHistoryPast: [],
  specHistoryFuture: [],

  providers: [
    {
      id: "gemini",
      label: "Google Gemini",
      configured: true,
      envVar: "GEMINI_API_KEY",
      models: [
        { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (Fast)" },
        { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite" },
      ],
    },
    {
      id: "groq",
      label: "Groq Cloud",
      configured: false,
      envVar: "GROQ_API_KEY",
      models: [
        { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B Versatile" },
        { id: "llama-3.1-8b-instant", label: "Llama 3.1 8B Instant" },
      ],
    },
    {
      id: "openrouter",
      label: "OpenRouter",
      configured: false,
      envVar: "OPENROUTER_API_KEY",
      models: [
        { id: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash (OR)" },
        { id: "openai/gpt-4o-mini", label: "GPT-4o Mini (OR)" },
        { id: "anthropic/claude-3.5-sonnet", label: "Claude 3.5 Sonnet (OR)" },
      ],
    },
  ],
  provider: "gemini",
  model: "gemini-4-hydrogen",

  themePreset: "light",
  isCompiling: false,
  isRefining: false,
  isEnriching: false,
  error: null,

  stagingIntent: null,
  hasConfirmedIntent: false,
  uiEnrichment: {},

  dryRunReport: null,
  breakpoints: [],
  chaosEnabled: false,
  sandboxDataset: [],
  sagaResult: null,

  savedCards: loadCardsFromStorage(),

  setGoal: (goal) => set({ goal }),

  setSpecFormat: (specFormat) => {
    const { sourceSpec, autoRepair } = get();
    set({ specFormat });
    if (sourceSpec) {
      const ncg = ingestSpec(sourceSpec, specFormat, autoRepair);
      set({ ncg, error: null });
    }
  },

  setAutoRepair: (autoRepair) => {
    const { sourceSpec, specFormat } = get();
    set({ autoRepair });
    if (sourceSpec) {
      const ncg = ingestSpec(sourceSpec, specFormat, autoRepair);
      set({ ncg, error: null });
    }
  },

  ingestSpec: (content, recordHistory = true) => {
    const { specFormat, autoRepair, sourceSpec, specHistoryPast, compiledNcg } = get();
    try {
      const ncg = ingestSpec(content, specFormat, autoRepair);
      const nextPast =
        recordHistory && sourceSpec && sourceSpec !== content
          ? [...specHistoryPast.slice(-24), sourceSpec]
          : specHistoryPast;

      set({
        ncg,
        sourceSpec: content,
        compiledNcg: compiledNcg ? compiledNcg : ncg,
        specHistoryPast: nextPast,
        specHistoryFuture: recordHistory ? [] : get().specHistoryFuture,
        error: null,
      });
    } catch (e: any) {
      set({ error: "Failed to ingest specification: " + e.message });
    }
  },

  undoSpec: () => {
    const { specHistoryPast, specHistoryFuture, sourceSpec, specFormat, autoRepair } = get();
    if (specHistoryPast.length === 0) return;
    const previous = specHistoryPast[specHistoryPast.length - 1];
    const ncg = ingestSpec(previous, specFormat, autoRepair);
    set({
      sourceSpec: previous,
      ncg,
      specHistoryPast: specHistoryPast.slice(0, -1),
      specHistoryFuture: [sourceSpec, ...specHistoryFuture],
    });
  },

  redoSpec: () => {
    const { specHistoryPast, specHistoryFuture, sourceSpec, specFormat, autoRepair } = get();
    if (specHistoryFuture.length === 0) return;
    const next = specHistoryFuture[0];
    const ncg = ingestSpec(next, specFormat, autoRepair);
    set({
      sourceSpec: next,
      ncg,
      specHistoryPast: [...specHistoryPast, sourceSpec],
      specHistoryFuture: specHistoryFuture.slice(1),
    });
  },

  fetchProviders: async () => {
    try {
      const res = await fetch("/api/providers");
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.providers) && data.providers.length > 0) {
        set({ providers: data.providers });
      }
    } catch {
      // Ignore network hiccup on initial boot; default list remains available
    }
  },

  setProvider: (provider) => {
    const catalog = get().providers.find((p) => p.id === provider);
    const defaultModel = catalog?.models[0]?.id || get().model;
    set({ provider, model: defaultModel });
  },

  setModel: (model) => set({ model }),

  setThemePreset: (themePreset) => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", themePreset === "dark");
    }
    set({ themePreset });
  },

  refineGoal: async () => {
    const { goal, ncg, provider, model } = get();
    if (!goal.trim() || !ncg || ncg.isValid === false) {
      set({ error: "A valid API specification and operational goal are required." });
      return;
    }

    set({ isRefining: true, error: null });

    try {
      const response = await fetch("/api/compiler/refine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal, ncg, provider, model }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error || `Request failed (${response.status})`);
      }

      set({ refinement: payload as GoalRefinement, isRefining: false });
    } catch (e: any) {
      set({ error: e.message || "Refinement failed", isRefining: false });
    }
  },

  applyRefinedGoal: (goal) => {
    set({ goal, refinement: null });
  },

  compile: async () => {
    const { goal, ncg, provider, model } = get();
    if (!goal.trim() || !ncg) {
      set({ error: "Goal and API specification are required." });
      return;
    }
    if (ncg.isValid === false) {
      set({ error: "Fix specification syntax errors in Stage 01 before compiling." });
      return;
    }

    set({
      isCompiling: true,
      error: null,
      stagingIntent: null,
      hasConfirmedIntent: false,
      uiEnrichment: {},
    });

    try {
      const response = await fetch("/api/compiler/intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal, ncg, provider, model }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error || `Request failed (${response.status})`);
      }

      set({ stagingIntent: payload as IntentGraph, isCompiling: false });
    } catch (e: any) {
      set({ error: e.message || "Intent compilation failed", isCompiling: false });
    }
  },

  finalizeIntent: () => {
    const { stagingIntent, ncg, goal } = get();
    if (!stagingIntent || !ncg) {
      set({ error: "Staging intent and NCG are required to finalize." });
      return;
    }

    const plan = planWorkflow(stagingIntent, ncg);
    const ir = buildIR(plan, ncg, goal, stagingIntent);
    const dataset = createSandboxDataset(ncg, ir.metadata.targetEntities[0]);
    const dryRunReport = runVerificationSuite(ncg, ir);

    set({
      intent: stagingIntent,
      plan,
      ir,
      compiledNcg: ncg,
      hasConfirmedIntent: true,
      sandboxDataset: dataset,
      dryRunReport,
      sagaResult: null,
      error: null,
    });
  },

  enrichUI: async () => {
    const { ncg, ir, provider, model } = get();
    if (!ncg || !ir) return;
    set({ isEnriching: true, error: null });

    try {
      const response = await fetch("/api/compiler/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ncg, ir, provider, model }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.error || "UI enrichment failed");
      }
      set({ uiEnrichment: payload.enrichment || {}, isEnriching: false });
    } catch (e: any) {
      set({ error: e.message || "UI enrichment failed", isEnriching: false });
    }
  },

  updateStagingParameter: (actionId, paramName, value) => {
    const { stagingIntent } = get();
    if (!stagingIntent) return;

    const updatedParams =
      stagingIntent.parameters?.map((p) => {
        if (p.actionId === actionId && p.paramName === paramName) {
          return { ...p, suggestedValue: value };
        }
        return p;
      }) || [];

    set({
      stagingIntent: {
        ...stagingIntent,
        parameters: updatedParams,
      },
    });
  },

  syncCompiledNcg: () => {
    const { ncg } = get();
    if (ncg) {
      set({ compiledNcg: ncg });
    }
  },

  runDryRun: () => {
    const { ncg, ir } = get();
    const report = runVerificationSuite(ncg, ir);
    set({ dryRunReport: report });
  },

  toggleBreakpoint: (nodeId) => {
    const { breakpoints } = get();
    const exists = breakpoints.includes(nodeId);
    set({
      breakpoints: exists
        ? breakpoints.filter((id) => id !== nodeId)
        : [...breakpoints, nodeId],
    });
  },

  setChaosEnabled: (chaosEnabled) => set({ chaosEnabled }),

  runSaga: (startFromIndex = 0) => {
    const { ir, ncg, sandboxDataset, breakpoints, chaosEnabled, sagaResult } = get();
    if (!ir || ir.nodes.length === 0) return;

    const initialDataset =
      sandboxDataset.length > 0
        ? sandboxDataset
        : createSandboxDataset(ncg, ir.metadata.targetEntities[0]);

    const result = runSagaSimulation({
      ir,
      ncg,
      initialDataset,
      breakpoints: new Set(breakpoints),
      chaosEnabled,
      startFromIndex,
      existingState: startFromIndex > 0 && sagaResult ? sagaResult : undefined,
    });

    set({
      sandboxDataset: result.afterSnapshot,
      sagaResult: result,
    });
  },

  resetSaga: () => {
    const { ncg, ir } = get();
    const freshDataset = createSandboxDataset(ncg, ir?.metadata.targetEntities[0]);
    set({
      sandboxDataset: freshDataset,
      sagaResult: null,
    });
  },

  saveCurrentCard: (title) => {
    const { ir, intent, savedCards, uiEnrichment } = get();
    if (!ir) {
      set({ error: "No compiled IR available to save as jdCard artifact." });
      return null;
    }
    const card = buildJdCardArtifact(
      ir,
      intent,
      title || ir.metadata.originalGoal || "Compiled jdCard",
      uiEnrichment
    );
    const updated = [card, ...savedCards.filter((c) => c.id !== card.id)];
    saveCardsToStorage(updated);
    set({ savedCards: updated });
    return card;
  },

  deleteSavedCard: (id) => {
    const { savedCards } = get();
    const updated = savedCards.filter((c) => c.id !== id);
    saveCardsToStorage(updated);
    set({ savedCards: updated });
  },

  loadSavedCard: (card) => {
    const { ncg } = get();
    const restoredIr = card.ir || null;
    const restoredIntent = card.intent || null;
    const dataset = restoredIr
      ? createSandboxDataset(ncg, restoredIr.metadata.targetEntities[0])
      : [];
    const dryRunReport = restoredIr ? runVerificationSuite(ncg, restoredIr) : null;

    set({
      goal: card.contracts.inboundIntent,
      intent: restoredIntent,
      stagingIntent: restoredIntent,
      ir: restoredIr,
      hasConfirmedIntent: Boolean(restoredIr),
      sandboxDataset: dataset,
      dryRunReport,
      sagaResult: null,
      error: null,
    });
  },

  reset: (defaultSpec) => {
    const spec = defaultSpec ?? get().sourceSpec;
    const ncg = spec ? ingestSpec(spec, get().specFormat, get().autoRepair) : null;
    set({
      ncg,
      compiledNcg: ncg,
      sourceSpec: spec,
      intent: null,
      plan: null,
      ir: null,
      goal: "",
      refinement: null,
      error: null,
      stagingIntent: null,
      hasConfirmedIntent: false,
      uiEnrichment: {},
      dryRunReport: null,
      breakpoints: [],
      chaosEnabled: false,
      sandboxDataset: [],
      sagaResult: null,
      specHistoryPast: [],
      specHistoryFuture: [],
    });
  },
}));
