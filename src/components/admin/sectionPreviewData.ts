import type { LibraryItem, ProductDocuments, ProductKind, ProductLink, Selection } from '@everme/api-types';
import type { About } from '@/data/pageContent';

export interface ProductDraftCard {
  id: string;
  name: string;
  summary: string;
  kind: ProductKind;
  links: ProductLink[];
  published: boolean;
  documents: ProductDocuments;
}
export type SectionSnapshot =
  | { section: 'about'; about: About }
  | { section: 'products'; products: ProductDraftCard[]; active: string }
  | { section: 'perspectives'; items: Selection[] }
  | { section: 'library'; items: LibraryItem[] };
