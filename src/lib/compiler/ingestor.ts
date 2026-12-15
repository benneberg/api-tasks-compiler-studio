import {
  NCG,
  Entity,
  Action,
  AuthScheme,
  Relation,
  SpecFormat,
  SpecValidationError,
  Parameter,
} from "../../types";
import jsYaml from "js-yaml";

export function ingestOpenApi(specContent: string, autoRepair = true): NCG {
  return ingestSpec(specContent, "openapi", autoRepair);
}

export function ingestSpec(
  specContent: string,
  format: SpecFormat = "auto",
  autoRepair = true
): NCG {
  const trimmedSpec = specContent.trim();
  const validationErrors: SpecValidationError[] = [];

  let detectedFormat = format;
  if (detectedFormat === "auto") {
    if (
      trimmedSpec.includes("asyncapi:") ||
      trimmedSpec.includes('"asyncapi"') ||
      trimmedSpec.includes("channels:")
    ) {
      detectedFormat = "asyncapi";
    } else if (
      /^(GET|POST|PUT|PATCH|DELETE)\s+/im.test(trimmedSpec) ||
      trimmedSpec.includes("HTTP/1.1") ||
      trimmedSpec.includes("curl ")
    ) {
      detectedFormat = "http_traffic";
    } else {
      detectedFormat = "openapi";
    }
  }

  const entities: Entity[] = [];
  const actions: Action[] = [];
  const authSchemes: AuthScheme[] = [];
  const relations: Relation[] = [];

  if (!trimmedSpec) {
    validationErrors.push({
      message: "Specification input is empty.",
      line: 1,
      column: 1,
      severity: "error",
    });
    return {
      entities,
      actions,
      relations,
      authSchemes,
      fingerprint: "fp_empty",
      detectedFormat,
      validationErrors,
      isValid: false,
    };
  }

  const ensureEntity = (name: string, schema: any = { type: "object", properties: { id: { type: "string" } } }): Entity => {
    const cleanName = name.trim() || "Resource";
    let existing = entities.find(
      (e) => e.id.toLowerCase() === cleanName.toLowerCase() || e.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (!existing) {
      existing = {
        id: cleanName,
        name: cleanName,
        primaryKey: "id",
        schema,
        endpoints: {},
        filters: [],
        relations: [],
      };
      entities.push(existing);
    } else if (schema && (!existing.schema || !existing.schema.properties)) {
      existing.schema = schema;
    }
    return existing;
  };

  if (detectedFormat === "asyncapi") {
    let spec: any = null;
    try {
      spec = jsYaml.load(trimmedSpec);
    } catch (e: any) {
      validationErrors.push({
        message: `YAML/JSON syntax error: ${e.reason || e.message}`,
        line: typeof e.mark?.line === "number" ? e.mark.line + 1 : 1,
        column: typeof e.mark?.column === "number" ? e.mark.column + 1 : 1,
        severity: "error",
      });
    }

    if (spec && typeof spec === "object") {
      if (!spec.asyncapi && !spec.channels) {
        validationErrors.push({
          message: "Invalid AsyncAPI document: missing 'asyncapi' version or 'channels' block.",
          line: 1,
          severity: "error",
        });
      }

      const channels = spec.channels || {};
      const schemas = spec.components?.schemas || {};

      Object.entries(schemas).forEach(([name, schema]: [string, any]) => {
        ensureEntity(name, schema);
      });

      Object.entries(channels).forEach(([chName, chItem]: [string, any]) => {
        if (!chItem || typeof chItem !== "object") return;
        ["publish", "subscribe"].forEach((opType) => {
          if (!chItem[opType]) return;
          const op = chItem[opType];
          if (!op.operationId && !autoRepair) {
            validationErrors.push({
              message: `Channel '${chName}' (${opType}) is missing 'operationId'.`,
              severity: "warning",
            });
          }
          const actionId =
            op.operationId || `${opType}_${chName.replace(/[^a-zA-Z0-9]/g, "_")}`;

          const payloadProps = op.message?.payload?.properties || {};
          const parameters: Parameter[] = Object.entries(payloadProps).map(
            ([pName, pSchema]: [string, any]) => ({
              name: pName,
              in: "query",
              required: Boolean(op.message?.payload?.required?.includes(pName)),
              schema: pSchema,
            })
          );

          const action: Action = {
            id: actionId,
            name: op.summary || actionId,
            method: opType === "publish" ? "POST" : "GET",
            endpoint: {
              path: chName,
              method: opType === "publish" ? "POST" : "GET",
              parameters,
            },
            sideEffects: opType === "publish" ? "write" : "none",
            semanticLabels: [opType, chName],
            idempotent: false,
          };

          const msgSchemaRef = op.message?.$ref || op.message?.payload?.$ref;
          if (msgSchemaRef) {
            const targetName = msgSchemaRef.split("/").pop();
            if (targetName) {
              const targetEntity = ensureEntity(targetName);
              action.targetEntity = targetEntity.id;
            }
          } else {
            const seg = chName.split("/").filter(Boolean)[0];
            if (seg) {
              const entName = seg.charAt(0).toUpperCase() + seg.slice(1).replace(/s$/, "");
              const targetEntity = ensureEntity(entName);
              action.targetEntity = targetEntity.id;
            }
          }
          actions.push(action);
        });
      });
    } else if (validationErrors.length === 0) {
      validationErrors.push({
        message: "Specification must parse to a valid YAML or JSON object.",
        line: 1,
        severity: "error",
      });
    }
  } else if (detectedFormat === "http_traffic") {
    const lines = trimmedSpec.split("\n");
    let matchedCount = 0;

    lines.forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) return;
      const match =
        trimmed.match(/^(GET|POST|PUT|PATCH|DELETE)\s+([^\s]+)/i) ||
        trimmed.match(
          /curl\s+(?:-X\s+)?(GET|POST|PUT|PATCH|DELETE)?\s*["']?([^\s"']+)["']?/i
        );
      if (match) {
        matchedCount++;
        const method = (match[1] || "GET").toUpperCase() as Action["method"];
        const rawUrl = match[2];
        let urlPath = rawUrl;
        const extractedParams: Parameter[] = [];

        try {
          const parsed = rawUrl.startsWith("http")
            ? new URL(rawUrl)
            : new URL(rawUrl, "http://localhost");
          urlPath = parsed.pathname;
          parsed.searchParams.forEach((_val, key) => {
            extractedParams.push({
              name: key,
              in: "query",
              required: false,
              schema: { type: "string" },
            });
          });
        } catch {
          urlPath = rawUrl.split("?")[0];
        }

        const segs = urlPath
          .split("/")
          .filter((s) => s && !/^v\d+$/i.test(s) && s.toLowerCase() !== "api");
        const entitySeg = segs[0] || "Resource";
        const entityName =
          entitySeg.charAt(0).toUpperCase() + entitySeg.slice(1).replace(/s$/, "");
        const entity = ensureEntity(entityName);

        extractedParams.forEach((p) => {
          if (!entity.filters.find((f) => f.paramName === p.name)) {
            entity.filters.push({ paramName: p.name, type: "string" });
          }
        });

        const actionId = `${method.toLowerCase()}_${urlPath.replace(/[^a-zA-Z0-9]/g, "_")}`;
        const existingAction = actions.find((a) => a.id === actionId);
        if (!existingAction) {
          const endpoint = { path: urlPath, method, parameters: extractedParams };
          actions.push({
            id: actionId,
            name: `${method} ${urlPath}`,
            method,
            endpoint,
            sideEffects: method === "GET" ? "none" : method === "DELETE" ? "destructive" : "write",
            semanticLabels: [entityName],
            idempotent: ["GET", "PUT", "DELETE"].includes(method),
            targetEntity: entity.id,
          });
          if (method === "GET" && !entity.endpoints.list) entity.endpoints.list = endpoint;
          if (method === "POST" && !entity.endpoints.create) entity.endpoints.create = endpoint;
          if ((method === "PUT" || method === "PATCH") && !entity.endpoints.update)
            entity.endpoints.update = endpoint;
          if (method === "DELETE" && !entity.endpoints.delete) entity.endpoints.delete = endpoint;
        }
      }
    });

    if (matchedCount === 0) {
      validationErrors.push({
        message: "No valid HTTP requests or curl commands detected in traffic input.",
        line: 1,
        severity: "error",
      });
    }
  } else {
    // Standard OpenAPI
    let spec: any = null;
    try {
      spec = jsYaml.load(trimmedSpec);
    } catch (e: any) {
      validationErrors.push({
        message: `YAML/JSON syntax error: ${e.reason || e.message}`,
        line: typeof e.mark?.line === "number" ? e.mark.line + 1 : 1,
        column: typeof e.mark?.column === "number" ? e.mark.column + 1 : 1,
        severity: "error",
      });
    }

    if (spec && typeof spec === "object") {
      if (!spec.openapi && !spec.swagger && !spec.paths) {
        validationErrors.push({
          message: "Invalid OpenAPI document: missing 'openapi'/'swagger' header or 'paths' definition.",
          line: 1,
          severity: "error",
        });
      }

      const paths = spec.paths || {};
      if (Object.keys(paths).length === 0 && validationErrors.length === 0) {
        validationErrors.push({
          message: "OpenAPI document defines zero endpoint paths under 'paths'.",
          severity: "warning",
        });
      }

      if (spec.components?.securitySchemes) {
        Object.entries(spec.components.securitySchemes).forEach(
          ([id, scheme]: [string, any]) => {
            const authScheme: AuthScheme = {
              id,
              type:
                scheme.type === "http"
                  ? scheme.scheme === "bearer"
                    ? "bearer"
                    : "basic"
                  : (scheme.type as any),
              name: id,
              config: {},
            };

            if (scheme.type === "apiKey") {
              authScheme.config = {
                apiKey: {
                  location: scheme.in === "header" ? "header" : "query",
                  name: scheme.name,
                },
              };
            } else if (scheme.type === "oauth2") {
              const flow =
                scheme.flows?.authorizationCode ||
                scheme.flows?.implicit ||
                Object.values(scheme.flows || {})[0];
              if (flow) {
                authScheme.config = {
                  oauth2: {
                    authUrl: flow.authorizationUrl,
                    tokenUrl: flow.tokenUrl,
                    refreshUrl: flow.refreshUrl,
                    scopes: Object.keys(flow.scopes || {}),
                    clientId: "",
                  },
                };
              }
            }
            authSchemes.push(authScheme);
          }
        );
      }

      const schemas = spec.components?.schemas || {};
      Object.entries(schemas).forEach(([name, schema]: [string, any]) => {
        ensureEntity(name, schema);
      });

      Object.entries(paths).forEach(([apiPath, pathItem]: [string, any]) => {
        if (!pathItem || typeof pathItem !== "object") return;
        const pathLevelParams = Array.isArray(pathItem.parameters) ? pathItem.parameters : [];

        Object.entries(pathItem).forEach(([method, operation]: [string, any]) => {
          const lowerMethod = method.toLowerCase();
          if (!["get", "post", "put", "patch", "delete"].includes(lowerMethod)) return;
          if (!operation || typeof operation !== "object") return;

          if (!operation.operationId && !autoRepair) {
            validationErrors.push({
              message: `Operation ${method.toUpperCase()} ${apiPath} is missing 'operationId'.`,
              severity: "warning",
            });
          }

          const actionId =
            operation.operationId ||
            `${lowerMethod}_${apiPath.replace(/[^a-zA-Z0-9]/g, "_").replace(/^_+|_+$/g, "")}`;

          const combinedParams = [...pathLevelParams, ...(operation.parameters || [])];
          const parameters: Parameter[] = combinedParams.map((p: any) => ({
            name: p.name,
            in: p.in || "query",
            required: Boolean(p.required),
            schema: p.schema || { type: "string" },
            description: p.description,
          }));

          // Extract body schema properties as configurable parameters if present
          const bodySchema =
            operation.requestBody?.content?.["application/json"]?.schema;
          if (bodySchema?.properties) {
            Object.entries(bodySchema.properties).forEach(
              ([propName, propSchema]: [string, any]) => {
                if (!parameters.find((p) => p.name === propName)) {
                  parameters.push({
                    name: propName,
                    in: "query", // Represented cleanly in parameter staging
                    required: Boolean(bodySchema.required?.includes(propName)),
                    schema: propSchema,
                    description: propSchema.description || "Request body property",
                  });
                }
              }
            );
          }

          // Infer entity from tag, $ref, or path segment
          let targetEntity: Entity | undefined = entities.find(
            (e) =>
              operation.tags?.some((t: string) => t.toLowerCase() === e.name.toLowerCase()) ||
              operation.summary?.toLowerCase().includes(e.name.toLowerCase())
          );

          if (!targetEntity) {
            const responseSchema =
              operation.responses?.["200"]?.content?.["application/json"]?.schema ||
              operation.responses?.["201"]?.content?.["application/json"]?.schema;

            if (Array.isArray(operation.tags) && operation.tags.length > 0) {
              targetEntity = ensureEntity(operation.tags[0], responseSchema);
            } else {
              const seg = apiPath
                .split("/")
                .filter((s) => s && !s.startsWith("{") && !/^v\d+$/i.test(s) && s !== "api")[0];
              if (seg) {
                const inferredName =
                  seg.charAt(0).toUpperCase() + seg.slice(1).replace(/s$/, "");
                targetEntity = ensureEntity(inferredName, responseSchema);
              }
            }
          }

          const action: Action = {
            id: actionId,
            name: operation.summary || actionId,
            method: lowerMethod.toUpperCase() as Action["method"],
            endpoint: {
              path: apiPath,
              method: lowerMethod.toUpperCase(),
              parameters,
            },
            sideEffects:
              lowerMethod === "get"
                ? "none"
                : lowerMethod === "delete"
                ? "destructive"
                : "write",
            inputSchema: bodySchema,
            semanticLabels: operation.tags || (targetEntity ? [targetEntity.name] : []),
            idempotent: ["get", "put", "delete"].includes(lowerMethod),
            targetEntity: targetEntity?.id,
          };

          if (targetEntity) {
            // Populate entity endpoint roles & query filters
            if (lowerMethod === "get" && !apiPath.includes("{")) {
              targetEntity.endpoints.list = action.endpoint;
              parameters
                .filter((p) => p.in === "query")
                .forEach((p) => {
                  if (!targetEntity!.filters.find((f) => f.paramName === p.name)) {
                    targetEntity!.filters.push({
                      paramName: p.name,
                      type: p.schema?.type || "string",
                      enumValues: p.schema?.enum,
                      description: p.description,
                    });
                  }
                });
            } else if (lowerMethod === "get" && apiPath.includes("{")) {
              targetEntity.endpoints.get = action.endpoint;
            } else if (lowerMethod === "post") {
              if (!targetEntity.endpoints.create) targetEntity.endpoints.create = action.endpoint;
            } else if (lowerMethod === "put" || lowerMethod === "patch") {
              targetEntity.endpoints.update = action.endpoint;
            } else if (lowerMethod === "delete") {
              targetEntity.endpoints.delete = action.endpoint;
            }

            // Enrich entity schema properties from 200 response if empty
            const respItemsProps =
              operation.responses?.["200"]?.content?.["application/json"]?.schema?.items
                ?.properties ||
              operation.responses?.["200"]?.content?.["application/json"]?.schema
                ?.properties;
            if (
              respItemsProps &&
              (!targetEntity.schema?.properties ||
                Object.keys(targetEntity.schema.properties).length <= 1)
            ) {
              targetEntity.schema = {
                type: "object",
                properties: respItemsProps,
              };
            }
          }

          actions.push(action);
        });
      });
    } else if (validationErrors.length === 0) {
      validationErrors.push({
        message: "Specification must parse to a valid YAML or JSON object.",
        line: 1,
        severity: "error",
      });
    }
  }

  // Link compensation actions where explicit rollback/delete counterparts exist
  actions.forEach((action) => {
    if (action.sideEffects === "write" && action.targetEntity) {
      const rollbackCandidate = actions.find(
        (candidate) =>
          candidate.id !== action.id &&
          candidate.targetEntity === action.targetEntity &&
          (candidate.id.toLowerCase().includes("rollback") ||
            candidate.endpoint.path.toLowerCase().includes("rollback") ||
            (action.method === "POST" && candidate.method === "DELETE"))
      );
      if (rollbackCandidate) {
        action.compensationActionId = rollbackCandidate.id;
      }
    }
  });

  // Relationship Inference Algorithm
  entities.forEach((fromEntity) => {
    const props =
      fromEntity.schema?.properties || fromEntity.schema?.items?.properties || {};
    Object.entries(props).forEach(([propName, propSchema]: [string, any]) => {
      const isFkMatch = propName.match(/^([a-zA-Z0-9]+)(?:Id|_id|Ref)$/);
      if (isFkMatch) {
        const targetCandidateName = isFkMatch[1];
        const toEntity = entities.find(
          (e) =>
            e.id !== fromEntity.id &&
            e.name.toLowerCase() === targetCandidateName.toLowerCase()
        );
        if (toEntity) {
          const rel: Relation = {
            fromEntity: fromEntity.id,
            toEntity: toEntity.id,
            type: "many_to_one",
            foreignKey: propName,
          };
          if (
            !fromEntity.relations.find(
              (r) => r.toEntity === toEntity.id && r.foreignKey === propName
            )
          ) {
            fromEntity.relations.push(rel);
            relations.push(rel);
          }
          const invRel: Relation = {
            fromEntity: toEntity.id,
            toEntity: fromEntity.id,
            type: "one_to_many",
            foreignKey: propName,
          };
          if (
            !toEntity.relations.find(
              (r) => r.toEntity === fromEntity.id && r.foreignKey === propName
            )
          ) {
            toEntity.relations.push(invRel);
            relations.push(invRel);
          }
        }
      }

      if (propSchema?.type === "array" && propSchema?.items?.$ref) {
        const refName = propSchema.items.$ref.split("/").pop();
        const toEntity = entities.find(
          (e) => e.name === refName && e.id !== fromEntity.id
        );
        if (toEntity) {
          const targetProps = toEntity.schema?.properties || {};
          let isManyToMany = false;
          Object.values(targetProps).forEach((tp: any) => {
            if (
              tp?.type === "array" &&
              tp?.items?.$ref?.endsWith(fromEntity.name)
            ) {
              isManyToMany = true;
            }
          });

          const relType = isManyToMany ? "many_to_many" : "one_to_many";
          const rel: Relation = {
            fromEntity: fromEntity.id,
            toEntity: toEntity.id,
            type: relType,
            foreignKey: propName,
          };
          if (!fromEntity.relations.find((r) => r.toEntity === toEntity.id)) {
            fromEntity.relations.push(rel);
            relations.push(rel);
          }
        }
      }
    });
  });

  function computeFingerprint(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash |= 0;
    }
    return `fp_${Math.abs(hash).toString(16)}_${str.length}`;
  }

  const hasBlockingError = validationErrors.some((v) => v.severity === "error");

  return {
    entities,
    actions,
    relations,
    authSchemes,
    fingerprint: computeFingerprint(trimmedSpec),
    detectedFormat,
    validationErrors,
    isValid: !hasBlockingError,
  };
}
