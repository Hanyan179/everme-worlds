import { literalValue, type HastNode } from '@everme/mdx-core';
import { interactiveViewSchema, type InteractiveView } from '@everme/mdx-core/interactive';

const structuralTags = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'blockquote',
  'hr',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
]);

// Text can change language; embedded quantities and source URLs must not change.
function translatedText(text: string | undefined) {
  if (text === undefined) return undefined;
  return {
    text: !!text.trim(),
    numbers: (text.normalize('NFKC').match(/[-−]?\s*\d+(?:[.,]\d+)*/g) ?? []).map((n) =>
      n.replace(/\s/g, '').replace('−', '-'),
    ),
    urls: text.match(/https?:\/\/[^\s<>"）)]+/g) ?? [],
  };
}

/** Only these presentation fields are translatable. IDs, formulas and array shape stay exact. */
function interactiveStructure(value: unknown) {
  interactiveViewSchema.parse(value);
  // Retain unknown fields as well: a future schema addition must not silently become translatable.
  const view = value as InteractiveView;
  const common = {
    ...view,
    title: translatedText(view.title),
    description: translatedText(view.description),
    source: translatedText(view.source),
  };
  if (view.kind === 'calculator') {
    return {
      ...common,
      inputs: view.inputs.map((input) => ({
        ...input,
        label: translatedText(input.label),
        unit: translatedText(input.unit),
      })),
      outputs: view.outputs.map((output) => ({
        ...output,
        label: translatedText(output.label),
        unit: translatedText(output.unit),
      })),
    };
  }
  return {
    ...common,
    items: view.items.map((item) => ({
      ...item,
      label: translatedText(item.label),
      title: translatedText(item.title),
      body: translatedText(item.body),
      details: item.details?.map((detail) => ({
        ...detail,
        label: translatedText(detail.label),
        value: translatedText(detail.value),
      })),
    })),
  };
}

function attributes(node: HastNode) {
  const entries = node.attributes as { type: string; name: string; value: unknown }[];
  return entries
    .map((attribute) => {
      let value = attribute.value;
      if (value && typeof value === 'object') {
        const expression = (
          value as { data?: { estree?: { body?: { expression?: Parameters<typeof literalValue>[0] }[] } } }
        ).data?.estree?.body?.[0]?.expression;
        if (!expression) throw new Error('Invalid component attribute');
        value = literalValue(expression, 'translated component');
      }
      return {
        type: attribute.type,
        name: attribute.name,
        value: node.name === 'Interactive' && attribute.name === 'view' ? interactiveStructure(value) : value,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, v]) => [key, canonical(v)]),
  );
}

/** Compare semantic data, not MDX quote style, JSON spacing or object-key order. */
export function protectedTranslationParts(tree: HastNode): string {
  const parts: unknown[] = [];
  const visit = (node: HastNode) => {
    if (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement')
      parts.push([node.name, attributes(node)]);
    if (node.tagName === 'code' || node.tagName === 'pre') {
      parts.push(node);
      return;
    }
    const props = node.properties as Record<string, unknown> | undefined;
    if (typeof node.tagName === 'string' && structuralTags.has(node.tagName))
      parts.push([node.tagName, props?.colSpan, props?.rowSpan]);
    if (props?.href || props?.src) parts.push([node.tagName, props.href, props.src]);
    for (const child of node.children ?? []) visit(child);
  };
  visit(tree);
  return JSON.stringify(canonical(parts));
}
