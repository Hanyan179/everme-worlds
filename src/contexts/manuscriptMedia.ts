import { createContext, use, useEffect, useState } from 'react';
import { authHeaders } from '@/lib/authToken';
import { privateImageUrl } from '@/data/manuscriptImages';

/** Only owner previews resolve private images through the authenticated endpoint. */
export const ManuscriptMediaPreviewContext = createContext(false);

export function useManuscriptImageSource(source: string | undefined, ownerPreview = false) {
  const preview = use(ManuscriptMediaPreviewContext) || ownerPreview;
  const endpoint = preview && source ? privateImageUrl(source) : undefined;
  const [asset, setAsset] = useState<{ endpoint: string; url: string } | null>(null);
  useEffect(() => {
    if (!endpoint) return;
    const controller = new AbortController();
    let objectUrl = '';
    void fetch(endpoint, { headers: authHeaders(), signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setAsset({ endpoint, url: objectUrl });
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [endpoint]);
  return endpoint ? (asset?.endpoint === endpoint ? asset.url : undefined) : source;
}
