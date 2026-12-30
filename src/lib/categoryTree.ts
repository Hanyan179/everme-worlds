interface CategoryNode {
  id: number;
  name: string;
  parent_id: number | null;
}

export interface CategoryBranch<T extends CategoryNode> {
  node: T;
  path: T[];
  hasChildren: boolean;
}

/** Parent first, siblings in creation order. Paths use IDs for moves and canonical names for filters. */
export function categoryTree<T extends CategoryNode>(nodes: readonly T[]): CategoryBranch<T>[] {
  const children = new Map<number | null, T[]>();
  for (const node of [...nodes].sort((a, b) => a.id - b.id)) {
    const parent = node.parent_id ?? null;
    const siblings = children.get(parent) ?? [];
    siblings.push(node);
    children.set(parent, siblings);
  }
  const branches: CategoryBranch<T>[] = [];
  function visit(parent: number | null, ancestors: T[]) {
    for (const node of children.get(parent) ?? []) {
      const path = [...ancestors, node];
      branches.push({ node, path, hasChildren: children.has(node.id) });
      visit(node.id, path);
    }
  }
  visit(null, []);
  return branches;
}

export function categoryOptions(nodes: readonly CategoryNode[], emptyLabel: string) {
  return [
    { value: '', label: emptyLabel },
    ...categoryTree(nodes).map(({ node, path }) => ({
      value: node.name,
      label: path.map((part) => part.name).join(' / '),
    })),
  ];
}

export const categoryChoices = (nodes: readonly CategoryNode[]) =>
  categoryTree(nodes).map(({ node, path }) => ({
    value: String(node.id),
    label: path.map((p) => p.name).join(' / '),
  }));
