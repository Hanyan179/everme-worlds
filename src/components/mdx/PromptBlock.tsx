import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** Readable, selectable prose with the same copy action as the source report's prompt cards. */
export function Prompt({ text }: { text: string }) {
  const { t } = useTranslation();
  const [notice, setNotice] = useState<{ text: string; copied: boolean } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), notice.copied ? 2000 : 8000);
    return () => clearTimeout(timer);
  }, [notice]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setNotice({ text, copied: true });
    } catch {
      setNotice({ text, copied: false });
    }
  }

  const current = notice?.text === text ? notice : null;
  return (
    <div className="mdx-prompt">
      <p className="mdx-prompt-text">{text}</p>
      <button type="button" className="mdx-prompt-copy" onClick={() => void copy()}>
        {current?.copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
        <span aria-live="polite">{t(current?.copied ? 'blog.codeCopied' : 'blog.copyPrompt')}</span>
      </button>
      {current?.copied === false && <output>{t('blog.copyPromptManually')}</output>}
    </div>
  );
}
