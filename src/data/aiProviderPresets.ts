import type { AiProtocol } from '@everme/api-types';
export type { AiProtocol } from '@everme/api-types';

/** Curated connection presets. Live model catalogs are fetched on demand; manual IDs remain supported. */
export const AI_PROTOCOLS = ['openai_responses', 'openai_chat', 'anthropic', 'google_gemini', 'ollama'] as const;

export interface AiProviderPreset {
  id: string;
  name: string;
  kind: 'official' | 'aggregator' | 'local' | 'custom';
  protocol: AiProtocol;
  base_url: string;
  api_key_env: string | null;
  docs_url: string | null;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: 'openai',
    kind: 'official',
    name: 'OpenAI',
    protocol: 'openai_responses',
    base_url: 'https://api.openai.com/v1',
    api_key_env: 'OPENAI_API_KEY',
    docs_url: 'https://developers.openai.com/api/reference/overview',
  },
  {
    id: 'anthropic',
    kind: 'official',
    name: 'Anthropic / Claude',
    protocol: 'anthropic',
    base_url: 'https://api.anthropic.com',
    api_key_env: 'ANTHROPIC_API_KEY',
    docs_url: 'https://platform.claude.com/docs/en/api/overview',
  },
  {
    id: 'gemini',
    kind: 'official',
    name: 'Google Gemini',
    protocol: 'google_gemini',
    base_url: 'https://generativelanguage.googleapis.com/v1beta',
    api_key_env: 'GEMINI_API_KEY',
    docs_url: 'https://aistudio.google.com/api-reference/generate-content',
  },
  {
    id: 'deepseek',
    kind: 'official',
    name: 'DeepSeek',
    protocol: 'openai_chat',
    base_url: 'https://api.deepseek.com',
    api_key_env: 'DEEPSEEK_API_KEY',
    docs_url: 'https://api-docs.deepseek.com/',
  },
  {
    id: 'dashscope_cn',
    kind: 'official',
    name: '阿里云百炼 · 北京',
    protocol: 'openai_chat',
    base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    api_key_env: 'DASHSCOPE_API_KEY',
    docs_url: 'https://help.aliyun.com/en/model-studio/base-url',
  },
  {
    id: 'dashscope_intl',
    kind: 'official',
    name: '阿里云百炼 · 新加坡',
    protocol: 'openai_chat',
    base_url: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    api_key_env: 'DASHSCOPE_INTL_API_KEY',
    docs_url: 'https://help.aliyun.com/en/model-studio/base-url',
  },
  {
    id: 'moonshot',
    kind: 'official',
    name: 'Moonshot / Kimi',
    protocol: 'openai_chat',
    base_url: 'https://api.moonshot.cn/v1',
    api_key_env: 'MOONSHOT_API_KEY',
    docs_url: 'https://platform.kimi.com/docs/api/chat',
  },
  {
    id: 'zhipu',
    kind: 'official',
    name: '智谱 GLM · 中国',
    protocol: 'openai_chat',
    base_url: 'https://open.bigmodel.cn/api/paas/v4',
    api_key_env: 'ZHIPU_API_KEY',
    docs_url: 'https://docs.bigmodel.cn/cn/guide/start/quick-start',
  },
  {
    id: 'zai',
    kind: 'official',
    name: 'Z.ai · International',
    protocol: 'openai_chat',
    base_url: 'https://api.z.ai/api/paas/v4',
    api_key_env: 'ZAI_API_KEY',
    docs_url: 'https://docs.z.ai/guides/overview/quick-start',
  },
  {
    id: 'xai',
    kind: 'official',
    name: 'xAI / Grok',
    protocol: 'openai_chat',
    base_url: 'https://api.x.ai/v1',
    api_key_env: 'XAI_API_KEY',
    docs_url: 'https://docs.x.ai/developers/rest-api-reference/inference',
  },
  {
    id: 'openrouter',
    kind: 'aggregator',
    name: 'OpenRouter',
    protocol: 'openai_chat',
    base_url: 'https://openrouter.ai/api/v1',
    api_key_env: 'OPENROUTER_API_KEY',
    docs_url: 'https://openrouter.ai/docs/quickstart',
  },
  {
    id: 'siliconflow',
    kind: 'aggregator',
    name: 'SiliconFlow / 硅基流动',
    protocol: 'openai_chat',
    base_url: 'https://api.siliconflow.cn/v1',
    api_key_env: 'SILICONFLOW_API_KEY',
    docs_url: 'https://api-docs.siliconflow.cn/docs/userguide/quickstart',
  },
  {
    id: 'volcengine',
    kind: 'official',
    name: '火山方舟 / Doubao',
    protocol: 'openai_chat',
    base_url: 'https://ark.cn-beijing.volces.com/api/v3',
    api_key_env: 'ARK_API_KEY',
    docs_url: 'https://console.volcengine.com/ark/region:cn-beijing/docs/text-generation',
  },
  {
    id: 'ollama',
    kind: 'local',
    name: 'Ollama · OpenAI compatible',
    protocol: 'openai_chat',
    base_url: 'http://localhost:11434/v1',
    api_key_env: null,
    docs_url: 'https://docs.ollama.com/api/openai-compatibility',
  },
  {
    id: 'ollama_native',
    kind: 'local',
    name: 'Ollama · Native API',
    protocol: 'ollama',
    base_url: 'http://localhost:11434',
    api_key_env: null,
    docs_url: 'https://docs.ollama.com/api/tags',
  },
  {
    id: 'custom',
    kind: 'custom',
    name: 'Custom / 自定义',
    protocol: 'openai_chat',
    base_url: '',
    api_key_env: 'AI_PROVIDER_API_KEY',
    docs_url: null,
  },
];
