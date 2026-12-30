import { useWorldScene } from '@/contexts/worldScene';
import { readingScenery } from '@/store/readingPlace';
import { BackToWorld } from '@/components/worlds/SceneNavigation';
// Everme 单条动态详情 —— 静流手记详览（无像素彗尾遮挡，干净呈现原文与评论）
import { useRef, useState } from 'react';
import { Link, useParams, useRouter, useRouterState } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { CommentRow } from '@everme/api-types';
import { commentsQueryOptions } from '@/data/commentsData';
import { thoughtDetailQueryOptions } from '@/data/thoughtData';
import { useCommentLikes } from '@/hooks/useCommentLikes';
import { useThoughtAdmin } from '@/hooks/useThoughtAdmin';
import { LocaleLink } from '@/i18n/locale-link';
import { groupComments } from '@/lib/comments';
import { utcStamp } from '@/lib/serverDate';
import CommentForm, { type ReplyTarget } from './CommentForm';
import { MomentPool } from './MomentPool';
import MomentPost from './MomentPost';
import './Moments.css';

const BASE = 'thoughts';

function Bit({
  c,
  liked,
  onLike,
  onReply,
}: {
  c: CommentRow;
  liked: boolean;
  onLike: () => void;
  onReply: (() => void) | null;
}) {
  const { t } = useTranslation();
  const stamp = utcStamp(c.created_at);
  return (
    <>
      <div className="mo-post-head">
        {c.website ? (
          <a className="mo-bit-author" href={c.website} target="_blank" rel="noopener noreferrer nofollow ugc">
            {c.author}
          </a>
        ) : (
          <b>{c.author}</b>
        )}
        {c.is_admin ? <span className="mo-bit-admin">{t('signal.admin')}</span> : null}
        <time className="mo-time" dateTime={c.created_at}>
          {stamp.date} {stamp.time} UTC
        </time>
      </div>
      <p className="mo-text mo-bit-text">{c.content}</p>
      <div className="mo-bit-act">
        {onReply && (
          <button type="button" onClick={onReply}>
            {t('signal.reply')}
          </button>
        )}
        <button type="button" className={liked ? 'is-on' : undefined} aria-pressed={liked} onClick={onLike}>
          {t('signal.like')}
          {c.likes > 0 && <span>{c.likes}</span>}
        </button>
      </div>
    </>
  );
}

export default function ThinkingDetail() {
  const { id = '' } = useParams({ strict: false });
  return <MomentPage key={id} id={id} />;
}

function MomentPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const admin = useThoughtAdmin(id);
  const router = useRouter();
  const setting = readingScenery(useWorldScene().reader);
  const fromList = useRouterState({ select: (s) => s.location.state.fromMoments });
  const { data: thought } = useQuery(thoughtDetailQueryOptions(id));
  const { data: comments = [] } = useQuery(commentsQueryOptions(BASE, id));
  const { liked, like } = useCommentLikes(BASE, id);
  const [replyTo, setReplyTo] = useState<ReplyTarget | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [replyOpen, setReplyOpen] = useState(false);
  const revealReply = () => {
    if (setting) setReplyOpen(true);
    requestAnimationFrame(() => textRef.current?.focus());
  };
  const short = setting && thought && !thought.images?.length && !thought.ref && thought.content.trim().length <= 64;
  const { roots, repliesOf } = groupComments(comments);
  const bits = roots.flatMap((c) => [c, ...(repliesOf.get(c.id) ?? [])]);

  return (
    <div className="mo mo--detail" data-scenery={setting} data-brief={short ? '' : undefined}>
      <div className="mo-in mo-journal">
        <header className="mo-head">
          <BackToWorld />
          <LocaleLink
            to="/thinking"
            className="mo-back"
            onClick={(event) => {
              if (
                fromList &&
                !event.button &&
                !event.ctrlKey &&
                !event.metaKey &&
                !event.shiftKey &&
                !event.altKey &&
                router.history.canGoBack()
              ) {
                event.preventDefault();
                router.history.back();
              }
            }}
          >
            ← {t('thinking.title')}
          </LocaleLink>
          {thought === null && <p>{t('thinking.notFound')}</p>}
        </header>

        {thought && (
          <>
            {!setting && <MomentPool thoughts={[thought]} total={1} />}
            <div className="mo-entries">
              <ol className="mo-list">
                <li className="mo-post is-core is-first">
                  <MomentPost
                    th={thought}
                    detail
                    discussion={
                      setting
                        ? {
                            open: replyOpen,
                            toggle: () => (replyOpen ? setReplyOpen(false) : revealReply()),
                          }
                        : undefined
                    }
                  />
                  {admin && (
                    <div className="mo-bit-act mo-edit">
                      {admin.edit && (
                        <Link {...admin.edit} preload={false}>{t('thinking.editRecord')}</Link>
                      )}
                      <Link {...admin.manage} preload={false}>{t('thinking.manage')}</Link>
                    </div>
                  )}
                </li>
                {bits.map((c) => (
                  <li key={c.id} className={c.parent_id != null ? 'mo-post mo-bit is-reply' : 'mo-post mo-bit'}>
                    <Bit
                      c={c}
                      liked={liked.includes(c.id)}
                      onLike={() => void like(c.id)}
                      onReply={
                        c.parent_id == null
                          ? () => {
                              setReplyTo({ id: c.id, author: c.author });
                              revealReply();
                            }
                          : null
                      }
                    />
                  </li>
                ))}
              </ol>

              <div id="moment-response" className="mo-end mo-tx" hidden={!!setting && !replyOpen}>
                <CommentForm
                  base={BASE}
                  postId={id}
                  replyTo={replyTo}
                  onCancelReply={() => setReplyTo(null)}
                  textRef={textRef}
                  prompt="shell"
                />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
