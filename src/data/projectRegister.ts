import { queryOptions } from '@tanstack/react-query';
import type { ProjectRecord, ProjectRegister, ProjectNotebook } from '@everme/api-types';
import { authHeaders } from '@/lib/authToken';

export type ProductForm = Pick<ProjectRecord, 'id' | 'name' | 'showcase' | 'tag_ids'>;
export function productForm(register: ProjectRegister) {
  return {
    revision: register.revision,
    projects: register.projects.map(({ id, name, showcase, tag_ids = [] }): ProductForm => ({
      id,
      name,
      showcase,
      tag_ids,
    })),
  };
}
export const PROJECT_REGISTER_URL = '/api/admin/projects';
// The reader and the owner's notes editor request just one projection. Public products use a different query.
export const projectFactsPath = (id: string) => PROJECT_REGISTER_URL + '/' + encodeURIComponent(id) + '/facts';
export const notebookHref = (id: string) => '/admin/pages?tab=products#record-' + encodeURIComponent(id);
export const personalProjectQuery = (id: string) =>
  queryOptions({
    queryKey: ['admin', 'private-project', id],
    queryFn: async ({ signal }) => {
      const response = await fetch(projectFactsPath(id), { headers: authHeaders(), cache: 'no-store', signal });
      if (!response.ok) throw new Error('Unable to open project');
      return (await response.json()) as ProjectNotebook;
    },
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

export const projectRegisterQuery = queryOptions({
  queryKey: ['admin', 'project-register'],
  queryFn: async () => {
    const response = await fetch(PROJECT_REGISTER_URL, { headers: authHeaders(), cache: 'no-store' });
    if (!response.ok) throw new Error(`Project register: ${response.status}`);
    return productForm((await response.json()) as ProjectRegister);
  },
  gcTime: 0,
  retry: false,
});
