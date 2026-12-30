// SPDX-License-Identifier: AGPL-3.0-only
import { useTranslation } from 'react-i18next';
import { MomentBody } from '@/components/blog/MomentPost';
import type { useSceneMoment } from './usePublicScenery';
import '@/components/blog/Moments.css';

export default function SceneMoment({ entry }: { entry: ReturnType<typeof useSceneMoment> }) {
  const { t } = useTranslation();
  const { loading, item, retry } = entry;
  if (loading) return <output>{t('worlds.loading')}</output>;
  if (!item)
    return (
      <button type="button" onClick={retry}>
        {t('worlds.retry')}
      </button>
    );
  return (
    <div className="scene-moment" data-brief={(!item.images?.length && item.content.length < 123) || undefined}>
      <MomentBody th={item} />
    </div>
  );
}
