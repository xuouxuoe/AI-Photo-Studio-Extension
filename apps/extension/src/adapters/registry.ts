import {
  CapabilitiesSchema,
  type Operation,
  type Provider,
  type ProviderCapability,
} from '@gateway/contracts';

// Provider execution remains separate from persistence, scheduling and message authorization.
const providers: ProviderCapability[] = [
  {
    provider: 'mock',
    enabled: true,
    mode: 'unattended',
    supportedOperations: ['text'],
    reason:
      'Local synthetic text jobs only. No network, images or provider submission.',
  },
  {
    provider: 'chatgpt-web',
    enabled: false,
    mode: 'assisted',
    supportedOperations: [],
    reason:
      'Local assisted workspace preview available; queued provider execution remains disabled pending Phase 3 acceptance.',
  },
  {
    provider: 'official-api',
    enabled: false,
    mode: 'unattended',
    supportedOperations: [],
    reason: 'Requires a future authorized server adapter.',
  },
];
export function getCapabilities() {
  return CapabilitiesSchema.parse({ schemaVersion: '1.0', providers });
}
export function requireOperation(
  provider: Provider,
  operation: Operation,
): void {
  const capability = getCapabilities().providers.find(
    (item) => item.provider === provider,
  );
  if (
    !capability?.enabled ||
    !capability.supportedOperations.includes(operation)
  )
    throw new Error('UNSUPPORTED_OPERATION');
}
