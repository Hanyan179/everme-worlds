import type { ThoughtImage } from '@everme/api-types';
import { useManuscriptImageSource } from '@/contexts/manuscriptMedia';

// Both the editing controls and the preview use the same authenticated object URLs.
// Keep the slots stable on reordering. No authenticated URL survives the editor.
export function useThoughtPictures(images: ThoughtImage[]) {
  const urls = images.map((item) => item.url).sort();
  const sources = [
    useManuscriptImageSource(urls.at(0), true),
    useManuscriptImageSource(urls.at(1), true),
    useManuscriptImageSource(urls.at(2), true),
    useManuscriptImageSource(urls.at(3), true),
  ];
  return images.map((item) => ({ image: item, src: sources[urls.indexOf(item.url)] }));
}
