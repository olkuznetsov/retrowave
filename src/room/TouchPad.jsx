import { useEffect, useRef } from 'react';
import styles from './TouchPad.module.css';

// On-screen buttons for a game on the room's TV: the player runs in a hidden frame, so its own buttons can't be touched.
// Numbers are RetroPad ids: 0 B · 1 Y · 2 Select · 3 Start · 4–7 up/down/left/right · 8 A · 9 X · 10 L · 11 R · 12 L2 · 13 R2
const TWO = [['B', 0, 1, 2], ['A', 8, 2, 1]]; // label, id, column, row
const DIAMOND = (n, e, s, w) => [[n[0], n[1], 2, 1], [w[0], w[1], 1, 2], [e[0], e[1], 3, 2], [s[0], s[1], 2, 3]];
const PADS = {
  nes: { face: TWO }, gb: { face: TWO }, gbc: { face: TWO }, gba: { face: TWO, top: [['L', 10], ['R', 11]] },
  snes: { face: DIAMOND(['X', 9], ['A', 8], ['B', 0], ['Y', 1]), top: [['L', 10], ['R', 11]] },
  genesis: { face: [['X', 10, 1, 1], ['Y', 9, 2, 1], ['Z', 11, 3, 1], ['A', 1, 1, 2], ['B', 0, 2, 2], ['C', 8, 3, 2]], mid: [['Mode', 2], ['Start', 3]] },
  ps1: { face: DIAMOND(['△', 9], ['○', 8], ['✕', 0], ['□', 1]), top: [['L1', 10], ['L2', 12], ['R2', 13], ['R1', 11]] },
};
const MID = [['Select', 2], ['Start', 3]];

export default function TouchPad({ consoleId, onInput }) {
  const pad = PADS[consoleId] || PADS.snes; const held = useRef(new Map()); const send = useRef(onInput);
  useEffect(() => { send.current = onInput; }, [onInput]);
  useEffect(() => { const h = held.current; return () => { h.forEach((ids) => ids.forEach((id) => send.current(id, 0))); h.clear(); }; }, []);

  // Every finger holds a set of buttons; a button goes up when its last finger leaves
  const hold = (finger, ids) => {
    const h = held.current; const before = new Set([...h.values()].flat());
    if (ids.length) h.set(finger, ids); else h.delete(finger);
    const now = new Set([...h.values()].flat());
    before.forEach((id) => { if (!now.has(id)) send.current(id, 0); }); now.forEach((id) => { if (!before.has(id)) send.current(id, 1); });
  };
  const press = (id) => ({
    onPointerDown: (e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.dataset.on = '1'; hold(e.pointerId, [id]); },
    onPointerUp: (e) => { delete e.currentTarget.dataset.on; hold(e.pointerId, []); }, onPointerCancel: (e) => { delete e.currentTarget.dataset.on; hold(e.pointerId, []); },
  });
  // The cross is one surface: slide the thumb between directions, corners give diagonals
  const steer = (e) => {
    const b = e.currentTarget.getBoundingClientRect(); const x = (e.clientX - b.left) / b.width - 0.5; const y = (e.clientY - b.top) / b.height - 0.5; const ids = [];
    if (Math.hypot(x, y) > 0.1) { if (y < 0 && -y > Math.abs(x) * 0.42) ids.push(4); if (y > 0 && y > Math.abs(x) * 0.42) ids.push(5); if (x < 0 && -x > Math.abs(y) * 0.42) ids.push(6); if (x > 0 && x > Math.abs(y) * 0.42) ids.push(7); }
    e.currentTarget.dataset.dir = ids.join(' '); hold(e.pointerId, ids);
  };
  const letGo = (e) => { e.currentTarget.dataset.dir = ''; hold(e.pointerId, []); };

  return (
    <div className={styles.pad} onContextMenu={(e) => e.preventDefault()}>
      {pad.top && <div className={styles.top}>{pad.top.map(([label, id]) => <button key={label} type="button" tabIndex={-1} {...press(id)}>{label}</button>)}</div>}
      <div className={styles.cross} data-dir="" role="group" aria-label="D-pad" onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); steer(e); }} onPointerMove={(e) => { if (held.current.has(e.pointerId) || e.buttons) steer(e); }} onPointerUp={letGo} onPointerCancel={letGo}>
        <i className={styles.up} /><i className={styles.down} /><i className={styles.left} /><i className={styles.right} />
      </div>
      <div className={styles.face}>{pad.face.map(([label, id, col, row]) => <button key={label} type="button" tabIndex={-1} style={{ gridColumn: col, gridRow: row }} {...press(id)}>{label}</button>)}</div>
      <div className={styles.mid}>{(pad.mid || MID).map(([label, id]) => <button key={label} type="button" tabIndex={-1} {...press(id)}>{label}</button>)}</div>
    </div>
  );
}
