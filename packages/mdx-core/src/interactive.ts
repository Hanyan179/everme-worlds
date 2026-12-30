import { z } from 'zod';

// This schema can load before the post editor. Avoid Zod's dynamic-code probe
// when constructing the first object in a browser with the site's strict CSP.
if ('document' in globalThis) z.config({ jitless: true });

const text = z.string().trim().min(1).max(3000);
const item = z.object({
  label: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(160),
  body: text,
  details: z
    .array(z.object({ label: z.string().min(1).max(64), value: text }))
    .max(6)
    .optional(),
});
const common = {
  title: z.string().trim().min(1).max(180),
  description: z.string().max(900).optional(),
  source: z.string().max(700).optional(),
};
const input = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),
  label: z.string().min(1).max(80),
  min: z.number().finite(),
  max: z.number().finite(),
  step: z.number().positive().finite(),
  initial: z.number().finite(),
  unit: z.string().max(20).optional(),
});
export const interactiveViewSchema = z
  .discriminatedUnion('kind', [
    z.object({ ...common, kind: z.literal('explore'), items: z.array(item).min(2).max(8) }),
    z.object({ ...common, kind: z.literal('checklist'), items: z.array(item).min(2).max(12) }),
    z.object({
      ...common,
      kind: z.literal('calculator'),
      inputs: z.array(input).min(1).max(4),
      outputs: z
        .array(
          z.object({
            label: z.string().min(1).max(100),
            unit: z.string().max(20).optional(),
            base: z.number().finite(),
            terms: z.array(z.object({ input: z.string(), factor: z.number().finite() })).max(8),
          }),
        )
        .min(1)
        .max(4),
    }),
  ])
  .superRefine((view, ctx) => {
    if (view.kind !== 'calculator') return;
    const ids = new Set(view.inputs.map((v) => v.id));
    if (ids.size !== view.inputs.length) ctx.addIssue({ code: 'custom', message: 'Input IDs must be unique' });
    for (const value of view.inputs)
      if (
        value.min >= value.max ||
        value.initial < value.min ||
        value.initial > value.max ||
        value.step > value.max - value.min
      )
        ctx.addIssue({ code: 'custom', message: 'Each input needs a valid range, initial value and step' });
    for (const output of view.outputs)
      for (const term of output.terms)
        if (!ids.has(term.input)) ctx.addIssue({ code: 'custom', message: 'Output refers to an unknown input' });
  });
export type InteractiveView = z.infer<typeof interactiveViewSchema>;
export function interactiveSource(view: InteractiveView): string {
  return '<Interactive view={' + JSON.stringify(view).replace(/</g, '\\u003c').replace(/>/g, '\\u003e') + '} />';
}
