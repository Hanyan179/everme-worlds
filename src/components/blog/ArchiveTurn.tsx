import type { UseInfiniteQueryResult } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

interface Props<T> {
  feed: UseInfiniteQueryResult<T>;
  className: string;
  label: string;
  focusNext: () => void;
}

/** 键盘翻页时留在第一条新记录。读者在等候期间主动移开焦点，就不打断。 */
export function ArchiveTurn<T>({ feed, className, label, focusNext }: Props<T>) {
  const { t } = useTranslation();
  const failed = feed.isError && !feed.isFetchNextPageError;
  if (!failed && !feed.hasNextPage) return null;
  const turn = async (keyboard: boolean) => {
    const button = document.activeElement;
    const next = failed ? await feed.refetch() : await feed.fetchNextPage({ cancelRefetch: false });
    if (keyboard && next.isSuccess) {
      requestAnimationFrame(() => {
        if (document.activeElement === button || document.activeElement === document.body) focusNext();
      });
    }
  };
  return (
    <button
      type="button"
      className={className}
      disabled={feed.isFetching}
      aria-busy={feed.isFetching}
      onClick={(event) => void turn(event.detail === 0)}
    >
      {feed.isFetching
        ? t('common.loading')
        : failed
          ? `${t('common.errorBackendApi')} · ${t('common.retry')}`
          : feed.isFetchNextPageError
            ? t('common.retry')
            : label}
    </button>
  );
}
