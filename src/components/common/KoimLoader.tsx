import EvermeCompanion from './EvermeCompanion';
import './KoimLoader.css';

interface KoimLoaderProps {
  /** 預設 md */
  size?: 'sm' | 'md' | 'lg';
  /** 載入文字（可省略） */
  text?: string;
  /** 是否撐滿視窗高度（預設 false） */
  fullscreen?: boolean;
  /** 內嵌模式：尺寸縮小且不留白（用於 Suspense fallback） */
  inline?: boolean;
}

const MASCOT_SIZES = {
  sm: 44,
  md: 68,
  lg: 94,
} as const;

/**
 * 全站統一載入動畫：Everme 雙弧圓臉陪伴小精靈（loading 態）＋ 細線軌道與呼吸訊號點
 */
function KoimLoader({ size = 'md', text, fullscreen = false, inline = false }: KoimLoaderProps) {
  const cls = [
    'koim-loader-shell',
    `koim-loader-shell--${size}`,
    fullscreen ? 'koim-loader-shell--fullscreen' : '',
    inline ? 'koim-loader-shell--inline' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const mascotSize = inline ? 38 : MASCOT_SIZES[size];

  return (
    // role="status" + aria-live 是載入指示器的標準 live-region 寫法；
    // <output> 的語意是「表單運算結果」，跟這裡不是同一回事
    // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
    <div className={cls} role="status" aria-busy="true" aria-live="polite">
      <div className="koim-loader" aria-hidden="true">
        <div className="koim-loader-glow" />
        <div className="koim-loader-ring" />
        <EvermeCompanion
          state="loading"
          material="mist"
          size={mascotSize}
          decorative
          className="koim-loader-mascot"
        />
      </div>
      {text && (
        <p className="koim-loader-text">
          <span className="koim-loader-signal" aria-hidden="true" />
          <span>{text}</span>
        </p>
      )}
    </div>
  );
}

export default KoimLoader;
