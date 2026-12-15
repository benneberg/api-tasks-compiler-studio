/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// --- AI Provider Configuration ---

export type AIProvider = 'gemini' | 'groq' | 'openrouter';

export type ProviderModelOption = {
  id: string;
  label: string;
};

export type ProviderStatus = {
  id: AIProvider;
  label: string;
  configured: boolean;
  envVar: string;
  models: ProviderModelOption[];
};

// --- Normalized Capability Graph (NCG) ---

export type SpecFormat = 'openapi' | 'asyncapi' | 'http_traffic' | 'auto';

export type SpecValidationError = {
  message: string;
  line?: number;
  column?: number;
  severity: 'error' | 'warning';
};

export type NCG = {
  entities: Entity[];
  actions: Action[];
  relations: Relation[];
  authSchemes: AuthScheme[];
  fingerprint: string;
  detectedFormat?: SpecFormat;
  validationErrors?: SpecValidationError[];
  isValid?: boolean;
};

export type Entity = {
  id: string;
  name: string;
  primaryKey: string;
  schema: any;
  endpoints: {
    list?: EndpointRef;
    get?: EndpointRef;
    create?: EndpointRef;
    update?: EndpointRef;
    delete?: EndpointRef;
  };
  filters: FilterCapability[];
  relations: Relation[];
};

export type EndpointRef = {
  path: string;
  method: string;
  parameters: Parameter[];
};

export type Parameter = {
  name: string;
  in: 'path' | 'query' | 'header' | 'cookie';
  required: boolean;
  schema: any;
  description?: string;
};

export type Action = {
  id: string;
  name: string;
  endpoint: EndpointRef;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  sideEffects: 'none' | 'read' | 'write' | 'destructive';
  inputSchema?: any;
  outputSchema?: any;
  targetEntity?: string;
  semanticLabels: string[];
  idempotent: boolean;
  compensationActionId?: string;
};

export type FilterCapability = {
  paramName: string;
  type: string;
  enumValues?: any[];
  description?: string;
};

export type Relation = {
  fromEntity: string;
  toEntity: string;
  type: 'one_to_many' | 'many_to_one' | 'many_to_many' | 'one_to_one';
  foreignKey?: string;
};

export type AuthScheme = {
  id: string;
  type: 'bearer' | 'basic' | 'apiKey' | 'oauth2';
  name?: string;
  in?: 'header' | 'query';
  config?: {
    apiKey?: {
      location: 'header' | 'query';
      name: string;
    };
    oauth2?: {
      authUrl: string;
      tokenUrl: string;
      refreshUrl?: string;
      scopes: string[];
      clientId: string;
      clientSecret?: string; // Server-side only
    };
  };
};

export type AuthState = {
  schemeId: string;
  isAuthenticated: boolean;
  credentials?: {
    apiKey?: string;
    accessToken?: string;
    refreshToken?: string;
    expiresAt?: number;
  };
};

export type GoalRefinement = {
  clarifyingQuestions: string[];
  suggestedGoal: string;
  ambiguities: string[];
};

// --- Intermediate Representation (IR) ---

export type IRGraph = {
  version: string;
  nodes: IRNode[];
  edges: IREdge[];
  contextSchema: any;
  metadata: {
    schemaFingerprint: string;
    targetEntities: string[];
    originalGoal: string;
  };
};

export type CompensationSpec = {
  actionId?: string;
  method: string;
  path: string;
  description: string;
  parameters?: Record<string, string>;
};

export type IRNode = {
  id: string;
  type: IRNodeType;
  label?: string;
  description?: string;
  config: Record<string, any>;
  execution: ExecutionSemantics;
  inputs: PortDefinition;
  outputs: PortDefinition;
  errorHandling: ErrorPolicy;
  compensation?: CompensationSpec;
  onSuccess?: string;
  onFailure?: string;
  position?: { x: number; y: number };
};

export type IRNodeType =
  | 'query'
  | 'filter'
  | 'selection'
  | 'transform'
  | 'mutation'
  | 'scheduler'
  | 'approval'
  | 'notification'
  | 'export'
  | 'ai_assistant';

export type ExecutionSemantics = {
  mode: 'immediate' | 'batch' | 'scheduled' | 'approval_gated' | 'dry_run';
  requiresConfirmation: boolean;
  idempotent: boolean;
  retryPolicy: 'none' | 'exponential' | 'linear';
  maxRetries: number;
  pagination?: { strategy: 'offset' | 'cursor'; totalPath?: string };
};

export type ErrorPolicy = {
  onFailure: 'abort' | 'skip' | 'fallback';
  fallbackNodeId?: string;
};

export type PortDefinition = {
  type: 'array' | 'object' | 'primitive' | 'void';
  itemSchemaRef?: string;
};

export type IREdge = {
  fromNodeId: string;
  toNodeId: string;
  mapping: Record<string, string>;
};

// --- Intent and Plan ---

export type ActionParameterSuggestion = {
  actionId: string;
  paramName: string;
  in: 'path' | 'query' | 'header' | 'body';
  suggestedValue: string;
  description: string;
};

export type IntentGraph = {
  goal: string;
  entities: string[];
  actions: string[];
  constraints: string[];
  parameters?: ActionParameterSuggestion[];
};

export type WorkflowPlan = {
  steps: {
    id: string;
    actionId?: string;
    entityId?: string;
    type: IRNodeType;
    description: string;
    constraintExpression?: string;
    dependsOn: string[];
  }[];
};

// --- UI Enrichment & jdCard Projection ---

export type UIEnrichmentItem = {
  label: string;
  description: string;
  tooltip: string;
};

export type UIEnrichmentMap = Record<string, UIEnrichmentItem>;

export type JdCardPrimitiveType =
  | 'Metric-Card'
  | 'Filter-Group'
  | 'Data-Table'
  | 'Interactive-Form-Field'
  | 'Action-Trigger-Button';

export type JdCardComponent = {
  id: string;
  type: JdCardPrimitiveType;
  label: string;
  description?: string;
  tooltip?: string;
  bindings?: Record<string, any>;
  properties?: Record<string, any>;
};

// --- Verification, Debugger & Saga Runtime ---

export type VerificationCheck = {
  id: string;
  label: string;
  status: 'OK' | 'WARN' | 'ERR';
  detail: string;
};

export type DryRunReport = {
  passed: boolean;
  checks: VerificationCheck[];
  totalRecords: number;
  matchedRecords: number;
  affectedRecords: Record<string, any>[];
  sampleBefore: Record<string, any>[];
  sampleProjectedAfter: Record<string, any>[];
  targetEntity: string;
  mutationSummary: string;
};

export type DebugStepEvent = {
  nodeId: string;
  timestamp: number;
  inputData: any;
  outputData: any;
  status: 'running' | 'success' | 'failure' | 'breakpoint' | 'rolled_back';
  durationMs?: number;
  message?: string;
};

export type SagaLogEntry = {
  id: string;
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERR' | 'ROLLBACK' | 'SUCCESS';
  nodeId?: string;
  message: string;
};

export type SagaExecutionResult = {
  status: 'idle' | 'paused' | 'running' | 'committed' | 'rolled_back' | 'failed';
  currentStepIndex: number;
  completedNodeIds: string[];
  compensatedNodeIds: string[];
  failedNodeId: string | null;
  beforeSnapshot: Record<string, any>[];
  afterSnapshot: Record<string, any>[];
  events: DebugStepEvent[];
  logs: SagaLogEntry[];
};
