import { describe, expect, it } from 'vitest';
import {
  AttachmentSchema,
  CapabilitiesSchema,
  EventSchema,
  JobSchema,
  LIMITS,
  ResultSchema,
  validateJobContext,
} from '../../packages/contracts/src';
import job from '../../examples/n8n/job.v1.json';
import textJob from '../../examples/custom-app/job.v1.json';
import result from '../../examples/n8n/result.v1.json';
import event from '../../examples/n8n/event.v1.json';

const context = {
  sourceSystem: 'n8n-pilot',
  allowedOrigins: ['https://fixtures.example.invalid'],
  now: Date.parse('2026-11-26T00:01:00Z'),
};
describe('v1 contract foundation (not a relay integration)', () => {
  it('validates synthetic n8n/custom job, result and event examples', () => {
    expect(JobSchema.parse(job).provider).toBe('mock');
    expect(JobSchema.parse(textJob).approvalRequired).toBe(true);
    expect(ResultSchema.parse(result).status).toBe('completed');
    expect(EventSchema.parse(event).type).toBe('job.completed');
    expect(validateJobContext(job, context).jobId).toBe(job.jobId);
  });
  it.each([
    { ...job, schemaVersion: '2.0' },
    { ...job, credentials: 'forbidden' },
    { ...job, token: 'forbidden' },
    { ...job, prompt: ' ' },
    { ...job, prompt: 'a'.repeat(LIMITS.promptChars + 1) },
    { ...job, expiresAt: job.createdAt },
    { ...job, attachments: [] },
    { ...job, operation: 'execute_javascript' },
    { ...textJob, approvalRequired: false },
    { ...textJob, outputType: 'image' },
  ])('rejects malformed or privileged job variant %#', (input) => {
    expect(JobSchema.safeParse(input).success).toBe(false);
  });
  it('rejects excessive attachment counts and aggregate bytes', () => {
    const attachment = job.attachments[0]!;
    expect(
      JobSchema.safeParse({
        ...job,
        attachments: Array.from({ length: 5 }, () => attachment),
      }).success,
    ).toBe(false);
    expect(
      JobSchema.safeParse({
        ...job,
        attachments: Array.from({ length: 3 }, () => ({
          ...attachment,
          size: LIMITS.attachmentBytes,
        })),
      }).success,
    ).toBe(false);
  });
  it.each([
    { size: LIMITS.attachmentBytes + 1 },
    { mimeType: 'text/html' },
    { checksum: 'bad' },
    { reference: 'http://fixtures.example.invalid/a.png' },
    { reference: 'https://user:secret@fixtures.example.invalid/a.png' },
    { reference: 'https://fixtures.example.invalid/a.png#secret' },
  ])('rejects unsafe attachment metadata %#', (override) => {
    expect(
      AttachmentSchema.safeParse({ ...job.attachments[0], ...override })
        .success,
    ).toBe(false);
  });
  it('rejects expired/future jobs and unauthorized source/origin/owner', () => {
    expect(() =>
      validateJobContext(job, { ...context, now: Date.parse(job.expiresAt) }),
    ).toThrow('EXPIRED');
    expect(() =>
      validateJobContext(job, {
        ...context,
        now: Date.parse(job.createdAt) - 1,
      }),
    ).toThrow('EXPIRED');
    expect(() =>
      validateJobContext(job, { ...context, sourceSystem: 'intruder' }),
    ).toThrow('UNAUTHORIZED');
    expect(() =>
      validateJobContext(job, {
        ...context,
        allowedOrigins: ['https://evil.invalid'],
      }),
    ).toThrow('UNAUTHORIZED');
    const attachment = job.attachments[0]!;
    expect(() =>
      validateJobContext(
        {
          ...job,
          attachments: [{ ...attachment, ownerSourceSystem: 'intruder' }],
        },
        context,
      ),
    ).toThrow('UNAUTHORIZED');
    expect(() =>
      validateJobContext(
        { ...job, attachments: [{ ...attachment, expiresAt: job.createdAt }] },
        context,
      ),
    ).toThrow('EXPIRED');
    expect(() =>
      validateJobContext(
        {
          ...job,
          attachments: [
            {
              ...attachment,
              reference: 'https://fixtures.example.invalid.evil.invalid/x.png',
            },
          ],
        },
        context,
      ),
    ).toThrow('UNAUTHORIZED');
  });
  it('rejects invalid result states, event extras, disabled advertised operations', () => {
    expect(ResultSchema.safeParse({ ...result, outputRefs: [] }).success).toBe(
      false,
    );
    expect(
      ResultSchema.safeParse({ ...result, status: 'running' }).success,
    ).toBe(false);
    expect(
      ResultSchema.safeParse({
        ...result,
        status: 'failed',
        outputRefs: [],
        errorCode: null,
      }).success,
    ).toBe(false);
    expect(
      ResultSchema.safeParse({
        ...result,
        timestamps: { ...result.timestamps, updatedAt: '2020-01-01T00:00:00Z' },
      }).success,
    ).toBe(false);
    expect(
      EventSchema.safeParse({ ...event, prompt: 'must not be logged' }).success,
    ).toBe(false);
    expect(
      CapabilitiesSchema.safeParse({
        schemaVersion: '1.0',
        providers: [
          {
            provider: 'mock',
            enabled: false,
            mode: 'unattended',
            supportedOperations: ['text'],
            reason: 'Disabled',
          },
        ],
      }).success,
    ).toBe(false);
  });
  it('supports authorized text output references and prevents unsafe retry flags', () => {
    expect(
      ResultSchema.safeParse({
        ...result,
        outputRefs: [{ ...result.outputRefs[0], mimeType: 'text/plain' }],
      }).success,
    ).toBe(true);
    expect(
      ResultSchema.safeParse({
        ...result,
        status: 'uncertain',
        outputRefs: [],
        retryable: true,
      }).success,
    ).toBe(false);
    expect(
      ResultSchema.safeParse({
        ...result,
        status: 'canceled',
        outputRefs: [],
        retryable: true,
      }).success,
    ).toBe(false);
    expect(
      ResultSchema.safeParse({
        ...result,
        outputRefs: Array.from({ length: 3 }, () => ({
          ...result.outputRefs[0],
          size: LIMITS.attachmentBytes,
        })),
      }).success,
    ).toBe(false);
  });
});
