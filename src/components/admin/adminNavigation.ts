import type { AdminIconId, AdminIconKey } from './adminIconRegistry';
import { sceneLink, sidebarScenes, sceneGroupHash } from './sceneNavigation';

export interface Destination {
  key: AdminIconKey;
  href: string;
  label: string;
  symbol?: AdminIconId;
}
export interface Section extends Destination {
  children?: Destination[];
}
export interface NavGroup {
  key: string;
  icon: AdminIconKey;
  items: Section[];
}
function page(key: AdminIconKey, href: string, label = 'nav.' + key): Destination {
  return { key, href, label };
}
const scenes: Destination[] = sidebarScenes.map((item) => ({
  key: 'worlds',
  label: item.label,
  symbol: item.symbol,
  href: '/admin/pages?tab=' + item.tab + (item.hash ? '#' + item.hash : ''),
}));

// The same set of destinations drives the side bar, section links and keyboard
// search. Children are real, addressable pages and retain their existing URLs.
export function administration(owner: boolean): NavGroup[] {
  const sections: NavGroup[] = [
    {
      key: 'now',
      icon: 'dashboard',
      items: [
        page('dashboard', '/admin/dashboard'),
        page('analytics', '/admin/analytics'),
        page('activity', '/admin/activity'),
      ],
    },
    {
      key: 'write',
      icon: 'library',
      items: [
        ...(owner ? [page('library', '/admin/resources')] : []),
        page('posts', '/admin/posts', 'console.documents'),
        ...(owner
          ? [page('products', '/admin/pages?tab=products', 'nav.projects')]
          : [page('thoughts', '/admin/thoughts')]),
        {
          ...page('categories', '/admin/categories', 'console.taxonomy'),
          children: [page('categories', '/admin/categories'), page('tags', '/admin/tags')],
        },
      ],
    },
    {
      key: 'myUniverse',
      icon: 'daily',
      items: owner ? [page('daily', '/admin/daily'), page('inbox', '/admin/inbox')] : [],
    },
    {
      key: 'personalSite',
      icon: 'worlds',
      items: [
        ...(owner
          ? [
              {
                ...page('worlds', '/admin/scenes', 'nav.group.scenes'),
                children: [
                  page('worlds', '/admin/scenes', 'studio.title'),
                  { ...page('worlds', '/admin/scene-films', 'film.title'), symbol: 'Camera' as const },
                  ...scenes,
                ],
              },
            ]
          : []),
        {
          ...page('pages', '/admin/pages?tab=about', 'console.pages'),
          children: [page('pages', '/admin/pages?tab=about'), page('perspectives', '/admin/pages?tab=perspectives')],
        },
        {
          ...page('comments', '/admin/comments', 'nav.group.reply'),
          children: [
            page('comments', '/admin/comments'),
            page('friends', '/admin/friends'),
            page('subscribers', '/admin/subscribers'),
          ],
        },
        page('siteSettings', '/admin/site'),
      ],
    },
    {
      key: 'station',
      icon: 'personalization',
      items: owner
        ? [
            {
              ...page('aiServices', '/admin/ai-services', 'console.ai'),
              children: [page('aiServices', '/admin/ai-services'), page('aiSettings', '/admin/ai')],
            },
            page('writingSkills', '/admin/skills'),
            page('integrations', '/admin/integrations'),
            page('accounts', '/admin/users', 'nav.users'),
          ]
        : [],
    },
  ];
  return sections.filter((group) => group.items.length);
}

export function sectionFor(owner: boolean, pathname: string, searchStr: string, hash: string) {
  const tab = new URLSearchParams(searchStr).get('tab') ?? 'about';
  const scene = pathname === '/admin/pages' ? sceneLink(tab, hash) : null;
  let href = pathname.replace(/\/$/, '');
  if (href === '/admin') href = '/admin/dashboard';
  if (href === '/admin/writing-skills') href = '/admin/skills';
  if (href.startsWith('/admin/posts/')) href = '/admin/posts';
  if (owner && ['/admin/photos', '/admin/collection', '/admin/books', '/admin/thoughts'].includes(href))
    href = '/admin/resources';
  if (href === '/admin/pages') {
    const anchor = scene ? sceneGroupHash(scene.hash) : '';
    href += '?tab=' + tab + (anchor ? '#' + anchor : '');
  }
  for (const group of administration(owner)) {
    for (const item of group.items) {
      const child = item.children?.find((entry) => entry.href === href);
      if (child || item.href === href) return { group, item, child };
    }
  }
  return undefined;
}
export function shortcuts(owner: boolean) {
  const result = administration(owner).flatMap((group) =>
    group.items.flatMap((item) => [item, ...(item.children ?? [])].map((place) => ({ ...place, group: group.key }))),
  );
  if (owner) {
    for (const [icon, kind] of [
      ['posts', 'document'],
      ['thoughts', 'thought'],
      ['photos', 'image'],
      ['recordings', 'recording'],
      ['collection', 'resource'],
    ] as const)
      result.push({ ...page(icon, '/admin/resources?kind=' + kind, 'resources.' + kind), group: 'write' });
  }
  result.push({ ...page('personalization', '/admin/preferences', 'sidebar.personalization'), group: 'station' });
  return result;
}
