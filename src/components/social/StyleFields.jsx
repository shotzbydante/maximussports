/**
 * The look picker for "Called It" slides: a background colour (Maximus
 * palette or any colour), a text colour for the records and wins (paired with
 * the background, a preset that reads well on it, or any colour) and the
 * mascot. Controlled: value { theme, mascot, ink }, onChange.
 */
import { INKS, MASCOTS, MASCOT_KEYS, THEMES, THEME_KEYS, inkIsFaint, inkOptions, palette } from '../../features/social/calledItStyle';
import styles from './StyleFields.module.css';

const HEX = /^#[0-9a-fA-F]{6}$/;

export default function StyleFields({ value, onChange, name = 'look' }) {
  const theme = value?.theme ?? 'midnight';
  const mascot = value?.mascot ?? '3d';
  const ink = value?.ink ?? 'auto';
  const custom = HEX.test(theme);
  const customInk = HEX.test(ink);
  const set = (patch) => onChange({ theme, mascot, ink, ...patch });
  // A new background keeps the chosen text colour only if it still reads on it.
  const setTheme = (t) => set({ theme: t, ink: ink !== 'auto' && inkIsFaint(t, ink) ? 'auto' : ink });
  const pairs = inkOptions(theme);
  const shown = ink !== 'auto' && !customInk && !pairs.includes(ink) ? [...pairs, ink] : pairs;
  const paired = palette(theme).units;
  const bg = THEMES[theme] ? `linear-gradient(160deg, ${THEMES[theme].top}, ${THEMES[theme].bottom})` : theme;
  return (
    <div className={styles.wrap}>
      <fieldset className={styles.set}>
        <legend className={styles.legend}>Background</legend>
        <div className={styles.options}>
          {THEME_KEYS.map((k) => (
            <label key={k} className={`${styles.option} ${theme === k ? styles.on : ''}`}>
              <input type="radio" name={`${name}-theme`} value={k} checked={theme === k} onChange={() => setTheme(k)} className={styles.sr} />
              <span className={styles.dot} style={{ background: `linear-gradient(160deg, ${THEMES[k].top}, ${THEMES[k].bottom})` }} aria-hidden="true" />
              {THEMES[k].label}
            </label>
          ))}
          <label className={`${styles.option} ${custom ? styles.on : ''}`}>
            <input
              type="color"
              value={custom ? theme : '#0f766e'}
              onChange={(e) => setTheme(e.target.value)}
              className={styles.picker}
              aria-label="Any background colour"
            />
            {custom ? theme.toUpperCase() : 'Any colour'}
          </label>
        </div>
      </fieldset>
      <fieldset className={styles.set}>
        <legend className={styles.legend}>Text colour <span className={styles.hint}>records, wins and units</span></legend>
        <div className={styles.options}>
          <label className={`${styles.option} ${ink === 'auto' ? styles.on : ''}`}>
            <input type="radio" name={`${name}-ink`} value="auto" checked={ink === 'auto'} onChange={() => set({ ink: 'auto' })} className={styles.sr} />
            <span className={styles.ink} style={{ background: bg, color: paired }} aria-hidden="true">Aa</span>
            Paired
          </label>
          {shown.map((k) => (
            <label key={k} className={`${styles.option} ${ink === k ? styles.on : ''}`}>
              <input type="radio" name={`${name}-ink`} value={k} checked={ink === k} onChange={() => set({ ink: k })} className={styles.sr} />
              <span className={styles.ink} style={{ background: bg, color: INKS[k].hex }} aria-hidden="true">Aa</span>
              {INKS[k].label}
            </label>
          ))}
          <label className={`${styles.option} ${customInk ? styles.on : ''}`}>
            <input
              type="color"
              value={customInk ? ink : paired.startsWith('#') ? paired : '#166534'}
              onChange={(e) => set({ ink: e.target.value })}
              className={styles.picker}
              aria-label="Any text colour"
            />
            {customInk ? ink.toUpperCase() : 'Any colour'}
          </label>
        </div>
        {ink !== 'auto' && inkIsFaint(theme, ink) && <p className={styles.warn}>This text colour is hard to read on this background.</p>}
      </fieldset>
      <fieldset className={styles.set}>
        <legend className={styles.legend}>Mascot</legend>
        <div className={styles.options}>
          {MASCOT_KEYS.map((k) => (
            <label key={k} className={`${styles.option} ${mascot === k ? styles.on : ''}`}>
              <input type="radio" name={`${name}-mascot`} value={k} checked={mascot === k} onChange={() => set({ mascot: k })} className={styles.sr} />
              {MASCOTS[k].label}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
