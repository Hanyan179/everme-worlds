// Session-only recovery of staged forms. Never pass credentials or uploaded bytes here.
const prefix = 'everme:admin:tab-draft:';
export const draftKey = (owner: string, key: string) => prefix + encodeURIComponent(owner) + ':' + key;
export function clearTabDrafts() {
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(prefix)) sessionStorage.removeItem(key);
  } catch {
    /* Storage may be disabled. */
  }
}
