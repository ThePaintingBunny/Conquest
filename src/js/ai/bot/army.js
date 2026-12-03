/*
 * Built-in opponent: its army
 *
 * Builds a legal army for the built-in opponent with the army builder's own rules: characters with full
 * warbands (a Mainstay regiment the character can join first, then Mainstay and Restricted choices), checked
 * with the builder's warband and army checks, as close to the points limit as it gets. Several random tries;
 * the best one wins: full on points, and built to be on the table early (few Heavy regiments, which only arrive
 * from round 3), with enough regiments and regiments a sensible size (spare points buy extra stands).
 *
 * In this file: botKey(), botUsed(), botModTypes(), botPickOne(), botHeavy(), botHeavies(),
 *   botHeavyCap(), botGrowMax(), botGrow(), botArmyScore(), botArmyTry(), botArmy()
 */

/* what a row is, for counting repeats: its regiment, its Modular Command type, or its chariots */
function botKey(r) {
  return r.modular ? 'mod:' + r.modular.cmd : r.chariots ? 'chariots' : r.unit;
}

/* how many rows of that kind the army has already */
function botUsed(k) {
  return bld.wbs.reduce((n, w) => n + w.regs.filter(r => botKey(r) === k).length, 0);
}

/* Yoroni Modular Regiments of the character's own Role(s) ("Role: Ka, Chi, Sui or Fu."); any type if it names none */
function botModTypes(c) {
  const m = String((c && c.warband) || '').match(/Role:\s*([^.;]+)/),
    roles = m ? m[1].split(/,|\bor\b/).map(x => x.trim()).filter(Boolean) : [];
  const all = Object.keys(typeof MODULAR !== 'undefined' ? MODULAR : {});
  const own = all.filter(t => roles.includes(MODULAR[t].role));
  return own.length ? own : all;
}

function botPickOne(L) {
  return L[Math.floor(Math.random() * L.length)];
}

function botHeavy(r) {
  const names = r.chariots ? r.chariots : [r.unit || r.char];
  return names.some(n => /Heavy/.test((bldUnit(n) || {}).cls || ''));
}

/* Heavy regiments in the draft, a Monster character that fights on its own included */
function botHeavies() {
  return bld.wbs.reduce(
    (n, w) =>
      n +
      w.regs.filter(botHeavy).length +
      ((bldUnit(w.char) || {}).type === 'Monster' && botHeavy(w) ? 1 : 0),
    0
  );
}

/* Heavy regiments arrive from round 3 at the earliest: about one per 1000 points */
function botHeavyCap(pts) {
  return Math.max(1, Math.round(pts / 1000));
}

/* how many stands a regiment may grow to here: a few more than it comes with */
function botGrowMax(u) {
  const b = bldBase(u);
  return b >= 3 ? b + 3 : b + 1;
}

/* spend spare points on extra stands, the smallest regiments first; Heavies last */
function botGrow(pts) {
  for (let k = 0; k < 40; k++) {
    const left = pts - bldTotal();
    const rows = [];
    bld.wbs.forEach(w =>
      w.regs.forEach(r => {
        if (r.modular) {
          const t = r.modular.cmd,
            per = (MODULAR[t] || {}).pts || 999;
          if (modTotal(r.modular) >= 6 || per > left) return;
          rows.push({ w, r, mod: t, key: modTotal(r.modular) - 2 + Math.random() });
          return;
        }
        if (r.chariots) return;
        const u = bldUnit(r.unit);
        if (!u || !(u.extra > 0) || u.extra > left) return;
        if ((r.stands || bldBase(u)) >= botGrowMax(u)) return;
        rows.push({
          w,
          r,
          u,
          key: (r.stands || bldBase(u)) - bldBase(u) + (botHeavy(r) ? 2 : 0) + Math.random()
        });
      })
    );
    if (!rows.length) return;
    rows.sort((a, b) => a.key - b.key);
    const { w, r, u, mod } = rows[0];
    if (mod) {
      r.modular.counts[mod] = (+r.modular.counts[mod] || 0) + 1;
      if (wbProblems(w).length || modProblems(r.modular).length) {
        r.modular.counts[mod]--;
        return;
      }
      continue;
    }
    r.stands = (r.stands || bldBase(u)) + 1;
    if (wbProblems(w).length) {
      r.stands--;
      return;
    }
  }
}

/* how good a legal draft is: full on points, on the table early, enough regiments */
function botArmyScore(pts) {
  const regs = bld.wbs.flatMap(w => w.regs),
    n = regs.length,
    H = botHeavies();
  let s = bldTotal();
  s -= Math.max(0, H - botHeavyCap(pts)) * 150;
  s -= Math.max(0, Math.round(pts / 300) - n) * 60;
  /* variety: every copy of a regiment past the second costs */
  const seen = {};
  regs.forEach(r => (seen[botKey(r)] = (seen[botKey(r)] || 0) + 1));
  Object.values(seen).forEach(k => (s -= Math.max(0, k - 2) * 90));
  return s;
}

/* one random attempt; returns the draft or null */
function botArmyTry(fac, pts) {
  bld = { fac, wbs: [], warlord: 0, name: '' };
  if (fac === 'Spires' && typeof SECTS !== 'undefined') bld.sect = botPickOne(SECTS);
  const F = bldFac();
  if (!F) return null;
  const chars = F.units.filter(u => u.kind === 'char' && u.pts != null);
  const regPts = r => {
    try {
      return rowPts(r);
    } catch (e) {
      return 9999;
    }
  };
  for (let g = 0; g < 8; g++) {
    const left = pts - bldTotal();
    const cs = chars.filter(c => (c.pts || 0) < left - 60);
    if (!cs.length) break;
    let c = botPickOne(cs);
    /* a Heavy Monster character counts toward the Heavies too */
    if (c.type === 'Monster' && /Heavy/.test(c.cls || '') && botHeavies() >= botHeavyCap(pts)) {
      const alt = cs.filter(x => !(x.type === 'Monster' && /Heavy/.test(x.cls || '')));
      if (alt.length) c = botPickOne(alt);
    }
    const w = { char: c.name, regs: [], upg: [] };
    const cc = wcCourtChoices(c);
    if (cc) w.court = cc[0];
    if (prioryOf(c)) w.order = 'Crimson Tower';
    if (bld.fac === "W'adrhŭn" && !wadFixedCult(c)) w.cult = 'War';
    bld.wbs.push(w);
    for (let k = 0; k < 4; k++) {
      const ch = wbChoices(c, w);
      const main = ch.filter(q => q.cat === 'main'),
        res = ch.filter(q => q.cat === 'res');
      /* the row a choice makes: a Modular Regiment of the character's Role, 3 or 4 stands of one type */
      const mkRow = q => {
        if (q.modular) {
          const t = botPickOne(botModTypes(c));
          return { modular: { cmd: t, counts: { [t]: 3 + (Math.random() < 0.5 ? 1 : 0) } }, custom: [] };
        }
        return q.chariots
          ? { chariots: [q.chariots[0], q.chariots[0]], custom: [] }
          : { unit: q.unit, opts: [], stands: bldBase(bldUnit(q.unit)), custom: [] };
      };
      /* least-used kinds first, so the army is not one regiment over and over */
      const pool = (w.regs.length && Math.random() < 0.35 && res.length ? res : main)
        .map(q => ({ q, r: mkRow(q) }))
        .map(o => Object.assign(o, { k: botUsed(botKey(o.r)) + Math.random() * 1.5 }))
        .sort((a, b) => a.k - b.k);
      let added = false;
      for (const { r } of pool) {
        /* the first regiment is one the character can join */
        if (!w.regs.length && c.type !== 'Monster' && !joinable(w, r)) continue;
        /* not too many Heavies: they come on late and leave the early game to the enemy */
        if (botHeavy(r) && botHeavies() >= botHeavyCap(pts) && Math.random() < 0.9) continue;
        if (bldTotal() + regPts(r) > pts) continue;
        w.regs.push(r);
        if (w.joins == null && c.type !== 'Monster' && joinable(w, r)) w.joins = w.regs.length - 1;
        if (wbProblems(w).length) {
          w.regs.pop();
          continue;
        }
        added = true;
        break;
      }
      if (!added) break;
      /* stop short of a full warband sometimes, to leave points for other characters and extra stands */
      if (w.regs.length >= 2 && Math.random() < 0.25) break;
    }
    if (wbProblems(w).length || (!w.regs.length && c.type !== 'Monster')) bld.wbs.pop();
  }
  if (!bld.wbs.length) return null;
  /* the Warlord: the first character that may lead */
  for (let i = 0; i < bld.wbs.length; i++) {
    bld.warlord = i;
    if (!bldProblems().some(t => /Warlord/i.test(t))) break;
  }
  if (bldProblems().length) return null;
  const keep = JSON.stringify(bld);
  botGrow(pts);
  if (bldProblems().length) bld = JSON.parse(keep);
  return JSON.parse(JSON.stringify(bld));
}

/* a legal army for fac (any faction when empty) at about pts; returns a game list (as bldToList) or null */
function botArmy(fac, pts) {
  const keep = bld;
  let best = null;
  try {
    const facs = ENCY.filter(f => f.units.some(u => u.kind === 'char')).map(f => f.name);
    const F =
      (fac &&
        facs.find(
          n => enNorm(n) === enNorm(fac) || enNorm(n).includes(enNorm(fac)) || enNorm(fac).includes(enNorm(n))
        )) ||
      botPickOne(facs);
    for (let i = 0; i < 40; i++) {
      const d = botArmyTry(F, pts);
      if (!d) continue;
      bld = d;
      const t = botArmyScore(pts);
      if (!best || t > best.t) best = { t, d };
      if (t >= pts - 15) break;
    }
    if (!best) return null;
    bld = best.d;
    bld.name = F + ' (built-in opponent)';
    const L = bldToList();
    return L && L.units.length ? L : null;
  } finally {
    bld = keep;
  }
}
