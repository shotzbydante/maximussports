/**
 * The look picker for "Called It" slides: a theme colour (Maximus palette or
 * any colour) and the mascot. Controlled: value { theme, mascot }, onChange.
 */
import { MASCOTS, MASCOT_KEYS, THEMES, THEME_KEYS } from '../../features/social/calledItStyle';
import styles from './StyleFields.module.css';

const HEX = /^#[0-9a-fA-F]{6}$/;

export default function StyleFields({ value, onChange, name = 'look' }) {
  const theme = value?.theme ?? 'midnight';
  const mascot = value?.mascot ?? '3d';
  const custom = HEX.test(theme);
  return (
    <div className={styles.wrap}>
      <fieldset className={styles.set}>
        <legend className={styles.legend}>Colour</legend>
        <div className={styles.options}>
          {THEME_KEYS.map((k) => (
            <label key={k} className={`${styles.option} ${theme === k ? styles.on : ''}`}>
              <input type="radio" name={`${name}-theme`} value={k} checked={theme === k} onChange={() => onChange({ theme: k, mascot })} className={styles.sr} />
              <span className={styles.dot} style={{ background: `linear-gradient(160deg, ${THEMES[k].top}, ${THEMES[k].bottom})` }} aria-hidden="true" />
              {THEMES[k].label}
            </label>
          ))}
          <label className={`${styles.option} ${custom ? styles.on : ''}`}>
            <input
              type="color"
              value={custom ? theme : '#0f766e'}
              onChange={(e) => onChange({ theme: e.target.value, mascot })}
              className={styles.picker}
              aria-label="Any colour"
            />
            {custom ? theme.toUpperCase() : 'Any colour'}
          </label>
        </div>
      </fieldset>
      <fieldset className={styles.set}>
        <legend className={styles.legend}>Mascot</legend>
        <div className={styles.options}>
          {MASCOT_KEYS.map((k) => (
            <label key={k} className={`${styles.option} ${mascot === k ? styles.on : ''}`}>
              <input type="radio" name={`${name}-mascot`} value={k} checked={mascot === k} onChange={() => onChange({ theme, mascot: k })} className={styles.sr} />
              {MASCOTS[k].label}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

