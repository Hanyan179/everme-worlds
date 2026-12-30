import type { TranslatedDraft } from '@everme/api-types';
import { assertRenderable, type HastNode } from '@everme/mdx-core';
import { MDX_BLOCKS } from '@/components/mdx/mdx-blocks-registry';
import { compileMarkdown, compileMdx } from '@/lib/mdx/mdx-compile';
import { translateArticle } from './articleChat';
import { AiConfigurationError } from './aiProviders';
import { protectedTranslationParts } from './translationStructure';

const componentNames = new Set(Object.keys(MDX_BLOCKS));
export async function generateTranslation(
  draft: TranslatedDraft,
  source: string,
  target: string,
  format: string,
  signal: AbortSignal,
) {
  const result = await translateArticle({ draft, source_language: source, target_language: target }, signal);
  try {
    const compile = format === 'mdx' ? compileMdx : compileMarkdown;
    const [original, translated] = await Promise.all(
      [draft.content, result.content].map(async (data) => JSON.parse(await compile({ data })) as HastNode),
    );
    if (format === 'mdx') assertRenderable(translated, componentNames);
    if (protectedTranslationParts(original) !== protectedTranslationParts(translated)) {
      throw new Error('Changed protected manuscript content');
    }
  } catch {
    throw new AiConfigurationError(422, 'ai_translation_invalid');
  }
  return result;
}
