import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FolderPlus } from 'lucide-react';
import { adminCategoriesQueryOptions } from '@/data/adminData';
import { useAdminT } from '@/i18n/admin-i18n';
import { categoryOptions } from '@/lib/categoryTree';
import { AdminSelect } from './AdminFields';
import { AdminButton } from './AdminGlass';
import { CategoryCreate } from './ResourceDirectory';

interface Props {
  value: string | null;
  onChange: (value: string | null) => void;
}

// The label is read from the same catalogue as the document and thought editors.
// Creating a label is separate from saving (or discarding) the edited resource.
export function ResourceCategoryField({ value, onChange }: Props) {
  const { t } = useAdminT();
  const query = useQuery({ ...adminCategoriesQueryOptions, staleTime: 0 });
  const [adding, setAdding] = useState(false);
  const nodes = query.data ?? [];
  const missing = !!value && query.isSuccess && !nodes.some((node) => node.name === value);
  return (
    <div className="rd-field">
      <AdminSelect
        showLabel
        label={t('editor.side.category')}
        value={value ?? ''}
        placeholder={missing ? t('studio.categoryMissing') : undefined}
        disabled={!query.isSuccess}
        aria-invalid={missing || undefined}
        onChange={(name) => onChange(name || null)}
        options={categoryOptions(nodes, t('taxonomy.unassigned'))}
      />
      <AdminButton
        type="button"
        iconOnly
        variant="ghost"
        title={t('taxonomy.categories.add')}
        aria-label={t('taxonomy.categories.add')}
        disabled={!query.isSuccess}
        onClick={() => setAdding(true)}
      >
        <FolderPlus size={16} />
      </AdminButton>
      {query.isError && <p role="alert">{t('profile.readError')}</p>}
      {adding && (
        <CategoryCreate
          nodes={nodes}
          initial=""
          onClose={() => setAdding(false)}
          onCreate={(_, name) => {
            onChange(name);
            setAdding(false);
          }}
        />
      )}
    </div>
  );
}
