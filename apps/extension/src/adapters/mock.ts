import type { Job } from '@gateway/contracts';
import { GatewayError } from '../queue/model';

export interface LocalAdapter {
  readonly safeRetry: boolean;
  run(job: Job): Promise<string>;
}
export class TransientAdapterError extends Error {}
/** Pure synthetic operation. No fetch, DOM access, files or provider submission. */
export const mockAdapter: LocalAdapter = {
  safeRetry: true,
  async run(job) {
    if (
      job.provider !== 'mock' ||
      job.operation !== 'text' ||
      job.attachments.length
    )
      throw new GatewayError('UNSUPPORTED_OPERATION');
    return `[MOCK — local simulation only]\n${job.prompt}`;
  },
};
