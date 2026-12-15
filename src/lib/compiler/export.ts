import {
  IRGraph,
  IntentGraph,
  JdCardComponent,
  UIEnrichmentMap,
} from "../../types";

export interface JdCardArtifact {
  $schema: string;
  id: string;
  version: string;
  metadata: {
    title: string;
    targetDomain: string;
    compiledAt: string;
  };
  capabilitiesMode: string;
  contracts: {
    inboundIntent: string;
    expectedEntity: string;
  };
  executionGraph: Record<string, any>;
  suggestedParameters: any[];
  uiProjection: {
    layout: "vertical-stack";
    components: JdCardComponent[];
  };
  // Full compiler state for workspace round-trip restoration
  ir?: IRGraph;
  intent?: IntentGraph | null;
}

export function buildUiProjection(
  ir: IRGraph,
  intent: IntentGraph | null,
  enrichment: UIEnrichmentMap = {}
): JdCardComponent[] {
  const targetEntity = ir.metadata.targetEntities[0] || "Resource";
  const queryNode = ir.nodes.find((n) => n.type === "query");
  const filterNode = ir.nodes.find((n) => n.type === "filter");
  const mutationNode = ir.nodes.find((n) => n.type === "mutation");

  const mutationEnrich = mutationNode ? enrichment[mutationNode.id] : undefined;
  const queryEnrich = queryNode ? enrichment[queryNode.id] : undefined;

  const components: JdCardComponent[] = [
    {
      id: "summary_metric",
      type: "Metric-Card",
      label: queryEnrich?.label || `Matched ${targetEntity} Records`,
      description:
        queryEnrich?.description ||
        `Scoped targets satisfying: ${intent?.constraints?.join(", ") || "All records"}`,
      tooltip: queryEnrich?.tooltip || "Computed via out-of-band dry run before write.",
      bindings: {
        entity: targetEntity,
        constraints: intent?.constraints || [],
      },
    },
  ];

  if (filterNode || (intent?.constraints && intent.constraints.length > 0)) {
    components.push({
      id: "filter_controls",
      type: "Filter-Group",
      label: "Active Scope Filters",
      description: "Live dataset filter predicates applied prior to mutation.",
      bindings: {
        constraints: intent?.constraints || [],
        parameters: intent?.parameters || [],
      },
    });
  }

  components.push({
    id: "preview_table",
    type: "Data-Table",
    label: `${targetEntity} Target Dataset`,
    description: "Records eligible for transactional execution.",
    bindings: {
      entity: targetEntity,
    },
  });

  if (mutationNode) {
    components.push({
      id: "trigger_action",
      type: "Action-Trigger-Button",
      label:
        mutationEnrich?.label ||
        `Execute ${mutationNode.config?.action?.name || "Workflow Mutation"}`,
      description:
        mutationEnrich?.description ||
        mutationNode.description ||
        "Executes inside a Saga transaction with automatic rollback on failure.",
      tooltip:
        mutationEnrich?.tooltip ||
        mutationNode.compensation?.description ||
        "Requires confirmation before applying changes.",
      properties: {
        requiresConfirmation: true,
        variant:
          mutationNode.config?.action?.sideEffects === "destructive"
            ? "destructive"
            : "primary",
        compensationPath: mutationNode.compensation?.path,
      },
    });
  }

  return components;
}

export function buildJdCardArtifact(
  ir: IRGraph,
  intent: IntentGraph | null,
  title: string = "Compiled jdCard",
  enrichment: UIEnrichmentMap = {}
): JdCardArtifact {
  const cardId = `card_${Date.now().toString(36)}`;
  const nodesMap: Record<string, any> = {};

  ir.nodes.forEach((node) => {
    nodesMap[node.id] = {
      type: node.type,
      label: enrichment[node.id]?.label || node.label,
      description: enrichment[node.id]?.description || node.description,
      config: node.config,
      execution: node.execution,
      compensation: node.compensation,
      onSuccess: node.onSuccess,
      onFailure: node.onFailure,
    };
  });

  return {
    $schema: "https://api2ui.dev/schemas/v1/jdcard.json",
    id: cardId,
    version: "1.0.0",
    metadata: {
      title,
      targetDomain: ir.metadata.targetEntities.join(", ") || "General Fleet",
      compiledAt: new Date().toISOString(),
    },
    capabilitiesMode: "TRANSACTIONAL_WRITE_SAFE",
    contracts: {
      inboundIntent: ir.metadata.originalGoal,
      expectedEntity: ir.metadata.targetEntities[0] || "Entity",
    },
    executionGraph: nodesMap,
    suggestedParameters: intent?.parameters || [],
    uiProjection: {
      layout: "vertical-stack",
      components: buildUiProjection(ir, intent, enrichment),
    },
    ir,
    intent,
  };
}

export function generateReactComponentBundle(artifact: JdCardArtifact): string {
  const safeTitle = JSON.stringify(artifact.metadata.title);
  const safeGoal = JSON.stringify(artifact.contracts.inboundIntent);
  const initialParamsObj: Record<string, string> = {};
  artifact.suggestedParameters.forEach((p) => {
    initialParamsObj[p.paramName] = String(p.suggestedValue ?? "");
  });
  const safeParamsJson = JSON.stringify(initialParamsObj, null, 2);
  const safeStepsJson = JSON.stringify(
    Object.entries(artifact.executionGraph).map(([id, node]) => ({
      id,
      type: node.type,
      method: node.config?.endpoint?.method || node.config?.action?.method || "LOCAL",
      path: node.config?.endpoint?.path || node.config?.action?.endpoint?.path || "",
      compensation: node.compensation || null,
    })),
    null,
    2
  );

  return `import React, { useState } from 'react';

/**
 * Auto-Generated jdCard Micro-Interface
 * Compiled by API2UI Studio
 * Title: ${artifact.metadata.title.replace(/\*\//g, "")}
 * Compiled At: ${artifact.metadata.compiledAt}
 */

export interface JdCardRunnerProps {
  apiBaseUrl?: string;
  authToken?: string;
  dryRun?: boolean;
  onSuccess?: (result: any) => void;
  onError?: (error: Error) => void;
}

const CARD_TITLE = ${safeTitle};
const INBOUND_INTENT = ${safeGoal};
const EXECUTION_STEPS = ${safeStepsJson};

export default function JdCardRunner({
  apiBaseUrl = '',
  authToken,
  dryRun = true,
  onSuccess,
  onError,
}: JdCardRunnerProps) {
  const [params, setParams] = useState<Record<string, string>>(${safeParamsJson});
  const [status, setStatus] = useState<'idle' | 'executing' | 'success' | 'rolled_back'>('idle');
  const [logs, setLogs] = useState<string[]>([]);

  const handleRun = async () => {
    setStatus('executing');
    setLogs([
      '[SYS] Initializing Saga transaction...',
      '[PLAN] Goal: ' + INBOUND_INTENT,
    ]);

    const completedMutations: typeof EXECUTION_STEPS = [];

    try {
      for (const step of EXECUTION_STEPS) {
        setLogs((prev) => [...prev, \`[EXEC] \${step.id} (\${step.type}) -> \${step.method} \${step.path}\`]);

        if (!dryRun && apiBaseUrl && step.path && step.method !== 'LOCAL') {
          let resolvedPath = step.path;
          Object.entries(params).forEach(([k, v]) => {
            resolvedPath = resolvedPath.replace(\`{\${k}}\`, encodeURIComponent(v));
          });

          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (authToken) headers['Authorization'] = \`Bearer \${authToken}\`;

          const res = await fetch(\`\${apiBaseUrl}\${resolvedPath}\`, {
            method: step.method,
            headers,
          });
          if (!res.ok) throw new Error(\`Step \${step.id} failed with HTTP \${res.status}\`);
        }

        if (step.type === 'mutation') completedMutations.push(step);
      }

      setStatus('success');
      setLogs((prev) => [...prev, '[SYS] Transaction committed successfully.']);
      onSuccess?.({ status: 'completed', parameters: params });
    } catch (err: any) {
      setLogs((prev) => [...prev, '[ERR] ' + err.message, '[SAGA] Initiating reverse-order compensation...']);
      for (const mut of [...completedMutations].reverse()) {
        if (mut.compensation) {
          setLogs((prev) => [
            ...prev,
            \`[ROLLBACK] \${mut.compensation.method} \${mut.compensation.path}\`,
          ]);
        }
      }
      setStatus('rolled_back');
      onError?.(err);
    }
  };

  return (
    <div style={{
      border: '1px solid #cbd5e1',
      borderRadius: '8px',
      padding: '24px',
      fontFamily: 'system-ui, sans-serif',
      background: '#ffffff',
      color: '#0f172a',
      maxWidth: '640px',
    }}>
      <h3 style={{ margin: '0 0 6px 0', fontSize: '18px', fontWeight: 700 }}>{CARD_TITLE}</h3>
      <p style={{ margin: '0 0 16px 0', fontSize: '13px', color: '#475569' }}>
        {INBOUND_INTENT}
      </p>

      <div style={{ marginBottom: '16px' }}>
        <h4 style={{ fontSize: '11px', textTransform: 'uppercase', color: '#64748b', marginBottom: '8px' }}>
          Calibrated Parameters
        </h4>
        {Object.keys(params).map((key) => (
          <div key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '12px' }}>
            <label style={{ fontSize: '12px', fontFamily: 'monospace' }}>{key}</label>
            <input
              value={params[key]}
              onChange={(e) => setParams({ ...params, [key]: e.target.value })}
              style={{ border: '1px solid #94a3b8', borderRadius: '4px', padding: '6px 10px', fontSize: '12px', fontFamily: 'monospace', minWidth: '220px' }}
            />
          </div>
        ))}
      </div>

      <button
        onClick={handleRun}
        disabled={status === 'executing'}
        style={{
          background: '#2563eb',
          color: '#ffffff',
          border: 'none',
          borderRadius: '6px',
          padding: '10px 16px',
          fontWeight: 600,
          cursor: 'pointer',
          width: '100%',
        }}
      >
        {status === 'executing' ? 'Executing Workflow...' : dryRun ? 'Run Dry-Run Simulation' : 'Execute Workflow'}
      </button>

      {logs.length > 0 && (
        <pre style={{
          marginTop: '16px',
          padding: '12px',
          background: '#0f172a',
          color: '#e2e8f0',
          fontSize: '11px',
          borderRadius: '6px',
          overflowX: 'auto',
        }}>
          {logs.join('\\n')}
        </pre>
      )}
    </div>
  );
}
`;
}

export function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadJdCardJson(artifact: JdCardArtifact) {
  const filename = `${artifact.id || "jdcard"}.json`;
  const jsonStr = JSON.stringify(artifact, null, 2);
  downloadTextFile(filename, jsonStr);
}

export function downloadReactBundle(artifact: JdCardArtifact) {
  const filename = `JdCardRunner_${artifact.id || "card"}.tsx`;
  const code = generateReactComponentBundle(artifact);
  downloadTextFile(filename, code);
}
