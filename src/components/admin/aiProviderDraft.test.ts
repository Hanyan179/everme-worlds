import { describe, expect, it } from 'vite-plus/test';
import { aiDraftOf, importAiModels, MAX_AI_MODELS } from './aiProviderDraft';

function provider(count = 1) {
  return aiDraftOf({
    revision: 3,
    default_provider_id: 'provider',
    providers: [
      {
        id: 'provider',
        preset_id: 'custom',
        name: 'Provider',
        protocol: 'openai_chat',
        base_url: 'https://example.test',
        enabled: true,
        credential: { mode: 'none', env_var: null, has_api_key: false },
        default_model_id: 'manual-0',
        models: Array.from({ length: count }, (_, i) => ({
          id: `manual-${i}`,
          model_id: `model-${i}`,
          name: `My name ${i}`,
          enabled: i === 0,
        })),
      },
    ],
  }).providers[0];
}

describe('模型导入草稿', () => {
  it('按上游ID去重，保留手工模型、启停和默认项，只导入选中模型', () => {
    const original = provider(2);
    const result = importAiModels(
      original,
      [
        { id: 'model-0', name: 'Remote rename' },
        { id: 'model-1', name: 'Remote rename two' },
        { id: 'new-model', name: 'New' },
        { id: 'new-model', name: 'Duplicate' },
        { id: 'unselected', name: 'Ignored' },
      ],
      ['model-0', 'model-1', 'new-model'],
    );
    expect(result.models.slice(0, 2)).toEqual(original.models);
    expect(original.models).toHaveLength(2);
    expect(result.models).toHaveLength(3);
    expect(result.models[2]).toMatchObject({ model_id: 'new-model', name: 'New', enabled: true });
    expect(result.models[2].id).not.toBe('new-model');
    expect(result.default_model_id).toBe('manual-0');
  });

  it('导入不会越过128个持久化模型的容量，不删除任何已有模型', () => {
    const original = provider(MAX_AI_MODELS - 1);
    const result = importAiModels(
      original,
      [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
      ],
      ['a', 'b'],
    );
    expect(result.models).toHaveLength(MAX_AI_MODELS);
    expect(result.models.slice(0, -1)).toEqual(original.models);
    expect(result.models.at(-1)?.model_id).toBe('a');
    expect(importAiModels(result, [{ id: 'b', name: 'B' }], ['b']).models).toEqual(result.models);
  });

  it('空名称回退ID，过长名称收敛到保存限制，非法长度ID不导入', () => {
    const result = importAiModels(
      provider(),
      [
        { id: 'short', name: '' },
        { id: 'named', name: '长'.repeat(130) },
        { id: 'x'.repeat(201), name: 'Too long' },
      ],
      ['short', 'named', 'x'.repeat(201)],
    );
    expect(result.models.map((model) => model.model_id)).toEqual(['model-0', 'short', 'named']);
    expect(result.models[1].name).toBe('short');
    expect(Array.from(result.models[2].name)).toHaveLength(120);
  });
});
