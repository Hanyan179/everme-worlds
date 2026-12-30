import { BookOpen, Clapperboard, Gamepad2, Headphones, Share2, type LucideIcon } from 'lucide-react';
import type { ThoughtVerb } from '@/lib/thoughtRef';

// Activity icons for related media; origin badges identify the publishing platform.
export const THOUGHT_TYPE_ICONS: Record<ThoughtVerb, LucideIcon> = {
  watched: Clapperboard,
  read: BookOpen,
  listened: Headphones,
  played: Gamepad2,
  shared: Share2,
};
