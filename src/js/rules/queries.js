/*
 * Rule queries
 *
 * Short questions asked all over the code: does this regiment have a Draw Event, an upgrade, Trample,
 * Phalanx; is it Animate; does its army have a rule.
 *
 * In this file: drawHas(), isDrawAb(), isUpgAb(), hasDraw(), drawVal(), bastionOf(), trampleX(),
 *   tramplePending(), frontFoes(), animate(), phalanx(), armyHas(), upgOf()
 */

/* does the regiment's army list entry name this Draw Event (they are listed apart from its special rules) */
function drawHas(u, name) {
  try {
    return ((frEncy(u) || {}).draw || []).some(d => String(d).startsWith(name));
  } catch (e) {
    return false;
  }
}

function isDrawAb(u, n, t) {
  const nm = String(n || ''),
    base = nm
      .replace(/^.*?:\s*/, '')
      .replace(/\s*\(.*$/, '')
      .trim()
      .toLowerCase();
  if (/^Draw Event/i.test(nm) || /^Draw Event/i.test(String(t || ''))) return true;
  try {
    const L = [];
    const e = frEncy(u);
    if (e && e.draw) L.push(...e.draw);
    if (u.charName) {
      const c = frEncy(u, u.charName);
      if (c && c.draw) L.push(...c.draw);
    }
    return L.some(
      d =>
        String(d)
          .toLowerCase()
          .replace(/\s*\(.*$/, '')
          .trim() === base
    );
  } catch (e) {
    return false;
  }
}

function isUpgAb(u, n) {
  const nm = String(n || '');
  if (/^The .+?:/.test(nm)) return true;
  const base = nm.replace(/\s*\(.*$/, '').trim();
  if (ITEMS[base]) return true;
  try {
    const f = UPG[frFac(u)];
    return !!(f && (f.list || []).some(x => x[1] === base));
  } catch (e) {
    return false;
  }
}

function hasDraw(u, re) {
  return (u.abilities || []).some(a => re.test(a[0])) || fx(u).some(x => re.test(x));
}

function drawVal(u, re) {
  let v = 0;
  (u.abilities || []).concat(fx(u).map(x => [x])).forEach(a => {
    const m = String(a[0]).match(re);
    if (m) v = Math.max(v, +m[1] || 0);
  });
  return v;
}

/* Bastion (X): the Draw Event (in its abilities or taken this activation) or a rule that grants it, such as the
   Praetorian Guard's Memory of Old "Bastion (+1)" or Ancestors' Blessing "Bastion (1)"; a "+X" adds to any other */
function bastionOf(u) {
  if (!u) return 0;
  let base = drawVal(u, /^Bastion\s*\((\d+)\)/),
    plus = 0;
  (RU(u) || []).concat(fx(u)).forEach(r => {
    const s = String(r);
    let m = s.match(/^Bastion\s*\(\+(\d+)\)/);
    if (m) plus = Math.max(plus, +m[1]);
    else if ((m = s.match(/^Bastion\s*\((\d+)\)/))) base = Math.max(base, +m[1]);
  });
  return base + plus;
}

function trampleX(u) {
  return Math.max(rx(RU(u), 'Trample'), u.char != null ? rx(u.charRules, 'Trample') : 0);
}

/* Trample still owed: the active regiment has it, has not used it and an enemy touches its front */
function tramplePending(u) {
  return (
    !!act &&
    !!u &&
    act.id === u.id &&
    !act.chargeFailed &&
    trampleX(u) > 0 &&
    !act.actions.some(a => a.type === 'trample') &&
    frontFoes(u).length > 0
  );
}

function frontFoes(u) {
  const uc = standsOf(u).filter(s => s.rank === 0);
  return engaged(u).filter(e => {
    const ec = corners(e);
    return (
      uc.some(s => polyDist(s.poly, ec) <= 0.35) &&
      corners(e)
        .concat([[e.x, e.y]])
        .some(p => arcOf(u, p) === 'front')
    );
  });
}

function animate(u) {
  return rh((u && u.rules) || [], 'Animate Vessel');
}

function phalanx(u) {
  return rh((u && u.rules) || [], 'Phalanx');
}

function armyHas(side, re) {
  return (state.army?.[side] || []).some(x => re.test(x));
}

function upgOf(u, re) {
  return (
    (u.abilities || []).some(a => re.test(String(a[0] || ''))) ||
    rh(u.charRules || [], re.source) ||
    (u.effects || []).some(e => re.test(e))
  );
}
