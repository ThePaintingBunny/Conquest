/*
 * The main render
 *
 * render() redraws the board and every panel from the current state. It is called after every change.
 *
 * In this file: fitBoard(), BOARD_VIEW, boardRoom, boardMargin(), boardView(), revealIn(), render(),
 *   render0(), remotePending, uiBusyField(), renderRemote(), lobbySeen, lobbySig(), renderStatus(),
 *   drawBoard(), renderStrat(), RD_NET, RD_STATUS, RD_BOARD, RD_TURN, renderDiff()
 */

/* Fit the board to the screen: as tall as the space below the top bars allows (on wide screens only).
   When the bars above are very tall (tools opened), the board keeps a usable size and the page scrolls instead. */
/* on wide screens the game fits the window: the map is as large as the height allows, and when that makes it
   narrower than its column the whole page narrows with it, so the map, the side panel, the top row and the tools
   stay together instead of leaving gaps */
function fitBoard() {
  const b = $('board'),
    box = b && b.closest('.mapbox'),
    wrap = document.querySelector('.wrap');
  if (!b || !box || !wrap) return;
  b.style.maxHeight = '';
  b.style.width = '';
  box.style.width = '';
  wrap.style.maxWidth = '';
  const tools = $('tools');
  if (tools) tools.style.width = '';
  if (innerWidth <= 900 || box.offsetParent === null || !document.body.classList.contains('g-frame')) return;
  const vb = b.viewBox && b.viewBox.baseVal,
    ar = vb && vb.height ? vb.width / vb.height : 1.49;
  const dock = $('dock'),
    below =
      (tools && tools.offsetParent !== null ? tools.offsetHeight + 12 : 0) +
      (dock && !dock.hidden && dock.offsetParent !== null ? dock.offsetHeight + 12 : 0),
    top = box.getBoundingClientRect().top + scrollY,
    H = Math.max(300, Math.floor(innerHeight - top - below - 20)),
    W = box.getBoundingClientRect().width;
  b.style.maxHeight = H + 'px';
  /* never squeeze the map below a usable size: then the page scrolls instead */
  const w = Math.max(Math.min(W, dock && !dock.hidden ? 560 : 760), H * ar),
    extra = Math.floor(W - w);
  b.style.maxHeight = Math.floor(w / ar) + 'px';
  /* with the command dock under the table the column keeps its width (the dock needs it); the table sits centred */
  if (extra > 2 && !(dock && !dock.hidden))
    wrap.style.maxWidth = Math.floor(wrap.getBoundingClientRect().width - extra) + 'px';
}

addEventListener('resize', () => requestAnimationFrame(fitBoard));

/* the table with a thin frame, and room beyond the top and bottom edges for a regiment coming on, so the whole
   regiment and its name show where it enters. The room is sized for the deepest regiment still to come on, and
   only changes between activations, so the board never rescales while a regiment enters; once every regiment is on
   the table the table gets the whole space. */
const BOARD_VIEW = [160, 30, 524, 352];
let boardRoom = { key: '', m: 0 };

function boardMargin() {
  const waiting = (state && state.units ? state.units : []).filter(
    u => u.type !== 'marker' && !u.destroyed && !u.onTable
  );
  const key =
    state && state.step !== 'setup' && state.step !== 'review'
      ? (state.gid || 'g') + '|' + waiting.map(u => u.id).join(',')
      : '';
  if (!key) return 0;
  if (boardRoom.key !== key && !(act && act.entering)) {
    let d = 0;
    waiting.forEach(u => {
      try {
        d = Math.max(d, geom(u).d);
      } catch (e) {}
    });
    if (!d) {
      boardRoom = { key, m: 0 };
      return 0;
    }
    /* the regiment's depth beyond the edge, plus its name; the frame already gives about 1.4 inches */
    boardRoom = { key, m: Math.max(0, Math.min(9, d) + 2.8 - 1.4) * S };
  }
  return boardRoom.m;
}

function boardView() {
  const b = $('board');
  if (!b) return;
  const m = boardMargin(),
    v = [BOARD_VIEW[0], BOARD_VIEW[1] - m, BOARD_VIEW[2], BOARD_VIEW[3] + 2 * m]
      .map(n => +n.toFixed(1))
      .join(' ');
  if (b.getAttribute('viewBox') !== v) {
    b.setAttribute('viewBox', v);
    requestAnimationFrame(fitBoard);
  }
}

/* Bring something into view. Inside the side column (wide screens) only the column scrolls, never the page. */
function revealIn(el, block) {
  if (!el) return;
  const rc = el.closest && el.closest('.rcol');
  if (rc && innerWidth > 900) {
    const top = el.getBoundingClientRect().top - rc.getBoundingClientRect().top + rc.scrollTop - 6;
    rc.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  } else el.scrollIntoView({ behavior: 'smooth', block: block || 'nearest' });
}

/* Keep the board where it is on screen: when a redraw changes what sits above it (the test field's Conditions panel
   for the selected regiment, a banner, the turn bar), scroll by the same amount so the map does not jump away. */
function render() {
  const b = $('board'),
    r0 = b && b.getBoundingClientRect(),
    seen = r0 && r0.bottom > 0 && r0.top < innerHeight;
  render0();
  try {
    renderChain();
  } catch (e) {}
  try {
    renderActionBar();
  } catch (e) {}
  if (!seen) return;
  const d = b.getBoundingClientRect().top - r0.top;
  if (Math.abs(d) > 1) scrollBy({ top: d, behavior: 'instant' });
}

function render0() {
  requestAnimationFrame(fitBoard);
  if (!state) return;
  try {
    boardView();
  } catch (e) {
    console.error(e);
  }
  applyColors();
  bldUse(SBX() ? 'test' : spOppEditing() ? 'opp' : 'main');
  if (SBX()) {
    state.strategicHeld = true;
  }
  {
    const su = state.step === 'setup' && !mapEdit && !scenEdit;
    ['.main', '.roster', '#view-hint', '#last', '.score'].forEach(q => {
      const e = document.querySelector(q);
      if (e) e.hidden = su;
    });
  }
  drawBoard();
  renderStatus();
  renderArmies();
  renderCard();
  try {
    cardStrength();
    cbStepper();
  } catch (e) {}
  try {
    renderFacBox();
    renderFrStrip();
    renderOdTrk();
  } catch (err) {
    console.error(err);
  }
  try {
    renderMenu();
    renderPresence();
    presencePing();
  } catch (err) {
    console.error(err);
  }
  renderFormation();
  renderCharPanel();
  drawRuler();
  renderTurnbar();
  renderLegend();
  pushLive();
  renderStrat();
}

/* An update from the other player (or the lobby) redraws the page; a dropdown that is open at that moment would be
   closed and rebuilt under the cursor. While a dropdown or a text field is in use, the redraw waits until the player
   leaves it. */
let remotePending = false;
function uiBusyField() {
  const a = document.activeElement;
  return a &&
    (a.tagName === 'SELECT' ||
      (a.tagName === 'INPUT' && /^(text|search|number)$/.test(a.type)) ||
      a.tagName === 'TEXTAREA')
    ? a
    : null;
}
function renderRemote(fn) {
  fn = fn || render;
  const a = uiBusyField();
  if (!a) {
    remotePending = false;
    fn();
    return;
  }
  if (remotePending) return;
  remotePending = true;
  const go = () => {
    a.removeEventListener('blur', go);
    a.removeEventListener('change', later);
    if (!remotePending) return;
    remotePending = false;
    /* whatever came in meanwhile is redrawn in full */
    setTimeout(render, 0);
  };
  /* a choice made in the dropdown: redraw just after its own handler ran */
  const later = () => setTimeout(go, 50);
  a.addEventListener('blur', go);
  a.addEventListener('change', later);
}

/* who is in the lobby, without the ping times (online or not is what matters) */
let lobbySeen = '';
function lobbySig() {
  const now = Date.now();
  return JSON.stringify(
    Object.keys(lobby || {})
      .sort()
      .map(k => {
        const v = lobby[k] || {};
        return [k, v.n || '', v.seat || '', now - (+v.t || 0) < 25000, !!v.left];
      })
  );
}

/* ---- the parts of the page, so an update from the other player redraws only what it touched ---- */

/* round, score, phase and the last move above the board */
function renderStatus() {
  if (!state) return;
  $('phase').textContent = state.phase || '';
  {
    const r = $('vp-round');
    if (r)
      r.textContent = SBX()
        ? 'Test field'
        : state.round
          ? 'Round ' + state.round + (state.maxRounds ? ' of ' + state.maxRounds : '')
          : '';
  }
  $('vp-cs').textContent = (PN('cs') ? PN('cs') + ' · ' : '') + N('cs') + ' ' + (state.vp?.cs ?? 0);
  $('vp-nord').textContent = (PN('nord') ? PN('nord') + ' · ' : '') + N('nord') + ' ' + (state.vp?.nord ?? 0);
  $('h-cs').textContent = WHO('cs');
  $('h-nord').textContent = WHO('nord');
  $('last').innerHTML = '';
  const b = document.createElement('b');
  b.textContent = (state.lastTitle || 'Last move') + ': ';
  $('last').append(b, document.createTextNode(state.lastText || 'No moves yet.'));
  /* one line above the board; a click shows the whole message */
  if (!$('last').onclick) $('last').onclick = () => $('last').classList.toggle('open');
}

/* the table: terrain, zones, regiments and every overlay on it (no panels) */
function drawBoard() {
  if (!state) return;
  drawTerrain();
  drawZones();
  $('combat').classList.toggle('busy', aiBusy);
  const ug = $('units'),
    mg = $('moves'),
    rg = $('rings');
  ug.innerHTML = '';
  mg.innerHTML = '';
  rg.innerHTML = '';
  (state.moves || []).forEach(m => {
    const p = m.path || [];
    if (p.length < 2) return;
    el(
      'polyline',
      {
        points: p.map(q => px(q[0]) + ',' + py(q[1])).join(' '),
        fill: 'none',
        stroke: '#F3E6C4',
        'stroke-width': 2,
        'stroke-dasharray': '5 4',
        'marker-end': 'url(#ah)',
        opacity: 0.75
      },
      mg
    );
  });
  if (act && act.cur && act.cur.moving) {
    const c = act.cur;
    el(
      'circle',
      {
        cx: px(c.start.x),
        cy: py(c.start.y),
        r: c.budget * S,
        fill: '#F3E6C4',
        'fill-opacity': 0.08,
        stroke: '#F3E6C4',
        'stroke-width': 1,
        'stroke-dasharray': '3 4'
      },
      rg
    );
    el(
      'line',
      {
        x1: px(c.start.x),
        y1: py(c.start.y),
        x2: px(act.pose.x),
        y2: py(act.pose.y),
        stroke: '#E8C65A',
        'stroke-width': 1.6,
        'stroke-dasharray': '4 3'
      },
      rg
    );
  }
  try {
    drawThreatLayer(el('g', { id: 'thrg', 'pointer-events': 'none' }, rg));
    drawArcsLayer(el('g', { id: 'arcg', 'pointer-events': 'none' }, rg));
    drawSpellZone(el('g', { id: 'spellg', 'pointer-events': 'none' }, rg));
    const lg = el('g', { id: 'liveg', 'pointer-events': 'none' }, rg);
    drawRemoteOverlay(lg);
    drawActiveRing(lg);
  } catch (e) {
    console.error(e);
  }
  if (act && act.cur && act.cur.type === 'volley' && act.cur.stage === 'target') {
    try {
      drawVolleyZones(byId(act.id), rg);
    } catch (e) {
      console.error(e);
    }
  }
  if (
    act &&
    act.cur &&
    act.cur.type === 'charge' &&
    (act.cur.stage === 'target' || act.cur.stage === 'roll')
  ) {
    try {
      drawChargeZones(byId(act.id), rg);
    } catch (e) {
      console.error(e);
    }
  }
  if (act && act.actions.length) {
    const pts = [[act.actions[0].from.x, act.actions[0].from.y]].concat(
      act.actions.map(a => [a.to.x, a.to.y])
    );
    el(
      'polyline',
      {
        points: pts.map(q => px(q[0]) + ',' + py(q[1])).join(' '),
        fill: 'none',
        stroke: '#E8C65A',
        'stroke-width': 1.6,
        'stroke-dasharray': '4 3'
      },
      rg
    );
  }
  if (scenEdit) {
    /* the Scenario builder: its zones, markers and their points, no regiments */
    sbDraw(ug);
    return;
  }
  if (mapEdit) {
    /* the Map builder shows an empty table */
    $('zones').innerHTML = '';
    $('stones').innerHTML = '';
    zoneKey = '';
    return;
  }
  all()
    .filter(u => u.onTable)
    .forEach(u => drawUnit(u, ug));
  try {
    drawActivationMarkers(ug);
    supPickRedraw();
  } catch (e) {
    console.error(e);
  }
  setTimeout(() => {
    try {
      marchGhost();
    } catch (e) {}
  }, 0);
  if (act && act.cur && act.cur.type === 'charge' && act.cur.stage === 'target') {
    try {
      drawChargeNeeds(byId(act.id), ug);
    } catch (e) {
      console.error(e);
    }
  }
  if (cb && cb.split === 'plan') {
    try {
      drawSplit(el('g', { id: 'splitg', 'pointer-events': 'none' }, ug));
    } catch (e) {
      console.error(e);
    }
  }
  if (act && act.cur && act.cur.type === 'charge' && act.cur.stage === 'place') {
    try {
      drawChargeGhost(el('g', { id: 'cghost' }, ug));
    } catch (e) {
      console.error(e);
    }
  }
  /* moving a regiment closer than 1″ to an enemy: red outline */
  if (act && act.cur && act.cur.start && MOVE1.includes(act.cur.type)) {
    try {
      const e = near1(act.cur);
      if (e) {
        const gg = el('g', { 'pointer-events': 'none' }, rg);
        standsOf(byId(act.id)).forEach(s2 =>
          el(
            'polygon',
            {
              points: s2.poly.map(q => px(q[0]) + ',' + py(q[1])).join(' '),
              fill: 'none',
              stroke: '#E57373',
              'stroke-width': 2
            },
            gg
          )
        );
      }
    } catch (e) {
      console.error(e);
    }
  }
  if (act && act.cur && act.cur.type === 'volley' && act.cur.stage === 'target') {
    try {
      drawVolleyNeeds(byId(act.id), ug);
      const ts = act.cur.sel && byId(act.cur.sel);
      if (ts) {
        drawVolleyLines(byId(act.id), ts, rg, arcingOn(byId(act.id)));
        const gs = ug.querySelector('g[data-id="' + ts.id + '"]');
        if (gs) gs.classList.add('vsel');
      }
    } catch (e) {
      console.error(e);
    }
  }
}

/* the Strategic Stack box */
function renderStrat() {
  const held = !!PS().strategicHeld,
    used = PS().strategicUsedRound === state.round,
    notMine = PVP() && (state.turn !== HU || !seatSide());
  {
    const ss = $('strat-btn').closest('.sec');
    if (ss) ss.hidden = SBX() || !canStrat(ME);
  }
  $('strat-read').textContent = held ? '1 card held, face down' : 'Empty';
  $('strat-btn').disabled = held || used || !!act || notMine;
  $('strat-btn').title = held
    ? 'A card is already held'
    : used
      ? 'Already used this round'
      : act
        ? 'Finish the current activation first'
        : '';
}

/* which parts an update from the other player touches, by the fields that changed */
const RD_NET = ['cbj', 'cbBy', 'cbPose'];
const RD_STATUS = ['lastTitle', 'lastText', 'phase', 'updatedAt', 'updatedBy', 'lastReinf'],
  RD_BOARD = ['units', 'moves', 'terrain', 'zones'],
  RD_TURN = [
    'turn',
    'step',
    'round',
    'vp',
    'huStack',
    'aiStack',
    'ready',
    'picks',
    'first',
    'chooser',
    'reinfTurn',
    'strategicHeld',
    'strategicUsedRound',
    'huHeld',
    'huLastCard',
    'hammerUsed'
  ];
function renderDiff(prev) {
  if (!prev || !state || prev.step !== state.step || prev.mode !== state.mode) return renderRemote();
  const keys = new Set(Object.keys(prev).concat(Object.keys(state)));
  /* the combat steps travel in the log too; the combat panel draws them, not this */
  const K = [...keys].filter(
    k => !RD_NET.includes(k) && JSON.stringify(prev[k]) !== JSON.stringify(state[k])
  );
  if (!K.length) return;
  if (K.some(k => !RD_STATUS.includes(k) && !RD_BOARD.includes(k) && !RD_TURN.includes(k)))
    return renderRemote();
  renderStatus();
  const board = K.some(k => RD_BOARD.includes(k));
  if (board) {
    drawBoard();
    try {
      renderArmies();
    } catch (e) {}
  }
  /* the turn bar and the regiment card only when what they show changed */
  const flags = s =>
    JSON.stringify(
      (s.units || []).map(u => [
        u.id,
        !!u.activated,
        !!u.charActivated,
        !!u.onTable,
        !!u.destroyed,
        !!u.arriving
      ])
    );
  const unitOf = (s, id) => JSON.stringify((s.units || []).find(u => u.id === id) || null);
  const turnbar = K.some(k => RD_TURN.includes(k)) || (board && flags(prev) !== flags(state));
  const card =
    turnbar ||
    (board &&
      (selId || act) &&
      [selId, act && act.id].some(id => id && unitOf(prev, id) !== unitOf(state, id)));
  if (turnbar || card)
    renderRemote(() => {
      if (turnbar) renderTurnbar();
      if (card) {
        renderCard();
        try {
          cardStrength();
          renderFacBox();
        } catch (e) {}
      }
      renderStrat();
    });
}
