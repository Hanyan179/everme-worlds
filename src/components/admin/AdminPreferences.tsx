import { useState } from 'react';
import {
  getTranslationPreferences,
  saveTranslationPreferences,
  type TranslationPreferences,
} from '@/data/translationPreferences';
import { AdminSwitch, AdminChoiceCard } from './AdminGlass';
import { Languages, Monitor, Moon, Sun, SunMoon } from 'lucide-react';
import { ADMIN_ACCENTS, useAdminAppearance } from '@/hooks/useAdminAppearance';
import { setAdminLang, useAdminT } from '@/i18n/admin-i18n';
import { SUPPORTED_LOCALES } from '@/lib/locales';
import { PageHead } from './AdminPage';
import BrandingSettings from './BrandingSettings';
import './AdminPreferences.css';

const APPEARANCES = [
  { value: 'light', Icon: Sun },
  { value: 'dark', Icon: Moon },
  { value: 'system', Icon: Monitor },
] as const;
export default function AdminPreferences() {
  const { t, i18n } = useAdminT();
  const [translation, setTranslation] = useState(getTranslationPreferences);
  const [preferenceError, setPreferenceError] = useState(false);
  function changeTranslation(next: TranslationPreferences) {
    try {
      saveTranslationPreferences(next);
      setTranslation(next);
      setPreferenceError(false);
    } catch {
      setPreferenceError(true);
    }
  }
  const { appearance, setAppearance, accent, setAccent } = useAdminAppearance();
  return (
    <div className="adm-page adm-page-narrow adm-preferences-page">
      <PageHead title={t('sidebar.personalization')} latin="Preferences" meta={t('sidebar.preferencesDescription')} />
      <div className="adm-preferences-fields">
        <fieldset className="adm-preferences-section">
          <legend>
            <Languages aria-hidden="true" />
            {t('layout.language')}
          </legend>
          <p className="adm-preferences-description">{t('sidebar.languageDescription')}</p>
          <div className="adm-preference-options adm-language-options">
            {SUPPORTED_LOCALES.map((locale) => (
              <AdminChoiceCard
                key={locale}
                type="radio"
                name="admin-language"
                checked={i18n.language === locale}
                onChange={() => void setAdminLang(locale)}
              >
                <span lang={locale}>{t(`layout.languageName.${locale}`)}</span>
              </AdminChoiceCard>
            ))}
          </div>
        </fieldset>
        <fieldset className="adm-preferences-section">
          <legend>
            <Languages aria-hidden="true" />
            {t('chat.translationTitle')}
          </legend>
          <label className="pe-pref-switch">
            <AdminSwitch
              aria-label={t('chat.autoTranslation')}
              checked={translation.automatic}
              onCheckedChange={(automatic) => changeTranslation({ ...translation, automatic })}
            />
            {t('chat.autoTranslation')}
          </label>
          <p className="adm-preferences-description">{t('chat.targetsHint')}</p>
          <div className="adm-preference-options">
            {SUPPORTED_LOCALES.map((locale) => (
              <AdminChoiceCard
                key={locale}
                type="checkbox"
                checked={translation.targets.includes(locale)}
                onChange={(e) =>
                  changeTranslation({
                    ...translation,
                    targets: e.target.checked
                      ? [...translation.targets, locale]
                      : translation.targets.filter((l) => l !== locale),
                  })
                }
              >
                <span lang={locale}>{t(`layout.languageName.${locale}`)}</span>
              </AdminChoiceCard>
            ))}
          </div>
          {preferenceError && <p role="alert">{t('chat.preferenceError')}</p>}
        </fieldset>
        <fieldset className="adm-preferences-section">
          <legend>
            <SunMoon aria-hidden="true" />
            {t('sidebar.appearance')}
          </legend>
          <p className="adm-preferences-description">{t('sidebar.appearanceDescription')}</p>
          <div className="adm-preference-options">
            {APPEARANCES.map(({ value, Icon }) => (
              <AdminChoiceCard
                key={value}
                type="radio"
                name="admin-appearance"
                checked={appearance === value}
                onChange={() => setAppearance(value)}
              >
                <Icon aria-hidden="true" />
                <span>{t(`sidebar.${value}`)}</span>
              </AdminChoiceCard>
            ))}
          </div>
        </fieldset>
        <fieldset className="adm-preferences-section">
          <legend>{t('sidebar.accent')}</legend>
          <p className="adm-preferences-description">{t('sidebar.accentDescription')}</p>
          <div className="adm-preference-options adm-accent-options">
            {ADMIN_ACCENTS.map((value) => (
              <AdminChoiceCard
                key={value}
                type="radio"
                name="admin-accent"
                checked={accent === value}
                onChange={() => setAccent(value)}
              >
                <span className="adm-accent-swatch" data-accent={value} aria-hidden="true" />
                <span>{t(`sidebar.accents.${value}`)}</span>
              </AdminChoiceCard>
            ))}
          </div>
        </fieldset>
        <p className="adm-preferences-note">{t('sidebar.savedAutomatically')}</p>
      </div>
      <BrandingSettings />
    </div>
  );
}
