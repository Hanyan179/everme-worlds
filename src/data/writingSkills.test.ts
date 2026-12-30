import { expect, it } from 'vite-plus/test';
import type { AiProvidersConfig } from '@everme/api-types';
import { writingModels } from './writingSkills';
it('excludes disabled and image-generating models even if they also carry the text flag', () => {
  const config = {
    default_provider_id: 'p',
    providers: [
      {
        id: 'p',
        name: 'Provider',
        preset_id: 'custom',
        enabled: true,
        default_model_id: 't',
        models: [
          { id: 't', model_id: 'chat', enabled: true, name: 'Chat', capabilities: ['text'] },
          { id: 'i', model_id: 'gpt-image', enabled: true, name: 'Image', capabilities: ['text', 'image_generation'] },
          { id: 'd', model_id: 'disabled', enabled: false, name: 'Disabled', capabilities: ['text'] },
        ],
      },
    ],
  } as AiProvidersConfig;
  expect(writingModels(config).map((m) => m.modelName)).toEqual(['Chat']);
});
