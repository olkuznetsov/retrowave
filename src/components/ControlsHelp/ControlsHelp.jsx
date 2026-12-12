import styles from './ControlsHelp.module.css';
import { t } from '../../i18n';
import { hasRewind } from '../../data/consoles';

// EmulatorJS's default keyboard map (RetroPad): arrows, Z = A, X = B, A = X, S = Y, Q/E = L/R, Tab/R = L2/R2,
// Enter = Start, V = Select. Each console's buttons named the way its own pad labels them.
const FACE = {
  ps1: [['✕', 'X'], ['○', 'Z'], ['□', 'S'], ['△', 'A'], ['L1 / R1', 'Q / E'], ['L2 / R2', 'Tab / R']],
  snes: [['A', 'Z'], ['B', 'X'], ['X', 'A'], ['Y', 'S'], ['L / R', 'Q / E']],
  gba: [['A', 'Z'], ['B', 'X'], ['L / R', 'Q / E']],
  nds: [['A', 'Z'], ['B', 'X'], ['X', 'A'], ['Y', 'S'], ['L / R', 'Q / E']],
  n64: [['A', 'X'], ['B', 'S'], ['Z', 'Tab'], ['L / R', 'Q / E']],
  genesis: [['A', 'S'], ['B', 'X'], ['C', 'Z']],
};
const DEFAULT_FACE = [['A', 'Z'], ['B', 'X']];

export default function ControlsHelp({ consoleData, onClose }) {
  const face = FACE[consoleData.id] || DEFAULT_FACE;
  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div className={styles.panel} role="dialog" aria-label={t('Controls')} onClick={(e) => e.stopPropagation()}>
        <button type="button" className={styles.close} onClick={onClose} aria-label={t('Close')}>✕</button>
        <h2>{t('Controls')} · {consoleData.shortName}</h2>

        <div className={styles.cols}>
          <section>
            <h3>{t('Keyboard')}</h3>
            <table>
              <tbody>
                <tr><td>{t('D-pad')}</td><td><kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd></td></tr>
                {face.map(([button, key]) => (
                  <tr key={button}><td>{button}</td><td>{key.split(' / ').map((k, i) => <span key={k}>{i > 0 && ' / '}<kbd>{k}</kbd></span>)}</td></tr>
                ))}
                <tr><td>Start</td><td><kbd>Enter</kbd></td></tr>
                <tr><td>Select</td><td><kbd>V</kbd></td></tr>
                {hasRewind(consoleData.id) && <tr><td>{t('Rewind')}</td><td>{t('hold')} <kbd>Backspace</kbd></td></tr>}
              </tbody>
            </table>
          </section>

          <section>
            <h3>{t('Gamepad')}</h3>
            <p>{t('Plug it in (or pair it) and press any button — the indicator at the bottom turns green.')}</p>
            <h3>{t('Saving')}</h3>
            <p>{t('Move the mouse over the game to show the menu bar:')} <b>{t('Save State')}</b> {t('and')} <b>{t('Load State')}</b> {t('are the disk icons.')}{' '}
              {t("Saves stay on this device, and in the cloud when you're signed in. In-game saves (memory card) are kept too.")}</p>
            <h3>{t('More')}</h3>
            <p>{t('Remap keys and buttons with the gamepad icon in that bar. Fullscreen is there too.')} <kbd>Esc</kbd> {t('leaves the game.')}</p>
            <p>{t('The CRT button at the top makes the picture look like an old TV.')}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
