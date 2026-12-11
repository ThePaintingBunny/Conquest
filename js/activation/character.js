/*
 * Character activations
 *
 * A character's own activation: committing its action and its panel.
 *
 * In this file: charCommit(), charAct, charActivate(), charDrawStep(), renderCharPanel()
 */

async function charCommit(id, extra) {
  extra = extra || {};
  const cUsed = (charAct && charAct.card) || null;
  charAct = null;
  actSnapClear('char');
  if (!db) {
    toast('The board is read-only in this view.');
    return;
  }
  const u = base(id);
  const note = window.prompt ? null : null;
  const units = (state.units || []).map(x => {
    let y = x;
    if (x.id === id)
      y = Object.assign({}, y, {
        charActivated: true,
        /* "Pass (no action)" is not an Action, for Die Fighting */
        charActedR:
          extra.note === 'No action.'
            ? y.charActedR === (state.round || 1)
              ? y.charActedR
              : 0
            : state.round || 1
      });
    /* the character's Rally: its regiment is no longer Broken, straight away */
    if (extra.rally && x.id === id)
      y = Object.assign({}, y, { effects: (y.effects || []).filter(e => e !== 'Broken') });
    if (extra.target && x.id === extra.target && extra.effect)
      y = Object.assign({}, y, { effects: (y.effects || []).concat([extra.effect]) });
    return y;
  });
  const cnote = $('note') && $('note').value.trim();
  if (cUsed && yCard(cUsed)) {
    const k = cardIdeal(cUsed),
      cm =
        k && (/Daimyo/.test(u.charName || '') ? (u.daimyoIdeal || 'Ka') === k : frRoles(u, true).includes(k));
    const i = units.findIndex(x => x.id === id);
    /* a character activated by its own Ideal passes the effect to the regiment it is attached to */
    if (cm && i >= 0 && !hasGrant(units[i], 'Ideal Card: ' + k) && k !== 'Fu') {
      units[i] = grantU(units[i], 'Ideal Card: ' + k, IDEAL[k][1], IDEAL[k][2] || null);
      extra.note = (
        (extra.note || '') +
        ' Ideal Card ' +
        k +
        ': ' +
        IDEAL[k][0] +
        ' for ' +
        (u.short || u.name) +
        '.'
      ).trim();
    }
  }
  const stkP =
    u.side === ME && Array.isArray(PS().huStack)
      ? {
          huStack: (() => {
            if (cUsed && yCard(cUsed)) {
              const i = PS().huStack.indexOf(cUsed);
              return PS().huStack.filter((c, j) => j !== i);
            }
            const own = 'c:' + id,
              used = cUsed && cUsed !== own && cUsed[0] === 'c' ? cUsed : own;
            return PS()
              .huStack.filter(c => c !== used)
              .map(c => (c === own ? used : c));
          })(),
          huLastCard: 'c:' + id
        }
      : {};
  if (PVP() && stkP.huStack) await savePS(stkP);
  const next = Object.assign(
    {},
    state,
    ovrMine() ? { ovr: Object.assign({}, state.ovr, { n: (+state.ovr.n || 1) - 1 }) } : {},
    PVP() ? {} : stkP,
    {
      units,
      moves: [],
      lastTitle: N(u.side) + ' · ' + u.charName,
      lastText:
        'The ' +
        u.charName +
        ' activated (attached to ' +
        u.name +
        ').' +
        (extra.note ? ' ' + extra.note : '') +
        (cnote ? ' Note: ' + cnote : ''),
      phase: 'Round ' + (state.round || 1) + ' · ' + u.charName + ' activated',
      updatedBy: u.side,
      updatedAt: Date.now()
    }
  );
  try {
    state = sanitize(next);
    stateSave(state, {
      k: 'character',
      a: {
        at: Date.now(),
        side: u.side,
        character: u.charName,
        unit: id,
        kind: 'character',
        spell: extra.spell || null,
        target: extra.target || null,
        rolls: extra.rolls || null,
        success: extra.success ?? null
      }
    });
    /* only its own regiment can follow as an Entourage, and only if that regiment has not activated yet */
    if (u.side === ME)
      toast(
        'The ' +
          u.charName +
          ' activated.' +
          (!u.activated && !noEntourage(u)
            ? ' If your next card is ' + (u.short || u.name) + '’s, it can follow now as its Entourage.'
            : '')
      );
    render();
  } catch (e) {
    toast('That could not be saved. Try again in a moment.');
  }
}

let charAct = null;

function charActivate(id, card) {
  if (PVP() && !myTurnPvp()) {
    toast('It is not your turn.');
    return;
  }
  actSnapSave('char', id);
  charAct = { id, spell: 0, target: null, rolls: null, card: card || null };
  selId = id;
  render();
}

/* is the character still at its Draw Events (it has some it can see, and none skipped or used past yet)? */
function charDrawStep(u) {
  return !!charAct && !charAct.drawPast && !charAct.acted && charDraws(u).length > 0;
}

function renderCharPanel() {
  const box = $('c-char');
  /* in the dock it shows whichever regiment is looked at; on the card only on its own regiment */
  if (!charAct || !byId(charAct.id) || (selId !== charAct.id && !box.closest('#dock') && !dockChar())) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.innerHTML = '';
  const u = byId(charAct.id),
    h = document.createElement('h3');
  h.textContent = u.charName + ' activation';
  box.appendChild(h);
  const sps = spellsOf(u, true),
    lvl = magicLevel(u, true),
    inDock = !!box.closest('#dock') || !!dockChar(),
    canCast = sps.length > 0 && !!lvl && !!u.onTable;
  /* in the dock: a Spellcasting tile, like a regiment's March; it opens the spells as tiles */
  if (inDock && charAct.view === 'spells' && !canCast) charAct.view = null;
  /* step 1 in the dock: the character's Draw Events, as tiles, before its action (Skip is in the dock's foot) */
  if (inDock && charDrawStep(u)) {
    if (!charAct.abOpen)
      box.append(
        bEl('div', { className: 'dk-sh' }, [
          bEl('strong', { textContent: 'Draw Events' }),
          bEl('span', { textContent: 'pick one to use before the action, or skip.' })
        ])
      );
    const g = charAbilTiles(u, charDraws(u), box);
    if (g) box.append(g);
    return;
  }
  const spellsView = inDock && charAct.view === 'spells';
  const abilActs = inDock ? chAbil(u).filter(a => a.kind === 'action') : [];
  if (inDock && !spellsView && charAct.abOpen && abilActs.some(a => a.n === charAct.abOpen)) {
    charAbilTiles(u, abilActs, box);
    return;
  }
  if (inDock && !spellsView && (abilActs.length || (sps.length && lvl))) {
    const t = bEl('div', { className: 'dk-tiles ch-tiles' });
    if (sps.length && lvl) {
      const b = bEl('button', { type: 'button', className: 'dk-t' }, [
        bEl('span', { className: 'dk-ti' }, [icon('spark', 18) || '']),
        bEl('span', { className: 'dk-tn', textContent: 'Spellcasting' }),
        bEl('span', {
          className: 'dk-ts',
          textContent: u.onTable
            ? 'Magic Level ' + lvl + ' · ' + sps.length + ' spell' + (sps.length === 1 ? '' : 's')
            : 'Not on the table yet'
        })
      ]);
      b.disabled = !u.onTable;
      b.title = u.onTable ? 'Uses the character’s action' : 'Not on the table yet, so no spells can be cast.';
      b.onclick = () => {
        charAct.view = 'spells';
        charAct.picked = null;
        charAct.target = null;
        charAct.rolls = null;
        render();
      };
      t.appendChild(b);
    }
    /* the abilities that use the character's action, as tiles beside Spellcasting */
    if (abilActs.length) {
      const g = charAbilTiles(u, abilActs, box, sps.length && lvl ? 1 : 0);
      if (g) [...g.children].forEach(c => t.appendChild(c));
    }
    box.appendChild(t);
  }
  if (!spellsView) {
    if (!inDock) charAbilBox(u, box);
    duelBox(u, box);
    supCharBox(u, box);
  }
  const row0 = document.createElement('div');
  row0.className = 'row ch-row';
  const pass = document.createElement('button');
  pass.type = 'button';
  pass.className = 'btn ghost';
  pass.id = 'ch-pass';
  pass.textContent = 'Pass (no action)';
  pass.onclick = () => charCommit(charAct.id, { note: 'No action.' });
  const cl = document.createElement('button');
  cl.type = 'button';
  cl.className = 'btn ghost';
  cl.id = 'ch-cancel';
  cl.textContent = 'Cancel';
  cl.onclick = () => charAbort();
  /* a Broken regiment: the character may use its action to Rally it */
  if ((base(charAct.id).effects || []).includes('Broken') && u.onTable) {
    const ra = document.createElement('button');
    ra.type = 'button';
    ra.className = 'btn';
    ra.id = 'ch-rally';
    ra.textContent = 'Rally the regiment';
    ra.title = 'Uses the character’s action: the regiment is no longer Broken, straight away.';
    ra.onclick = () => {
      toast((u.short || u.name) + ' Rallies: it is no longer Broken.');
      charCommit(charAct.id, { note: 'Rallied its regiment: no longer Broken.', rally: true });
    };
    row0.append(ra);
  }
  row0.append(pass, cl);
  if (inDock) {
    if (spellsView) {
      charAct.cast = charAct.cast || [];
      charAct.ui = 'tiles';
      charAct.onBack = () => {
        charAct.view = null;
        charAct.picked = null;
        render();
      };
      spellBox(box, u, true, charAct, res => srCharCast(res));
    } else if (!sps.length || !lvl)
      box.appendChild(
        ptext(
          chAbil(u).length
            ? 'No spells. Use an ability, or pass.'
            : 'No spells to cast. Challenge a Duel if an enemy character is in contact, or pass.'
        )
      );
    box.appendChild(row0);
    return;
  }
  charAct.ui = null;
  if (sps.length && lvl) {
    if (!u.onTable) {
      box.appendChild(ptext('Not on the table yet, so no spells can be cast.'));
      box.appendChild(row0);
      return;
    }
    const sh = document.createElement('p');
    sh.className = 'hint';
    sh.textContent = 'Spellcasting (uses the character’s action):';
    box.appendChild(sh);
    charAct.cast = charAct.cast || [];
    spellBox(box, u, true, charAct, res => srCharCast(res));
  } else
    box.appendChild(
      ptext(
        chAbil(u).length
          ? 'No spells. Use an ability above, or pass.'
          : 'This Character has no spells to cast. Challenge a Duel above if an enemy character is in contact, or pass.'
      )
    );
  box.appendChild(row0);
}
