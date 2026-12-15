import React, { useState, useEffect } from "react";
import {
  Database,
  Cpu,
  Zap,
  Play,
  Settings,
  Layers,
  Search,
  Terminal,
  ShieldCheck,
  AlertCircle,
  Save,
  Undo2,
  Redo2,
  Plus,
  Eye,
  EyeOff,
  Download,
  Trash2,
  FolderOpen,
  Sun,
  Moon,
  X,
  Code2,
  Check,
  HelpCircle,
  RotateCcw,
  Bug,
  StepForward,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useStudioStore } from "./store";
import { GraphView } from "./components/GraphView";
import { NcgInspector } from "./components/NcgInspector";
import { JdCardPreview } from "./components/JdCardPreview";
import { diffNcgs } from "./lib/compiler/diff";
import {
  buildJdCardArtifact,
  downloadJdCardJson,
  downloadReactBundle,
} from "./lib/compiler/export";
import { AIProvider, SpecFormat } from "./types";

const CANONICAL_FLEET_SPEC = `openapi: 3.0.0
info:
  title: Fleet Device Management API
  version: 1.2.0
components:
  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer
  schemas:
    Organization:
      type: object
      properties:
        id:
          type: string
        name:
          type: string
    Device:
      type: object
      properties:
        id:
          type: string
        name:
          type: string
        organizationId:
          type: string
        partnerId:
          type: string
        platform:
          type: string
        firmwareVersion:
          type: integer
        status:
          type: string
paths:
  /devices:
    get:
      operationId: getDevices
      summary: List fleet devices
      tags: [Device]
      parameters:
        - name: organization
          in: query
          required: true
          schema:
            type: string
        - name: partnerId
          in: query
          required: false
          schema:
            type: string
        - name: platform
          in: query
          required: false
          schema:
            type: string
  /devices/{id}/upgrade:
    post:
      operationId: upgradeFirmware
      summary: Upgrade device firmware version
      tags: [Device]
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                firmwareVersion:
                  type: integer
                  description: Target firmware version
  /devices/{id}/rollback-firmware:
    post:
      operationId: rollbackFirmware
      summary: Rollback device firmware version
      tags: [Device]
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
`;

type StageTab = "INGEST" | "INTENT" | "COMPILE" | "TEST" | "LAB" | "PREVIEW";

export default function App() {
  const {
    ncg,
    ir,
    intent,
    goal,
    refinement,
    isCompiling,
    isRefining,
    isEnriching,
    error,
    setGoal,
    setSpecFormat,
    setAutoRepair,
    ingestSpec,
    undoSpec,
    redoSpec,
    specFormat,
    autoRepair,
    specHistoryPast,
    specHistoryFuture,
    fetchProviders,
    providers,
    provider,
    model,
    setProvider,
    setModel,
    themePreset,
    setThemePreset,
    refineGoal,
    applyRefinedGoal,
    compile,
    finalizeIntent,
    enrichUI,
    uiEnrichment,
    updateStagingParameter,
    syncCompiledNcg,
    dryRunReport,
    runDryRun,
    breakpoints,
    toggleBreakpoint,
    chaosEnabled,
    setChaosEnabled,
    sagaResult,
    runSaga,
    resetSaga,
    savedCards,
    saveCurrentCard,
    deleteSavedCard,
    loadSavedCard,
    sourceSpec,
    compiledNcg,
    stagingIntent,
    hasConfirmedIntent,
    reset,
  } = useStudioStore();

  const [activeTab, setActiveTab] = useState<StageTab>("INGEST");
  const [reachedTab, setReachedTab] = useState<StageTab>("INGEST");
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [projectTitle, setProjectTitle] = useState("Fleet Firmware Updater");
  const [showSavedModal, setShowSavedModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);

  const triggerNotification = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3200);
  };

  const tabOrder: StageTab[] = ["INGEST", "INTENT", "COMPILE", "TEST", "LAB", "PREVIEW"];

  const updateTab = (tab: StageTab) => {
    setActiveTab(tab);
    if (tabOrder.indexOf(tab) > tabOrder.indexOf(reachedTab)) {
      setReachedTab(tab);
    }
  };

  const isReachable = (tab: StageTab) => {
    return tabOrder.indexOf(tab) <= tabOrder.indexOf(reachedTab);
  };

  useEffect(() => {
    ingestSpec(CANONICAL_FLEET_SPEC, false);
    fetchProviders();
  }, []);

  useEffect(() => {
    if (ir && ir.nodes.length > 0 && !selectedNodeId) {
      setSelectedNodeId(ir.nodes[0].id);
    }
  }, [ir]);

  const handleReset = () => {
    reset(CANONICAL_FLEET_SPEC);
    setProjectTitle("Untitled Workflow");
    setSelectedNodeId(null);
    setActiveTab("INGEST");
    setReachedTab("INGEST");
    triggerNotification("Created fresh workspace.");
  };

  const handleCompile = async () => {
    await compile();
  };

  const selectedIrNode = ir?.nodes.find((n) => n.id === selectedNodeId) || null;
  const activeProviderMeta = providers.find((p) => p.id === provider);
  const hasBlockingSpecError = ncg?.isValid === false;
  const driftDiff = diffNcgs(compiledNcg, ncg);

  return (
    <div className="min-h-screen bg-[#F5F6F8] dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans transition-colors duration-150 flex flex-col">
      {/* Top Bar Contract: 3 clean zones (Brand Title — Navigation Links — 1 Primary Action) */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-3.5 sticky top-0 z-40">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              updateTab("INGEST");
            }}
            className="font-serif text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            API2UI Studio
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
            <button
              type="button"
              onClick={() => updateTab("INGEST")}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Compiler
            </button>
            <button
              type="button"
              onClick={() => setShowSavedModal(true)}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Saved Cards ({savedCards.length})
            </button>
            <button
              type="button"
              onClick={() => setShowGuideModal(true)}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Documentation
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              className="studio-btn-primary flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus size={14} />
              New Project
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Controls & Pipeline Navigation */}
      <div className="bg-white dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 px-6 py-3">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
          {/* Editable Project Name & Pipeline Stage Tabs */}
          <div className="flex flex-wrap items-center gap-6">
            <input
              value={projectTitle}
              disabled={isReadOnly}
              onChange={(e) => setProjectTitle(e.target.value)}
              aria-label="Project title"
              className="font-serif text-base italic font-medium bg-transparent border-b border-transparent focus:border-blue-500 focus:outline-none text-slate-900 dark:text-slate-100 max-w-[200px]"
            />

            <div className="flex items-center gap-1 overflow-x-auto">
              {[
                { id: "01", key: "INGEST" as StageTab, label: "Ingest" },
                { id: "02", key: "INTENT" as StageTab, label: "Intent" },
                { id: "03", key: "COMPILE" as StageTab, label: "Compile" },
                { id: "04", key: "TEST" as StageTab, label: "Verify" },
                { id: "05", key: "LAB" as StageTab, label: "Saga Lab" },
                { id: "06", key: "PREVIEW" as StageTab, label: "Preview" },
              ].map((step) => {
                const active = activeTab === step.key;
                const reachable = isReachable(step.key);
                return (
                  <button
                    key={step.key}
                    type="button"
                    disabled={!reachable}
                    onClick={() => updateTab(step.key)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold"
                        : reachable
                        ? "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        : "text-slate-300 dark:text-slate-700 cursor-not-allowed"
                    }`}
                  >
                    <span className="font-mono text-[10px] mr-1.5 opacity-70">{step.id}</span>
                    {step.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Utility Toolbar: Undo/Redo, Save, Read-Only, Theme, Help */}
          <div className="flex items-center gap-2">
            <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-md overflow-hidden bg-white dark:bg-slate-900">
              <button
                type="button"
                onClick={undoSpec}
                disabled={isReadOnly || specHistoryPast.length === 0}
                title="Undo Spec Edit"
                className="p-2 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 border-r border-slate-200 dark:border-slate-700"
              >
                <Undo2 size={14} />
              </button>
              <button
                type="button"
                onClick={redoSpec}
                disabled={isReadOnly || specHistoryFuture.length === 0}
                title="Redo Spec Edit"
                className="p-2 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30"
              >
                <Redo2 size={14} />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                if (!ir) {
                  triggerNotification("Compile an intent graph in Stage 02 before saving.");
                  return;
                }
                const saved = saveCurrentCard(projectTitle);
                if (saved) triggerNotification(`Saved "${saved.metadata.title}" to library.`);
              }}
              title="Save Compiled jdCard"
              className="studio-btn-secondary py-2 px-3 flex items-center gap-1.5"
            >
              <Save size={14} />
              <span className="hidden sm:inline">Save</span>
            </button>

            <button
              type="button"
              onClick={() => setIsReadOnly(!isReadOnly)}
              className={`studio-btn-secondary py-2 px-3 flex items-center gap-1.5 ${
                isReadOnly
                  ? "bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300"
                  : ""
              }`}
            >
              {isReadOnly ? <EyeOff size={14} /> : <Eye size={14} />}
              <span className="hidden sm:inline">{isReadOnly ? "Locked" : "Editable"}</span>
            </button>

            <button
              type="button"
              onClick={() => setThemePreset(themePreset === "dark" ? "light" : "dark")}
              title="Toggle Light / Dark Theme"
              className="studio-btn-secondary p-2"
            >
              {themePreset === "dark" ? <Sun size={14} /> : <Moon size={14} />}
            </button>

            <button
              type="button"
              onClick={() => setShowGuideModal(true)}
              title="Open Operator Guide"
              className="studio-btn-secondary p-2 md:hidden"
            >
              <HelpCircle size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Surface */}
      <main className="flex-1 w-full max-w-5xl mx-auto p-6 space-y-6">
        <AnimatePresence mode="wait">
          {/* STAGE 01: INGEST */}
          {activeTab === "INGEST" && (
            <motion.div
              key="ingest"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="space-y-6"
            >
              <div className="studio-card p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <h1 className="font-serif text-3xl italic text-slate-900 dark:text-white">
                      Capability Discovery
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Ingest OpenAPI, AsyncAPI, or HTTP traffic logs into a validated Normalized Capability Graph.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={specFormat}
                      disabled={isReadOnly}
                      onChange={(e) => setSpecFormat(e.target.value as SpecFormat)}
                      aria-label="Specification Format"
                      className="px-3 py-1.5 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="auto">Format: Auto-Detect</option>
                      <option value="openapi">OpenAPI 3.x</option>
                      <option value="asyncapi">AsyncAPI 2.x</option>
                      <option value="http_traffic">HTTP Traffic / curl</option>
                    </select>

                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => {
                        ingestSpec(CANONICAL_FLEET_SPEC);
                        setProjectTitle("Fleet Firmware Updater");
                        triggerNotification("Loaded Canonical Fleet Management OpenAPI spec.");
                      }}
                      className="studio-btn-secondary py-1.5 px-3"
                    >
                      Load Canonical Spec
                    </button>
                  </div>
                </div>

                {/* Specification Editor */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
                  <div className="bg-slate-50 dark:bg-slate-800/70 px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-mono text-slate-600 dark:text-slate-300">
                      <Database size={14} />
                      <span>Specification Source</span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      Detected: {ncg?.detectedFormat?.toUpperCase() || "OPENAPI"} · {ncg?.fingerprint || "—"}
                    </span>
                  </div>
                  <textarea
                    value={sourceSpec}
                    disabled={isReadOnly}
                    onChange={(e) => ingestSpec(e.target.value)}
                    placeholder="Paste OpenAPI YAML/JSON, AsyncAPI spec, or HTTP/curl requests..."
                    className="w-full h-64 p-4 font-mono text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none resize-y"
                  />
                </div>

                {/* Line-Level Syntax / Validation Errors */}
                {ncg?.validationErrors && ncg.validationErrors.length > 0 && (
                  <div className="space-y-2">
                    {ncg.validationErrors.map((err, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-md border text-xs flex items-start gap-2.5 ${
                          err.severity === "error"
                            ? "bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-800 dark:text-red-300"
                            : "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300"
                        }`}
                      >
                        <AlertCircle size={15} className="shrink-0 mt-0.5" />
                        <div className="font-mono">
                          {err.line && <span className="font-bold mr-2">Line {err.line}:</span>}
                          <span>{err.message}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <label className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoRepair}
                      disabled={isReadOnly}
                      onChange={(e) => setAutoRepair(e.target.checked)}
                      className="w-4 h-4 accent-blue-600 rounded"
                    />
                    <span>Auto-synthesize missing operationId tags &amp; entity clusters</span>
                  </label>

                  <button
                    type="button"
                    disabled={hasBlockingSpecError}
                    onClick={() => updateTab("INTENT")}
                    className="studio-btn-primary"
                  >
                    Continue to Intent Synthesis
                  </button>
                </div>
              </div>

              {/* Visual Diff for API Drift Detection */}
              {driftDiff.hasDrift && (
                <div className="studio-card border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20 p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                      <AlertTriangle size={18} />
                      <h3 className="text-sm font-semibold">API Schema Drift Detected</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        syncCompiledNcg();
                        triggerNotification("Synchronized compiled baseline to current specification.");
                      }}
                      className="px-3 py-1.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                    >
                      Accept Changes &amp; Sync Baseline
                    </button>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    The editor specification differs from your last compiled baseline. Review additions, removals, or property mutations below:
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-md p-4 space-y-2 text-xs font-mono">
                      <div className="text-slate-500 dark:text-slate-400 font-semibold">
                        Compiled Baseline ({compiledNcg?.fingerprint})
                      </div>
                      <div>
                        Entities ({compiledNcg?.entities.length || 0}):{" "}
                        {compiledNcg?.entities.map((e) => e.name).join(", ") || "None"}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300">
                        Actions ({compiledNcg?.actions.length || 0}):{" "}
                        {compiledNcg?.actions.map((a) => a.id).join(", ") || "None"}
                      </div>
                    </div>

                    <div className="border border-amber-200 dark:border-amber-900 bg-white dark:bg-slate-900 rounded-md p-4 space-y-2 text-xs font-mono">
                      <div className="text-amber-700 dark:text-amber-400 font-semibold">
                        Detected Changes
                      </div>
                      {driftDiff.entities.added.map((name) => (
                        <div key={`ea-${name}`} className="text-emerald-600 dark:text-emerald-400">
                          + Entity Added: {name}
                        </div>
                      ))}
                      {driftDiff.entities.removed.map((name) => (
                        <div key={`er-${name}`} className="text-red-600 dark:text-red-400">
                          - Entity Removed: {name}
                        </div>
                      ))}
                      {driftDiff.entities.modified.map((m) => (
                        <div key={`em-${m.id}`} className="text-amber-700 dark:text-amber-400">
                          ~ Entity {m.id}: {m.changes.join("; ")}
                        </div>
                      ))}
                      {driftDiff.actions.added.map((name) => (
                        <div key={`aa-${name}`} className="text-emerald-600 dark:text-emerald-400">
                          + Action Added: {name}
                        </div>
                      ))}
                      {driftDiff.actions.removed.map((name) => (
                        <div key={`ar-${name}`} className="text-red-600 dark:text-red-400">
                          - Action Removed: {name}
                        </div>
                      ))}
                      {driftDiff.actions.modified.map((m) => (
                        <div key={`am-${m.id}`} className="text-amber-700 dark:text-amber-400">
                          ~ Action {m.id}: {m.changes.join("; ")}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Live NCG Metrics Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <StatCard label="Entities" value={String(ncg?.entities.length ?? 0)} />
                <StatCard label="Actions" value={String(ncg?.actions.length ?? 0)} />
                <StatCard label="Inferred Relations" value={String(ncg?.relations.length ?? 0)} />
                <StatCard label="Auth Schemes" value={String(ncg?.authSchemes.length ?? 0)} />
              </div>
            </motion.div>
          )}

          {/* STAGE 02: INTENT */}
          {activeTab === "INTENT" && (
            <motion.div
              key="intent"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="space-y-6"
            >
              <div className="studio-card p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="font-serif text-3xl italic text-slate-900 dark:text-white">
                      Intent Synthesis
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Bounded AI translation maps your operational request to verified NCG entities and parameters (temperature 0).
                    </p>
                  </div>

                  {/* Server-Proxied Provider & Model Selector */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5 border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 bg-white dark:bg-slate-950">
                      <Cpu size={14} className="text-slate-400" />
                      <select
                        value={provider}
                        onChange={(e) => setProvider(e.target.value as AIProvider)}
                        aria-label="AI Provider"
                        className="text-xs font-mono bg-transparent focus:outline-none text-slate-900 dark:text-slate-100"
                      >
                        {providers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label} {p.configured ? "" : "(Unconfigured)"}
                          </option>
                        ))}
                      </select>
                    </div>

                    <select
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      aria-label="AI Model"
                      className="border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none"
                    >
                      {(activeProviderMeta?.models || []).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {activeProviderMeta && !activeProviderMeta.configured && (
                  <div className="p-3 rounded-md border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                    <AlertTriangle size={15} className="shrink-0" />
                    <span>
                      <strong>{activeProviderMeta.envVar}</strong> is not set in server environment secrets. Add it in{" "}
                      <strong>Settings &gt; Secrets</strong> or select Google Gemini.
                    </span>
                  </div>
                )}

                <div className="border border-slate-300 dark:border-slate-700 rounded-md overflow-hidden bg-white dark:bg-slate-950">
                  <div className="bg-slate-50 dark:bg-slate-900 px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                    <Terminal size={13} />
                    <span>Operational Goal Prompt</span>
                  </div>
                  <textarea
                    value={goal}
                    disabled={isReadOnly}
                    onChange={(e) => setGoal(e.target.value)}
                    placeholder="e.g., Update all Tizen devices provisioned to partner 124 in organization ABC with firmware version lower than 100."
                    className="w-full h-36 p-4 text-sm font-mono bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none resize-y disabled:opacity-50"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">
                    Presets:
                  </span>
                  <button
                    type="button"
                    disabled={isReadOnly}
                    onClick={() =>
                      setGoal(
                        "Update all Tizen devices provisioned to partner 124 in organization ABC with firmware version lower than 100"
                      )
                    }
                    className="px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-mono hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    Canonical Tizen Firmware Upgrade
                  </button>
                  <button
                    type="button"
                    disabled={isReadOnly}
                    onClick={() =>
                      setGoal("Reboot all online devices in organization ABC")
                    }
                    className="px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-mono hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    Batch Device Reboot
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={refineGoal}
                    disabled={isRefining || !goal.trim() || isReadOnly}
                    className="studio-btn-secondary flex items-center justify-center gap-2"
                  >
                    <Search size={14} />
                    {isRefining ? "Analyzing Ambiguities..." : "Refine Goal with AI"}
                  </button>

                  <button
                    type="button"
                    onClick={handleCompile}
                    disabled={isCompiling || !goal.trim() || isReadOnly}
                    className="studio-btn-primary flex items-center justify-center gap-2"
                  >
                    <Zap size={14} />
                    {isCompiling ? "Extracting Intent Graph..." : "Synthesize Intent Graph"}
                  </button>
                </div>

                {refinement && (
                  <div className="p-5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 space-y-4">
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Clarifying Questions
                      </h4>
                      <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                        {refinement.clarifyingQuestions.map((q, i) => (
                          <li key={i}>{q}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                        Suggested Goal Refinement
                      </h4>
                      <p className="p-3 rounded border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-slate-950 font-mono text-xs">
                        {refinement.suggestedGoal}
                      </p>
                      <button
                        type="button"
                        onClick={() => applyRefinedGoal(refinement.suggestedGoal)}
                        className="px-4 py-2 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        Apply Suggested Goal
                      </button>
                    </div>
                  </div>
                )}

                {/* Action Parameter Calibration Staging Area */}
                {stagingIntent && !hasConfirmedIntent && (
                  <div className="border-2 border-blue-600 dark:border-blue-500 rounded-lg bg-blue-50/30 dark:bg-blue-950/20 p-6 space-y-5">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400">
                        <Settings size={16} />
                        <h3 className="font-serif text-xl italic">
                          Action Parameter Calibration
                        </h3>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Review and adjust AI-suggested parameters and filter constraints before deterministic DAG compilation.
                      </p>
                    </div>

                    {stagingIntent.constraints.length > 0 && (
                      <div className="text-xs font-mono bg-white dark:bg-slate-900 p-3 rounded border border-slate-200 dark:border-slate-800">
                        <span className="text-slate-400 mr-2">Inferred Constraints:</span>
                        {stagingIntent.constraints.join(" · ")}
                      </div>
                    )}

                    <div className="space-y-3">
                      {stagingIntent.actions.map((actionId) => {
                        const action = ncg?.actions.find((a) => a.id === actionId);
                        const params =
                          stagingIntent.parameters?.filter((p) => p.actionId === actionId) ||
                          [];

                        return (
                          <div
                            key={actionId}
                            className="border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-slate-900 p-4 space-y-3"
                          >
                            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                              <span className="text-xs font-mono font-semibold">
                                {action?.name || actionId}
                              </span>
                              <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                                {action?.method || "OP"} {action?.endpoint.path || ""}
                              </span>
                            </div>

                            {params.length === 0 ? (
                              <p className="text-xs text-slate-400 italic">
                                No parameters bound to this step.
                              </p>
                            ) : (
                              <div className="space-y-3">
                                {params.map((p) => (
                                  <div key={p.paramName} className="space-y-1">
                                    <label className="flex items-center justify-between text-xs font-mono text-slate-600 dark:text-slate-300">
                                      <span>
                                        {p.paramName} ({p.in})
                                      </span>
                                      {p.in === "path" && (
                                        <span className="text-amber-600 dark:text-amber-400 text-[11px]">
                                          path binding
                                        </span>
                                      )}
                                    </label>
                                    <input
                                      type="text"
                                      disabled={isReadOnly}
                                      value={p.suggestedValue}
                                      onChange={(e) =>
                                        updateStagingParameter(
                                          actionId,
                                          p.paramName,
                                          e.target.value
                                        )
                                      }
                                      className="w-full px-3 py-2 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                      {p.description}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        finalizeIntent();
                        updateTab("COMPILE");
                      }}
                      className="studio-btn-primary w-full py-3 flex items-center justify-center gap-2"
                    >
                      <CheckCircle2 size={15} />
                      Confirm &amp; Compile Deterministic DAG
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {/* STAGE 03: COMPILE & INSPECTOR */}
          {activeTab === "COMPILE" && (
            <motion.div
              key="compile"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="space-y-6"
            >
              <div className="studio-card p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="font-serif text-3xl italic text-slate-900 dark:text-white">
                      Execution DAG &amp; Inspector
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Click nodes to inspect parameter bindings and rollback paths, toggle breakpoints (B), or enrich UI labels with AI.
                    </p>
                  </div>

                  {ir && ir.nodes.length > 0 && (
                    <button
                      type="button"
                      onClick={enrichUI}
                      disabled={isEnriching || isReadOnly}
                      className="studio-btn-secondary flex items-center gap-1.5"
                    >
                      <Sparkles size={14} className="text-blue-600 dark:text-blue-400" />
                      {isEnriching ? "Enriching Labels..." : "Enrich UI Labels with AI"}
                    </button>
                  )}
                </div>

                {!ir || ir.nodes.length === 0 ? (
                  <div className="p-10 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg text-center space-y-2">
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      No compiled IR Graph yet. Synthesize and confirm an intent graph in Stage 02.
                    </p>
                    <button
                      type="button"
                      onClick={() => updateTab("INTENT")}
                      className="studio-btn-secondary"
                    >
                      Go to Intent Stage
                    </button>
                  </div>
                ) : (
                  <>
                    <GraphView
                      ir={ir}
                      selectedNodeId={selectedNodeId}
                      onSelectNode={(id) => setSelectedNodeId(id)}
                      breakpoints={new Set(breakpoints)}
                      onToggleBreakpoint={toggleBreakpoint}
                      debugEvents={sagaResult?.events}
                      enrichment={uiEnrichment}
                      darkMode={themePreset === "dark"}
                    />

                    <NcgInspector
                      ncg={ncg}
                      selectedIrNode={selectedIrNode}
                      enrichment={uiEnrichment}
                    />

                    {/* Export & Library Persistence */}
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                      <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Export &amp; Persistence
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            const card = saveCurrentCard(projectTitle);
                            if (card) triggerNotification("Saved jdCard to browser library.");
                          }}
                          className="studio-btn-secondary flex items-center justify-center gap-2"
                        >
                          <Save size={14} />
                          Save to Library
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const artifact = buildJdCardArtifact(
                              ir,
                              intent,
                              projectTitle,
                              uiEnrichment
                            );
                            downloadJdCardJson(artifact);
                            triggerNotification("Downloaded jdCard JSON artifact.");
                          }}
                          className="studio-btn-secondary flex items-center justify-center gap-2"
                        >
                          <Download size={14} />
                          Export JSON
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const artifact = buildJdCardArtifact(
                              ir,
                              intent,
                              projectTitle,
                              uiEnrichment
                            );
                            downloadReactBundle(artifact);
                            triggerNotification("Downloaded React .tsx bundle.");
                          }}
                          className="studio-btn-secondary flex items-center justify-center gap-2"
                        >
                          <Code2 size={14} />
                          Export React (.tsx)
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <div className="flex justify-between gap-4 pt-2">
                  <button
                    type="button"
                    onClick={() => updateTab("INTENT")}
                    className="studio-btn-secondary"
                  >
                    Back to Intent
                  </button>
                  <button
                    type="button"
                    disabled={!ir || ir.nodes.length === 0}
                    onClick={() => {
                      runDryRun();
                      updateTab("TEST");
                    }}
                    className="studio-btn-primary"
                  >
                    Run Verification &amp; Dry Run
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {/* STAGE 04: VERIFY & DRY-RUN */}
          {activeTab === "TEST" && (
            <motion.div
              key="test"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="space-y-6"
            >
              <div className="studio-card p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="font-serif text-3xl italic text-slate-900 dark:text-white">
                      Verification &amp; Dry Run
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Validates schema contracts, Saga compensation coverage, auth schemes, and computes an out-of-band Affected Count Telemetry Diff.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={runDryRun}
                      className="studio-btn-secondary flex items-center gap-1.5"
                    >
                      <RotateCcw size={13} />
                      Re-Run Checks
                    </button>
                    <span
                      className={`px-2.5 py-1 rounded text-xs font-mono font-semibold ${
                        dryRunReport?.passed
                          ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"
                          : "bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300"
                      }`}
                    >
                      {dryRunReport?.passed ? "PASSED" : "FAILED"}
                    </span>
                  </div>
                </div>

                {dryRunReport && (
                  <>
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
                      {dryRunReport.checks.map((chk) => (
                        <div
                          key={chk.id}
                          className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="space-y-0.5">
                            <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {chk.label}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400">
                              {chk.detail}
                            </div>
                          </div>
                          <span
                            className={`font-mono font-bold ${
                              chk.status === "OK"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : chk.status === "WARN"
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-red-600 dark:text-red-400"
                            }`}
                          >
                            [{chk.status}]
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Affected Count Telemetry Diff */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Out-of-Band Dry-Run Diff ({dryRunReport.matchedRecords} of{" "}
                          {dryRunReport.totalRecords} {dryRunReport.targetEntity} affected)
                        </h3>
                      </div>

                      {dryRunReport.sampleBefore.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400 p-4 border border-dashed border-slate-300 dark:border-slate-700 rounded-md">
                          Zero sandbox records matched the current query/constraint parameters.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="border border-slate-200 dark:border-slate-800 rounded-md p-3 space-y-2">
                            <div className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400">
                              Before (Current State)
                            </div>
                            <pre className="text-[11px] font-mono overflow-x-auto text-slate-700 dark:text-slate-300">
                              {JSON.stringify(dryRunReport.sampleBefore, null, 2)}
                            </pre>
                          </div>
                          <div className="border border-blue-200 dark:border-blue-900 rounded-md p-3 space-y-2 bg-blue-50/30 dark:bg-blue-950/20">
                            <div className="text-[11px] font-mono font-semibold text-blue-700 dark:text-blue-400">
                              Projected After Mutation
                            </div>
                            <pre className="text-[11px] font-mono overflow-x-auto text-slate-800 dark:text-slate-200">
                              {JSON.stringify(dryRunReport.sampleProjectedAfter, null, 2)}
                            </pre>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}

                <div className="flex justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => updateTab("COMPILE")}
                    className="studio-btn-secondary"
                  >
                    Back to DAG
                  </button>
                  <button
                    type="button"
                    onClick={() => updateTab("LAB")}
                    className="studio-btn-primary"
                  >
                    Open Saga Sandbox Lab
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {/* STAGE 05: SAGA LAB & CHAOS SIMULATOR */}
          {activeTab === "LAB" && (
            <motion.div
              key="lab"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="space-y-6"
            >
              <div className="studio-card p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="font-serif text-3xl italic text-slate-900 dark:text-white">
                      Saga Runtime &amp; Chaos Sandbox
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Step through the Execution DAG, honor node breakpoints, and test automatic reverse-order compensation under simulated failure.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={chaosEnabled}
                        onChange={(e) => setChaosEnabled(e.target.checked)}
                        className="accent-red-600"
                      />
                      <span className={chaosEnabled ? "text-red-600 dark:text-red-400 font-semibold" : ""}>
                        Chaos Fault Injection
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={() => resetSaga()}
                      className="studio-btn-secondary py-1.5 px-3 flex items-center gap-1.5"
                    >
                      <RotateCcw size={13} />
                      Reset
                    </button>

                    {sagaResult?.status === "paused" ? (
                      <button
                        type="button"
                        onClick={() => runSaga(sagaResult.currentStepIndex)}
                        className="studio-btn-primary py-1.5 px-3 flex items-center gap-1.5"
                      >
                        <StepForward size={14} />
                        Resume From Breakpoint
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => runSaga(0)}
                        className="studio-btn-primary py-1.5 px-3 flex items-center gap-1.5"
                      >
                        <Play size={14} />
                        Execute Saga
                      </button>
                    )}
                  </div>
                </div>

                {/* Breakpoint Strip */}
                {ir && ir.nodes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400 font-mono">
                      <Bug size={13} /> Breakpoints:
                    </span>
                    {ir.nodes.map((node) => {
                      const active = breakpoints.includes(node.id);
                      return (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => toggleBreakpoint(node.id)}
                          className={`px-2.5 py-1 rounded font-mono text-[11px] border transition-colors ${
                            active
                              ? "bg-red-50 dark:bg-red-950/50 border-red-400 text-red-700 dark:text-red-300 font-semibold"
                              : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                          }`}
                        >
                          {active ? "● " : "○ "}
                          {node.id}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Execution Status & Logs */}
                <div className="bg-slate-950 text-slate-100 rounded-lg border border-slate-800 p-4 font-mono text-xs space-y-2 max-h-60 overflow-y-auto">
                  {!sagaResult ? (
                    <div className="text-slate-400">
                      Sandbox ready. Click &quot;Execute Saga&quot; to run pipeline (toggle Chaos Fault Injection to verify rollback).
                    </div>
                  ) : (
                    sagaResult.logs.map((entry) => (
                      <div key={entry.id} className="flex gap-2 leading-relaxed">
                        <span className="text-slate-500 shrink-0">[{entry.timestamp}]</span>
                        <span
                          className={`shrink-0 font-bold ${
                            entry.level === "ERR"
                              ? "text-red-400"
                              : entry.level === "ROLLBACK"
                              ? "text-amber-400"
                              : entry.level === "SUCCESS"
                              ? "text-emerald-400"
                              : entry.level === "WARN"
                              ? "text-amber-300"
                              : "text-blue-400"
                          }`}
                        >
                          {entry.level}
                        </span>
                        <span>{entry.message}</span>
                      </div>
                    ))
                  )}
                </div>

                {/* Before / After Snapshot Verification */}
                {sagaResult && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Before / After Telemetry Snapshot
                      </h3>
                      <span
                        className={`text-xs font-mono font-bold ${
                          sagaResult.status === "committed"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : sagaResult.status === "rolled_back"
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-blue-600 dark:text-blue-400"
                        }`}
                      >
                        Status: {sagaResult.status.toUpperCase()}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="border border-slate-200 dark:border-slate-800 rounded-md p-3">
                        <div className="text-[11px] font-mono text-slate-500 mb-1.5">
                          Pre-Transaction Baseline
                        </div>
                        <pre className="text-[11px] font-mono overflow-x-auto max-h-48">
                          {JSON.stringify(sagaResult.beforeSnapshot, null, 2)}
                        </pre>
                      </div>
                      <div className="border border-slate-200 dark:border-slate-800 rounded-md p-3">
                        <div className="text-[11px] font-mono text-slate-500 mb-1.5">
                          Post-Transaction State{" "}
                          {sagaResult.status === "rolled_back"
                            ? "(Identical Baseline Restored)"
                            : ""}
                        </div>
                        <pre className="text-[11px] font-mono overflow-x-auto max-h-48">
                          {JSON.stringify(sagaResult.afterSnapshot, null, 2)}
                        </pre>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => updateTab("TEST")}
                    className="studio-btn-secondary"
                  >
                    Back to Dry Run
                  </button>
                  <button
                    type="button"
                    onClick={() => updateTab("PREVIEW")}
                    className="studio-btn-primary"
                  >
                    Launch Live jdCard Preview
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {/* STAGE 06: SCHEMA-DRIVEN JDCARD PREVIEW */}
          {activeTab === "PREVIEW" && (
            <motion.div
              key="preview"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              <JdCardPreview
                key={ir?.metadata.schemaFingerprint || "empty"}
                ir={ir}
                intent={intent}
                ncg={ncg}
                projectTitle={projectTitle}
                enrichment={uiEnrichment}
                isReadOnly={isReadOnly}
                onReboot={handleReset}
                onNotify={triggerNotification}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Inline Error Alert */}
        {error && (
          <div className="p-4 rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 flex items-center gap-3 text-xs text-red-800 dark:text-red-300">
            <AlertCircle size={18} className="shrink-0" />
            <div className="flex-1 font-medium">{error}</div>
            {error.toLowerCase().includes("quota") && (
              <button
                type="button"
                onClick={handleCompile}
                className="px-3 py-1.5 rounded bg-red-600 text-white text-xs font-semibold shrink-0"
              >
                Retry
              </button>
            )}
          </div>
        )}
      </main>

      {/* Clean Quiet Footer (no fake status tickers) */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-3 mt-12">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>API2UI Studio · Deterministic Schema-to-UI Compiler</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setShowSavedModal(true)}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Saved Library
            </button>
            <button
              type="button"
              onClick={() => setShowGuideModal(true)}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Operator Guide
            </button>
          </div>
        </div>
      </footer>

      {/* Notification Toast */}
      <AnimatePresence>
        {notification && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            className="fixed bottom-6 right-6 z-50 bg-slate-900 dark:bg-slate-800 text-white px-4 py-3 rounded-lg shadow-lg border border-slate-700 flex items-center gap-2.5 text-xs font-medium"
          >
            <Check size={15} className="text-emerald-400 shrink-0" />
            <span>{notification}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Saved jdCards Library Modal */}
      <AnimatePresence>
        {showSavedModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4"
          >
            <div className="studio-card p-6 w-full max-w-2xl space-y-5 max-h-[85vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <FolderOpen size={18} className="text-blue-600 dark:text-blue-400" />
                  <h3 className="font-serif text-xl italic font-semibold">
                    Saved jdCard Library
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSavedModal(false)}
                  className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X size={16} />
                </button>
              </div>

              {savedCards.length === 0 ? (
                <div className="p-10 border border-dashed border-slate-300 dark:border-slate-700 rounded-lg text-center space-y-2">
                  <Layers size={28} className="mx-auto text-slate-400" />
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    No saved micro-apps yet. Compile a workflow in Stage 03 and click &quot;Save to Library&quot;.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {savedCards.map((card) => (
                    <div
                      key={card.id}
                      className="border border-slate-200 dark:border-slate-800 rounded-md p-4 bg-slate-50 dark:bg-slate-900/60 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {card.id} · {new Date(card.metadata.compiledAt).toLocaleString()}
                          </div>
                          <h4 className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                            {card.metadata.title}
                          </h4>
                          <p className="text-xs text-slate-600 dark:text-slate-400 font-mono mt-0.5">
                            &quot;{card.contracts.inboundIntent}&quot;
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            deleteSavedCard(card.id);
                            triggerNotification("Deleted micro-app from library.");
                          }}
                          className="text-red-600 dark:text-red-400 p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/50"
                          title="Delete saved card"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {Object.keys(card.executionGraph).length} execution nodes
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              downloadJdCardJson(card);
                              triggerNotification(`Downloaded ${card.id}.json`);
                            }}
                            className="studio-btn-secondary py-1 px-2.5 text-[11px]"
                          >
                            JSON
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              downloadReactBundle(card);
                              triggerNotification(`Exported ${card.id} React Bundle`);
                            }}
                            className="studio-btn-secondary py-1 px-2.5 text-[11px]"
                          >
                            React .tsx
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              loadSavedCard(card);
                              setProjectTitle(card.metadata.title);
                              setShowSavedModal(false);
                              updateTab(card.ir ? "COMPILE" : "INTENT");
                              triggerNotification(`Loaded "${card.metadata.title}"`);
                            }}
                            className="studio-btn-primary py-1 px-3 text-[11px]"
                          >
                            Load Workspace
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Operator Guide / Built-in Documentation Modal */}
      <AnimatePresence>
        {showGuideModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4"
          >
            <div className="studio-card p-6 w-full max-w-2xl space-y-5 max-h-[85vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <HelpCircle size={18} className="text-blue-600 dark:text-blue-400" />
                  <h3 className="font-serif text-xl italic font-semibold">
                    API2UI Studio Operator Guide
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <section className="space-y-1">
                  <h4 className="font-semibold text-sm text-slate-900 dark:text-white">
                    1. Deterministic Compilation Architecture
                  </h4>
                  <p>
                    AI is strictly bounded to Stage 02 (Intent Synthesis) and optional Stage 03 label enrichment at temperature 0. Planning, DAG assembly, validation, Saga rollbacks, and UI projection run deterministically without AI runtime control.
                  </p>
                </section>

                <section className="space-y-1">
                  <h4 className="font-semibold text-sm text-slate-900 dark:text-white">
                    2. Canonical Walkthrough
                  </h4>
                  <ol className="list-decimal pl-5 space-y-1">
                    <li>In <strong>01 Ingest</strong>, verify the Canonical Fleet Management OpenAPI spec (or paste AsyncAPI / HTTP logs) and check entity extraction.</li>
                    <li>In <strong>02 Intent</strong>, click the <em>Canonical Tizen Firmware Upgrade</em> preset, click <strong>Synthesize Intent Graph</strong>, calibrate parameters, and confirm.</li>
                    <li>In <strong>03 Compile</strong>, inspect the Execution DAG, entity relations, and optional AI UI labels; click nodes or toggle breakpoints.</li>
                    <li>In <strong>04 Verify</strong>, review schema/Saga checks and the out-of-band Dry-Run Affected Count Diff.</li>
                    <li>In <strong>05 Saga Lab</strong>, toggle <em>Chaos Fault Injection</em> and click <strong>Execute Saga</strong> to verify automatic baseline rollback.</li>
                    <li>In <strong>06 Preview</strong>, interact with the compiled jdCard primitives and confirm transactional execution.</li>
                  </ol>
                </section>

                <section className="space-y-1">
                  <h4 className="font-semibold text-sm text-slate-900 dark:text-white">
                    3. Server-Side AI Provider Configuration
                  </h4>
                  <p>
                    Provider API keys are never entered in the browser. Configure <code className="font-mono">GEMINI_API_KEY</code> (default), <code className="font-mono">GROQ_API_KEY</code>, or <code className="font-mono">OPENROUTER_API_KEY</code> via server environment secrets.
                  </p>
                </section>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="studio-card p-4">
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className="text-2xl font-mono font-bold tabular-nums mt-1 text-slate-900 dark:text-white">
        {value}
      </div>
    </div>
  );
}
