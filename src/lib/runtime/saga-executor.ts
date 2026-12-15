import {
  NCG,
  IRGraph,
  IRNode,
  DryRunReport,
  VerificationCheck,
  SagaExecutionResult,
  DebugStepEvent,
  SagaLogEntry,
} from "../../types";

export function createSandboxDataset(ncg: NCG | null, targetEntityName?: string): Record<string, any>[] {
  const entityName = (targetEntityName || ncg?.entities[0]?.name || "Device").toLowerCase();

  if (entityName.includes("device")) {
    return [
      { id: "dev-101", name: "Kiosk-Lobby-A1", organization: "ABC", partnerId: "124", platform: "tizen", firmwareVersion: 84, status: "online" },
      { id: "dev-102", name: "Display-Gate-B4", organization: "ABC", partnerId: "124", platform: "tizen", firmwareVersion: 92, status: "online" },
      { id: "dev-103", name: "MenuBoard-09", organization: "ABC", partnerId: "124", platform: "tizen", firmwareVersion: 76, status: "online" },
      { id: "dev-104", name: "Wayfinder-North", organization: "ABC", partnerId: "124", platform: "tizen", firmwareVersion: 105, status: "online" },
      { id: "dev-105", name: "Signage-West-02", organization: "ABC", partnerId: "999", platform: "tizen", firmwareVersion: 88, status: "online" },
      { id: "dev-106", name: "Terminal-Checkin-3", organization: "XYZ", partnerId: "124", platform: "linux", firmwareVersion: 65, status: "maintenance" },
    ];
  }

  if (entityName.includes("pet")) {
    return [
      { id: "pet-01", name: "Fido", category: "dog", status: "pending", firmwareVersion: 1 },
      { id: "pet-02", name: "Mittens", category: "cat", status: "pending", firmwareVersion: 1 },
      { id: "pet-03", name: "Goldie", category: "fish", status: "available", firmwareVersion: 2 },
      { id: "pet-04", name: "Rex", category: "dog", status: "sold", firmwareVersion: 2 },
    ];
  }

  // Generic deterministic generator from entity schema properties
  const entity = ncg?.entities.find((e) => e.name.toLowerCase() === entityName);
  const props = entity?.schema?.properties || {};
  const propKeys = Object.keys(props);

  return [1, 2, 3, 4].map((idx) => {
    const row: Record<string, any> = {
      id: `${entityName}-${100 + idx}`,
      name: `${entity?.name || "Record"} #${idx}`,
      status: idx <= 2 ? "pending" : "active",
    };
    propKeys.forEach((key) => {
      if (key in row) return;
      const pType = props[key]?.type;
      if (pType === "integer" || pType === "number") {
        row[key] = idx * 25;
      } else if (pType === "boolean") {
        row[key] = idx % 2 === 0;
      } else {
        row[key] = `${key}_val_${idx}`;
      }
    });
    return row;
  });
}

function matchesConstraint(record: Record<string, any>, expr: string): boolean {
  const ltMatch = expr.match(/([a-zA-Z0-9_]+)\s*<\s*(\d+(?:\.\d+)?)/);
  if (ltMatch) {
    const [, field, numStr] = ltMatch;
    if (field in record) return Number(record[field]) < Number(numStr);
  }
  const gtMatch = expr.match(/([a-zA-Z0-9_]+)\s*>\s*(\d+(?:\.\d+)?)/);
  if (gtMatch) {
    const [, field, numStr] = gtMatch;
    if (field in record) return Number(record[field]) > Number(numStr);
  }
  const eqMatch = expr.match(/([a-zA-Z0-9_]+)\s*(?:=|==|is)\s*["']?([a-zA-Z0-9_.-]+)["']?/i);
  if (eqMatch) {
    const [, field, val] = eqMatch;
    if (field in record) return String(record[field]).toLowerCase() === val.toLowerCase();
  }
  return true;
}

export function evaluateFilterRecords(
  records: Record<string, any>[],
  ir: IRGraph | null
): Record<string, any>[] {
  if (!ir) return records;
  const queryNode = ir.nodes.find((n) => n.type === "query");
  const filterNode = ir.nodes.find((n) => n.type === "filter");
  const queryParams: any[] = queryNode?.config?.parameters || [];
  const constraints: string[] = filterNode?.config?.constraints || [];

  return records.filter((rec) => {
    for (const p of queryParams) {
      if (
        p.paramName in rec &&
        p.suggestedValue &&
        !String(p.suggestedValue).includes("{{")
      ) {
        if (String(rec[p.paramName]).toLowerCase() !== String(p.suggestedValue).toLowerCase()) {
          return false;
        }
      }
    }
    for (const c of constraints) {
      if (!matchesConstraint(rec, c)) return false;
    }
    return true;
  });
}

export function applyMutationPreview(
  record: Record<string, any>,
  ir: IRGraph | null
): Record<string, any> {
  const mutNode = ir?.nodes.find((n) => n.type === "mutation");
  if (!mutNode) return record;

  const updated = { ...record };
  const params: any[] = mutNode.config?.parameters || [];
  const actionPath = String(mutNode.config?.action?.endpoint?.path || "").toLowerCase();
  const goal = String(ir?.metadata?.originalGoal || "").toLowerCase();

  params.forEach((p) => {
    if (p.paramName === "id" || p.in === "path") return;
    if (p.paramName in updated && p.suggestedValue && !String(p.suggestedValue).includes("{{")) {
      const numeric = Number(p.suggestedValue);
      updated[p.paramName] = Number.isNaN(numeric) ? p.suggestedValue : numeric;
    }
  });

  if (
    (actionPath.includes("firmware") || goal.includes("firmware")) &&
    "firmwareVersion" in updated
  ) {
    const targetParam = params.find((p) =>
      p.paramName.toLowerCase().includes("version")
    );
    const verMatch = goal.match(/(?:to|version|v)\s*(\d+(?:\.\d+)?)/i);
    updated.firmwareVersion = targetParam
      ? Number(targetParam.suggestedValue) || 100
      : verMatch
      ? Number(verMatch[1])
      : 100;
  } else if (actionPath.includes("reboot") || goal.includes("reboot")) {
    updated.status = "rebooting";
  } else if ("status" in updated && updated.status === "pending") {
    updated.status = "updated";
  }

  return updated;
}

export function runVerificationSuite(
  ncg: NCG | null,
  ir: IRGraph | null,
  hasAuthCredential = false
): DryRunReport {
  const checks: VerificationCheck[] = [];

  // 1. Schema & NCG Check
  if (!ncg || ncg.isValid === false) {
    checks.push({
      id: "SCHEMA_VAL",
      label: "SCHEMA_VAL",
      status: "ERR",
      detail: ncg?.validationErrors?.[0]?.message || "Specification is missing or invalid.",
    });
  } else {
    checks.push({
      id: "SCHEMA_VAL",
      label: "SCHEMA_VAL",
      status: "OK",
      detail: `Validated ${ncg.entities.length} entities and ${ncg.actions.length} actions (${ncg.fingerprint}).`,
    });
  }

  // 2. IR Graph & Compensation Safety Check
  const mutationNodes = ir?.nodes.filter((n) => n.type === "mutation") || [];
  const missingComp = mutationNodes.filter((n) => !n.compensation);
  if (!ir || ir.nodes.length === 0) {
    checks.push({
      id: "DAG_INTEGRITY",
      label: "DAG_INTEGRITY",
      status: "ERR",
      detail: "No compiled IR nodes found. Finalize an intent graph in Stage 02.",
    });
  } else if (missingComp.length > 0) {
    checks.push({
      id: "SAGA_COMPENSATION",
      label: "SAGA_COMPENSATION",
      status: "WARN",
      detail: `${missingComp.length} mutation node(s) lack explicit rollback compensation paths.`,
    });
  } else {
    checks.push({
      id: "SAGA_COMPENSATION",
      label: "SAGA_COMPENSATION",
      status: "OK",
      detail: `Verified ${ir.nodes.length} IR node(s); all ${mutationNodes.length} mutation(s) have Saga rollback paths.`,
    });
  }

  // 3. Auth Scope Check
  const authCount = ncg?.authSchemes?.length || 0;
  if (authCount > 0 && !hasAuthCredential) {
    checks.push({
      id: "AUTH_SCOPES",
      label: "AUTH_SCOPES",
      status: "WARN",
      detail: `${authCount} security scheme(s) declared in spec (${ncg?.authSchemes.map((s) => s.id).join(", ")}); sandbox uses simulated token.`,
    });
  } else {
    checks.push({
      id: "AUTH_SCOPES",
      label: "AUTH_SCOPES",
      status: "OK",
      detail: authCount > 0 ? "Security schemes verified." : "No restricted auth schemes required by specification.",
    });
  }

  // 4. Out-of-Band Dry Run
  const targetEntity = ir?.metadata.targetEntities[0] || ncg?.entities[0]?.name || "Device";
  const baseDataset = createSandboxDataset(ncg, targetEntity);
  const matched = evaluateFilterRecords(baseDataset, ir);
  const projected = matched.map((r) => applyMutationPreview(r, ir));

  checks.push({
    id: "DRY_RUN_OP",
    label: "DRY_RUN_OP",
    status: ir && ir.nodes.length > 0 ? "OK" : "ERR",
    detail: `Dry-run matched ${matched.length} of ${baseDataset.length} ${targetEntity} record(s) with 0 side effects.`,
  });

  const passed = checks.every((c) => c.status !== "ERR");
  const mutNode = mutationNodes[0];

  return {
    passed,
    checks,
    totalRecords: baseDataset.length,
    matchedRecords: matched.length,
    affectedRecords: matched,
    sampleBefore: matched,
    sampleProjectedAfter: projected,
    targetEntity,
    mutationSummary: mutNode?.description || "Read-only query workflow",
  };
}

function nowTime(): string {
  return new Date().toISOString().split("T")[1].slice(0, 12);
}

export function runSagaSimulation(params: {
  ir: IRGraph;
  ncg: NCG | null;
  initialDataset: Record<string, any>[];
  breakpoints: Set<string>;
  chaosEnabled: boolean;
  chaosTargetNodeId?: string;
  startFromIndex?: number;
  existingState?: SagaExecutionResult;
}): SagaExecutionResult {
  const {
    ir,
    initialDataset,
    breakpoints,
    chaosEnabled,
    chaosTargetNodeId,
    startFromIndex = 0,
    existingState,
  } = params;

  const beforeSnapshot =
    existingState?.beforeSnapshot?.length
      ? existingState.beforeSnapshot
      : initialDataset.map((r) => ({ ...r }));

  let workingDataset: Record<string, any>[] =
    startFromIndex > 0 && existingState?.afterSnapshot?.length
      ? existingState.afterSnapshot.map((r) => ({ ...r }))
      : initialDataset.map((r) => ({ ...r }));

  const lastSuccessEvent =
    startFromIndex > 0 && existingState
      ? [...existingState.events]
          .reverse()
          .find((e) => e.status === "success" && Array.isArray(e.outputData))
      : undefined;

  let filteredDataset: Record<string, any>[] = lastSuccessEvent
    ? (lastSuccessEvent.outputData as Record<string, any>[]).map((r) => ({ ...r }))
    : workingDataset;

  const completedNodeIds =
    startFromIndex > 0 && existingState ? [...existingState.completedNodeIds] : [];
  const compensatedNodeIds: string[] = [];
  const events: DebugStepEvent[] =
    startFromIndex > 0 && existingState ? [...existingState.events] : [];
  const logs: SagaLogEntry[] =
    startFromIndex > 0 && existingState
      ? [...existingState.logs]
      : [
          {
            id: `log-init-${Date.now()}`,
            timestamp: nowTime(),
            level: "INFO",
            message: `Initialized Saga runtime for "${ir.metadata.originalGoal}" (${ir.nodes.length} nodes).`,
          },
        ];

  const completedMutations: IRNode[] = [];
  if (startFromIndex > 0) {
    for (let k = 0; k < startFromIndex; k++) {
      if (ir.nodes[k]?.type === "mutation") {
        completedMutations.push(ir.nodes[k]);
      }
    }
  }

  for (let i = startFromIndex; i < ir.nodes.length; i++) {
    const node = ir.nodes[i];

    // Check breakpoint BEFORE executing node (unless resuming right on this index)
    if (i > startFromIndex && breakpoints.has(node.id)) {
      logs.push({
        id: `log-bp-${node.id}-${Date.now()}`,
        timestamp: nowTime(),
        level: "WARN",
        nodeId: node.id,
        message: `Execution paused at breakpoint on node '${node.id}'.`,
      });
      events.push({
        nodeId: node.id,
        timestamp: Date.now(),
        inputData: { count: filteredDataset.length, sample: filteredDataset.slice(0, 2) },
        outputData: null,
        status: "breakpoint",
        message: "Paused at breakpoint",
      });
      return {
        status: "paused",
        currentStepIndex: i,
        completedNodeIds,
        compensatedNodeIds,
        failedNodeId: null,
        beforeSnapshot,
        afterSnapshot: workingDataset,
        events,
        logs,
      };
    }

    if (i === 0 && startFromIndex === 0 && breakpoints.has(node.id)) {
      logs.push({
        id: `log-bp0-${node.id}-${Date.now()}`,
        timestamp: nowTime(),
        level: "WARN",
        nodeId: node.id,
        message: `Execution paused at entry breakpoint on node '${node.id}'.`,
      });
      events.push({
        nodeId: node.id,
        timestamp: Date.now(),
        inputData: { count: workingDataset.length },
        outputData: null,
        status: "breakpoint",
        message: "Paused at entry breakpoint",
      });
      return {
        status: "paused",
        currentStepIndex: 0,
        completedNodeIds,
        compensatedNodeIds,
        failedNodeId: null,
        beforeSnapshot,
        afterSnapshot: workingDataset,
        events,
        logs,
      };
    }

    const inputSnapshot = filteredDataset.map((r) => ({ ...r }));

    // Check Chaos Injection on mutation nodes (or explicit chaosTargetNodeId)
    const shouldFail =
      chaosEnabled &&
      (chaosTargetNodeId ? node.id === chaosTargetNodeId : node.type === "mutation");

    if (shouldFail) {
      // Simulate partial mutation of first record, then fault
      if (node.type === "mutation" && filteredDataset.length > 0) {
        const partialId = filteredDataset[0].id;
        workingDataset = workingDataset.map((row) =>
          row.id === partialId ? applyMutationPreview(row, ir) : row
        );
        completedMutations.push(node);
      }

      logs.push({
        id: `log-err-${node.id}-${Date.now()}`,
        timestamp: nowTime(),
        level: "ERR",
        nodeId: node.id,
        message: `CHAOS FAULT on '${node.id}': Simulated HTTP 503 Service Unavailable during batch write.`,
      });
      events.push({
        nodeId: node.id,
        timestamp: Date.now(),
        inputData: inputSnapshot,
        outputData: { error: "HTTP 503 Service Unavailable (Chaos Injection)" },
        status: "failure",
        durationMs: 42,
        message: "Chaos failure injected",
      });

      // Trigger reverse-order Saga compensation
      logs.push({
        id: `log-saga-${Date.now()}`,
        timestamp: nowTime(),
        level: "ROLLBACK",
        message: `Halting forward DAG progression. Running reverse-order Saga compensation (${completedMutations.length} step(s))...`,
      });

      for (const mut of [...completedMutations].reverse()) {
        compensatedNodeIds.push(mut.id);
        logs.push({
          id: `log-comp-${mut.id}-${Date.now()}`,
          timestamp: nowTime(),
          level: "ROLLBACK",
          nodeId: mut.id,
          message: `Compensating '${mut.id}' via ${mut.compensation?.method || "POST"} ${mut.compensation?.path || "/rollback"} -> restored baseline snapshot.`,
        });
        events.push({
          nodeId: mut.id,
          timestamp: Date.now(),
          inputData: workingDataset.slice(0, 2),
          outputData: beforeSnapshot.slice(0, 2),
          status: "rolled_back",
          durationMs: 18,
          message: "Saga compensation executed",
        });
      }

      // Restore exact baseline state
      workingDataset = beforeSnapshot.map((r) => ({ ...r }));

      logs.push({
        id: `log-done-rb-${Date.now()}`,
        timestamp: nowTime(),
        level: "WARN",
        message: `Saga rollback complete. System state restored identically to pre-transaction baseline (${beforeSnapshot.length} records).`,
      });

      return {
        status: "rolled_back",
        currentStepIndex: i,
        completedNodeIds,
        compensatedNodeIds,
        failedNodeId: node.id,
        beforeSnapshot,
        afterSnapshot: workingDataset,
        events,
        logs,
      };
    }

    // Normal node execution
    if (node.type === "query") {
      const qParams: any[] = node.config?.parameters || [];
      filteredDataset = workingDataset.filter((rec) => {
        for (const p of qParams) {
          if (
            p.paramName in rec &&
            p.suggestedValue &&
            !String(p.suggestedValue).includes("{{")
          ) {
            if (
              String(rec[p.paramName]).toLowerCase() !==
              String(p.suggestedValue).toLowerCase()
            ) {
              return false;
            }
          }
        }
        return true;
      });
      logs.push({
        id: `log-q-${node.id}-${Date.now()}`,
        timestamp: nowTime(),
        level: "INFO",
        nodeId: node.id,
        message: `Executed query '${node.id}': fetched ${filteredDataset.length} candidate record(s).`,
      });
    } else if (node.type === "filter") {
      const constraints: string[] = node.config?.constraints || [];
      filteredDataset = filteredDataset.filter((rec) =>
        constraints.every((c) => matchesConstraint(rec, c))
      );
      logs.push({
        id: `log-f-${node.id}-${Date.now()}`,
        timestamp: nowTime(),
        level: "INFO",
        nodeId: node.id,
        message: `Applied filter [${constraints.join(", ")}]: narrowed dataset to ${filteredDataset.length} target(s).`,
      });
    } else if (node.type === "mutation") {
      const matchedIds = new Set(filteredDataset.map((r) => r.id));
      workingDataset = workingDataset.map((row) =>
        matchedIds.has(row.id) ? applyMutationPreview(row, ir) : row
      );
      filteredDataset = workingDataset.filter((r) => matchedIds.has(r.id));
      completedMutations.push(node);
      logs.push({
        id: `log-m-${node.id}-${Date.now()}`,
        timestamp: nowTime(),
        level: "SUCCESS",
        nodeId: node.id,
        message: `Committed mutation '${node.id}' across ${matchedIds.size} record(s) (compensation armed: ${node.compensation?.method || "PUT"} ${node.compensation?.path || ""}).`,
      });
    }

    completedNodeIds.push(node.id);
    events.push({
      nodeId: node.id,
      timestamp: Date.now(),
      inputData: inputSnapshot,
      outputData: filteredDataset.map((r) => ({ ...r })),
      status: "success",
      durationMs: 12 + i * 7,
      message: `Completed ${node.type}`,
    });
  }

  logs.push({
    id: `log-commit-${Date.now()}`,
    timestamp: nowTime(),
    level: "SUCCESS",
    message: `Saga transaction committed. All ${ir.nodes.length} nodes completed cleanly.`,
  });

  return {
    status: "committed",
    currentStepIndex: ir.nodes.length,
    completedNodeIds,
    compensatedNodeIds,
    failedNodeId: null,
    beforeSnapshot,
    afterSnapshot: workingDataset,
    events,
    logs,
  };
}
