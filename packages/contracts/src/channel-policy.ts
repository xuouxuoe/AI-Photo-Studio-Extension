import { z } from 'zod';
import { LIMITS } from './index';

const IdentifierSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/);

// Secret-free configuration only. The connection reference identifies credentials
// held by an authorized connector; it is never a token or a credential URL.
export const ChannelPolicySchema = z
  .object({
    schemaVersion: z.literal('1.0'),
    policyId: IdentifierSchema,
    version: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    channelKind: z.enum(['telegram', 'drive', 'custom']),
    connectionRef: IdentifierSchema,
    sourceSystem: IdentifierSchema,
    prompt: z
      .object({
        enabled: z.boolean(),
        instructions: z.string().max(8000),
      })
      .strict(),
    execution: z
      .object({
        provider: z.enum(['chatgpt-web', 'official-api']),
        mode: z.enum(['assisted', 'unattended']),
      })
      .strict(),
  })
  .strict()
  .superRefine((policy, context) => {
    if (policy.prompt.enabled && !policy.prompt.instructions.trim()) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['prompt', 'instructions'],
        message: 'Enabled instructions must not be empty',
      });
    }
    if (
      policy.execution.provider === 'chatgpt-web' &&
      policy.execution.mode !== 'assisted'
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['execution', 'mode'],
        message: 'ChatGPT Web requires assisted mode',
      });
    }
  });

export type ChannelPolicy = z.infer<typeof ChannelPolicySchema>;

export const ChannelContextSchema = z
  .object({
    channelKind: z.enum(['telegram', 'drive', 'custom']),
    connectionRef: IdentifierSchema,
    sourceSystem: IdentifierSchema,
  })
  .strict();

// Call only after transport authentication and channel/sender authorization.
// Matching identifiers here is configuration validation, not authentication.
export function prepareChannelPrompt(
  policyInput: unknown,
  authorizedContextInput: unknown,
  incomingText: unknown,
) {
  const policy = ChannelPolicySchema.parse(policyInput);
  const context = ChannelContextSchema.parse(authorizedContextInput);
  if (
    policy.channelKind !== context.channelKind ||
    policy.connectionRef !== context.connectionRef ||
    policy.sourceSystem !== context.sourceSystem
  ) {
    throw new Error('Channel policy does not match the authorized source');
  }
  const userPrompt = z
    .string()
    .max(LIMITS.promptChars)
    .parse(incomingText)
    .trim();
  const instructions = policy.prompt.enabled
    ? policy.prompt.instructions.trim()
    : '';
  // For the web this is ordinary user text, not a privileged system role.
  // API adapters must map separate instructions using their supported endpoint.
  const assistedPrompt = [instructions, userPrompt]
    .filter(Boolean)
    .join('\n\n');
  if (!assistedPrompt || assistedPrompt.length > LIMITS.promptChars) {
    throw new Error(
      'Provide a prompt within the combined 16000 character limit',
    );
  }
  return {
    snapshot: Object.freeze({
      schemaVersion: policy.schemaVersion,
      policyId: policy.policyId,
      version: policy.version,
      channelKind: policy.channelKind,
      connectionRef: policy.connectionRef,
      sourceSystem: policy.sourceSystem,
      instructionsEnabled: policy.prompt.enabled,
      instructions,
      provider: policy.execution.provider,
      mode: policy.execution.mode,
    }),
    userPrompt,
    assistedPrompt,
  };
}
