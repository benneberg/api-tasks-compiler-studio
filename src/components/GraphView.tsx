import React, { useMemo } from "react";
import { ReactFlow, Background, Controls, Node, Edge, MarkerType } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { IRGraph, UIEnrichmentMap, DebugStepEvent } from "../types";

interface GraphViewProps {
  ir: IRGraph | null;
  selectedNodeId?: string | null;
  onSelectNode?: (nodeId: string) => void;
  breakpoints?: Set<string>;
  onToggleBreakpoint?: (nodeId: string) => void;
  debugEvents?: DebugStepEvent[];
  enrichment?: UIEnrichmentMap;
  darkMode?: boolean;
}

export const GraphView: React.FC<GraphViewProps> = ({
  ir,
  selectedNodeId,
  onSelectNode,
  breakpoints,
  onToggleBreakpoint,
  debugEvents = [],
  enrichment = {},
  darkMode = false,
}) => {
  const { nodes, edges } = useMemo(() => {
    if (!ir || !ir.nodes || ir.nodes.length === 0) return { nodes: [], edges: [] };

    const latestStatusByNode = new Map<string, DebugStepEvent["status"]>();
    debugEvents.forEach((ev) => latestStatusByNode.set(ev.nodeId, ev.status));

    const flowNodes: Node[] = ir.nodes.map((node, index) => {
      const isSelected = selectedNodeId === node.id;
      const hasBreakpoint = breakpoints?.has(node.id) ?? false;
      const execStatus = latestStatusByNode.get(node.id);
      const enriched = enrichment[node.id];

      const statusBorder =
        execStatus === "failure"
          ? "#DC2626"
          : execStatus === "rolled_back"
          ? "#D97706"
          : execStatus === "breakpoint"
          ? "#F59E0B"
          : execStatus === "success"
          ? "#16A34A"
          : isSelected
          ? "#2563EB"
          : darkMode
          ? "#334155"
          : "#0F172A";

      return {
        id: node.id,
        data: {
          label: (
            <div className="flex flex-col gap-1.5 text-left p-1.5 select-none">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[9px] font-mono font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  {node.type}
                </span>
                <div className="flex items-center gap-1">
                  {execStatus && (
                    <span
                      className={`text-[8px] font-mono font-bold uppercase px-1 py-0.5 rounded ${
                        execStatus === "success"
                          ? "bg-emerald-100 text-emerald-800"
                          : execStatus === "failure"
                          ? "bg-red-100 text-red-800"
                          : execStatus === "rolled_back"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {execStatus}
                    </span>
                  )}
                  {onToggleBreakpoint && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleBreakpoint(node.id);
                      }}
                      title={hasBreakpoint ? "Remove Breakpoint" : "Set Breakpoint"}
                      className={`w-4 h-4 rounded-full border text-[8px] font-mono flex items-center justify-center transition-colors ${
                        hasBreakpoint
                          ? "bg-red-600 border-red-700 text-white"
                          : "bg-transparent border-slate-300 text-slate-400 hover:border-red-500 hover:text-red-500"
                      }`}
                    >
                      {hasBreakpoint ? "B" : "·"}
                    </button>
                  )}
                </div>
              </div>

              <div className="text-xs font-bold truncate max-w-[180px]" title={enriched?.label || node.id}>
                {enriched?.label || node.id}
              </div>

              {node.config.entityId && (
                <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  Target: {node.config.entityId}
                </div>
              )}

              {node.compensation && (
                <div className="text-[9px] font-mono text-amber-700 dark:text-amber-400 truncate">
                  Rollback: {node.compensation.method} {node.compensation.path}
                </div>
              )}
            </div>
          ),
        },
        position: node.position || { x: 40 + index * 250, y: 80 + (index % 2) * 30 },
        draggable: true,
        style: {
          background: darkMode ? "#111827" : "#ffffff",
          color: darkMode ? "#f8fafc" : "#0f172a",
          border: `2px solid ${statusBorder}`,
          borderRadius: "8px",
          width: 215,
          boxShadow: isSelected
            ? "0 0 0 3px rgba(37, 99, 235, 0.25)"
            : "0 2px 6px rgba(15, 23, 42, 0.08)",
        },
      };
    });

    const flowEdges: Edge[] = [];
    const seenEdgeIds = new Set<string>();

    // Use real DAG dependency edges from ir.edges first
    (ir.edges || []).forEach((edge) => {
      const id = `dep-${edge.fromNodeId}-${edge.toNodeId}`;
      if (!seenEdgeIds.has(id)) {
        seenEdgeIds.add(id);
        flowEdges.push({
          id,
          source: edge.fromNodeId,
          target: edge.toNodeId,
          animated: true,
          label: "data",
          labelStyle: { fontSize: 9, fontFamily: "monospace", fill: darkMode ? "#94a3b8" : "#64748b" },
          style: { stroke: darkMode ? "#60a5fa" : "#2563eb", strokeWidth: 2 },
          markerEnd: { type: MarkerType.ArrowClosed, color: darkMode ? "#60a5fa" : "#2563eb" },
          type: "smoothstep",
        });
      }
    });

    // Also ensure sequential onSuccess flow edges if not already covered by ir.edges
    ir.nodes.forEach((node) => {
      if (node.onSuccess && node.onSuccess !== "END") {
        const depId = `dep-${node.id}-${node.onSuccess}`;
        const seqId = `e-${node.id}-${node.onSuccess}`;
        if (!seenEdgeIds.has(depId) && !seenEdgeIds.has(seqId)) {
          seenEdgeIds.add(seqId);
          flowEdges.push({
            id: seqId,
            source: node.id,
            target: node.onSuccess,
            animated: false,
            style: { stroke: darkMode ? "#475569" : "#94a3b8", strokeWidth: 1.5, strokeDasharray: "4,4" },
            markerEnd: { type: MarkerType.ArrowClosed, color: darkMode ? "#475569" : "#94a3b8" },
            type: "smoothstep",
          });
        }
      }
    });

    return { nodes: flowNodes, edges: flowEdges };
  }, [ir, selectedNodeId, breakpoints, debugEvents, enrichment, darkMode, onToggleBreakpoint]);

  if (!ir || ir.nodes.length === 0) return null;

  return (
    <div className="w-full h-[360px] border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50 dark:bg-slate-950 relative overflow-hidden">
      <div className="absolute top-2.5 left-3 z-10 bg-slate-900 dark:bg-slate-800 text-white px-2.5 py-1 rounded text-[10px] font-mono font-semibold tracking-wide">
        Execution DAG ({ir.nodes.length} nodes)
      </div>
      <ReactFlow
        key={ir.nodes.map((n) => n.id).join("-")}
        nodes={nodes}
        edges={edges}
        onNodeClick={(_evt, node) => onSelectNode?.(node.id)}
        fitView
        colorMode={darkMode ? "dark" : "light"}
      >
        <Background gap={16} size={1} color={darkMode ? "#1e293b" : "#e2e8f0"} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
};
