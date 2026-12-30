import {createFileRoute} from '@tanstack/react-router';
import {localePage,localeWrap} from '@/i18n/localePage';
import DocumentPhotos from '@/components/gallery/DocumentPhotos';
export const Route=createFileRoute('/photos')({...localePage('photos'),component:localeWrap(DocumentPhotos)});
