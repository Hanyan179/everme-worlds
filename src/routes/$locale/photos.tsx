import {createFileRoute} from '@tanstack/react-router';
import {localePagePrefixed,localeWrap} from '@/i18n/localePage';
import DocumentPhotos from '@/components/gallery/DocumentPhotos';
export const Route=createFileRoute('/$locale/photos')({...localePagePrefixed('photos'),component:localeWrap(DocumentPhotos)});
