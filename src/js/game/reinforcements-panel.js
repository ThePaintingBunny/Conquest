/*
 * Reinforcements panel
 *
 * The panel where the player picks which regiments arrive.
 *
 * In this file: rfName(), reinfPanel()
 */

/* a regiment's name, with its stands, the character who arrives with it and its upgrades */
function rfName(u) {
  return (u.short || u.name) + (regBrief(u) ? ' (' + regBrief(u) + ')' : '');
}

/* Reinforcement Phase: one panel per army with the dice, what they needed, who arrives and why; it waits for the player */
function reinfPanel(side, G, auto, noL, mine) {
  return new Promise(done => {
    bannerHide();
    let dg = $('rf-dlg');
    if (!dg) {
      dg = document.createElement('dialog');
      dg.id = 'rf-dlg';
      dg.setAttribute('aria-labelledby', 'rf-h');
      document.body.appendChild(dg);
      dg.addEventListener('cancel', e => e.preventDefault());
    }
    dg.className = 'en-dlg rf-dlg';
    dg.style.setProperty('--fac', facColor(N(side)));
    const R = state.round || 1;
    dg.innerHTML = '';
    dg.append(
      bEl('div', { className: 'rf-head' }, [
        bEl('div', { className: 'rf-k', textContent: 'Reinforcements · Round ' + R }),
        bEl('h2', { id: 'rf-h', textContent: N(side) }),
        bEl('p', {
          className: 'rf-sub',
          textContent:
            'Each regiment in reserve rolls one die, by weight class. A die that rolls the number shown or less lets one regiment of that class arrive.'
        })
      ])
    );
    const body = bEl('div', { className: 'rf-body' });
    dg.append(body);
    const picks = new Map(),
      need = [];
    const card = (title, extra) => {
      const c = bEl('section', { className: 'rf-card' });
      c.append(bEl('div', { className: 'rf-ch' }, [bEl('h3', { textContent: title })].concat(extra || [])));
      body.append(c);
      return c;
    };
    const row = (name, tag, cls) =>
      bEl('div', { className: 'rf-row' }, [
        bEl('span', { className: 'rf-nm', textContent: name }),
        tag ? bEl('span', { className: 'rf-tag ' + (cls || ''), textContent: tag }) : ''
      ]);
    if (auto.length) {
      const c = card('Arrive without a roll');
      auto.forEach(t => {
        const m = String(t).match(/^(.*?)\s+arrives(?:\s*\((.+)\))?\.?$/);
        c.append(m ? row(m[1], m[2] ? 'Arrives · ' + m[2] : 'Arrives', 'ok') : row(t, '', ''));
      });
    }
    G.forEach((g, gi) => {
      const n = g.units.length,
        succ = g.dice.filter(v => v <= g.need).length;
      const c = card(g.cls + ' regiments', [
        bEl('span', { className: 'rf-pill', textContent: 'succeeds on ' + g.need + ' or less' }),
        bEl('span', {
          className: 'rf-pill ' + (succ ? 'ok' : 'no'),
          textContent: succ + ' of ' + n + (succ >= n ? ' · all arrive' : !succ ? ' · none arrive' : ' arrive')
        })
      ]);
      const dr = bEl('div', { className: 'drow' });
      g.dice.forEach((v, i) =>
        dr.append(dieMini(v, v <= g.need ? 'hit' : 'miss', 'rf' + R + side + gi + '-' + i + '-' + v))
      );
      c.append(dr);
      g.notes.forEach(t => c.append(ptext(t)));
      if (succ >= n || !succ) {
        picks.set(g, succ ? g.units.slice() : []);
        g.units.forEach(u => c.append(row(rfName(u), succ ? 'Arrives' : 'Stays in reserve', succ ? 'ok' : 'no')));
      } else if (mine) {
        /* choose which ones arrive: click a regiment to pick it */
        const sel = new Set(),
          cnt = bEl('p', { className: 'rf-cnt' });
        const show = () =>
          (cnt.textContent =
            'Choose ' + succ + ' to arrive · ' + sel.size + ' of ' + succ + ' chosen' + (sel.size === succ ? ' ✓' : ''));
        need.push(() => sel.size === succ);
        c.append(cnt);
        g.units.forEach(u => {
          const b = bEl('button', { type: 'button', className: 'rf-row rf-pick' }, [
            bEl('span', { className: 'rf-box' }),
            bEl('span', { className: 'rf-nm', textContent: rfName(u) }),
            bEl('span', {
              className: 'rf-meta',
              textContent: (u.cls || '') + (u.points ? ' · ' + u.points + ' pts' : '')
            })
          ]);
          b.setAttribute('aria-pressed', 'false');
          b.onclick = () => {
            if (sel.has(u)) sel.delete(u);
            else {
              if (sel.size >= succ) {
                toast('Only ' + succ + ' can arrive. Untick one first.');
                return;
              }
              sel.add(u);
            }
            b.setAttribute('aria-pressed', String(sel.has(u)));
            picks.set(
              g,
              g.units.filter(x => sel.has(x))
            );
            show();
            upd();
          };
          c.append(b);
        });
        show();
        picks.set(g, []);
      } else {
        const pk = g.units
          .slice()
          .sort((a, b) => (+b.points || 0) - (+a.points || 0))
          .slice(0, succ);
        picks.set(g, pk);
        g.units.forEach(u =>
          c.append(row(rfName(u), pk.includes(u) ? 'Arrives · chosen' : 'Stays in reserve', pk.includes(u) ? 'ok' : 'no'))
        );
      }
    });
    if (noL.length) {
      /* grouped by when they may roll, instead of the same reason on every line */
      const c = card('Not yet');
      [
        ['Medium', 'Medium regiments roll from round 2', u => !/Heavy/.test(u.cls || '')],
        ['Heavy', 'Heavy regiments roll from round 3', u => /Heavy/.test(u.cls || '')]
      ].forEach(([k, t, f]) => {
        const L = noL.filter(f);
        if (!L.length) return;
        c.append(
          bEl('div', { className: 'rf-wait' }, [
            bEl('span', { className: 'rf-wt', textContent: t }),
            bEl('div', { className: 'rf-chips' }, L.map(u => bEl('span', { className: 'rf-chip', textContent: rfName(u) })))
          ])
        );
      });
    }
    const go = bEl('button', { type: 'button', className: 'btn gold' });
    const upd = () => {
      const ok = need.every(f => f());
      go.disabled = !ok;
      go.textContent = ok ? 'Continue' : 'Choose which regiments arrive';
    };
    go.onclick = () => {
      dg.close();
      done(picks);
    };
    upd();
    dg.append(bEl('div', { className: 'rf-foot' }, [go]));
    dg.showModal();
    try {
      go.focus();
    } catch (e) {}
  });
}
