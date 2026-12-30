import { z } from 'zod';
import type { ComponentHistory } from '@everme/api-types';

export const componentHistorySchema = z.object({
  id: z.string().min(1).max(64),
  block_index: z.number().int().min(0),
  active: z.number().int().positive(),
  versions: z
    .array(
      z.object({
        number: z.number().int().positive(),
        source: z.string().min(1).max(12000),
        created_at: z.string(),
        instruction: z.string().max(2000),
      }),
    )
    .min(1),
}) satisfies z.ZodType<ComponentHistory>;
export const componentVersionsSchema = z.record(z.string(), z.array(componentHistorySchema));
