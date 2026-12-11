/*
 * Undoing an activation
 *
 * Puts everything back as it was before the activation started.
 *
 * In this file: abort(), charAbort(), ACT_SNAP_KEY, actSnapRead(), actSnapSave(), actSnapClear(),
 *   actSnapRecover()
 */

/* Undo activation: everything the activation changed (Ideal Card, Chant, Draw Events, faction tokens...) goes back as it was */
function abort() {
  const sn = act && act.snap;
  actSnapClear('reg');
  act = null;
  cb = null;
  cbQueue = [];
  try {
    renderCombat();
  } catch (e) {}
  if (sn && (sn.units !== state.units || sn.fr !== (state.fr || null) || sn.sup !== (state.sup || null))) {
    putState({
      _undo: true,
      units: sn.units,
      fr: sn.fr,
      sup: sn.sup,
      lastTitle: 'Activation undone',
      lastText: 'The activation and the effects it gave were undone.'
    }).catch(() => {});
  } else render();
  toast('Activation undone.');
}

/* Cancel a character's activation: like Undo, whatever it did (Draw Events, abilities) goes back */
function charAbort() {
  charAct = null;
  const sn = actSnapRead();
  if (sn && sn.kind === 'char' && sn.gid === state.gid && sn.units && JSON.stringify(sn.units) !== JSON.stringify(state.units)) {
    actSnapClear('char');
    putState({
      _undo: true,
      units: sn.units,
      fr: sn.fr,
      sup: sn.sup,
      lastTitle: 'Activation undone',
      lastText: 'The character’s activation and the effects it gave were undone.'
    }).catch(() => {});
    return;
  }
  actSnapClear('char');
  render();
}

/* ---- an activation interrupted by a reload ----
   Moves, wounds and tokens are saved as they happen; "it has activated" only when the activation ends. So this
   device keeps the board as it was when the activation (or the built-in opponent's turn) started, and after a
   reload, or "Clear a stuck activation", puts it back: the regiment or character can activate again and nothing it
   did half-way stays. */
const ACT_SNAP_KEY = 'conquest-open-activation';

function actSnapRead() {
  try {
    return JSON.parse(localStorage.getItem(ACT_SNAP_KEY) || 'null');
  } catch (e) {
    return null;
  }
}

/* kind: 'reg' (a regiment), 'char' (a character), 'ai' (the built-in opponent's whole turn) */
function actSnapSave(kind, id) {
  if (!state || state.mode === 'test' || (typeof LOG !== 'undefined' && LOG.replay)) return;
  /* the opponent's turn keeps its own snapshot (from before its card was drawn) for everything in that turn */
  if (kind !== 'ai' && aiBusy) return;
  const u = base(id);
  try {
    localStorage.setItem(
      ACT_SNAP_KEY,
      JSON.stringify({
        gid: state.gid || '',
        round: state.round || 1,
        kind,
        id,
        name: u ? (kind === 'char' && u.charName ? 'The ' + u.charName : u.short || u.name) : '',
        at: Date.now(),
        units: state.units,
        fr: state.fr || null,
        sup: state.sup || null,
        aiStack: state.aiStack || null,
        turn: state.turn || null
      })
    );
  } catch (e) {}
}

/* the activation ended properly (saved, committed or undone): forget it; only the same kind clears it */
function actSnapClear(kind) {
  const s = actSnapRead();
  if (!s || (kind && s.kind !== kind)) return;
  try {
    localStorage.removeItem(ACT_SNAP_KEY);
  } catch (e) {}
}

async function actSnapRecover() {
  const s = actSnapRead();
  if (!s || !state || !Array.isArray(state.units)) return false;
  const drop = () => {
    try {
      localStorage.removeItem(ACT_SNAP_KEY);
    } catch (e) {}
    return false;
  };
  if (s.gid !== (state.gid || '') || s.round !== (state.round || 1) || state.step !== 'activations') return drop();
  if (act || charAct || cb) return false;
  const cur = base(s.id);
  /* it finished after all (the end was saved), or it is gone */
  if (s.kind === 'reg' && (!cur || cur.activated)) return drop();
  if (s.kind === 'char' && (!cur || cur.charActivated)) return drop();
  if (s.kind === 'ai' && PVP()) return drop();
  const same =
    JSON.stringify(s.units) === JSON.stringify(state.units) &&
    JSON.stringify(s.fr || null) === JSON.stringify(state.fr || null) &&
    (s.kind !== 'ai' || JSON.stringify(s.aiStack || null) === JSON.stringify(state.aiStack || null));
  drop();
  if (same) return false;
  const patch = {
    _undo: true,
    units: s.units,
    fr: s.fr,
    sup: s.sup,
    lastTitle: 'Activation reset',
    lastText:
      s.kind === 'ai'
        ? 'The page reloaded during ' + N(AI) + "' turn: everything that turn did is undone, and it plays again."
        : (s.name || 'A regiment') +
          ' had not finished its activation when the page reloaded: everything it did is undone, and it can activate again.'
  };
  if (s.kind === 'ai') Object.assign(patch, { aiStack: s.aiStack, turn: s.turn || AI });
  aiBusy = false;
  await putState(patch);
  toast(patch.lastText);
  return true;
}
