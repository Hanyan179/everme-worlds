import { useRef } from 'react';
import { ArrowLeft, ArrowRight, ImagePlus, Upload, X } from 'lucide-react';
import type { ThoughtImage } from '@everme/api-types';
import type { useThoughtPictures } from '@/hooks/useThoughtPictures';
import { uploadManuscriptImage } from '@/data/manuscriptImages';
import { useAdminT } from '@/i18n/admin-i18n';
import { AdminButton, AdminGlassInput } from './AdminGlass';
import { toast } from './adminToast';

const maxFiles = 4;

interface Props {
  pictures: ReturnType<typeof useThoughtPictures>;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  change: (items: ThoughtImage[]) => void;
  choose: () => void;
}

export function ThoughtPictures({ pictures, busy, setBusy, change, choose }: Props) {
  const { t } = useAdminT();
  const inputRef = useRef<HTMLInputElement>(null);
  const images = pictures.map(({ image }) => image);
  const move = (index: number, delta: number) => {
    const next = images.slice();
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    change(next);
  };
  const upload = async (files: File[]) => {
    if (!files.length || busy) return;
    if (files.length + images.length > maxFiles) {
      toast.error(t('thoughts.pictures.limit'));
      return;
    }
    if (
      files.some(
        (file) =>
          file.size > 8 * 1024 * 1024 || !['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type),
      )
    ) {
      toast.error(t('thoughts.pictures.format'));
      return;
    }
    setBusy(true);
    const added: ThoughtImage[] = [];
    try {
      for (const file of files) {
        const url = await uploadManuscriptImage(file);
        added.push({ url, alt: '', width: null, height: null });
      }
    } catch {
      toast.error(t('thoughts.pictures.failed'));
    } finally {
      if (added.length) change([...images, ...added]);
      setBusy(false);
    }
  };
  return (
    <section className="adm-th-images" aria-label={t('thoughts.pictures.title')}>
      <div className="adm-th-image-bar">
        <span className="adm-meta">
          {t('thoughts.pictures.title')} · {images.length} / {maxFiles}
        </span>
        <input
          ref={inputRef}
          type="file"
          hidden
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          onChange={(event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            void upload(files);
          }}
        />
        {images.length < maxFiles && (
          <>
            <AdminButton type="button" size="sm" onClick={() => inputRef.current?.click()} disabled={busy}>
              <Upload aria-hidden size={14} />
              {t('thoughts.pictures.upload')}
            </AdminButton>
            <AdminButton type="button" size="sm" onClick={choose} disabled={busy}>
              <ImagePlus aria-hidden size={14} />
              {t('resources.file')}
            </AdminButton>
          </>
        )}
      </div>
      {!!pictures.length && (
        <ol className="adm-th-photo-list">
          {pictures.map(({ image, src }, index) => {
            const args = { index: index + 1 };
            return (
              <li key={image.url}>
                {src ? <img src={src} alt={image.alt ?? ''} referrerPolicy="no-referrer" /> : <span aria-hidden />}
                <div className="adm-th-photo-actions">
                  <span className="adm-meta">{index + 1}</span>
                  <AdminButton
                    size="sm"
                    iconOnly
                    type="button"
                    aria-label={t('thoughts.pictures.earlier', args)}
                    onClick={() => move(index, -1)}
                    disabled={busy || !index}
                  >
                    <ArrowLeft size={14} aria-hidden />
                  </AdminButton>
                  <AdminButton
                    size="sm"
                    iconOnly
                    type="button"
                    aria-label={t('thoughts.pictures.later', args)}
                    onClick={() => move(index, 1)}
                    disabled={busy || index === images.length - 1}
                  >
                    <ArrowRight size={14} aria-hidden />
                  </AdminButton>
                  <AdminButton
                    size="sm"
                    iconOnly
                    type="button"
                    aria-label={t('thoughts.pictures.remove', args)}
                    onClick={() => change(images.filter((item) => item !== image))}
                    disabled={busy}
                  >
                    <X size={14} aria-hidden />
                  </AdminButton>
                </div>
                <AdminGlassInput
                  size="sm"
                  value={image.alt ?? ''}
                  maxLength={1000}
                  aria-label={t('thoughts.pictures.caption', args)}
                  placeholder={t('thoughts.pictures.alt')}
                  disabled={busy}
                  onValueChange={(alt) => change(images.map((item) => (item === image ? { ...item, alt } : item)))}
                />
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
