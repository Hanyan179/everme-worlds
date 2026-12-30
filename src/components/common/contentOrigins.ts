import { Globe } from 'lucide-react';
import type { ContentOrigin, OriginPlatform } from '@everme/api-types';
import { SiteIcon, XIcon, RedNoteIcon, FeishuIcon, DouyinIcon } from './ContentOriginIcons';

export const originIcons = {
  site: SiteIcon,
  x: XIcon,
  feishu: FeishuIcon,
  douyin: DouyinIcon,
  xiaohongshu: RedNoteIcon,
  other: Globe,
} satisfies Record<OriginPlatform, unknown>;

export const siteOrigin: ContentOrigin = { platform: 'site', url: null, show_url: false };
