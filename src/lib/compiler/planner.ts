import {
  NCG,
  IntentGraph,
  WorkflowPlan,
  IRGraph,
  IRNode,
  IREdge,
  CompensationSpec,
} from "../../types";

export function planWorkflow(intent: IntentGraph, ncg: NCG): WorkflowPlan {
  const steps: WorkflowPlan["steps"] = [];

  // Map selected actions cleanly into read actions vs mutation actions
  const matchedActions = intent.actions
    .map((id) => ncg.actions.find((a) => a.id === id || a.name === id))
    .filter((a): a is NonNullable<typeof a> => Boolean(a));

  const readActions = matchedActions.filter(
    (a) => a.method === "GET" || a.sideEffects === "none"
  );
  const mutationActions = matchedActions.filter(
    (a) => a.method !== "GET" && a.sideEffects !== "none"
  );

  // 1. Query / Discovery step for each targeted entity (linked to matching GET action)
  const targetEntityIds = new Set<string>();
  intent.entities.forEach((entityId) => {
    const entity = ncg.entities.find(
      (e) => e.id.toLowerCase() === entityId.toLowerCase() || e.name.toLowerCase() === entityId.toLowerCase()
    );
    if (entity) targetEntityIds.add(entity.id);
  });

  // Also ensure any action's target entity has a discovery step if mutations depend on items
  if (targetEntityIds.size === 0 && ncg.entities.length > 0) {
    targetEntityIds.add(ncg.entities[0].id);
  }

  const queryStepByEntity = new Map<string, string>();

  targetEntityIds.forEach((entityId) => {
    const entity = ncg.entities.find((e) => e.id === entityId);
    if (!entity) return;

    const matchingReadAction =
      readActions.find((a) => a.targetEntity === entity.id) ||
      ncg.actions.find(
        (a) =>
          a.targetEntity === entity.id &&
          a.method === "GET" &&
          !a.endpoint.path.includes("{")
      );

    const stepId = `query_${entity.id}`;
    queryStepByEntity.set(entity.id, stepId);

    steps.push({
      id: stepId,
      actionId: matchingReadAction?.id,
      entityId: entity.id,
      type: "query",
      description: matchingReadAction
        ? `${matchingReadAction.name} (${matchingReadAction.endpoint.path})`
        : `Fetch list of ${entity.name}`,
      dependsOn: [],
    });
  });

  // 2. Deterministic Filter / Transform step when constraints exist
  const filterStepByEntity = new Map<string, string>();
  if (intent.constraints.length > 0 && steps.length > 0) {
    const primaryEntityId = Array.from(targetEntityIds)[0];
    const queryStepId = queryStepByEntity.get(primaryEntityId) || steps[0].id;
    const filterStepId = `filter_${primaryEntityId}`;
    filterStepByEntity.set(primaryEntityId, filterStepId);

    steps.push({
      id: filterStepId,
      entityId: primaryEntityId,
      type: "filter",
      description: `Filter ${primaryEntityId} dataset (${intent.constraints.join(" AND ")})`,
      constraintExpression: intent.constraints.join(" && "),
      dependsOn: [queryStepId],
    });
  }

  // 3. Mutation steps (never duplicate GET actions as mutations)
  mutationActions.forEach((action) => {
    const targetEntId = action.targetEntity || Array.from(targetEntityIds)[0];
    const upstreamId =
      (targetEntId && filterStepByEntity.get(targetEntId)) ||
      (targetEntId && queryStepByEntity.get(targetEntId)) ||
      steps[steps.length - 1]?.id;

    steps.push({
      id: `mutate_${action.id}`,
      actionId: action.id,
      entityId: targetEntId,
      type: "mutation",
      description: `${action.name} (${action.method} ${action.endpoint.path})`,
      dependsOn: upstreamId ? [upstreamId] : [],
    });
  });

  return { steps };
}

function buildCompensationSpec(action: any, ncg: NCG): CompensationSpec {
  if (action?.compensationActionId) {
    const compAction = ncg.actions.find((a) => a.id === action.compensationActionId);
    if (compAction) {
      return {
        actionId: compAction.id,
        method: compAction.method,
        path: compAction.endpoint.path,
        description: `Invoke inverse operation: ${compAction.name}`,
      };
    }
  }

  const basePath = action?.endpoint?.path || "/resource/{id}";
  if (basePath.includes("firmware") || basePath.includes("upgrade")) {
    return {
      method: "POST",
      path: basePath.replace(/\/(firmware|upgrade).*$/, "/rollback-firmware"),
      description: "Restore previous firmware version snapshot via Saga compensation",
      parameters: { targetVersion: "{{snapshot.previous.firmwareVersion}}" },
    };
  }
  if (action?.method === "POST") {
    return {
      method: "DELETE",
      path: `${basePath}/{id}`,
      description: "Revert created resource via inverse DELETE compensation",
    };
  }
  return {
    method: "PUT",
    path: basePath,
    description: "Restore pre-transaction entity state from Saga snapshot",
    parameters: { state: "{{snapshot.previous}}" },
  };
}

export function buildIR(
  plan: WorkflowPlan,
  ncg: NCG,
  originalGoal: string,
  intent?: IntentGraph
): IRGraph {
  const nodes: IRNode[] = [];
  const edges: IREdge[] = [];

  plan.steps.forEach((step, index) => {
    const isMutation = step.type === "mutation";
    const action = step.actionId
      ? ncg.actions.find((a) => a.id === step.actionId)
      : undefined;

    const node: IRNode = {
      id: step.id,
      type: step.type,
      label: step.description,
      description: step.description,
      config: {},
      execution: {
        mode: isMutation ? "approval_gated" : "immediate",
        requiresConfirmation: isMutation,
        idempotent: action ? action.idempotent : true,
        retryPolicy: isMutation ? "exponential" : "none",
        maxRetries: isMutation ? 3 : 1,
      },
      inputs: { type: step.dependsOn.length > 0 ? "array" : "void" },
      outputs: { type: "object" },
      errorHandling: { onFailure: "abort" },
      onSuccess: plan.steps[index + 1]?.id || "END",
      onFailure: isMutation ? "TRIGGER_SAGA_ROLLBACK" : "ABORT",
      position: { x: 60 + index * 240, y: 120 },
    };

    if (step.type === "query" && step.entityId) {
      const entity = ncg.entities.find((e) => e.id === step.entityId);
      const queryParams =
        intent?.parameters?.filter(
          (p) =>
            p.actionId === step.actionId ||
            p.actionId === step.id ||
            p.actionId === entity?.id
        ) || [];

      node.config = {
        entityId: step.entityId,
        actionId: step.actionId,
        action,
        endpoint: action?.endpoint || entity?.endpoints.list,
        parameters: queryParams,
      };
      node.outputs = { type: "array", itemSchemaRef: step.entityId };
    }

    if (step.type === "filter") {
      node.config = {
        entityId: step.entityId,
        constraints: intent?.constraints || [],
        expression: step.constraintExpression || "",
      };
      node.inputs = { type: "array", itemSchemaRef: step.entityId };
      node.outputs = { type: "array", itemSchemaRef: step.entityId };
    }

    if (step.type === "mutation" && step.actionId) {
      const actionParams =
        intent?.parameters?.filter(
          (p) => p.actionId === step.actionId || p.actionId === step.id
        ) || [];

      node.config = {
        entityId: step.entityId,
        actionId: step.actionId,
        action,
        endpoint: action?.endpoint,
        parameters: actionParams,
      };
      node.inputs = { type: "array", itemSchemaRef: action?.targetEntity || step.entityId };
      node.compensation = buildCompensationSpec(action, ncg);
    }

    nodes.push(node);

    step.dependsOn.forEach((depId) => {
      edges.push({
        fromNodeId: depId,
        toNodeId: step.id,
        mapping: { items: `{{${depId}.outputs}}` },
      });
    });
  });

  const targetEntities = Array.from(
    new Set(plan.steps.map((s) => s.entityId).filter(Boolean) as string[])
  );

  return {
    version: "1.0.0",
    nodes,
    edges,
    contextSchema: {},
    metadata: {
      schemaFingerprint: ncg.fingerprint,
      targetEntities,
      originalGoal,
    },
  };
}
