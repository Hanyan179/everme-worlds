import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { WritingSkill, WritingSkills } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import { AiConfigurationError } from '@/data/aiProviders';
import { writingSkillsQuery, saveWritingSkills } from '@/data/writingSkills';
import { hasCredential, invalidStyle } from '@/lib/skillDocument';
import { useTabDraft } from './useTabDraft';
import { toast } from './adminToast';

const safe = (draft: WritingSkills | null) =>
  !draft?.skills.some((s) => hasCredential(s.name) || hasCredential(s.instructions));

// Preserve the former tab key and whole-list revision. An existing tab may
// contain multiple changed styles, including ones that have never been saved.
export function useWritingStyles(owner: boolean) {
  const cache = useQueryClient();
  const { t } = useAdminT();
  const query = useQuery({ ...writingSkillsQuery, enabled: owner, retry: false });
  const [draft, setDraft, unavailable] = useTabDraft<WritingSkills | null>('writing', null, safe);
  const [selected, setSelected] = useState<string>();
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const data = draft ?? query.data;
  const conflict = problem === 'skill_conflict' || !!(draft && query.data && draft.revision !== query.data.revision);
  // When recovering an older tab, show the changed entry first. Preserve
  // all the others until the versioned list has been accepted.
  const recovered = draft?.skills.find((s) => {
    const saved = query.data?.skills.find((v) => v.id === s.id);
    return (
      !saved ||
      saved.name !== s.name ||
      saved.enabled !== s.enabled ||
      saved.tools !== s.tools ||
      saved.instructions !== s.instructions
    );
  });
  const current = data?.skills.find((s) => s.id === selected) ?? recovered ?? data?.skills.at(0);
  const dirty = !!draft;
  function start(id?: string, copy?: { name: string; instructions: string }) {
    if (!data || busy || query.isError) {
      if (!busy) toast.error(t('skills.loadError'));
      return false;
    }
    if (id) {
      setSelected(id);
      return true;
    }
    if (data.skills.length >= 48) {
      toast.error(t('skillLibrary.styleLimit'));
      return false;
    }
    if (conflict) {
      toast.error(t('skillLibrary.skill_conflict'));
      return false;
    }
    const style = {
      id: crypto.randomUUID(),
      name: copy?.name ?? '',
      instructions: copy?.instructions ?? '',
      enabled: true,
      tools: false,
    };
    setDraft({ ...data, skills: [...data.skills, style] });
    setSelected(style.id);
    setProblem('');
    return true;
  }
  function update(change: Partial<WritingSkill>) {
    if (!current || !data || conflict || busy) return;
    const next = { ...data, skills: data.skills.map((s) => (s.id === current.id ? { ...s, ...change } : s)) };
    setDraft(JSON.stringify(next) === JSON.stringify(query.data) ? null : next);
    setProblem('');
  }
  async function commit(removeId?: string) {
    if (!query.data || query.isError || busy || conflict || !data || removeId === 'studio') return false;
    const skills = removeId ? data.skills.filter((s) => s.id !== removeId) : data.skills;
    const bad = invalidStyle(skills);
    if (bad) {
      setSelected(bad.id);
      setProblem(bad.problem);
      return false;
    }
    setBusy(true);
    setProblem('');
    try {
      await cache.cancelQueries({ queryKey: writingSkillsQuery.queryKey });
      const next = await saveWritingSkills({ expected_revision: data.revision, skills });
      cache.setQueryData(writingSkillsQuery.queryKey, next);
      setDraft(null);
      toast.success(t(removeId ? 'skillLibrary.deleted' : 'skills.saved'));
      return true;
    } catch (cause) {
      const stale = cause instanceof AiConfigurationError && cause.status === 409;
      setProblem(stale ? 'skill_conflict' : 'skill_save');
      if (stale) await query.refetch();
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function restore() {
    if (conflict || query.isError) {
      setBusy(true);
      const result = await query.refetch();
      setBusy(false);
      if (!result.isSuccess) {
        toast.error(t('skills.loadError'));
        return false;
      }
    }
    setDraft(null);
    setProblem('');
    return true;
  }
  return {
    query,
    current,
    styles: data?.skills ?? [],
    dirty,
    conflict,
    busy,
    unavailable,
    problem: !safe(draft) ? 'skill_sensitive' : problem,
    select: setSelected,
    start,
    update,
    commit,
    restore,
  };
}
export type StyleEditor = ReturnType<typeof useWritingStyles>;
