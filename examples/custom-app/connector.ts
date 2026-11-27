import {
  createGatewayClient,
  createHttpsTransport,
  type RelayCredential,
} from '../../packages/gateway-sdk/src';

/** Consume in a Node.js TypeScript build; no secret or network call at import time. */
export function configureConnector(options: {
  relayOrigin: string;
  sourceSystem: string;
  outputOrigins: readonly string[];
  credentials: () => Promise<RelayCredential>;
}) {
  const transport = createHttpsTransport(options);
  return createGatewayClient(transport, {
    sourceSystem: options.sourceSystem,
    allowedOrigins: options.outputOrigins,
  });
}
