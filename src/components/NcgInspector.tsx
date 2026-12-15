import React, { useState } from "react";
import { ChevronRight, ChevronDown, Database, GitBranch, Shield, Zap } from "lucide-react";
import { NCG, IRNode, UIEnrichmentMap } from "../types";

interface NcgInspectorProps {
  ncg: NCG | null;
  selectedIrNode?: IRNode | null;
  enrichment?: UIEnrichmentMap;
}

export const NcgInspector: React.FC<NcgInspectorProps> = ({
  ncg,
  selectedIrNode,
  enrichment = {},
}) => {
  const [expandedEntities, setExpandedEntities] = useState<Record<string, boolean>>({});

  if (!ncg) return null;

  const toggleEntity = (id: string) => {
    setExpandedEntities((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const nodeEnrich = selectedIrNode ? enrichment[selectedIrNode.id] : undefined;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Interactive NCG Tree */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
          <div className="flex items-center gap-2">
            <Database size={14} className="text-blue-600 dark:text-blue-400" />
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Capability Graph Tree
            </h4>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {ncg.entities.length} Entities · {ncg.actions.length} Actions
          </span>
        </div>

        {ncg.entities.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
            No entity nodes extracted from specification.
          </p>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {ncg.entities.map((entity) => {
              const isOpen = expandedEntities[entity.id] ?? true;
              const entityActions = ncg.actions.filter((a) => a.targetEntity === entity.id);
              const props = Object.keys(entity.schema?.properties || {});

              return (
                <div
                  key={entity.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleEntity(entity.id)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {entity.name}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {entityActions.length} actions · {entity.relations.length} rels
                    </span>
                  </button>

                  {isOpen && (
                    <div className="p-3 space-y-2.5 text-xs bg-white dark:bg-slate-900">
                      {props.length > 0 && (
                        <div>
                          <div className="text-[10px] font-mono uppercase text-slate-400 mb-1">
                            Schema Properties
                          </div>
                          <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                            {props.join(" · ")}
                          </div>
                        </div>
                      )}

                      {entity.relations.length > 0 && (
                        <div>
                          <div className="text-[10px] font-mono uppercase text-slate-400 mb-1 flex items-center gap-1">
                            <GitBranch size={10} /> Inferred Relations
                          </div>
                          <div className="space-y-1">
                            {entity.relations.map((rel, idx) => (
                              <div
                                key={idx}
                                className="font-mono text-[11px] text-slate-600 dark:text-slate-300"
                              >
                                {rel.fromEntity} → {rel.toEntity} ({rel.type}
                                {rel.foreignKey ? ` via ${rel.foreignKey}` : ""})
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {entityActions.length > 0 && (
                        <div>
                          <div className="text-[10px] font-mono uppercase text-slate-400 mb-1">
                            Bound Endpoints
                          </div>
                          <div className="space-y-1">
                            {entityActions.map((act) => (
                              <div
                                key={act.id}
                                className="flex items-center justify-between font-mono text-[11px] py-0.5 border-b border-slate-100 dark:border-slate-800 last:border-0"
                              >
                                <span className="text-slate-800 dark:text-slate-200 truncate">
                                  <span className="font-bold text-blue-600 dark:text-blue-400 mr-1.5">
                                    {act.method}
                                  </span>
                                  {act.endpoint.path}
                                </span>
                                <span className="text-slate-400 ml-2 shrink-0">
                                  {act.endpoint.parameters.length} params
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected IR Node Inspector */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
          <div className="flex items-center gap-2">
            <Zap size={14} className="text-blue-600 dark:text-blue-400" />
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              IR Node Inspector
            </h4>
          </div>
          {selectedIrNode && (
            <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
              {selectedIrNode.type}
            </span>
          )}
        </div>

        {!selectedIrNode ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
            Click any node in the Execution DAG above to inspect its bindings, parameters, and rollback policy.
          </p>
        ) : (
          <div className="space-y-3 text-xs">
            <div>
              <div className="text-[10px] font-mono uppercase text-slate-400">Node Identifier</div>
              <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {nodeEnrich?.label ? `${nodeEnrich.label} (${selectedIrNode.id})` : selectedIrNode.id}
              </div>
              {(nodeEnrich?.description || selectedIrNode.description) && (
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  {nodeEnrich?.description || selectedIrNode.description}
                </p>
              )}
              {nodeEnrich?.tooltip && (
                <p className="text-[11px] text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 rounded p-2 mt-1.5">
                  Operator tip: {nodeEnrich.tooltip}
                </p>
              )}
            </div>

            {selectedIrNode.config?.endpoint && (
              <div className="font-mono text-[11px] bg-slate-50 dark:bg-slate-800/70 p-2 rounded border border-slate-200 dark:border-slate-700">
                {selectedIrNode.config.endpoint.method} {selectedIrNode.config.endpoint.path}
              </div>
            )}

            {selectedIrNode.config?.constraints?.length > 0 && (
              <div>
                <div className="text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Filter Predicates
                </div>
                <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                  {selectedIrNode.config.constraints.join(" AND ")}
                </div>
              </div>
            )}

            {selectedIrNode.config?.parameters?.length > 0 && (
              <div>
                <div className="text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Bound Parameters
                </div>
                <div className="space-y-1">
                  {selectedIrNode.config.parameters.map((p: any) => (
                    <div
                      key={p.paramName}
                      className="flex justify-between font-mono text-[11px] bg-slate-50 dark:bg-slate-800/50 px-2 py-1 rounded border border-slate-100 dark:border-slate-800"
                    >
                      <span className="text-slate-500 dark:text-slate-400">
                        {p.paramName} ({p.in})
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {p.suggestedValue}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedIrNode.compensation && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="text-[10px] font-mono uppercase text-amber-600 dark:text-amber-400 flex items-center gap-1 mb-1">
                  <Shield size={11} /> Saga Compensation Path
                </div>
                <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                  {selectedIrNode.compensation.method} {selectedIrNode.compensation.path}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {selectedIrNode.compensation.description}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
