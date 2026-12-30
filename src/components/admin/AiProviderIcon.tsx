import { SiAlibabacloud, SiAnthropic, SiGooglegemini, SiOllama, SiOpenai } from 'react-icons/si';
import type { IconType } from 'react-icons';

const BRAND_ICONS: Partial<Record<string, IconType>> = {
  openai: SiOpenai,
  anthropic: SiAnthropic,
  gemini: SiGooglegemini,
  ollama: SiOllama,
  ollama_native: SiOllama,
  dashscope_cn: SiAlibabacloud,
  dashscope_intl: SiAlibabacloud,
};

export default function AiProviderIcon({ presetId, label }: { presetId: string; label: string }) {
  const Icon = BRAND_ICONS[presetId];
  return (
    <span className="adm-ai-brand" aria-hidden="true">
      {Icon ? (
        <Icon />
      ) : (
        <span>{Array.from(label.trim()).slice(0, 2).join('').toUpperCase()}</span>
      )}
    </span>
  );
}
