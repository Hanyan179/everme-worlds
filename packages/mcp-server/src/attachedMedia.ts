// A title-only attachment for a private update. No search, unfurl, third-party IDs or publication side effects.
export const mediaField = {
  type: 'object',
  description:
    '把歌曲、歌单或书直接写进动态。只填有来源的信息。歌手、作者、进度和地址可以留空。修改已有动态时须同时提供 expected_revision。',
  properties: {
    kind: { type: 'string', enum: ['track', 'playlist', 'book'] },
    title: { type: 'string', minLength: 1, maxLength: 180 },
    creator: { type: 'string', maxLength: 180 },
    url: { type: 'string', maxLength: 2048 },
    progress: { type: 'string', maxLength: 40 },
  },
  required: ['kind', 'title'],
  additionalProperties: false,
};
function text(value: unknown, limit: number): string {
  if (value === undefined) return '';
  if (typeof value !== 'string' || Array.from(value).length > limit || /\p{Cc}/u.test(value))
    throw Error('Invalid media field.');
  return value.trim();
}
export function attachedMedia(args: Record<string, unknown>, editing: boolean) {
  const media = args.media;
  if (media === undefined) return {};
  if (
    !media ||
    typeof media !== 'object' ||
    Array.isArray(media) ||
    Object.keys(media).some((k) => !Object.hasOwn(mediaField.properties, k))
  )
    throw Error('Use a media object with an explicit type and title.');
  if (args.refUrl !== undefined || args.clearRef === true) throw Error('Choose a single attachment.');
  if (editing && (!Number.isSafeInteger(args.expected_revision) || Number(args.expected_revision) < 1))
    throw Error('Read the update and provide its current revision.');
  const data = media as Record<string, unknown>;
  const kind = data.kind;
  if (kind !== 'track' && kind !== 'playlist' && kind !== 'book') throw Error('Unsupported media type.');
  const title = text(data.title, 180),
    creator = text(data.creator, 180),
    progress = text(data.progress, 40),
    url = text(data.url, 2048);
  if (!title || (progress && kind !== 'book')) throw Error('A title is required. Only books have reading progress.');
  if (url) {
    const dest = URL.parse(url);
    if (
      !dest ||
      !['http:', 'https:'].includes(dest.protocol) ||
      dest.username ||
      dest.password ||
      !/^https?:\/\//i.test(url)
    )
      throw Error('Expected an HTTP(S) link without credentials.');
  }
  const json = {
    source: 'direct',
    kind,
    title,
    ...(creator ? { creator } : {}),
    ...(progress ? { progress } : {}),
    ...(url ? { url } : {}),
  };
  return {
    ref: { type: 'media', json, ...(url ? { url } : {}) },
    ...(!editing && args.verb === undefined ? { verb: kind === 'book' ? 'read' : 'listened' } : {}),
  };
}

export const thoughtImageField = {
  type: 'array',
  description:
    '动态配图。使用 koimsurai_upload_image 的 target=thought 保存后返回的 image。编辑时传完整列表和 expected_revision，省略保留，空列表清除。',
  maxItems: 4,
  items: {
    type: 'object',
    properties: {
      url: { type: 'string', maxLength: 2048 },
      alt: { type: 'string', maxLength: 1000 },
      width: { type: ['integer', 'null'], minimum: 1, maximum: 65535 },
      height: { type: ['integer', 'null'], minimum: 1, maximum: 65535 },
    },
    required: ['url'],
    additionalProperties: false,
  },
};

export function thoughtImages(args: Record<string, unknown>, editing: boolean) {
  if (args.images === undefined) return {};
  if (editing && (!Number.isSafeInteger(args.expected_revision) || Number(args.expected_revision) < 1))
    throw Error('Read the update and provide its current revision before changing images.');
  if (!Array.isArray(args.images) || args.images.length > 4) throw Error('Choose up to four images.');
  const seen = new Set<string>();
  const images = args.images.map((raw: unknown) => {
    if (
      !raw ||
      typeof raw !== 'object' ||
      Array.isArray(raw) ||
      Object.keys(raw).some((key) => !Object.hasOwn(thoughtImageField.items.properties, key))
    )
      throw Error('Use an image reference returned by the site.');
    const image = raw as Record<string, unknown>;
    const url = text(image.url, 2048);
    // Retain older local and X references when reordering. The server checks format, access and publication.
    if (
      !/^(?:\/api\/manuscript-images\/[a-f0-9]{32}$|\/uploads\/|https:\/\/pbs\.twimg\.com\/media\/)/.test(url) ||
      seen.has(url)
    )
      throw Error('Choose distinct site images or existing X attachments.');
    seen.add(url);
    const { width, height } = image;
    if (
      (width != null || height != null) &&
      ![width, height].every((n) => Number.isInteger(n) && Number(n) >= 1 && Number(n) <= 65535)
    )
      throw Error('Image dimensions must be supplied as a pair.');
    return { url, alt: text(image.alt, 1000), width: width ?? null, height: height ?? null };
  });
  return { images };
}
