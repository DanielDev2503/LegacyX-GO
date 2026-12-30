export interface GlobalChatLfgPreset {
  readonly key: GlobalChatLfgPresetKey;
  readonly text: string;
}

export const GLOBAL_CHAT_LFG_PRESETS = [
  { key: 'busco_2v2_casual', text: 'Busco 2v2 Casual' },
  { key: 'busco_3v3_ranked', text: 'Busco 3v3 Ranked' },
  { key: 'sala_abierta', text: 'Sala abierta' }
] as const;

export type GlobalChatLfgPresetKey = (typeof GLOBAL_CHAT_LFG_PRESETS)[number]['key'];

export const GLOBAL_CHAT_LFG_COOLDOWN_MS = 10_000;

const LFG_PRESET_BY_KEY = new Map<string, GlobalChatLfgPreset>(
  GLOBAL_CHAT_LFG_PRESETS.map((preset) => [preset.key, preset])
);

const LFG_PRESET_BY_TEXT = new Map<string, GlobalChatLfgPreset>(
  GLOBAL_CHAT_LFG_PRESETS.map((preset) => [preset.text.toLowerCase(), preset])
);

export function resolveGlobalChatLfgPreset(rawKey?: string | null): GlobalChatLfgPreset | null {
  const cleanKey = String(rawKey || '')
    .trim()
    .toLowerCase();
  if (!cleanKey) return null;
  return LFG_PRESET_BY_KEY.get(cleanKey) ?? null;
}

export function resolveGlobalChatLfgPresetByText(
  rawText?: string | null
): GlobalChatLfgPreset | null {
  const cleanText = String(rawText || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .toLowerCase();
  if (!cleanText) return null;
  return LFG_PRESET_BY_TEXT.get(cleanText) ?? null;
}
