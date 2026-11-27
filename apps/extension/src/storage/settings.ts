import { z } from 'zod';

export const SETTINGS_KEY = 'gateway.settings.v1';
export const SettingsSchema = z
  .object({ schemaVersion: z.literal('1.0'), compactView: z.boolean() })
  .strict();
export type Settings = z.infer<typeof SettingsSchema>;
export const DEFAULT_SETTINGS: Settings = {
  schemaVersion: '1.0',
  compactView: false,
};

export function parseStoredSettings(input: unknown): Settings {
  const result = SettingsSchema.safeParse(input);
  return result.success ? result.data : { ...DEFAULT_SETTINGS };
}
export async function readSettings(): Promise<Settings> {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return parseStoredSettings(stored[SETTINGS_KEY]);
}
export async function saveSettings(input: unknown): Promise<Settings> {
  const settings = SettingsSchema.parse(input);
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
  return settings;
}
export async function resetSettings(): Promise<Settings> {
  await chrome.storage.local.remove(SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS };
}
