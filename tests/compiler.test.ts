import { describe, it, expect } from 'vitest';
import { ingestOpenApi, ingestSpec } from '../src/lib/compiler/ingestor';
import { diffNcgs } from '../src/lib/compiler/diff';
import { planWorkflow, buildIR } from '../src/lib/compiler/planner';
import { buildJdCardArtifact, generateReactComponentBundle } from '../src/lib/compiler/export';
import {
  createSandboxDataset,
  runVerificationSuite,
  runSagaSimulation,
} from '../src/lib/runtime/saga-executor';
import { IntentGraph } from '../src/types';

describe('API2UI Compiler & Runtime Pipeline', () => {
  const CANONICAL_SPEC = `
openapi: 3.0.0
info:
  title: Fleet Management API
  version: 1.0.0
paths:
  /devices:
    get:
      operationId: getDevices
      summary: List fleet devices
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
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                type: array
                items:
                  type: object
                  properties:
                    id:
                      type: string
                    firmwareVersion:
                      type: integer
                    platform:
                      type: string
  /devices/{id}/firmware:
    put:
      operationId: updateDeviceFirmware
      summary: Update device firmware version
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
                targetVersion:
                  type: integer
      responses:
        '200':
          description: Updated
`;

  it('1. Ingestor: parses OpenAPI spec into normalized NCG with inferred entities and actions', () => {
    const ncg = ingestOpenApi(CANONICAL_SPEC);
    expect(ncg.isValid).toBe(true);
    expect(ncg.entities.length).toBeGreaterThanOrEqual(1);
    expect(ncg.actions.length).toBeGreaterThanOrEqual(2);

    const getDevicesAction = ncg.actions.find((a) => a.id === 'getDevices');
    expect(getDevicesAction).toBeDefined();
    expect(getDevicesAction?.sideEffects).toBe('none');
    expect(getDevicesAction?.endpoint.parameters.some((p) => p.name === 'organization')).toBe(true);

    const updateAction = ncg.actions.find((a) => a.id === 'updateDeviceFirmware');
    expect(updateAction).toBeDefined();
    expect(updateAction?.sideEffects).toBe('write');
    expect(updateAction?.endpoint.parameters.some((p) => p.name === 'id')).toBe(true);
    expect(updateAction?.endpoint.parameters.some((p) => p.name === 'targetVersion')).toBe(true);
  });

  it('2. Ingestor: supports AsyncAPI and raw HTTP traffic auto-detection', () => {
    const traffic = `GET /api/v1/devices?organization=ABC
curl -X POST https://api.example.com/v1/devices/upgrade`;
    const trafficNcg = ingestSpec(traffic, 'auto');
    expect(trafficNcg.isValid).toBe(true);
    expect(trafficNcg.detectedFormat).toBe('http_traffic');
    expect(trafficNcg.actions.length).toBe(2);

    const asyncSpec = `
asyncapi: 2.6.0
info:
  title: Fleet Events
  version: 1.0.0
channels:
  devices/firmware:
    publish:
      operationId: publishFirmwareEvent
      summary: Publish firmware rollout event
`;
    const asyncNcg = ingestSpec(asyncSpec, 'auto');
    expect(asyncNcg.isValid).toBe(true);
    expect(asyncNcg.detectedFormat).toBe('asyncapi');
    expect(asyncNcg.actions.some((a) => a.id === 'publishFirmwareEvent')).toBe(true);
  });

  it('3. Ingestor: reports line-level syntax and validation errors on broken specs', () => {
    const brokenYaml = `openapi: 3.0.0
info:
  title: Broken
  bad: [unclosed
paths: {}`;
    const ncg = ingestOpenApi(brokenYaml);
    expect(ncg.isValid).toBe(false);
    expect(ncg.validationErrors?.some((e) => e.severity === 'error' && typeof e.line === 'number')).toBe(true);

    const emptyNcg = ingestSpec('   ', 'auto');
    expect(emptyNcg.isValid).toBe(false);
    expect(emptyNcg.fingerprint).toBe('fp_empty');
  });

  it('4. Ingestor: infers foreign-key and array $ref entity relationships', () => {
    const relationalSpec = `
openapi: 3.0.0
info:
  title: Relational API
  version: 1.0.0
paths:
  /devices:
    get:
      operationId: listDevices
      responses:
        '200':
          description: OK
components:
  schemas:
    Partner:
      type: object
      properties:
        id:
          type: string
        tags:
          type: array
          items:
            $ref: '#/components/schemas/Tag'
    Tag:
      type: object
      properties:
        id:
          type: string
        partners:
          type: array
          items:
            $ref: '#/components/schemas/Partner'
    Device:
      type: object
      properties:
        id:
          type: string
        partnerId:
          type: string
`;
    const ncg = ingestOpenApi(relationalSpec);
    expect(ncg.relations.some((r) => r.fromEntity === 'Device' && r.toEntity === 'Partner' && r.type === 'many_to_one')).toBe(true);
    expect(ncg.relations.some((r) => r.fromEntity === 'Partner' && r.toEntity === 'Device' && r.type === 'one_to_many')).toBe(true);
    expect(ncg.relations.some((r) => r.type === 'many_to_many')).toBe(true);
  });

  it('5. Visual Diff: detects schema drift when actions or schemas change', () => {
    const baselineNCG = ingestOpenApi(CANONICAL_SPEC);
    const modifiedSpec =
      CANONICAL_SPEC.replace('type: integer', 'type: string') +
      `
  /devices/{id}/reboot:
    post:
      operationId: rebootDevice
      summary: Reboot device
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
`;
    const modifiedNCG = ingestOpenApi(modifiedSpec);
    const diff = diffNcgs(baselineNCG, modifiedNCG);
    expect(diff.hasDrift).toBe(true);
    expect(diff.actions.added).toContain('Reboot device');
    expect(diff.entities.modified.some((m) => m.id === 'Device' && m.changes.some((c) => c.includes('firmwareVersion')))).toBe(true);
  });

  it('6. Deterministic Planner: separates read/filter/mutation nodes, binds parameters, and attaches Saga compensation', () => {
    const ncg = ingestOpenApi(CANONICAL_SPEC);
    const intent: IntentGraph = {
      goal: 'Update all Tizen devices provisioned to partner 124 in organization ABC with firmware version lower than 100',
      entities: ['Device'],
      actions: ['getDevices', 'updateDeviceFirmware'],
      constraints: ['platform = tizen', 'partnerId = 124', 'firmwareVersion < 100'],
      parameters: [
        { actionId: 'getDevices', paramName: 'organization', in: 'query', suggestedValue: 'ABC', description: 'Target Organization' },
        { actionId: 'getDevices', paramName: 'partnerId', in: 'query', suggestedValue: '124', description: 'Target Partner ID' },
        { actionId: 'getDevices', paramName: 'platform', in: 'query', suggestedValue: 'tizen', description: 'Target Platform' },
        { actionId: 'updateDeviceFirmware', paramName: 'id', in: 'path', suggestedValue: '{{item.id}}', description: 'Device ID' },
        { actionId: 'updateDeviceFirmware', paramName: 'targetVersion', in: 'body', suggestedValue: '100', description: 'Target Firmware' },
      ],
    };

    const plan = planWorkflow(intent, ncg);
    expect(plan.steps.map((s) => s.type)).toEqual(['query', 'filter', 'mutation']);

    const ir = buildIR(plan, ncg, intent.goal, intent);
    expect(ir.nodes).toHaveLength(3);
    expect(ir.edges).toHaveLength(2);
    expect(ir.nodes[0].config.parameters.some((p: any) => p.paramName === 'organization' && p.suggestedValue === 'ABC')).toBe(true);
    expect(ir.nodes[2].compensation).toBeDefined();
    expect(ir.nodes[2].compensation?.path).toContain('rollback-firmware');
  });

  it('7. Dry-Run Verification & Saga Sandbox: filters canonical scenario, pauses at breakpoints, and rolls back on chaos fault', () => {
    const ncg = ingestOpenApi(CANONICAL_SPEC);
    const intent: IntentGraph = {
      goal: 'Update all Tizen devices provisioned to partner 124 in organization ABC with firmware version lower than 100 to version 100',
      entities: ['Device'],
      actions: ['getDevices', 'updateDeviceFirmware'],
      constraints: ['firmwareVersion < 100'],
      parameters: [
        { actionId: 'getDevices', paramName: 'organization', in: 'query', suggestedValue: 'ABC', description: 'Org' },
        { actionId: 'getDevices', paramName: 'partnerId', in: 'query', suggestedValue: '124', description: 'Partner' },
        { actionId: 'getDevices', paramName: 'platform', in: 'query', suggestedValue: 'tizen', description: 'Platform' },
        { actionId: 'updateDeviceFirmware', paramName: 'targetVersion', in: 'body', suggestedValue: '100', description: 'Version' },
      ],
    };
    const ir = buildIR(planWorkflow(intent, ncg), ncg, intent.goal, intent);

    // Dry run verification
    const dryRun = runVerificationSuite(ncg, ir);
    expect(dryRun.passed).toBe(true);
    expect(dryRun.totalRecords).toBe(6);
    expect(dryRun.matchedRecords).toBe(3);
    expect(dryRun.sampleProjectedAfter.every((r) => r.firmwareVersion === 100)).toBe(true);

    // Breakpoint pause & resume preserves filtered scope
    const dataset = createSandboxDataset(ncg, 'Device');
    const paused = runSagaSimulation({
      ir,
      ncg,
      initialDataset: dataset,
      breakpoints: new Set(['mutate_updateDeviceFirmware']),
      chaosEnabled: false,
    });
    expect(paused.status).toBe('paused');
    expect(paused.currentStepIndex).toBe(2);

    const resumed = runSagaSimulation({
      ir,
      ncg,
      initialDataset: dataset,
      breakpoints: new Set(['mutate_updateDeviceFirmware']),
      chaosEnabled: false,
      startFromIndex: paused.currentStepIndex,
      existingState: paused,
    });
    expect(resumed.status).toBe('committed');
    // Only the 3 matched devices should be upgraded to 100; dev-104 (105), dev-105 (88), dev-106 (65) remain untouched
    expect(resumed.afterSnapshot.filter((d) => d.firmwareVersion === 100)).toHaveLength(3);
    expect(resumed.afterSnapshot.find((d) => d.id === 'dev-105')?.firmwareVersion).toBe(88);

    // Chaos Fault Injection triggers Saga compensation and restores exact pre-transaction baseline
    const chaosResult = runSagaSimulation({
      ir,
      ncg,
      initialDataset: dataset,
      breakpoints: new Set(),
      chaosEnabled: true,
    });
    expect(chaosResult.status).toBe('rolled_back');
    expect(chaosResult.compensatedNodeIds).toContain('mutate_updateDeviceFirmware');
    expect(chaosResult.afterSnapshot).toEqual(chaosResult.beforeSnapshot);
  });

  it('8. Export: builds schema-driven jdCard artifact and safely escaped React bundle', () => {
    const ncg = ingestOpenApi(CANONICAL_SPEC);
    const intent: IntentGraph = {
      goal: 'Upgrade "critical" devices in ABC',
      entities: ['Device'],
      actions: ['getDevices', 'updateDeviceFirmware'],
      constraints: ['firmwareVersion < 100'],
      parameters: [
        { actionId: 'getDevices', paramName: 'organization', in: 'query', suggestedValue: 'ABC', description: 'Org' },
      ],
    };
    const ir = buildIR(planWorkflow(intent, ncg), ncg, intent.goal, intent);
    const artifact = buildJdCardArtifact(ir, intent, "O'Reilly \"Fleet\" Updater");

    expect(artifact.id).toContain('card_');
    expect(artifact.uiProjection.components.map((c) => c.type)).toEqual([
      'Metric-Card',
      'Filter-Group',
      'Data-Table',
      'Action-Trigger-Button',
    ]);

    const bundleCode = generateReactComponentBundle(artifact);
    expect(bundleCode).toContain('export default function JdCardRunner');
    expect(bundleCode).toContain('"O\'Reilly \\"Fleet\\" Updater"');
    expect(bundleCode).toContain('Initiating reverse-order compensation');
  });
});
