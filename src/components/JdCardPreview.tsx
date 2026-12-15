import React, { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Filter, Play, RotateCcw, ShieldCheck } from "lucide-react";
import {
  IRGraph,
  IntentGraph,
  NCG,
  UIEnrichmentMap,
  SagaExecutionResult,
} from "../types";
import { buildUiProjection } from "../lib/compiler/export";
import {
  createSandboxDataset,
  evaluateFilterRecords,
  runSagaSimulation,
} from "../lib/runtime/saga-executor";

interface JdCardPreviewProps {
  ir: IRGraph | null;
  intent: IntentGraph | null;
  ncg: NCG | null;
  projectTitle: string;
  enrichment: UIEnrichmentMap;
  isReadOnly: boolean;
  onReboot: () => void;
  onNotify: (msg: string) => void;
}

export const JdCardPreview: React.FC<JdCardPreviewProps> = ({
  ir,
  intent,
  ncg,
  projectTitle,
  enrichment,
  isReadOnly,
  onReboot,
  onNotify,
}) => {
  const targetEntity = ir?.metadata.targetEntities[0] || ncg?.entities[0]?.name || "Device";

  const [dataset, setDataset] = useState<Record<string, any>[]>(() =>
    createSandboxDataset(ncg, targetEntity)
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyMatched, setOnlyMatched] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [execResult, setExecResult] = useState<SagaExecutionResult | null>(null);

  const uiComponents = useMemo(() => {
    if (!ir) return [];
    return buildUiProjection(ir, intent, enrichment);
  }, [ir, intent, enrichment]);

  const matchedIds = useMemo(() => {
    const matched = evaluateFilterRecords(dataset, ir);
    return new Set(matched.map((r) => r.id));
  }, [dataset, ir]);

  const visibleRows = useMemo(() => {
    return dataset.filter((row) => {
      if (onlyMatched && !matchedIds.has(row.id)) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return Object.values(row).some((v) => String(v).toLowerCase().includes(q));
    });
  }, [dataset, onlyMatched, matchedIds, searchQuery]);

  const columns = useMemo(() => {
    if (dataset.length === 0) return ["id", "name", "status"];
    return Object.keys(dataset[0]);
  }, [dataset]);

  const metricComp = uiComponents.find((c) => c.type === "Metric-Card");
  const actionComp = uiComponents.find((c) => c.type === "Action-Trigger-Button");

  const handleConfirmExecute = () => {
    if (!ir) return;
    const result = runSagaSimulation({
      ir,
      ncg,
      initialDataset: dataset,
      breakpoints: new Set(),
      chaosEnabled: false,
    });
    setDataset(result.afterSnapshot);
    setExecResult(result);
    setConfirmOpen(false);
    onNotify(`Executed jdCard across ${matchedIds.size} ${targetEntity} record(s).`);
  };

  const handleResetDataset = () => {
    setDataset(createSandboxDataset(ncg, targetEntity));
    setExecResult(null);
    onNotify("Sandbox preview dataset reset to baseline.");
  };

  if (!ir || ir.nodes.length === 0) {
    return (
      <div className="studio-card p-8 text-center space-y-3">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          No compiled jdCard is ready yet. Compile an intent graph in Stage 02 first.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="studio-card overflow-hidden">
        {/* Card Header */}
        <div className="bg-slate-900 dark:bg-slate-950 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800">
          <div>
            <div className="text-[11px] font-mono text-slate-400">
              jdCard Micro-App · {targetEntity}
            </div>
            <h3 className="font-serif text-xl italic">{projectTitle || "Compiled jdCard"}</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetDataset}
              className="px-3 py-1.5 rounded text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1.5"
            >
              <RotateCcw size={13} />
              Reset Data
            </button>
            <button
              type="button"
              onClick={onReboot}
              className="px-3 py-1.5 rounded text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200"
            >
              New Workflow
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Primitive 1: Metric-Card Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="border border-slate-200 dark:border-slate-800 rounded-md p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {metricComp?.label || `Matched ${targetEntity}`}
              </div>
              <div className="text-2xl font-mono font-bold tabular-nums mt-1 text-slate-900 dark:text-slate-100">
                {matchedIds.size}
                <span className="text-xs font-normal text-slate-400 ml-1.5">
                  / {dataset.length} total
                </span>
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-md p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Registered Primitive Nodes
              </div>
              <div className="text-2xl font-mono font-bold tabular-nums mt-1 text-slate-900 dark:text-slate-100">
                {uiComponents.length}
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-md p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Transaction Safety
              </div>
              <div className="text-sm font-semibold mt-2 flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <ShieldCheck size={16} />
                {execResult?.status === "committed" ? "Committed" : "Saga Rollback Armed"}
              </div>
            </div>
          </div>

          {/* Primitive 2: Filter-Group */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2 flex-1 min-w-[220px]">
              <Filter size={14} className="text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Filter ${targetEntity} rows...`}
                className="w-full max-w-xs px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
              <button
                type="button"
                onClick={() => setOnlyMatched(true)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                  onlyMatched
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Matched Targets ({matchedIds.size})
              </button>
              <button
                type="button"
                onClick={() => setOnlyMatched(false)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                  !onlyMatched
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                All Records ({dataset.length})
              </button>
            </div>
          </div>

          {/* Active Constraints Summary */}
          {intent?.constraints && intent.constraints.length > 0 && (
            <div className="text-xs text-slate-600 dark:text-slate-400 font-mono">
              Active constraints: {intent.constraints.join(" · ")}
            </div>
          )}

          {/* Primitive 3: Data-Table */}
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
                  {columns.map((col) => (
                    <th
                      key={col}
                      className="px-4 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300"
                    >
                      {col}
                    </th>
                  ))}
                  <th className="px-4 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Scope
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {visibleRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={columns.length + 1}
                      className="px-4 py-8 text-center text-slate-400"
                    >
                      No records match the current filter criteria.
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row) => {
                    const isMatched = matchedIds.has(row.id);
                    return (
                      <tr
                        key={row.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        {columns.map((col) => (
                          <td
                            key={col}
                            className="px-4 py-2.5 text-slate-800 dark:text-slate-200 whitespace-nowrap"
                          >
                            {String(row[col])}
                          </td>
                        ))}
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span
                            className={`text-[11px] font-semibold ${
                              isMatched
                                ? "text-blue-600 dark:text-blue-400"
                                : "text-slate-400"
                            }`}
                          >
                            {isMatched ? "Targeted" : "Excluded"}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Execution Confirmation Banner */}
          {execResult?.status === "committed" && (
            <div className="p-4 rounded-md border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 flex items-center gap-3 text-xs text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 size={16} className="shrink-0" />
              <span>
                Batch transaction committed across {matchedIds.size} {targetEntity} record(s). Table values above reflect updated state.
              </span>
            </div>
          )}

          {/* Primitive 4: Action-Trigger-Button */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 pt-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {actionComp?.tooltip || "Requires explicit confirmation prior to execution."}
            </div>
            <button
              type="button"
              disabled={isReadOnly || matchedIds.size === 0}
              onClick={() => setConfirmOpen(true)}
              className="studio-btn-primary flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <Play size={14} />
              {actionComp?.label || `Execute on ${matchedIds.size} Records`}
            </button>
          </div>
        </div>
      </div>

      {/* Inline Confirmation Dialog (replaces window.alert) */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="studio-card max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="text-amber-500 shrink-0 mt-0.5" size={20} />
              <div className="space-y-1">
                <h4 className="font-semibold text-base text-slate-900 dark:text-slate-100">
                  Confirm Transactional Execution
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  You are about to execute <strong>{actionComp?.label}</strong> across{" "}
                  <strong>{matchedIds.size}</strong> {targetEntity} record(s) in the sandbox.
                  Automatic Saga compensation is armed if any step fails.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="studio-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmExecute}
                className="studio-btn-primary"
              >
                Confirm & Execute
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
