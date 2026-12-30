// 導覽列的選單（layout/SiteNav）：滑到一個分區上等一下就往下展開，開著的時候滑到別的分區直接換頁。
//
// 每一頁同一個格式：左邊是那一區的副標（作者自己寫的那一句）與「全部 →」，右邊是那一區此刻的東西——
//   手記：最新 4 篇　碎念：最新 3 則　作品：最近動過的 3 件　收藏：在看、在讀、在聽
//   關於：名字與聯絡方式、跟「我」有關的頁　更多：照片、朋友、此站點，與搜尋、語言、帳號
//   天體：換主題（站名旁那個小圖示，layout/ThemeMenu）
// 正在發生的那一件（正在看的、正在放的歌、最近推過的作品）前面一顆琥珀點，跟導覽列那顆是同一種東西。
// 只在打開對應分區時讀取它的資料。
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { FaGithub } from 'react-icons/fa';
import { documentPages } from '@/data/blogList';
import { ABOUT_SECTIONS, type SiteSection } from '@/data/siteSections';
import { useEnabledSections, useSiteConfig } from '@/data/siteConfig';
import { thoughtsListQueryOptions } from '@/data/thinkingData';
import { productsQuery, libraryQuery } from '@/data/profilePages';
import { descriptionIn, sectionTitleIn } from '@/lib/siteIdentity';
import { useLocale } from '@/hooks/useLocale';
import { LocaleLink } from '@/i18n/locale-link';
import { splitTitle } from '@/lib/blogReading';
import { postPath } from '@/lib/postPath';
import { dotDate, parseServerDate } from '@/lib/serverDate';
import { thoughtLine } from '@/lib/thoughtRef';
import { SkyPage } from './ThemeMenu';

export type MenuKey = 'notes' | 'moments' | 'works' | 'setup' | 'collection' | 'about' | 'more' | 'sky';

const short = (iso: string) => dotDate(parseServerDate(iso), true);

/** 一頁的骨架：左邊副標與「全部」，右邊清單 */
function Page({
  lead,
  all,
  children,
}: {
  lead: React.ReactNode;
  all?: { to: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <>
      <div className="snav-page-lead">
        {lead}
        {all && (
          <LocaleLink to={all.to} className="snav-page-all">
            {all.label} →
          </LocaleLink>
        )}
      </div>
      <ol className="snav-page-list">{children}</ol>
    </>
  );
}

function Row({
  to,
  href,
  live,
  stamp,
  title,
  note,
}: {
  to?: string;
  href?: string;
  /** 正在發生：前面一顆琥珀點 */
  live?: boolean;
  stamp?: React.ReactNode;
  title: React.ReactNode;
  note?: React.ReactNode;
}) {
  const body = (
    <>
      {stamp && <span className="snav-row-stamp">{stamp}</span>}
      <span className="snav-row-title">{title}</span>
      {note && <span className="snav-row-note">{note}</span>}
    </>
  );
  return (
    <li data-dated={!!stamp || undefined} className={live ? 'is-live' : undefined}>
      {to ? (
        <LocaleLink to={to}>{body}</LocaleLink>
      ) : (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {body}
        </a>
      )}
    </li>
  );
}

function NotesPage({ armed }: { armed: boolean }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { data } = useInfiniteQuery({ ...documentPages(locale), enabled: armed });
  const posts = data?.pages[0]?.posts ?? [];
  const count = data?.pages.at(-1)?.pagination.total;
  return (
    <Page
      lead={<p>{t('blog.subtitle')}</p>}
      all={{ to: '/blog', label: count === undefined ? t('blog.title') : t('siteNav.allPosts', { count }) }}
    >
      {posts.slice(0, 4).map((p) => (
        <Row key={p.id} to={postPath(p)} stamp={short(p.created_at)} title={splitTitle(p.title).main} />
      ))}
    </Page>
  );
}

function MomentsPage({ armed }: { armed: boolean }) {
  const { t } = useTranslation();
  const { data } = useInfiniteQuery({ ...thoughtsListQueryOptions, enabled: armed });
  const thoughts = data?.pages[0]?.thoughts ?? [];
  return (
    <Page lead={<p>{t('thinking.subtitle')}</p>} all={{ to: '/thinking', label: t('siteNav.allMoments') }}>
      {thoughts.slice(0, 3).map((th) => {
        const line = thoughtLine(th) || t('thinking.noteType');
        return (
          <Row
            key={th.id}
            to={`/thinking/${th.id}`}
            stamp={short(th.created_at)}
            title={line.length > 34 ? `${line.slice(0, 34)}…` : line}
          />
        );
      })}
    </Page>
  );
}

function ProductsMenu({ armed }: { armed: boolean }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const config = useSiteConfig();
  const { data } = useQuery({ ...productsQuery, enabled: armed });
  return (
    <Page
      lead={<p>{descriptionIn(config, 'works', locale) ?? t('profile.works')}</p>}
      all={{ to: '/products', label: sectionTitleIn(config, 'works', locale) ?? t('siteNav.works') }}
    >
      {data?.slice(0, 3).map((p) => (
        <Row key={p.id} to={'/products#product-' + p.id} title={p.name} note={t('profile.kinds.' + p.kind)} />
      ))}
    </Page>
  );
}
function LibraryMenu({ armed }: { armed: boolean }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const config = useSiteConfig();
  const { data } = useQuery({ ...libraryQuery, enabled: armed });
  return (
    <Page
      lead={<p>{descriptionIn(config, 'setup', locale) ?? t('profile.setup')}</p>}
      all={{ to: '/library', label: sectionTitleIn(config, 'setup', locale) ?? t('siteNav.setup') }}
    >
      {data?.slice(0, 3).map((p) => (
        <Row key={p.id} to={'/library#resource-' + p.id} title={p.title} note={t('profile.kinds.' + p.kind)} />
      ))}
    </Page>
  );
}

function AboutPage({ label }: { label: (it: SiteSection) => string }) {
  const { t } = useTranslation();
  const pages = useEnabledSections(ABOUT_SECTIONS);
  const config = useSiteConfig();
  const { github, email, author } = config;
  const locale = useLocale();
  // 開頭那一句：站長在站台設定寫過就用那句，沒寫就是字串檔的通用句子
  const lead = descriptionIn(config, 'aboutLead', locale) ?? t('siteNav.aboutLead', { author });
  return (
    <Page
      lead={
        <>
          <p>{lead}</p>
          {(github || email) && (
            <p className="snav-page-contact">
              {github && (
                <a href={`https://github.com/${github}`} target="_blank" rel="noopener noreferrer">
                  <FaGithub aria-hidden="true" /> GitHub
                </a>
              )}
              {email && <a href={`mailto:${email}`}>Email</a>}
            </p>
          )}
        </>
      }
      all={{ to: '/about', label: sectionTitleIn(config, 'about', locale) ?? t('siteNav.aboutAll') }}
    >
      {pages.map((it) => (
        <Row key={it.key} to={it.to} title={label(it)} note={it.caps} />
      ))}
    </Page>
  );
}

/**
 * 全部的頁疊在一起，只有開著的那一頁看得到；換頁時舊的往滑過去的反方向淡出、新的從那一側淡入。
 * 「更多」那一頁的內容由 SiteNav 給（它的連結與搜尋、語言、帳號原本就在那邊）。
 */
export default function NavMenus({
  open,
  was,
  dir,
  more,
  label,
  onClose,
}: {
  open: MenuKey | null;
  /** 上一個開著的：往反方向退出去 */
  was: MenuKey | null;
  /** 換頁的方向：往右滑到下一個分區是 1，往左是 -1 */
  dir: number;
  more: React.ReactNode;
  label: (it: SiteSection) => string;
  onClose?: () => void;
}) {
  const pages: [MenuKey, React.ReactNode][] = [
    ['notes', <NotesPage key="notes" armed={open === 'notes'} />],
    ['moments', <MomentsPage key="moments" armed={open === 'moments'} />],
    ['works', <ProductsMenu key="works" armed={open === 'works'} />],
    ['setup', <LibraryMenu key="library" armed={open === 'setup'} />],
    ['about', <AboutPage key="about" label={label} />],
    ['more', more],
    ['sky', <SkyPage key="sky" onClose={onClose} />],
  ];
  // 站台設定關掉的分區連選單都不畫（也就不會去抓它的資料）
  const off = useSiteConfig().disabled_pages;
  return (
    <>
      {pages
        .filter(([key]) => !off.includes(key))
        .map(([key, page]) => (
          <section
            key={key}
            className={`snav-page snav-page-${key}${open === key ? ' is-open' : was === key ? ' is-was' : ''}`}
            style={{ '--dir': dir } as React.CSSProperties}
            inert={open !== key}
            aria-hidden={open !== key}
          >
            {page}
          </section>
        ))}
    </>
  );
}
