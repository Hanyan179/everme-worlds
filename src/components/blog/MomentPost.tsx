// 一則碎念（彗尾上的一則）：作者、日期、內容、附帶的連結或作品、喜歡與留言數。
// 列表頁（blog/Thinking）與單則頁（blog/ThinkingDetail）共用；單則頁是彗核那一則，不必再連回自己。
import ContentOriginBadge from '@/components/common/ContentOriginBadge';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Heart, MessageCircle } from 'lucide-react';
import { useSiteConfig } from '@/data/siteConfig';
import { useThoughtReaction } from '@/hooks/useThoughtReaction';
import { thinkingPath } from '@/data/thinkingData';
import { useCategoryLabel, useTagLabel } from '@/lib/categoryLabel';
import { LocaleLink } from '@/i18n/locale-link';
import { articleCalendarDay, articleDisplayDate } from '@/lib/serverDate';
import { BlogImage } from './BlogImage';
import { thoughtCard } from '@/lib/thoughtRef';
import type { Thought } from '@/types/thought';

/** 附的連結或作品：左邊一條點線；作品多一張小海報（歌是方的） */
function Embed({ th }: { th: Thought }) {
  const { t } = useTranslation();
  const card = thoughtCard(th);
  if (!card) return null;
  const meta = [card.kind ? t(`thinking.kind.${card.kind}`) : null, ...card.facts].filter(Boolean).join(' · ');
  const square = card.kind === 'track' || card.kind === 'playlist';
  const body = (
    <>
      {card.poster && (
        <img
          className="mo-embed-poster"
          data-square={square || undefined}
          src={card.poster}
          alt=""
          loading="lazy"
          decoding="async"
          width={36}
          height={square ? 36 : 54}
        />
      )}
      <span className="mo-embed-text">
        <b>{card.title}</b>
        {meta && <span>{meta}</span>}
      </span>
    </>
  );
  const preview = card.href ? (
    <a className="mo-embed" href={card.href} target="_blank" rel="noopener noreferrer">
      {body}
    </a>
  ) : (
    <div className="mo-embed">{body}</div>
  );
  return (
    <>
      {preview}
      {card.links && card.links.length > 0 && (
        <div className="mo-filters">
          {card.links.map((link) => (
            <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer">
              {link.title}
            </a>
          ))}
        </div>
      )}
    </>
  );
}

// The public scenery uses the same text, photos and source as the activity page.
export function MomentBody({ th }: { th: Thought }) {
  return (
    <>
      {/* 只附了作品、沒寫字的那種不留一段空白 */}
      {th.content && <p className="mo-text">{th.content}</p>}
      {!!th.images?.length && (
        <div className="mo-photos" data-count={th.images.length}>
          {th.images.map((photo) => (
            <BlogImage key={photo.url} src={photo.url} alt={photo.alt ?? ''} referrerPolicy="no-referrer" />
          ))}
        </div>
      )}
      <Embed th={th} />
    </>
  );
}

export default function MomentPost({
  th,
  detail = false,
  discussion,
}: {
  th: Thought;
  detail?: boolean;
  discussion?: { open: boolean; toggle: () => void };
}) {
  const { t } = useTranslation();
  const categoryLabel = useCategoryLabel();
  const tagLabel = useTagLabel();
  const tags = Array.isArray(th.tags) ? th.tags : [];
  const { author } = useSiteConfig();
  const { likes, reacted, react } = useThoughtReaction(th);
  const [thisYear] = useState(() => articleCalendarDay(new Date().toISOString()).slice(0, 4));
  const time = (
    <time dateTime={th.created_at} suppressHydrationWarning>
      {articleDisplayDate(th.created_at, !detail && articleCalendarDay(th.created_at).startsWith(thisYear))}
    </time>
  );
  return (
    <>
      <div className="mo-post-head">
        <b>{author}</b>
        {th.content_origin && (
          <ContentOriginBadge origin={th.content_origin} label={t(`contentOrigin.${th.content_origin.platform}`)} />
        )}
        {detail ? (
          <span className="mo-time">{time}</span>
        ) : (
          <LocaleLink to={`/thinking/${th.id}`} state={{ fromMoments: true }} className="mo-time">
            {time}
          </LocaleLink>
        )}
      </div>
      <MomentBody th={th} />
      {(Boolean(th.category) || tags.length > 0) && (
        <div className="mo-filters">
          {th.category && <LocaleLink to={thinkingPath(th.category)}>{categoryLabel(th.category)}</LocaleLink>}
          {tags.map((tag) => (
            <LocaleLink key={tag} to={thinkingPath(null, tag)}>
              #{tagLabel(tag)}
            </LocaleLink>
          ))}
        </div>
      )}
      <div className="mo-act">
        <button
          type="button"
          className={reacted === 'like' ? 'is-on' : undefined}
          aria-pressed={reacted === 'like'}
          aria-label={t('thinking.like')}
          onClick={() => {
            void react('like');
          }}
        >
          <Heart aria-hidden="true" />
          {likes}
        </button>
        {discussion ? (
          <button
            type="button"
            aria-expanded={discussion.open}
            aria-controls="moment-response"
            aria-label={t('thinking.comments', { count: th.comment_count })}
            onClick={discussion.toggle}
          >
            <MessageCircle aria-hidden="true" />
            {th.comment_count}
          </button>
        ) : detail ? (
          <span aria-label={t('thinking.comments', { count: th.comment_count })}>
            <MessageCircle aria-hidden="true" />
            {th.comment_count}
          </span>
        ) : (
          <LocaleLink to={`/thinking/${th.id}`} state={{ fromMoments: true }} aria-label={t('thinking.comments', { count: th.comment_count })}>
            <MessageCircle aria-hidden="true" />
            {th.comment_count}
          </LocaleLink>
        )}
      </div>
    </>
  );
}
