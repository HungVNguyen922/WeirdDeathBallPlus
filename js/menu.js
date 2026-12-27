// MENU - the Menu panel with three tabs: Game (AI players, 2v2, how specials are chosen, special picker, music, online), Players (online: who is on which team, host controls) and
// Controls (key bindings for every player, plus touch controls on a phone).
// It is opened from the Menu tile on Blue's wall (drawn in render/special-menu.js, clicked in input.js) or with Esc, and closed with the X, a click on the backdrop, or Esc.
// Pure page UI: the buttons inside it are the same ones input.js, music.js and net/client.js already find by id (ai0..ai3, mode2v2, music, online), so nothing else changes.
// Load after the other scripts (touch.js too), before main.js.
// DIALOG - an in-game replacement for confirm() / prompt(): a small card in the menu's look that is steered like the menu (arrows / WASD move between its buttons, Enter, Space or the
// grapple key press the lit one, Esc cancels, a text box keeps its own keys). gameDialog.ask({ title, text, ok, cancel, input, focus }) -> Promise: for a plain question true / false, with
// `input: { value, max, pattern }` the typed text (or null when cancelled). `focus: 'cancel'` starts on Cancel (use it for anything destructive).
const gameDialog = (() => {
    const css = document.createElement('style');
    css.textContent = '#gdlg{z-index:30}#gdlg .dialog{max-width:440px;width:100%;text-align:center;padding:16px 22px 20px}#gdlg h2{margin:0 0 8px;font:italic 800 26px/1.1 system-ui,sans-serif;color:#fff;text-shadow:-2px -2px 0 #000,2px -2px 0 #000,-2px 2px 0 #000,2px 2px 0 #000,0 3px 0 #000}' +
        '#gdlg p{margin:0 0 14px;color:#d8d2e8;font:600 15px/1.45 system-ui,sans-serif}#gdlg input{box-sizing:border-box;width:100%;margin:0 0 14px;padding:9px 12px;border-radius:12px;border:2px solid #4b2f7a;background:#12081f;color:#fff;font:700 16px system-ui,sans-serif;text-align:center}' +
        '#gdlg input:focus{outline:0;border-color:#42a5f5;box-shadow:0 0 0 2px rgba(66,165,245,.28)}#gdlg input.bad{border-color:#ef5350}#gdlg .btns{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}#gdlg .btns button{min-width:110px;font-size:15px}#gdlg .hint2{margin:12px 0 0;font:700 11px system-ui,sans-serif;letter-spacing:.06em;color:#98a2ad;text-transform:uppercase}';
    document.head.appendChild(css);
    const el = document.createElement('div');
    el.id = 'gdlg';
    el.className = 'overlay';
    el.hidden = true;
    el.innerHTML = '<div class="dialog" role="alertdialog" aria-modal="true"><h2></h2><p></p><input type="text" autocomplete="off" spellcheck="false" hidden><div class="btns"><button type="button" data-r="ok"></button><button type="button" data-r="cancel"></button></div><div class="hint2">Arrows move &middot; Enter picks &middot; Esc cancels</div></div>';
    document.body.appendChild(el);
    const [hEl, pEl, inEl, btns] = [el.querySelector('h2'), el.querySelector('p'), el.querySelector('input'), el.querySelector('.btns')];
    const okB = btns.querySelector('[data-r=ok]'), noB = btns.querySelector('[data-r=cancel]');
    let cur = null, prevFocus = null;
    const items = () => [inEl, okB, noB].filter(x => !x.hidden);
    function finish(yes) {
        if (!cur)
            return;
        const c = cur, v = inEl.value.trim();
        if (yes && c.opts.input && c.opts.input.pattern && !c.opts.input.pattern.test(v)) { // not a valid entry: stay open and say so
            inEl.classList.add('bad');
            inEl.focus();
            return;
        }
        cur = null;
        el.hidden = true;
        if (prevFocus && prevFocus.focus && document.contains(prevFocus))
            prevFocus.focus({ preventScroll: true });
        c.resolve(c.opts.input ? (yes ? v : null) : !!yes);
    }
    btns.addEventListener('click', e => { const b = e.target.closest('button'); if (b) finish(b.dataset.r === 'ok'); });
    el.addEventListener('click', e => { if (e.target === el) finish(false); }); // the dark backdrop cancels
    inEl.addEventListener('input', () => inEl.classList.remove('bad'));
    window.addEventListener('keydown', e => {
        if (!cur)
            return;
        e.stopImmediatePropagation(); // nothing behind the card (the menu, the game) hears any key while it is up
        const typing = document.activeElement === inEl;
        if (e.key === 'Escape') { e.preventDefault(); if (!e.repeat) finish(false); return; }
        if (e.key === 'Enter') {
            e.preventDefault();
            if (e.repeat) return;
            const a = document.activeElement;
            finish(typing ? true : a === noB ? false : a === okB ? true : true);
            return;
        }
        const dir = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1, Tab: e.shiftKey ? -1 : 1 }[e.key] || (!typing && ({ w: -1, a: -1, s: 1, d: 1 }[e.key.toLowerCase()])) || 0;
        if (typing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight'))
            return; // moving the caret
        if (dir) {
            e.preventDefault();
            const list = items(), i = list.indexOf(document.activeElement);
            list[(i + dir + list.length) % list.length].focus({ preventScroll: true });
            return;
        }
        const grapple = typeof keybinds !== 'undefined' && keybinds.map[0] && typeof keyToken === 'function' && keyToken(e) === keybinds.map[0].z;
        if (!typing && grapple && !e.repeat && document.activeElement && document.activeElement.tagName === 'BUTTON') {
            e.preventDefault();
            document.activeElement.click();
        }
    }, true);
    function ask(opts) {
        if (cur)
            finish(false);
        opts = opts || {};
        prevFocus = document.activeElement;
        hEl.textContent = opts.title || '';
        hEl.hidden = !opts.title;
        pEl.textContent = opts.text || '';
        pEl.hidden = !opts.text;
        okB.textContent = opts.ok || 'OK';
        noB.textContent = opts.cancel || 'Cancel';
        inEl.hidden = !opts.input;
        inEl.classList.remove('bad');
        if (opts.input) {
            inEl.value = opts.input.value || '';
            inEl.maxLength = opts.input.max || 60;
        }
        el.hidden = false;
        if (typeof touch !== 'undefined' && touch.releaseAll)
            touch.releaseAll();
        return new Promise(resolve => {
            cur = { opts, resolve };
            const f = opts.input ? inEl : opts.focus === 'cancel' ? noB : okB;
            f.focus({ preventScroll: true });
            if (opts.input)
                inEl.select();
        });
    }
    return { ask, isOpen: () => !!cur };
})();

const gameMenu = (() => {
    const menu = document.getElementById('menu'), canvas = document.getElementById('c'), pickEl = document.getElementById('specialpick'), pickBtn = document.getElementById('pickmode'), rosterEl = document.getElementById('roster');
    if (!menu)
        return { open() {}, close() {}, refresh() {}, isOpen: () => false };
    const pickTitle = pickBtn ? pickBtn.title : '';
    // ---- Controls tab: click a key, then press the new one. The bindings live in keybinds.js (remembered in this browser); this is only the table. ----
    // The capture listener is added first and in the capture phase, so while a key is being picked nothing else (the game, Esc closing the panel, the music key) sees the press.
    const keyTable = document.getElementById('keytable'), keyMsg = document.getElementById('keymsg'), keyReset = document.getElementById('keyreset'), keyHelp = keyMsg ? keyMsg.textContent : '';
    const SEAT_ROWS = [{ name: 'Blue', cls: 'pb' }, { name: 'Red', cls: 'pr' }, { name: 'Blue 2', cls: 'pb' }, { name: 'Red 2', cls: 'pr' }];
    let capturing = null; // { seat, action } while waiting for the new key
    const setKeyMsg = t => { if (keyMsg) keyMsg.textContent = t || keyHelp; };
    function renderKeys() {
        if (!keyTable)
            return;
        keyTable.textContent = '';
        SEAT_ROWS.forEach((r, seat) => {
            const tr = document.createElement('tr'), th = document.createElement('th');
            if (seat >= 2) { // the teammates' rows show in 2v2 only (input.js's setTeams toggles every .team2 element)
                tr.className = 'team2';
                tr.style.display = typeof teamSize !== 'undefined' && teamSize === 2 ? '' : 'none';
            }
            th.className = r.cls;
            th.textContent = r.name;
            tr.appendChild(th);
            for (const a of KEY_ACTIONS) {
                const td = document.createElement('td'), b = document.createElement('button'), on = !!capturing && capturing.seat === seat && capturing.action === a;
                b.type = 'button';
                b.className = 'keycell' + (on ? ' capturing' : '');
                b.textContent = on ? 'press…' : keyName(keybinds.map[seat][a]);
                b.title = KEY_ACTION_NAMES[a] + ' for ' + r.name + ': click, then press the new key';
                b.addEventListener('click', () => {
                    capturing = on ? null : { seat, action: a };
                    setKeyMsg('');
                    renderKeys();
                });
                td.appendChild(b);
                tr.appendChild(td);
            }
            keyTable.appendChild(tr);
        });
    }
    function stopCapture() {
        if (!capturing)
            return;
        capturing = null;
        setKeyMsg('');
        renderKeys();
    }
    window.addEventListener('keydown', e => {
        if (!capturing)
            return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.repeat)
            return;
        if (e.key === 'Escape')
            return stopCapture();
        const why = keyCheck(e);
        if (why)
            return setKeyMsg(why); // stay in capture mode so another key can be tried
        const { seat, action } = capturing;
        capturing = null;
        bindKey(seat, action, keyToken(e)); // (swaps with whoever had that key)
        setKeyMsg('');
        renderKeys();
    }, true);
    if (keyReset)
        keyReset.addEventListener('click', () => {
            capturing = null;
            resetKeybinds();
            renderKeys();
            setKeyMsg('Keys are back to the defaults.');
        });
    renderKeys();
    const tabs = [...menu.querySelectorAll('[role=tab]')], panels = [...menu.querySelectorAll('[data-panel]')];
    const isOpen = () => !menu.hidden;
    function showTab(name) {
        if (name !== 'controls')
            stopCapture();
        for (const t of tabs) {
            const on = t.dataset.tab === name;
            t.classList.toggle('on', on);
            t.setAttribute('aria-selected', on ? 'true' : 'false');
        }
        for (const p of panels)
            p.hidden = p.dataset.panel !== name;
        const ttl = document.getElementById('mtitle');
        if (ttl)
            ttl.textContent = ({ game: 'MENU', controls: 'CONTROLS', players: 'PLAYERS', moves: 'MOVES', skin: 'SKIN', account: 'ACCOUNT' })[name] || 'MENU';
    }
    // ---- keyboard / game-key navigation, like the campaign screens: arrows (or W A S D) move a highlight between the cards, Enter / Space / your Grapple key presses it, Esc closes ----
    const navDir = { ArrowUp: 'u', ArrowDown: 'd', ArrowLeft: 'l', ArrowRight: 'r', w: 'u', s: 'd', a: 'l', d: 'r' };
    const navList = () => [...menu.querySelectorAll('.dhead button, section:not([hidden]) :is(button, summary)')].filter(b => !b.disabled && b.getClientRects().length && !b.closest('[hidden]'));
    function navMove(cur, dir) {
        const list = navList();
        if (!cur || !list.includes(cur)) {
            const t = tabs.find(x => x.classList.contains('on')) || list[0];
            return t && t.focus();
        }
        const r = cur.getBoundingClientRect(), cx0 = r.left + r.width / 2, cy0 = r.top + r.height / 2;
        let best = null, bs = Infinity;
        for (const b of list) {
            if (b === cur)
                continue;
            const q = b.getBoundingClientRect(), dx = q.left + q.width / 2 - cx0, dy = q.top + q.height / 2 - cy0, sameRow = Math.abs(dy) < Math.min(r.height, q.height) * 0.6;
            let sc;
            if (dir === 'l' || dir === 'r') {
                if (!sameRow || dx * (dir === 'r' ? 1 : -1) <= 1)
                    continue;
                sc = Math.abs(dx);
            } else {
                if (sameRow || dy * (dir === 'd' ? 1 : -1) <= 0)
                    continue;
                sc = Math.abs(dy) * 4 + Math.abs(dx);
            }
            if (sc < bs) { bs = sc; best = b; }
        }
        if ((dir === 'l' || dir === 'r') && !best) { // nothing exactly beside it (the skin screen: a column of layer buttons next to a shorter column of slots): take the nearest one in that direction, not just the same row
            const inTabs = cur.closest('.dhead');
            for (const b of list) {
                if (b === cur || (!inTabs && b.closest('.dhead')))
                    continue;
                const q = b.getBoundingClientRect(), dx = q.left + q.width / 2 - cx0, dy = q.top + q.height / 2 - cy0;
                if (dx * (dir === 'r' ? 1 : -1) <= 1)
                    continue;
                const sc = Math.abs(dy) * 3 + Math.abs(dx);
                if (sc < bs) { bs = sc; best = b; }
            }
        }
        if (!best)
            return;
        best.focus();
        if (best.classList.contains('tab'))
            best.click(); // moving along the tab row switches the tab
    }
    // A toggle (or a slot, a skin shape...) redraws its panel, which throws away the highlighted button and sent the highlight back to the top. Remember where it was and put it on the nearest button once the redraw is done.
    let lastFocus = null;
    const remember = el => { if (el && el.tagName === 'BUTTON' && menu.contains(el)) { const r = el.getBoundingClientRect(); lastFocus = { id: el.id, x: r.left + r.width / 2, y: r.top + r.height / 2, text: el.textContent }; } };
    menu.addEventListener('focusin', e => remember(e.target));
    menu.addEventListener('click', e => remember(e.target.closest && e.target.closest('button')), true);
    let restoreQueued = false;
    new MutationObserver(() => {
        if (restoreQueued || menu.hidden || !lastFocus)
            return;
        restoreQueued = true;
        requestAnimationFrame(() => {
            restoreQueued = false;
            const a = document.activeElement;
            if (menu.hidden || !lastFocus || (a && a !== document.body && menu.contains(a) && a.getClientRects().length))
                return;                        // the highlight survived (or is somewhere else on purpose)
            const list = navList();
            if (!list.length)
                return;
            let pick = lastFocus.id && list.find(b => b.id === lastFocus.id);
            if (!pick) {
                let bd = Infinity;
                for (const b of list) {
                    const r = b.getBoundingClientRect(), d = Math.hypot(r.left + r.width / 2 - lastFocus.x, r.top + r.height / 2 - lastFocus.y) + (b.textContent === lastFocus.text ? -1000 : 0);
                    if (d < bd) { bd = d; pick = b; }
                }
            }
            if (pick)
                pick.focus({ preventScroll: true });
        });
    }).observe(menu, { childList: true, subtree: true });
    window.addEventListener('keydown', e => {
        if (menu.hidden || capturing || e.ctrlKey || e.metaKey || e.altKey)
            return;
        const t = e.target;
        if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName))
            return; // typing, sliders and drop-downs keep their own keys (Tab / Esc still leave them)
        const key = e.key.length === 1 ? e.key.toLowerCase() : e.key, dir = navDir[key];
        const grapple = typeof keybinds !== 'undefined' && keybinds.map[0] && keyToken(e) === keybinds.map[0].z;
        if (dir) {
            e.preventDefault();
            e.stopPropagation(); // (the game must not move your player behind the panel)
            if (!e.repeat || dir === 'u' || dir === 'd')
                navMove(document.activeElement && menu.contains(document.activeElement) ? document.activeElement : null, dir);
        } else if (grapple && !e.repeat && document.activeElement && menu.contains(document.activeElement) && document.activeElement.tagName === 'BUTTON') {
            e.preventDefault();
            e.stopPropagation();
            document.activeElement.click();
        }
    }, true);
    // "Specials" toggle: free swapping any time, or only on the pick screens (before the first point and after every 5th point). Online the server owns it (net.setFixed) and only the
    // host may change it; the label follows the game state, so it catches up a moment after the click.
    function labelPick() {
        if (!pickBtn || typeof pickFixed === 'undefined')
            return;
        pickBtn.textContent = 'Specials: ' + (pickFixed ? 'Pick screens' : 'Free swap');
        pickBtn.classList.toggle('on', pickFixed);
        const locked = net.on && !net.host; // online, only the host can change this
        pickBtn.disabled = locked || inFlex();
        pickBtn.title = locked ? 'Only the host (the player who created the room) can change this.' : pickTitle;
    }
    const twoBtn = document.getElementById('twomode'), twoTitle = twoBtn ? twoBtn.title : '';
    function labelTwo() {
        if (!twoBtn || typeof twoSpecials === 'undefined')
            return;
        twoBtn.textContent = 'Specials per player: ' + (twoSpecials ? '2' : '1');
        twoBtn.classList.toggle('on', twoSpecials);
        const locked = net.on && !net.host;
        twoBtn.disabled = locked;
        twoBtn.title = locked ? 'Only the host (the player who created the room) can change this.' : twoTitle;
        if (typeof touch !== 'undefined')
            touch.releaseAll(); // re-lays the touch bands for the new count
    }
    if (twoBtn)
        twoBtn.addEventListener('click', () => {
            if (net.on && !net.host)
                return;
            const want = !twoSpecials;
            if (net.on) {
                net.setTwoSpecials(want);
                setTimeout(() => { labelTwo(); renderPicker(); }, 300);
            } else {
                setTwoSpecials(want); // restarts the match
                labelTwo();
                renderPicker();
            }
        });
    // "Switch sides" toggle: teams trade sides every SWAP_EVERY points. Offline it is just a variable; online the server owns it, only the host may change it, and the label follows
    // the game state (it catches up a moment after the click).
    const swapBtn = document.getElementById('swapmode'), swapTitle = swapBtn ? swapBtn.title : '';
    function labelSwap() {
        if (!swapBtn || typeof swapOn === 'undefined')
            return;
        swapBtn.textContent = 'Switch sides: ' + (swapOn ? 'On' : 'Off');
        swapBtn.classList.toggle('on', swapOn);
        const locked = net.on && !net.host; // online, only the host can change this
        swapBtn.disabled = locked;
        swapBtn.title = locked ? 'Only the host (the player who created the room) can change this.' : swapTitle;
    }
    if (swapBtn)
        swapBtn.addEventListener('click', () => {
            if (net.on && !net.host)
                return;
            const want = !swapOn;
            if (net.on) {
                net.setSwap(want);
                setTimeout(labelSwap, 300);
            } else {
                setSwapMode(want); // restarts the match
                labelSwap();
                labelCont();
                labelStage();
            }
        });
    // "Continuous play" toggle: points do not end the round (see continuousRespawn in rules.js). Same rules as the side swap: offline a variable, online the host's room setting.
    const contBtn = document.getElementById('contmode'), contTitle = contBtn ? contBtn.title : '';
    function labelCont() {
        if (!contBtn || typeof continuousOn === 'undefined')
            return;
        contBtn.textContent = 'Continuous play: ' + (continuousOn ? 'On' : 'Off');
        contBtn.classList.toggle('on', continuousOn);
        const locked = net.on && !net.host;
        contBtn.disabled = locked;
        contBtn.title = locked ? 'Only the host (the player who created the room) can change this.' : contTitle;
    }
    if (contBtn)
        contBtn.addEventListener('click', () => {
            if (net.on && !net.host)
                return;
            const want = !continuousOn;
            if (net.on) {
                net.setContinuous(want);
                setTimeout(labelCont, 300);
            } else {
                setContinuousMode(want); // restarts the match
                labelCont();
                labelStage();
            }
        });
    // "Stage changes" toggle: the arena cycles through the stage augments (see game/stage.js). Same rules as Continuous play: offline a variable, online the host's room setting.
    const stageBtn = document.getElementById('stagemode'), stageTitle = stageBtn ? stageBtn.title : '';
    function labelStage() {
        if (!stageBtn || typeof stageOn === 'undefined')
            return;
        stageBtn.textContent = 'Stage changes: ' + (stageOn ? 'On' : 'Off');
        stageBtn.classList.toggle('on', stageOn);
        const locked = net.on && !net.host;
        stageBtn.disabled = locked;
        stageBtn.title = locked ? 'Only the host (the player who created the room) can change this.' : stageTitle;
    }
    if (stageBtn)
        stageBtn.addEventListener('click', () => {
            if (net.on && !net.host)
                return;
            const want = !stageOn;
            if (net.on) {
                net.setStageChanges(want);
                setTimeout(labelStage, 300);
            } else {
                setStageMode(want); // restarts the match
                labelStage();
            }
        });
    // Campaign button: solo run through the six bosses (game/campaign.js). Offline only; turning it off (or changing the match type) goes back to a normal match.
    const campBtn = document.getElementById('campaignmode'), campTitle = campBtn ? campBtn.title : '';
    function labelCamp() {
        if (!campBtn || typeof campaign === 'undefined')
            return;
        campBtn.textContent = campaign.on ? (rogueOn() ? `The Ascent: Act ${rogue.act + 1}` : `Campaign: Stage ${campaign.stage + 1}/${campaignStages().length}`) : campaignHome.on ? 'Campaign: Menu' : 'Campaign: Off';
        campBtn.classList.toggle('on', campaign.on || campaignHome.on);
        campBtn.disabled = !!net.on;
        campBtn.title = net.on ? 'The campaign is solo play: leave the online room first.' : campTitle;
    }
    if (campBtn)
        campBtn.addEventListener('click', () => {
            if (net.on)
                return;
            if (campaign.on) {
                gameDialog.ask({ title: rogueOn() ? 'Quit the run?' : 'Quit the campaign?', text: 'The run is lost.', ok: 'Quit', cancel: 'Keep playing', focus: 'cancel' }).then(yes => {
                    if (!yes)
                        return;
                    campaignStop(true);
                    labelCamp();
                    labelTwo();
                    labelSwap();
                    labelCont();
                    labelStage();
                    labelPick();
                });
                return;
            }
            else if (campaignHome.on)
                campaignHomeClose();
            else {
                campaignHomeOpen(); // the campaign has its own home screen: picking a run starts it
                close();
            }
            labelCamp();
            labelTwo();
            labelSwap();
            labelCont();
            labelStage();
            labelCamp();
            labelPick();
        });
    // Dungeon buttons: a co-op crawl (game/dungeon.js). Offline only; the second button picks how many local players, the third shows the map of the rooms visited.
    const dgBtn = document.getElementById('dungeonmode'), dgNum = document.getElementById('dungeonplayers'), dgMap = document.getElementById('dungeonmapbtn');
    let dgPlayers = 1;
    function labelDungeon() {
        if (!dgBtn)
            return;
        dgBtn.textContent = 'Dungeon: ' + (dungeonOn() ? 'On' : 'Off');
        dgBtn.classList.toggle('on', dungeonOn());
        dgBtn.disabled = !!(net.on && !net.host);
        if (dgNum) { dgNum.textContent = 'Dungeon players: ' + (dungeonOn() ? dungeon.n : dgPlayers); dgNum.disabled = !!net.on || dungeonOn(); dgNum.style.display = net.on ? 'none' : ''; }
        if (dgMap) dgMap.style.display = dungeonOn() ? '' : 'none';
    }
    if (dgNum)
        dgNum.addEventListener('click', () => { dgPlayers = dgPlayers % 4 + 1; labelDungeon(); });
    if (dgMap)
        dgMap.addEventListener('click', () => { close(); if (net.on) net.dungeonMap(); else dungeonToggleMap(); });
    if (dgBtn)
        dgBtn.addEventListener('click', () => {
            if (net.on) { // the host switches it for the whole room
                if (net.host) {
                    net.setDungeon(!dungeonOn());
                    setTimeout(labelDungeon, 300);
                    close();
                }
                return;
            }
            const relabel = () => { labelDungeon(); labelCamp(); labelTwo(); labelSwap(); labelCont(); labelStage(); labelPick(); labelFlex(); renderFlex(); };
            if (dungeonOn()) {
                gameDialog.ask({ title: 'Leave the dungeon?', text: 'The run is lost.', ok: 'Leave', cancel: 'Keep playing', focus: 'cancel' }).then(yes => {
                    if (!yes)
                        return;
                    dungeonStop(true);
                    relabel();
                });
                return;
            }
            if (typeof flex !== 'undefined')
                flex.on = false;
            dungeonStart(dgPlayers);
            relabel();
            close();
        });
    labelDungeon();
    // The 2v2 button: offline it toggles 2v2 against the AI (input.js keeps its label); online it is the room's 2v2 lobby switch, host only. The server restarts the match, and the
    // label follows the roster message, so it catches up a moment after the click.
    const teamBtn = document.getElementById('mode2v2');
    function labelTeams() {
        if (!teamBtn || !net.on)
            return;
        teamBtn.textContent = '2v2 lobby: ' + (net.lobby2v2 ? 'On' : 'Off');
        teamBtn.classList.toggle('on', !!net.lobby2v2);
        teamBtn.disabled = !net.host;
        teamBtn.title = net.host ? 'On: new players fill Blue, Red, Blue 2 and Red 2 automatically, and the match starts once all four seats are taken (restarts the match). Off: new players wait for you to place them.' : 'Only the host (the player who created the room) can change this.';
    }

    // The Flex button: enables you to get sandbox room making for solo and online play.
    const flexBtn = document.getElementById('flexmode'), flexEl = document.getElementById('flexsetup'), flexGroup = document.getElementById('flexgroup'), whoGroup = document.getElementById('whogroup');
    const inFlex = () => (net.on ? !!net.flex : flex.on);
    function labelFlex() {
        if (!flexBtn)
            return;
        flexBtn.textContent = 'Flex: ' + (inFlex() ? 'On' : 'Off');
        flexBtn.classList.toggle('on', inFlex());
        flexBtn.disabled = net.on && !net.host;
    }
    function renderFlex() { // offline: the four seats, each Blue / Red / Off and Human / AI
        const show = flex.on && !net.on;
        if (flexGroup) flexGroup.hidden = !show;
        if (whoGroup) whoGroup.style.display = show ? 'none' : '';
        if (!flexEl || !show)
            return;
        flexEl.textContent = '';
        flex.cfg.forEach((c, id) => {
            const row = document.createElement('div'), name = document.createElement('span');
            row.className = 'row';
            name.textContent = 'Player ' + (id + 1);
            name.style.cssText = 'font-weight:700;min-width:70px';
            row.appendChild(name);
            for (const [label, team, cls] of [['Blue', 0, 'blue'], ['Red', 1, 'red'], ['Off', -1, '']]) {
                const b = document.createElement('button');
                b.className = 'mode ' + cls + (c.team === team ? ' on' : '');
                b.textContent = label;
                b.addEventListener('click', () => { c.team = team; applyFlex(); renderFlex(); renderPicker(); });
                row.appendChild(b);
            }
            if (c.team >= 0) {
                const b = document.createElement('button');
                b.className = 'mode' + (c.ai ? ' on' : '');
                b.textContent = c.ai ? 'AI' : 'Human';
                b.addEventListener('click', () => { c.ai = !c.ai; applyFlex(); renderFlex(); renderPicker(); });
                row.appendChild(b);
            }
            flexEl.appendChild(row);
        });
    }
    if (flexBtn)
        flexBtn.addEventListener('click', () => {
            if (net.on) { if (net.host) net.setFlex(!net.flex); }
            else setFlex(!flex.on);
            setTimeout(() => { labelFlex(); labelPick(); renderFlex(); renderPicker(); renderRoster(); }, net.on ? 300 : 0);
            if (canvas) canvas.focus();
        });
    // "Ranked" toggle (online only): the host decides whether the match counts toward ratings. The label follows the roster message, so it catches up a moment after the click.
    const rankedBtn = document.getElementById('rankedmode');
    function labelRanked() {
        if (!rankedBtn)
            return;
        rankedBtn.style.display = net.on ? '' : 'none'; // there is no ranked play offline
        if (!net.on)
            return;
        rankedBtn.textContent = 'Ranked: ' + (net.ranked ? 'On' : 'Off');
        rankedBtn.classList.toggle('on', !!net.ranked);
        rankedBtn.disabled = !net.host;
        rankedBtn.title = net.host ? 'On: the match counts toward ratings (everyone seated must be signed in). Turning this on or off restarts the match.' : 'Only the host (the player who created the room) can change this.';
    }
    if (rankedBtn)
        rankedBtn.addEventListener('click', () => { if (net.on && net.host) net.setRanked(!net.ranked); });
        // Special ability picker: big buttons for every special. Online it drives your own seat. Offline it gets one row per human-controlled player in the match (Blue, Red), so
    // free-swap works from the menu without the keycaps on the wall; computer players always use Dash, and 2v2 teammates always use Dash, so they get no row.
    function labelLevel() { // online only the host sets the computer players' strength
        const sl = document.getElementById('ailevel');
        if (sl)
            sl.disabled = !!(net.on && !net.host);
    }
    function renderPicker() {
        if (!pickEl || typeof touch === 'undefined' || typeof SPECIALS === 'undefined')
            return;
        pickEl.textContent = '';
        if (typeof campaign !== 'undefined' && campaign.on) {
            pickEl.textContent = 'Your specials come from the campaign draft (the first before stage 1, the second before stage 3).';
            return;
        }
        if (pickFixed) {
            pickEl.textContent = 'Specials are chosen on the pick screens (before the first point and after every ' + PICK_EVERY + 'th point).';
            return;
        }
        const addRow = (parent, p, slot, label, color) => {
            const row = document.createElement('div'), name = document.createElement('span'), cur = slot ? ((net.on && net.pendingSpecial2) || p.special2) : ((net.on && net.pendingSpecial) || p.special);
            row.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;align-items:center;width:100%';
            name.textContent = label;
            name.style.cssText = 'font-weight:700;min-width:64px;color:' + color;
            row.appendChild(name);
            for (const s of SPECIALS) {
                const b = document.createElement('button');
                b.disabled = !!s.locked
                b.className = 'mode' + (s.id === cur ? ' on' : '');
                b.textContent = s.name.charAt(0) + s.name.slice(1).toLowerCase();
                b.addEventListener('click', () => {
                    if (net.on)
                        net.setSpecial(s.id, slot);
                    else
                        equipSpecial(p, slot, s.id);
                    renderPicker();
                });
                row.appendChild(b);
            }
            parent.appendChild(row);
        };
        if (net.on) {
            const seat = touch.seat(), p = seat >= 0 ? allPlayers[seat] : null;
            if (!p) {
                pickEl.textContent = 'You are spectating: there is no player to change.';
                return;
            }
            const color = p.color;
            addRow(pickEl, p, 0, twoSpecials ? 'Special 1' : 'Special', color);
            if (twoSpecials)
                addRow(pickEl, p, 1, 'Special 2', color);
            return;
        }
        const humans = allPlayers.filter(p => players.includes(p) && !ai[p.id].on);
        if (!humans.length) {
            pickEl.textContent = 'Both players are computer-controlled (they always use Dash). Switch one to Human to pick its special.';
            return;
        }
        for (const p of humans) {
            const nm = playerLabel(p), color = p.color;
        }
    }
    // Players tab (online): Blue, Red and the waiting list. The host gets buttons to move people; a team holds two players at most, and the match waits while a team is empty.
    const teamFull = t => (net.flex ? net.members.filter(x => x.team >= 0).length >= 4 : net.members.filter(x => x.team === t).length >= 2); // (Flex: four seats in total, any split)
    function memberRow(m) {
        const row = document.createElement('div');
        row.className = 'mem';
        const name = document.createElement('span');
        name.className = 'name';
        name.textContent = m.name || 'Player ' + m.c;
        row.appendChild(name);
        for (const [flag, text] of [[m.c === net.you, 'YOU'], [m.host, 'HOST'], [m.bot, 'AI']])
            if (flag) {
                const t = document.createElement('span');
                t.className = 'tag';
                t.textContent = text;
                row.appendChild(t);
            }
        if (net.host)
            for (const [label, to, cls] of [['Blue', 0, 'blue'], ['Red', 1, 'red'], [m.bot ? 'Remove' : 'Wait', -1, '']]) {
                if (to === m.team)
                    continue;
                const b = document.createElement('button');
                b.textContent = label;
                if (cls)
                    b.className = cls;
                b.disabled = to >= 0 && teamFull(to);
                b.addEventListener('click', () => net.assign(m.c, to));
                row.appendChild(b);
            }
        return row;
    }
    function renderRoster() {
        if (!rosterEl)
            return;
        rosterEl.textContent = '';
        if (!net.on) {
            const p = document.createElement('p');
            p.className = 'hint';
            p.textContent = 'Teams are arranged online: the player who creates the room is the host and can move everyone between Blue, Red and the waiting list. Offline, use the 2v2 button and the AI toggles.';
            rosterEl.appendChild(p);
            return;
        }
        for (const g of [{ team: 0, title: 'Blue', cls: 'blue' }, { team: 1, title: 'Red', cls: 'red' }, { team: -1, title: 'Waiting', cls: '' }]) {
            const list = net.members.filter(m => m.team === g.team), box = document.createElement('div'), h = document.createElement('h3');
            box.className = 'team';
            h.textContent = g.title + ' (' + list.length + (g.team >= 0 && !net.flex ? '/2' : '') + ')';
            if (g.cls)
                h.classList.add(g.cls);
            box.appendChild(h);
            if (!list.length) {
                const p = document.createElement('p');
                p.className = 'hint';
                p.textContent = g.team >= 0
                    ? (net.flex ? 'Nobody yet. An empty team is allowed in Flex: with one team empty it is a sandbox.'
                        : net.lobby2v2 ? 'Nobody yet: the 2v2 match waits until both teams are full.' : 'Nobody yet: the match waits until both teams have a player.')
                    : 'Nobody waiting.';
                box.appendChild(p);
            }
            for (const m of list)
                box.appendChild(memberRow(m));
            if (net.host && g.team >= 0) {
                const add = document.createElement('button');
                add.textContent = 'Add AI';
                add.className = g.cls;
                add.disabled = teamFull(g.team);
                add.addEventListener('click', () => net.addBot(g.team));
                box.appendChild(add);
            }
            rosterEl.appendChild(box);
        }
        const note = document.createElement('p');
        note.className = 'hint';
        note.textContent = net.host ? 'You are the host. Adding, moving or removing a player restarts the match. Set how strong AI players are with the AI level slider on the Menu tab. AI players sit out dungeon runs.' : 'Only the host can move players.';
        rosterEl.appendChild(note);
    }
    if (pickBtn)
        pickBtn.addEventListener('click', () => {
            if (net.on && !net.host)
                return;
            const want = !pickFixed;
            if (typeof closeSpecialMenu === 'function')
                closeSpecialMenu();
            if (net.on) { // the server restarts the match with the new setting and the next snapshots carry it back
                net.setFixed(want);
                setTimeout(() => { labelPick(); labelTwo(); renderPicker(); }, 300);
            } else {
                setPickMode(want); // restarts the match
                labelPick();
                labelTwo();
                labelSwap();
                labelCont();
                labelStage();
                labelCamp();
                renderPicker();
            }
        });
    for (const id of ['ai0', 'ai1', 'ai2', 'ai3', 'mode2v2', 'twomode']) { // changing who plays changes which players get a row
        const el = document.getElementById(id);
        if (el)
            el.addEventListener('click', () => setTimeout(renderPicker, 0)); // after input.js has applied the change
    }
    function refresh() { // the roster or the game state changed while the panel is up
        if (!isOpen())
            return;
        labelPick();
        labelTwo();
        labelSwap();
        labelCont();
        labelStage();
        labelCamp();
        labelTeams();
        labelFlex(); renderFlex();
        labelDungeon();
        labelRanked();
        labelLevel();
        renderPicker();
        renderRoster();
    }
    function open(tab) {
        if (typeof touch !== 'undefined')
            touch.releaseAll(); // a thumb still on the stick must not leave a key held while the panel is up
        if (tab)
            showTab(tab);
        document.body.classList.toggle('online', !!net.on); // shows the special picker online even without a touch screen
        labelPick();
        labelTwo();
        labelSwap();
        labelCont();
        labelStage();
        labelCamp();
        labelTeams();
        labelFlex(); renderFlex();
        labelDungeon();
        labelRanked();
        labelLevel();
        renderPicker();
        renderRoster();
        menu.hidden = false;
        const on = tabs.find(x => x.classList.contains('on'));
        if (on)
            on.focus({ preventScroll: true }); // the highlight starts on the open tab
    }
    function close() {
        stopCapture();
        menu.hidden = true;
        if (canvas)
            canvas.focus(); // so keys go back to the game
    }
    document.getElementById('menuclose').addEventListener('click', close);
    menu.addEventListener('click', e => { if (e.target === menu) close(); }); // a click on the dark backdrop closes it
    for (const t of tabs)
        t.addEventListener('click', () => showTab(t.dataset.tab));
    // Esc toggles the panel. Capture phase, so this runs before input.js closes the special-ability list: if that list is open, Esc only closes it.
    window.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || e.repeat)
            return;
        if (isOpen())
            close();
        else if (typeof ui === 'undefined' || ui.open < 0)
            open();
    }, true);
    labelPick();
    labelTwo();
    labelSwap();
    labelCont();
    labelStage();
    labelCamp();
        // The Menu button's real, clickable element: an invisible <button> placed exactly over the pill that special-menu.js draws on the floor. A real button gets mouse, touch
    // and keyboard handling for free, and it does not depend on the canvas hit-test. It is repositioned whenever the canvas changes size.
    const btn = document.getElementById('menubtn');
    function placeBtn() {
        if (!btn || !canvas || typeof menuKey !== 'function')
            return;
        const r = canvas.getBoundingClientRect(), s = r.width / canvas.width, k = menuKey();
        btn.style.left = r.left + (OX + k.x) * s + 'px';
        btn.style.top = r.top + (HUD + k.y) * s + 'px';
        btn.style.width = k.w * s + 'px';
        btn.style.height = k.h * s + 'px';
    }
    if (btn) {
        btn.addEventListener('click', () => {
            btn.blur(); // so Space / Enter go back to being game keys
            if (isOpen())
                close();
            else
                open();
        });
        btn.addEventListener('mouseenter', () => { ui.hover = { type: 'menu' }; }); // keeps the drawn pill's hover highlight
        btn.addEventListener('mouseleave', () => { if (ui.hover && ui.hover.type === 'menu') ui.hover = null; });
        window.addEventListener('resize', placeBtn);
        window.addEventListener('orientationchange', placeBtn);
        if (typeof ResizeObserver !== 'undefined' && canvas)
            new ResizeObserver(placeBtn).observe(canvas);
        placeBtn();
        requestAnimationFrame(placeBtn);
    }
    return { open, close, refresh, isOpen };
})();
