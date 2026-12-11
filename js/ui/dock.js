/*
 * Command dock
 *
 * A bar under the table while a regiment activates: on the left the regiment and how many actions it has left, in
 * the middle the actions it may take as tiles (or, while an action runs, that action's own controls), on the right
 * End activation and Undo (or Finish and Cancel). The side column keeps the regiment's profile, its Draw Events and
 * the actions done so far. The dock's buttons press the regiment card's own buttons, so each is wired in one place.
 * Number keys 1–9 start the action on that tile; Enter finishes the action, or ends the activation.
 *
 * In this file: DOCK_ICO, dockMine(), dockFree(), dockChar(), dockCharHome, dockCharPark(), dockOn(),
 *   dockTiles(), dockDraw(), dockDrawGroups(), dockDrawTile(), dockDrawUse(), dockDrawTiles(),
 *   dockBtn(), renderDock(), chBtn(), chCancel(), dockKeys(), dockBuilder()
 */

/* an icon for each kind of action */
const DOCK_ICO = {
  march: 'arrowR',
  fadv: 'arrowR',
  dtmarch: 'arrowR',
  soar: 'arrowR',
  sweep: 'arrowR',
  tloc: 'arrowR',
  charge: 'charge',
  clash: 'swords',
  xclash: 'swords',
  duel: 'swords',
  assassin: 'swords',
  reform: 'turn',
  creform: 'turn',
  xreform: 'turn',
  fluid: 'turn',
  hammer: 'turn',
  volley: 'target',
  xvolley: 'target',
  flame: 'target',
  aim: 'target',
  withdraw: 'back',
  leave: 'back',
  rally: 'banner',
  crally: 'banner',
  inspire: 'star',
  memory: 'spark',
  cast: 'spark',
  trample: 'spark'
};

/* is the activation running now ours to play (not the built-in opponent's, nor the other player's)? */
function dockMine() {
  if (!state || aiBusy) return false;
  if (SBX()) return true;
  return PVP() ? myTurnPvp() : state.turn === HU;
}

/* the dock can show something only outside the builders, the menu and replays */
function dockFree() {
  return (
    !mapEdit &&
    !scenEdit &&
    !document.body.classList.contains('mm-on') &&
    !document.body.classList.contains('replaying')
  );
}

/* the character whose own activation is running (ours), or null */
function dockChar() {
  const u = charAct && byId(charAct.id);
  return u && dockFree() && dockMine() ? u : null;
}

/* the character panel lives on the regiment card; while its activation runs it moves into the dock */
let dockCharHome = null;
function dockCharPark(into) {
  const box = $('c-char');
  if (!box) return;
  if (into) {
    if (box.parentNode === into) return;
    if (!dockCharHome) dockCharHome = { p: box.parentNode, n: box.nextSibling };
    into.append(box);
  } else if (dockCharHome && box.parentNode !== dockCharHome.p) {
    const { p, n } = dockCharHome;
    if (n && n.parentNode === p) p.insertBefore(box, n);
    else p.append(box);
  }
}

/* is the dock showing an activation (a regiment of ours is activating and is the one looked at)? */
function dockOn() {
  const u = act && byId(act.id);
  return (
    !!u &&
    dockMine() &&
    selId === act.id &&
    !mapEdit &&
    !scenEdit &&
    !document.body.classList.contains('mm-on') &&
    !document.body.classList.contains('replaying')
  );
}

/* the actions as tiles, numbered for the keys */
function dockTiles(u) {
  const box = bEl('div', { className: 'dk-tiles' });
  availableActions(u)
    .slice(0, 9)
    .forEach((a, i) => {
      const m = ACT[a.type] || { n: a.type, d: '' };
      let det = m.d;
      if (a.type === 'march') {
        const first = act.entering && !act.actions.some(x => x.type === 'march');
        det = `${(u.m || 0) + (first ? u.vanguard || 0 : 0)}″ · sideways and back at half`;
      }
      if (a.type === 'charge') det = `D6 + ${u.m}″`;
      const b = bEl('button', { type: 'button', className: 'dk-t' });
      b.disabled = !!a.why;
      b.title = a.why || m.d || '';
      b.dataset.key = String(i + 1);
      b.append(
        bEl('span', { className: 'dk-ti' }, [icon(DOCK_ICO[a.type] || 'spark', 18) || '']),
        bEl('span', { className: 'dk-tn', textContent: m.n + (a.free && !/^Free/i.test(m.n) ? ' (free)' : '') }),
        bEl('kbd', { textContent: String(i + 1) }),
        bEl('span', { className: 'dk-ts', textContent: a.why || det })
      );
      b.onclick = () => startAction(a.type);
      box.append(b);
    });
  return box;
}

/* step 1 of an activation: its Draw Events and the like (faction choices before the first action). Returns the
   choices as tiles' data, the notes of what resolved on its own, and the reminders to resolve by hand. */
function dockDraw(u) {
  const out = { items: [], notes: [], refs: [] };
  if (!act || act.entering || act.actions.length || act.cur || act.drawPast) return out;
  let items = [];
  try {
    items = frOptions(u).filter(it => it.kind !== 'any');
  } catch (e) {}
  let head = '';
  items.forEach(it => {
    if (it.head) head = it.head;
    else out.items.push(Object.assign({ group: head }, it));
  });
  const groups = [...new Set(out.items.map(it => it.group))];
  out.oneGroup = groups.length === 1 && groups[0] ? groups[0] : '';
  out.notes = (act.drawNotes || []).slice();
  const box = $('c-draw');
  if (box) box.querySelectorAll('.dn.ref').forEach(d => out.refs.push(d.textContent.replace(/^•\s*/, '')));
  return out;
}

/* the Draw Events as groups: a heading ("Monstrous Inspiration (Draw Event): share one Ideal Card…") with its
   options under it; a choice with no heading is a Draw Event on its own */
function dockDrawGroups(D) {
  const G = [];
  const split = t => {
    const m = String(t || '').match(/^(.+?)(?:\s*\((?:Draw Event|Draw)\))?\s*:\s*(.+)$/);
    return m ? [m[1], m[2]] : [String(t || ''), ''];
  };
  D.items.forEach(it => {
    /* a choice with no heading: "Bloom (1 Seed): …", "Bloom (2 Seeds): …" are one Draw Event with options */
    const [n0, d0] = it.group ? split(it.group) : split(it.label),
      base = it.group ? n0 : n0.replace(/\s*\([^)]*\)$/, ''),
      key = (it.group ? 'g:' : 'one:') + base;
    let g = G.find(x => x.key === key);
    if (!g) {
      g = { key, name: it.group ? n0 : n0, desc: d0, items: [], loose: !it.group, base };
      G.push(g);
    }
    g.items.push(it);
  });
  G.forEach(g => {
    if (g.loose && g.items.length > 1) {
      g.name = g.base;
      g.desc = '';
    }
  });
  return G;
}

/* a Draw Event tile; n numbers it for the keys */
function dockDrawTile(name, sub, n, why, cls) {
  const b = bEl('button', { type: 'button', className: 'dk-t' + (cls === 'pri' ? ' pri' : '') });
  b.disabled = !!why;
  b.title = why || name + (sub ? ': ' + sub : '');
  b.dataset.key = String(n);
  b.append(
    bEl('span', { className: 'dk-ti' }, [icon('spark', 18) || '']),
    bEl('span', { className: 'dk-tn', textContent: name }),
    bEl('kbd', { textContent: String(n) }),
    bEl('span', { className: 'dk-ts', textContent: why || sub })
  );
  return b;
}

function dockDrawUse(it) {
  act.drawOpen = null;
  Promise.resolve(it.fn())
    .then(() => render())
    .catch(() => toast('That could not be saved. Try again.'));
}

/* step 1: every Draw Event as a tile; one with options opens them as tiles after it is picked */
function dockDrawTiles(D) {
  const G = dockDrawGroups(D),
    open = act.drawOpen && G.find(g => g.key === act.drawOpen);
  if (!open) act.drawOpen = null;
  const wrap = bEl('div', { className: 'dk-drawbox' });
  if (open) {
    const bk = bEl('button', { type: 'button', className: 'btn ghost dk-back', textContent: '← All Draw Events' });
    bk.onclick = () => {
      act.drawOpen = null;
      render();
    };
    wrap.append(
      bEl('div', { className: 'dk-sh' }, [bk, bEl('strong', { textContent: open.name })]),
      open.desc ? bEl('div', { className: 'dk-dd', textContent: open.desc }) : ''
    );
    const box = bEl('div', { className: 'dk-tiles dk-draw' });
    open.items.slice(0, 9).forEach((it, i) => {
      const b = dockDrawTile(it.label, 'Use this option', i + 1, it.why, it.cls);
      b.onclick = () => !b.disabled && dockDrawUse(it);
      box.append(b);
    });
    wrap.append(box);
    return wrap;
  }
  const box = bEl('div', { className: 'dk-tiles dk-draw' });
  G.slice(0, 9).forEach((g, i) => {
    const one = g.items.length === 1,
      why = g.items.every(it => it.why) ? g.items[0].why : '';
    const sub = one
      ? g.loose
        ? g.desc || 'Use it now'
        : g.items[0].label + (g.desc ? ' · ' + g.desc : '')
      : g.items.length + ' options' + (g.desc ? ' · ' + g.desc : '');
    const b = dockDrawTile(g.name, sub, i + 1, why, g.items[0].cls);
    b.onclick = () => {
      if (b.disabled) return;
      if (one) dockDrawUse(g.items[0]);
      else {
        act.drawOpen = g.key;
        render();
      }
    };
    box.append(b);
  });
  wrap.append(box);
  return wrap;
}

/* a dock button that presses one of the regiment card's own buttons */
function dockBtn(id, text, cls, key) {
  const src = $(id),
    b = bEl('button', { type: 'button', className: 'btn ' + (cls || '') });
  b.append(document.createTextNode(text));
  if (key) b.append(bEl('kbd', { textContent: key }));
  b.disabled = !src || src.disabled;
  b.title = (src && src.title) || '';
  b.onclick = () => src && src.click();
  return b;
}

function renderDock() {
  const dock = $('dock'),
    main = $('dock-main'),
    who = $('dock-who');
  if (!dock || !main || !who) return;
  if (mapEdit || scenEdit) {
    dockBuilder();
    return;
  }
  const chU = dockChar();
  if (!chU) dockCharPark(null);
  const on = !chU && dockOn(),
    chg = $('c-chg'),
    ctl = $('c-ctl'),
    cur = $('c-cur'),
    running = on && !!act.cur;
  /* in a game the dock keeps its place under the table, so the table does not change size between activations */
  const game =
    on ||
    !!chU ||
    (!!state &&
      (tbInTop() || tfInPanel()) &&
      (state.step || 'activations') === 'activations' &&
      !mapEdit &&
      !scenEdit &&
      !document.body.classList.contains('mm-on') &&
      !document.body.classList.contains('replaying'));
  const was = !dock.hidden;
  dock.hidden = !game;
  document.body.classList.toggle('has-dock', on);
  document.body.classList.toggle('dk-char', !!chU);
  document.body.classList.toggle('dk-cur', running);
  if (!on) document.body.classList.remove('dk-draw', 'dk-panel');
  /* the running action's own controls come into the dock, and go back to the card afterwards */
  if (!running && cur && chg && chg.parentNode !== cur) {
    const read = $('c-meter') || $('c-cur-read');
    read.after(chg);
  }
  if (!running && cur && ctl && chg && ctl.parentNode !== cur) chg.after(ctl);
  let foot = dock.querySelector('.dk-foot');
  if (!foot) {
    foot = bEl('div', { className: 'dk-foot' });
    dock.append(foot);
  }
  who.innerHTML = '';
  [...main.children].forEach(
    k => !k.classList.contains('dk-ctl') && k !== chg && k.id !== 'c-char' && k.remove()
  );
  if (!running) {
    const row = main.querySelector('.dk-ctl');
    if (row) row.remove();
  }
  foot.innerHTML = '';
  if (!game) return;
  /* a character's own activation: its abilities, duels and spells in the middle, Pass and Cancel on the right */
  if (chU) {
    const cDraw = charDrawStep(chU),
      hasDraw = charDraws(chU).length > 0;
    who.append(
      bEl('div', { className: 'dk-k', textContent: 'Character activation' }),
      bEl('div', { className: 'dk-n', textContent: chU.charName }),
      bEl('div', { className: 'dk-c', textContent: 'with ' + (chU.short || chU.name) })
    );
    if (hasDraw) {
      const stp = (n, t, st) =>
        bEl('div', { className: 'dk-step ' + st }, [
          bEl('b', { textContent: st === 'ok' ? '✓' : String(n) }),
          bEl('span', { textContent: t })
        ]);
      who.append(
        bEl('div', { className: 'dk-steps' }, [stp(1, 'Draw Events', cDraw ? 'now' : 'ok'), stp(2, 'Action', cDraw ? '' : 'now')])
      );
    }
    dockCharPark(main);
    if (cDraw) {
      /* step 1: Skip (or, once one is used, Continue) on the right */
      const used = (charAct.used || []).length > 0;
      const go = bEl('button', { type: 'button', className: 'btn gold dk-go' });
      go.append(document.createTextNode(used ? 'Continue to the action' : 'Skip Draw Events'), bEl('kbd', { textContent: '↵' }));
      go.onclick = () => {
        charAct.drawPast = true;
        charAct.abOpen = null;
        render();
      };
      foot.append(go, chBtn('Cancel', 'ghost', chCancel));
      requestAnimationFrame(fitBoard);
      return;
    }
    if ((base(chU.id).effects || []).includes('Broken') && chU.onTable)
      foot.append(
        chBtn('Rally the regiment', '', () => {
          toast((chU.short || chU.name) + ' Rallies: it is no longer Broken.');
          charCommit(chU.id, { note: 'Rallied its regiment: no longer Broken.', rally: true });
        })
      );
    foot.append(
      chBtn('Pass (no action)', 'gold', () => charCommit(chU.id, { note: 'No action.' })),
      chBtn('Cancel', 'ghost', chCancel)
    );
    /* the dock grows with the spell tiles, so the table is fitted again */
    requestAnimationFrame(fitBoard);
    return;
  }
  if (!on) {
    const mine = state.turn === HU || SBX(),
      a = act && byId(act.id);
    who.append(
      bEl('div', {
        className: 'dk-k',
        textContent: (SBX() ? 'Test field · round ' : 'Round ') + (state.round || 1)
      }),
      bEl('div', {
        className: 'dk-n',
        textContent: a ? 'Activating' : SBX() ? 'Free play' : mine ? 'Your turn' : N(state.turn || AI) + '’ turn'
      })
    );
    const idle = bEl('div', { className: 'dk-idle' });
    if (a && !dockMine()) {
      idle.append(bEl('span', { textContent: N(a.side) + ' are activating ' + (a.short || a.name) + '.' }));
    } else if (a) {
      idle.append(bEl('span', { textContent: (a.short || a.name) + ' is activating.' }));
      const bk = bEl('button', { type: 'button', className: 'btn', textContent: 'Back to ' + (a.short || a.name) });
      bk.onclick = () => {
        selId = act.id;
        setTab('reg');
        render();
      };
      idle.append(bk);
    } else
      idle.append(
        bEl('span', {
          textContent: SBX()
            ? 'Click a regiment to activate it, or add regiments and terrain in the Field tab.'
            : mine
            ? 'Click the regiment whose card is up to start its activation.'
            : 'Waiting for ' + N(state.turn || AI) + ' to act.'
        })
      );
    main.append(idle);
    const lm = ($('last') && $('last').textContent) || '';
    if (lm && !/No moves yet/.test(lm))
      main.append(bEl('div', { className: 'dk-last', textContent: lm.replace(/^Last move:\s*/, ''), title: lm }));
    if (was !== game) requestAnimationFrame(fitBoard);
    return;
  }
  const u = byId(act.id),
    used = act.actions.filter(a => !a.free).length,
    left = Math.max(0, 2 - used);
  /* left: the regiment and its actions left */
  const pips = bEl('span', { className: 'dk-pips' });
  for (let i = 0; i < 2; i++) pips.append(bEl('i', { className: i < used ? 'on' : '' }));
  who.append(
    bEl('div', { className: 'dk-k', textContent: 'Activating' }),
    bEl('div', { className: 'dk-n', textContent: u.short || u.name }),
    u.charName ? bEl('div', { className: 'dk-c', textContent: '+ ' + u.charName }) : ''
  );
  const D = dockDraw(u),
    drawing = !running && (D.items.some(it => !it.why) || D.refs.length > 0);
  /* the steps of the activation: Draw Events, Actions, End */
  const stp = (n, t, st, extra) =>
    bEl('div', { className: 'dk-step ' + st }, [
      bEl('b', { textContent: st === 'ok' ? '✓' : String(n) }),
      bEl('span', { textContent: t }),
      extra || ''
    ]);
  who.append(
    bEl('div', { className: 'dk-steps' }, [
      stp(1, 'Draw Events', drawing ? 'now' : 'ok'),
      stp(2, 'Actions', drawing ? '' : left ? 'now' : 'ok', drawing ? '' : pips),
      stp(3, 'End', !drawing && !left ? 'now' : '')
    ])
  );
  /* middle: what to do now */
  const fight = cb && cb.type !== 'duel' && (cb.att === act.id || cb.tgt === act.id);
  document.body.classList.toggle('dk-draw', drawing);
  /* the side column still shows the activation panel when it holds something to do there: Draw Events, coming on
     to the table, a faction or formation choice, a warning, or a fight in progress */
  {
    const has = id => {
      const e = $(id);
      return !!e && !e.hidden && !!e.textContent.trim();
    };
    const panel = has('c-start') || has('c-form') || has('c-fac') || !!$('c-cbstep');
    document.body.classList.toggle('dk-panel', !!panel);
  }
  if (fight && running) {
    const go = bEl('button', { type: 'button', className: 'btn', textContent: 'Go to the dice' });
    go.onclick = () => {
      try {
        revealIn($('combat'), 'start');
      } catch (e) {}
    };
    main.append(bEl('div', { className: 'dk-note' }, [bEl('span', { textContent: 'Resolve the dice in the combat panel first.' }), go]));
  }
  if (fight && !running) {
    const go = bEl('button', { type: 'button', className: 'btn', textContent: 'Go to the dice' });
    go.onclick = () => {
      try {
        revealIn($('combat'), 'start');
      } catch (e) {}
    };
    main.append(
      bEl('div', { className: 'dk-msg' }, [
        bEl('strong', { textContent: 'Resolve the dice first' }),
        bEl('span', { textContent: 'The combat panel on the right is waiting for a roll.' }),
        go
      ])
    );
  } else if (running) {
    const c = act.cur,
      read = ($('c-cur-read') && $('c-cur-read').textContent) || '',
      k = c.moving ? curCost(act.pose) : null,
      pct = k && c.budget ? Math.min(100, (k.cost / c.budget) * 100) : 0;
    const head = bEl('div', { className: 'dk-run' }, [
      bEl('div', { className: 'dk-rh' }, [
        bEl('span', { className: 'dk-ti' }, [icon(DOCK_ICO[c.type] || 'spark', 18) || '']),
        bEl('strong', { textContent: (ACT[c.type] || { n: c.type }).n }),
        c.moving
          ? bEl('span', {
              className: 'dk-rm',
              textContent: k.cost.toFixed(1) + '″ of ' + c.budget + '″' + (c.roll != null ? ' · rolled ' + c.roll : '')
            })
          : ''
      ]),
      c.moving ? bEl('div', { className: 'dk-meter' }, [bEl('i', { style: 'width:' + pct + '%' })]) : '',
      !c.moving ? bEl('div', { className: 'dk-rt', textContent: read.replace(/^[^:]*:\s*/, '') }) : ''
    ]);
    main.prepend(head);
    /* the action's own controls, then turning and formation, in one row under its name */
    let row = main.querySelector('.dk-ctl');
    if (!row) {
      row = bEl('div', { className: 'dk-ctl' });
      main.append(row);
    }
    if (chg && chg.parentNode !== row) row.append(chg);
    if (ctl && ctl.parentNode !== row) row.append(ctl);
  } else if (drawing) {
    /* step 1: use a Draw Event, or carry on to the actions */
    const lines = D.notes.map(t => '✓ ' + t).concat(D.refs.map(t => '• ' + t));
    if (!act.drawOpen)
      main.append(
        bEl('div', { className: 'dk-sh' }, [
          bEl('strong', { textContent: 'Draw Events' }),
          bEl('span', {
            textContent: D.items.some(it => !it.why)
              ? 'pick one to use before the actions, or skip.'
              : 'check these, then continue to the actions.'
          })
        ])
      );
    if (lines.length)
      main.append(bEl('div', { className: 'dk-dn', textContent: lines.join('   '), title: lines.join('\n') }));
    if (D.items.length) main.append(dockDrawTiles(D));
  } else if (!left && !availableActions(u).some(a => !a.why)) {
    main.append(
      bEl('div', { className: 'dk-msg' }, [
        bEl('strong', { textContent: 'Both actions are used' }),
        bEl('span', { textContent: 'Press End activation to finish.' })
      ])
    );
  } else {
    if (!used && (act.drawNotes || []).length)
      main.append(
        bEl('div', { className: 'dk-dn', textContent: act.drawNotes.map(t => '✓ ' + t).join('   ') })
      );
    main.append(dockTiles(u));
  }
  /* right: finish the action, or the activation */
  if (running) {
    foot.append(dockBtn('done-act', 'Finish action', 'gold', '↵'), dockBtn('cancel-act', 'Cancel action', 'ghost'));
  } else if (drawing && !fight) {
    const go = bEl('button', { type: 'button', className: 'btn gold dk-go' });
    /* nothing used yet: skip the Draw Events; something used: carry on */
    go.append(
      document.createTextNode(D.notes.length ? 'Continue to actions' : 'Skip Draw Events'),
      bEl('kbd', { textContent: '↵' })
    );
    go.onclick = () => {
      act.drawPast = true;
      act.drawOpen = null;
      render();
    };
    foot.append(go, dockBtn('abort', 'Undo activation', 'ghost'));
  } else foot.append(dockBtn('end', 'End activation', 'gold', '↵'), dockBtn('abort', 'Undo activation', 'ghost'));
  if (was !== game) requestAnimationFrame(fitBoard);
}

/* the dock's buttons for a character's activation (they act directly: the panel's own buttons may not be drawn yet) */
function chBtn(text, cls, fn) {
  const b = bEl('button', { type: 'button', className: 'btn ' + (cls || ''), textContent: text });
  b.onclick = () => {
    b.disabled = true;
    fn();
  };
  return b;
}

function chCancel() {
  charAct = null;
  render();
}

/* number keys pick the action on that tile; Enter finishes the action, or ends the activation */
function dockKeys(ev) {
  if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat) return;
  /* a character's activation: number keys press its tiles, Enter skips its Draw Events */
  if (dockChar()) {
    const tg0 = ev.target;
    if (/INPUT|TEXTAREA|SELECT/.test(tg0.tagName) || tg0.isContentEditable) return;
    if (mmCurrent() || document.querySelector('dialog[open]') || $('roll-ask')) return;
    const b = /^[1-9]$/.test(ev.key)
      ? document.querySelector('#dock .dk-t[data-key="' + ev.key + '"]')
      : ev.key === 'Enter' && (!tg0 || tg0 === document.body)
        ? document.querySelector('#dock .dk-go')
        : null;
    if (b && !b.disabled) {
      ev.preventDefault();
      b.click();
    }
    return;
  }
  if (!dockOn()) return;
  const tg = ev.target;
  if (/INPUT|TEXTAREA|SELECT/.test(tg.tagName) || tg.isContentEditable) return;
  if (mmCurrent() || document.querySelector('dialog[open]') || $('roll-ask')) return;
  if (/^[1-9]$/.test(ev.key) && !act.cur) {
    const b = document.querySelector('#dock .dk-t[data-key="' + ev.key + '"]');
    if (b && !b.disabled) {
      ev.preventDefault();
      b.click();
    }
    return;
  }
  if (ev.key === 'Enter' && (!tg || tg === document.body || !/BUTTON|A/.test(tg.tagName))) {
    const fin = $('done-act'),
      end = $('end');
    const go = document.querySelector('#dock .dk-go');
    if (go && !act.cur) {
      ev.preventDefault();
      go.click();
      return;
    }
    if (act.cur && fin && !fin.disabled) {
      ev.preventDefault();
      fin.click();
    } else if (!act.cur && !cb && end && !end.disabled && !end.hidden) {
      ev.preventDefault();
      end.click();
    }
  }
}
document.addEventListener('keydown', dockKeys);

/* the map and scenario builders: the dock under the table says what the builder is doing */
function dockBuilder() {
  const dock = $('dock'),
    main = $('dock-main'),
    who = $('dock-who');
  if (!dock || !main || !who) return;
  document.body.classList.remove('has-dock', 'dk-cur', 'dk-draw', 'dk-panel', 'dk-char');
  dockCharPark(null);
  const was = !dock.hidden;
  dock.hidden = false;
  who.innerHTML = '';
  main.innerHTML = '';
  const foot = dock.querySelector('.dk-foot');
  if (foot) foot.remove();
  let mode = '';
  if (mapEdit) {
    const M = mapEdit;
    mode =
      M.tool === 'erase'
        ? 'Erasing'
        : M.tool === 'building'
          ? 'Placing · ' + ((typeof BVAR !== 'undefined' && BVAR[M.bv || 'house']) || {}).name
          : 'Painting · ' + TTYPES[M.type].name;
  } else {
    const t = scenEdit.tool;
    mode = t === 'select' ? 'Pick and move' : t === 'marker' ? 'Adding markers' : 'Adding zones';
  }
  who.append(
    bEl('div', { className: 'dk-k', textContent: mapEdit ? 'Map builder' : 'Scenario builder' }),
    bEl('div', { className: 'dk-n', textContent: mode })
  );
  let text = dockBuilder.text || '';
  if (scenEdit)
    text +=
      ' · ' +
      (scenEdit.tool === 'zone'
        ? 'Click where the centre of the objective zone goes.'
        : scenEdit.tool === 'marker'
          ? 'Click where the objective marker goes.'
          : 'Click a zone or marker to change it in the side panel; drag it to move it.');
  main.append(bEl('div', { className: 'dk-idle' }, [bEl('span', { textContent: text })]));
  if (!was) requestAnimationFrame(fitBoard);
}
