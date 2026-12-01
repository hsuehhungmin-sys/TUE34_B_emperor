// 皇帝遊戲 3D｜流程、HUD、API 與事件演出排程（所有結果以 Flask 回傳為準）
import { World, SEAT_COLORS, SEAT_SYMBOLS, TEAM_COLOR } from './scene.js';
import { faceDataURL, CARD_TYPES, CARD_COLOR } from './cards.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const clone = o => JSON.parse(JSON.stringify(o));

const S = window.__emp = {
  flow: 'setup', busy: false, state: null, game: null, gen: 0, tokens: {}, viewer: null, humans: [],
  sel: null, jt: null, js: null, rules: null, setup: null, lastEffect: '—', toastTimer: 0,
};
const world = new World($('#gl'), $('#labels'));
window.__empWorld = world;

// ---------------- API ----------------
async function api(url, body) {
  const opt = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {};
  const r = await fetch(url, opt);
  let j; try { j = await r.json(); } catch { j = { ok: false, error: '伺服器回應錯誤' }; }
  return j;
}
const tokenOf = seat => (seat == null ? '' : S.tokens[String(seat)] || '');
function tagState(st) { st.__game = S.game + ':' + S.gen; return st; }
async function fetchState(seat = S.viewer) {
  const r = await api(`/api/state?game=${S.game}&token=${encodeURIComponent(tokenOf(seat))}`);
  if (r.ok) S.state = tagState(r.state);
  return r;
}

function toast(msg, info = false, ms = 3200) {
  const t = $('#toast'); t.textContent = msg; t.className = info ? 'info' : ''; t.hidden = false;
  clearTimeout(S.toastTimer); S.toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

// ---------------- 開局 ----------------
async function startGame(body) {
  S.busy = true;
  const r = await api('/api/new', body);
  if (!r.ok) { S.busy = false; toast(r.error || '開局失敗'); return false; }
  await begin(r);
  return true;
}
async function restartGame() {
  if (!S.game || S.busy) return;
  S.busy = true; $('#result').close();
  const r = await api('/api/restart', { game: S.game });
  if (!r.ok) { S.busy = false; toast(r.error); return; }
  await begin(r);
}
async function begin(r) {
  S.gen++;
  Object.assign(S, { game: r.game, tokens: r.tokens, sel: null, jt: null, js: null, lastEffect: '—', overShown: false });
  S.humans = Object.keys(r.tokens).map(Number).sort();
  S.single = S.humans.length === 1;
  S.viewer = S.single ? S.humans[0] : null;
  if (S.single) await fetchState(); else S.state = tagState(r.state);
  // 開局事件（電腦玩家可能已鎖牌）：先從尚未鎖牌的畫面開始演
  const pre = clone(S.state);
  pre.players.forEach(p => { p.locked = false; });
  pre.waiting = pre.players.map(p => p.seat);
  world.sync(pre, S.viewer);
  render();
  await intro();
  S.flow = 'anim'; render();
  await playEvents(r.events || [], S.state, pre);
  S.busy = false;
  afterUpdate();
}

function intro() {
  return new Promise(res => {
    S.flow = 'intro'; $('#introskip').hidden = false;
    world.snapView('intro'); world.view = 'play';
    document.querySelectorAll('#camctl button[data-view]').forEach(x => x.classList.toggle('on', x.dataset.view === 'play'));
    let done = false;
    const finish = () => { if (done) return; done = true; world.skipAll(); world.skipping = false; world.snapView(world.view); $('#introskip').hidden = true; cleanup(); res(); };
    const cleanup = () => { removeEventListener('keydown', finish, true); $('#stage').removeEventListener('pointerdown', finish); };
    addEventListener('keydown', finish, true); $('#stage').addEventListener('pointerdown', finish);
    world.setView(world.view, 2.6).then(finish);
  });
}

// ---------------- 下一步 ----------------
function actorSeat(st) {
  if (st.over) return null;
  if (st.phase === 'joker') return st.joker.seat;
  return st.waiting.find(s => S.humans.includes(s)) ?? null;
}

async function afterUpdate() {
  const st = S.state;
  if (st.over) { S.flow = 'over'; render(); await showFinal(); return; }
  const actor = actorSeat(st);
  if (actor == null) { S.flow = 'wait'; render(); return; }
  if (S.single || actor === S.viewer) {
    S.flow = 'myturn';
    if (S.viewer !== actor) { S.viewer = actor; await fetchState(); world.sync(S.state, S.viewer); }
    render(); return;
  }
  // 多位真人：交棒遮罩
  S.viewer = null; await fetchState(null); world.sync(S.state, null);
  S.flow = 'mask'; S.maskSeat = actor;
  const p = st.players[actor];
  $('#masktitle').textContent = st.phase === 'joker' ? '請交棒給小丑方' : '請交棒';
  $('#masktext').innerHTML = `請把裝置交給 <b>${SEAT_SYMBOLS[actor]} ${esc(p.name)}</b>（${p.faction}）`;
  $('#maskgo').textContent = `我是 ${p.name}，開啟我的畫面`;
  $('#mask').hidden = false; render(); $('#maskgo').focus();
}
$('#maskgo').addEventListener('click', async () => {
  if (S.flow !== 'mask' || S.busy) return;
  S.busy = true;
  S.viewer = S.maskSeat; await fetchState();
  $('#mask').hidden = true; world.sync(S.state, S.viewer);
  S.busy = false; S.flow = 'myturn'; S.sel = null; S.jt = null; S.js = null; render();
});

// ---------------- 送出動作 ----------------
async function submit(type, extra = {}) {
  if (S.busy || S.flow !== 'myturn') return;
  S.busy = true; render();
  const st = S.state;
  const body = { game: S.game, token: tokenOf(S.viewer), version: st.version, action_id: uid(), type, ...extra };
  const r = await api('/api/action', body);
  if (!r.ok) {
    toast(r.error || '動作被拒絕');
    if (r.state) { S.state = tagState(r.state); world.sync(S.state, S.viewer); }
    S.busy = false; render(); return;
  }
  const prev = clone(S.state);
  // 私密結果（小丑換牌）只給本人看，之後才切公開畫面
  const mine = (r.events || []).find(e => e.mine);
  if (mine) {
    const m = mine.mine;
    toast(m.got ? `你用小丑牌換到了「${m.got}」` : `你的「${m.lost}」被換走，收到小丑牌`, true, 4200);
  }
  let finalState = tagState(r.state);
  if (!S.single) {
    // 多人同機：演出時改用公開視圖，避免手牌留在畫面上
    S.viewer = null;
    const pub = await api(`/api/state?game=${S.game}`);
    finalState = tagState(pub.state);
    delete prev.me;
    world.sync(Object.assign(clone(prev), { me: undefined }), null);
  }
  S.state = finalState; S.sel = null; S.jt = null; S.js = null;
  S.flow = 'anim'; render();
  await playEvents(r.events || [], finalState, prev);
  S.busy = false;
  afterUpdate();
}

// ---------------- 事件演出（依伺服器事件順序）----------------
function recomputeWaiting(d) {
  d.waiting = d.over ? [] : d.phase === 'joker' ? [d.joker.seat] : d.players.filter(p => !p.locked).map(p => p.seat);
}
async function playEvents(events, finalState, prev) {
  const d = clone(prev); d.__game = finalState.__game; S.disp = d;
  $('#skip').hidden = events.length === 0;
  for (const e of events) {
    if (e.type === 'lock') {
      d.players[e.seat].locked = true; recomputeWaiting(d);
      if (d.me && d.me.seat === e.seat && finalState.me) d.me.locked = finalState.me.locked;
      world.updateTags(d); setPhaseText(`${d.players[e.seat].name} 已鎖牌`); render();
      await world.animLock(e.seat);
    } else if (e.type === 'joker') {
      setPhaseText(`小丑換牌：${d.players[e.joker].name} ↔ ${d.players[e.target].name}`);
      S.lastEffect = `第 ${e.round} 回合：<b>${esc(d.players[e.joker].name)}</b> 翻開小丑牌，與 <b>${esc(d.players[e.target].name)}</b> 交換一張牌（換到的牌不公開）。`;
      renderEffect();
      await world.animJoker(e.joker, e.target);
      d.joker.used = true; d.joker.available = false; d.phase = 'commit';
      d.players.forEach(p => { p.holds_joker_card = finalState.players[p.seat].holds_joker_card; });
      if (finalState.me) d.me = clone(finalState.me);
      recomputeWaiting(d); world.sync(d, S.viewer);
    } else if (e.type === 'joker_skip') {
      d.phase = 'commit'; recomputeWaiting(d); world.updateTags(d);
      S.lastEffect = `第 ${e.round} 回合：小丑方 ${esc(d.players[e.joker].name)} 選擇不換牌。`; renderEffect();
    } else if (e.type === 'reveal') {
      setPhaseText(`第 ${e.round} 回合：同步攤牌`);
      await world.animReveal(e);
    } else if (e.type === 'score') {
      const rec = finalState.history.find(h => h.round === e.round);
      S.lastEffect = effectHTML(rec, finalState); renderEffect();
      await world.animMatchups(e.matchups);
      await world.hold('reveal');
      // 套用分數
      d.players.forEach(p => { p.score = e.totals[p.seat]; p.locked = false; p.hand_count -= 1; });
      d.history = finalState.history.filter(h => h.round <= e.round);
      if (d.teams) d.teams.forEach(t => { t.score = t.members.reduce((s, m) => s + d.players[m].score, 0); });
      if (finalState.me) d.me = clone(finalState.me);
      render();
      await world.restoreCam();
      await world.animScore(e, d);
    } else if (e.type === 'round_start') {
      if (e.round > 1 || d.history.length) await world.animClearTable();
      d.round = e.round; d.phase = e.phase;
      d.joker = clone(finalState.joker); if (e.phase === 'joker') d.joker.available = true;
      recomputeWaiting(d);
      world.sync(d, S.viewer); render();
      if (e.phase === 'joker') S.lastEffect += `<br>第 ${e.round} 回合開始：小丑方可決定是否換牌。`;
      renderEffect();
    } else if (e.type === 'game_over') {
      await world.animClearTable();
      d.over = true; d.phase = 'over'; d.result = e.result;
    }
  }
  $('#skip').hidden = true; S.disp = null;
  world.skipping = false;
  world.sync(finalState, S.viewer);
  S.state = finalState;
}

function effectHTML(rec, st) {
  if (!rec) return '—';
  const nm = s => `${SEAT_SYMBOLS[s]}${esc(st.players[s].name)}`;
  let h = `<div><b>第 ${rec.round} 回合</b>：` + rec.cards.map(c => `${nm(c.seat)} 出 <b>${c.type}</b>`).join('、') + '</div>';
  if (rec.cycle) h += `<div class="cyc">三方互吃！皇帝、騎士、奴隸互剋 → 特殊計分：` + rec.cards.map(c => `${nm(c.seat)}（${c.type}）+${rec.deltas[c.seat]}`).join('、') + '</div>';
  h += '<ul style="margin:4px 0;padding-left:18px">' + rec.matchups.map(m => {
    const t = m.result === 'a' ? `${m.ca} 剋 ${m.cb} → ${nm(m.a)} +${m.pa}` : m.result === 'b' ? `${m.cb} 剋 ${m.ca} → ${nm(m.b)} +${m.pb}` : m.result === 'same' ? `${m.ca}＝${m.cb} 平局 → 各 +${m.pa}` : `${m.ca}／${m.cb} 互不相剋 → 0 分`;
    return `<li>${nm(m.a)} vs ${nm(m.b)}：${t}${rec.cycle ? '（本回合改用三方計分）' : ''}</li>`;
  }).join('') + '</ul>';
  h += '<div>本回合得分：' + Object.entries(rec.deltas).map(([s, v]) => `${nm(+s)} +${v}`).join('、') + '</div>';
  if (rec.team_deltas) h += '<div>陣營：' + Object.entries(rec.team_deltas).map(([t, v]) => `${t} +${v}`).join('、') + '</div>';
  return h;
}

// ---------------- 終局 ----------------
async function showFinal() {
  if (S.overShown) { openResult(); return; }
  S.overShown = true;
  await world.finale(S.state);
  await new Promise(r => setTimeout(r, 700));
  openResult();
}
function openResult() {
  const st = S.state, res = st.result; if (!res) return;
  $('#resulthead').textContent = `結算｜${res.headline}`;
  let h = '';
  if (res.teams) h += '<table><tr><th>名次</th><th>陣營</th><th>總分</th></tr>' + res.teams.map(t => `<tr class="${t.rank === 1 ? 'rank1' : ''}"><td>${t.rank}</td><td>${t.team}</td><td>${t.score}</td></tr>`).join('') + '</table>';
  h += '<table><tr><th>名次</th><th>玩家</th><th>陣營</th><th>總分</th></tr>' + res.ranking.map(r => { const p = st.players[r.seat]; return `<tr class="${r.rank === 1 ? 'rank1' : ''}"><td>${r.rank}</td><td>${SEAT_SYMBOLS[p.seat]} ${esc(p.name)}</td><td>${p.faction}${p.team ? '・' + p.team : ''}</td><td>${r.score}</td></tr>`; }).join('') + '</table>';
  h += '<div class="label" style="margin-top:8px">各回合出牌與得分</div>' + histTable(st);
  $('#resultbody').innerHTML = h;
  if (!$('#result').open) $('#result').showModal();
}
$('#resultrestart').addEventListener('click', () => restartGame());
$('#resultview').addEventListener('click', () => { $('#result').close(); world.setView('top', 0.6); });
$('#resultsetup').addEventListener('click', () => { $('#result').close(); openSetup(); });

// ---------------- HUD ----------------
function setPhaseText(t) { $('#phase').textContent = t; }
function renderEffect() { $('#effect').innerHTML = S.lastEffect; }
function histTable(st) {
  if (!st.history.length) return '<div class="small">尚未揭牌</div>';
  let h = '<table id="histT"><tr><th>回合</th>' + st.players.map(p => `<th>${SEAT_SYMBOLS[p.seat]}${esc(p.name)}</th>`).join('') + '</tr>';
  st.history.forEach(r => {
    h += `<tr><td>${r.round}${r.cycle ? '★' : ''}</td>` + st.players.map(p => { const c = r.cards.find(x => x.seat === p.seat).type; const d = r.deltas[p.seat]; return `<td class="c-${c} ${d > 0 ? 'win' : ''}">${c} +${d}</td>`; }).join('') + '</tr>';
  });
  h += '<tr><th>合計</th>' + st.players.map(p => `<th>${p.score}</th>`).join('') + '</tr></table>';
  return h;
}

function render() {
  const st = (S.flow === 'anim' && S.disp) || S.state; if (!st) return;
  $('#roundchip').textContent = st.over ? '五回合結束' : `第 ${st.round} / ${st.round_limit} 回合`;
  const me = st.me && S.viewer != null ? st.me : null;
  const myturn = S.flow === 'myturn' && !S.busy && me;
  let phase, next;
  if (st.over) { phase = '結算'; next = `遊戲結束：<b>${esc(st.result.headline)}</b>。可按「再來一局」重開。`; }
  else if (S.flow === 'mask') { phase = '交棒中'; next = `等待交棒給 ${esc(st.players[S.maskSeat].name)}。`; }
  else if (S.flow === 'anim' || S.flow === 'intro') { phase = $('#phase').textContent; next = '演出中…可按「跳過動畫」。'; }
  else if (st.phase === 'joker') {
    phase = '小丑換牌階段';
    next = me && me.can_joker ? '你是小丑方：要在本回合出牌前用小丑牌換走別人的一張牌嗎？（每局一次）' : `等待小丑方 ${esc(st.players[st.joker.seat].name)} 決定是否換牌。`;
  } else {
    const n = st.players.filter(p => p.locked).length;
    phase = `秘密出牌（已鎖 ${n}/${st.players.length}）`;
    if (me && me.locked) next = `你已鎖定 <b>${me.locked.type}</b>，等待其他玩家鎖牌。鎖牌後不能更改。`;
    else if (me) next = '從手牌選一張牌，按「確認鎖牌」。全員鎖牌後才同步翻開。';
    else next = '等待玩家鎖牌。';
  }
  if (S.flow !== 'anim' && S.flow !== 'intro') setPhaseText(phase);
  $('#nexttext').innerHTML = next;
  $('#modelabel').textContent = `｜${st.mode_label}`;
  // 手牌
  const showHand = me && st.phase === 'commit' && !st.over && S.flow !== 'mask';
  $('#handbox').hidden = !showHand;
  if (showHand) {
    $('#mefac').textContent = `｜你是 ${st.players[me.seat].faction}`;
    const locked = !!me.locked;
    $('#hand').innerHTML = me.hand.map((c, i) => {
      const isLocked = locked && me.locked.id === c.id;
      return `<button role="option" data-id="${c.id}" data-i="${i}" aria-selected="${S.sel === c.id || isLocked}" ${locked || !myturn ? 'disabled' : ''} title="${c.type}">
        <img src="${faceDataURL(c.type)}" alt="">${c.type}${isLocked ? '🔒' : ''}</button>`;
    }).join('');
    $('#lockbtn').disabled = !myturn || locked || S.sel == null;
    $('#lockbtn').textContent = locked ? '已鎖牌' : S.sel != null ? `確認鎖牌：${me.hand.find(c => c.id === S.sel)?.type}` : '確認鎖牌';
  }
  // 小丑
  const showJ = me && me.can_joker && !st.over && S.flow !== 'mask';
  $('#jokerbox').hidden = !showJ;
  if (showJ) {
    $('#jtargets').innerHTML = st.players.filter(p => p.seat !== me.seat).map(p => `<button data-t="${p.seat}" class="${S.jt === p.seat ? 'on' : ''}" ${myturn ? '' : 'disabled'}>${SEAT_SYMBOLS[p.seat]} ${esc(p.name)}（${p.faction}${p.team && p.team === st.players[me.seat].team ? '・隊友' : ''}）</button>`).join('');
    const n = S.jt != null ? st.players[S.jt].hand_count : 0;
    $('#jslots').innerHTML = S.jt == null ? '<span class="small">先選交換對象</span>' : Array.from({ length: n }, (_, i) => `<button data-s="${i}" class="${S.js === i ? 'on' : ''}" ${myturn ? '' : 'disabled'} aria-label="第 ${i + 1} 張牌背">${i + 1}</button>`).join('');
    $('#jgo').disabled = !myturn || S.jt == null || S.js == null;
    $('#jskip').disabled = !myturn;
  }
  // 玩家
  $('#teams').innerHTML = (st.teams || []).map(t => `<div class="tm" style="border-color:${TEAM_COLOR[t.team]}">${t.team}<b>${t.score}</b>${t.members.map(m => SEAT_SYMBOLS[m] + esc(st.players[m].name)).join('、')}</div>`).join('');
  $('#players').innerHTML = st.players.map(p => {
    const status = st.over ? '' : st.phase === 'joker' ? (p.seat === st.joker.seat ? '考慮換牌' : '等待') : p.locked ? '🔒已鎖牌' : '選牌中';
    return `<li class="${me && me.seat === p.seat ? 'me' : ''}"><span class="dot" style="background:${SEAT_COLORS[p.seat]}"></span>
      <span>${SEAT_SYMBOLS[p.seat]} ${esc(p.name)}${p.is_ai ? '（電腦）' : ''}<br><span class="meta">${p.faction}${p.team ? '・' + p.team : ''}・手牌 ${p.hand_count}${p.holds_joker_card ? '・持小丑牌' : ''}・${status}</span></span>
      <span class="sc">${p.score}</span></li>`;
  }).join('');
  const notes = me ? me.notes : [];
  $('#notescard').hidden = !notes.length;
  $('#notes').innerHTML = notes.map(n => `<li>${esc(n)}</li>`).join('');
  $('#histwrap').innerHTML = histTable(st);
  $('#log').innerHTML = st.log.slice().reverse().map(l => `<li>${esc(l)}</li>`).join('');
  renderEffect();
  $('#ver').textContent = `${st.rules_version}｜伺服器版本號 ${st.version}`;
}

// ---------------- 互動 ----------------
$('#hand').addEventListener('click', e => {
  const b = e.target.closest('button[data-id]'); if (!b || b.disabled) return;
  S.sel = +b.dataset.id; render();
  $(`#hand button[data-id="${S.sel}"]`)?.focus();
});
$('#lockbtn').addEventListener('click', () => { if (S.sel != null) submit('commit', { card_id: S.sel }); });
$('#jtargets').addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (!b || b.disabled) return; S.jt = +b.dataset.t; S.js = null; render(); });
$('#jslots').addEventListener('click', e => { const b = e.target.closest('button[data-s]'); if (!b || b.disabled) return; S.js = +b.dataset.s; render(); });
$('#jgo').addEventListener('click', () => { if (S.jt != null && S.js != null) submit('joker', { target: S.jt, slot: S.js }); });
$('#jskip').addEventListener('click', () => submit('joker_skip'));
$('#skip').addEventListener('click', () => world.skipAll());
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.flow === 'anim') world.skipAll(); });
document.querySelectorAll('#camctl button[data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
function setView(v) { document.querySelectorAll('#camctl button[data-view]').forEach(x => x.classList.toggle('on', x.dataset.view === v)); world.setView(v, 0.5); }
$('#autocam').addEventListener('change', e => { world.autocam = e.target.checked; });
$('#speed').addEventListener('change', e => { world.speed = +e.target.value; });
$('#lowpower').addEventListener('change', e => world.setLowPower(e.target.checked));
$('#btn-restart').addEventListener('click', () => restartGame());
$('#btn-setup').addEventListener('click', () => openSetup());
$('#btn-rules').addEventListener('click', () => $('#rulesdlg').showModal());
$('#btn-version').addEventListener('click', () => $('#versiondlg').showModal());

addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || S.flow === 'intro') return;
  if (e.target.matches('input, select, textarea')) return;
  const k = e.key.toLowerCase();
  if (k === 'q') setView('full'); else if (k === 'w') setView('play'); else if (k === 'e') setView('top');
  else if (k === 'c') { const a = $('#autocam'); a.checked = !a.checked; world.autocam = a.checked; }
  else if (k === 's') { if (S.flow === 'anim') world.skipAll(); }
  else if ((k === 'arrowleft' || k === 'arrowright') && S.flow === 'myturn' && S.state.me && !S.state.me.locked && S.state.phase === 'commit') {
    const h = S.state.me.hand; let i = h.findIndex(c => c.id === S.sel);
    i = i < 0 ? 0 : (i + (k === 'arrowright' ? 1 : h.length - 1)) % h.length;
    S.sel = h[i].id; render(); $(`#hand button[data-id="${S.sel}"]`)?.focus(); e.preventDefault();
  } else if (k === 'enter' && S.flow === 'myturn' && S.sel != null && S.state.phase === 'commit' && (!e.target.matches('button') || e.target.closest('#hand'))) {
    e.preventDefault(); submit('commit', { card_id: S.sel });
  }
});

// ---------------- 開局設定 ----------------
const DEFAULT_NAMES = ['玩家一', '電腦甲', '電腦乙', '電腦丙'];
function seatRows() {
  const mode = $('#setupform').mode.value, n = { duel: 2, trio: 3, team: 4 }[mode];
  const prev = [...document.querySelectorAll('#seats .seat')].map(r => ({ name: r.querySelector('input').value, ai: r.querySelector('select').value === 'ai' }));
  $('#seats').innerHTML = Array.from({ length: n }, (_, i) => {
    const p = prev[i] || { name: DEFAULT_NAMES[i], ai: i > 0 };
    return `<div class="seat"><span style="color:${SEAT_COLORS[i]}">${SEAT_SYMBOLS[i]}</span><input type="text" maxlength="10" value="${esc(p.name)}" aria-label="座位 ${i + 1} 名字">
      <select aria-label="座位 ${i + 1} 類型"><option value="human" ${p.ai ? '' : 'selected'}>真人</option><option value="ai" ${p.ai ? 'selected' : ''}>電腦</option></select></div>`;
  }).join('');
}
$('#setupform').addEventListener('change', e => { if (e.target.name === 'mode') seatRows(); });
function openSetup() { if (!$('#seats').children.length) seatRows(); $('#setupcancel').hidden = !S.game; $('#setup').showModal(); }
$('#setup').addEventListener('cancel', e => { if (!S.game) e.preventDefault(); });
$('#setupform').addEventListener('submit', async e => {
  const v = e.submitter && e.submitter.value;
  if (v !== 'ok') return;
  const rows = [...document.querySelectorAll('#seats .seat')];
  const names = rows.map((r, i) => r.querySelector('input').value.trim() || `玩家${i + 1}`);
  const ai = rows.map(r => r.querySelector('select').value === 'ai');
  if (ai.every(Boolean)) { e.preventDefault(); toast('至少要有一位真人玩家'); return; }
  await startGame({ mode: $('#setupform').mode.value, names, ai });
});

async function loadRules() {
  const r = await api('/api/rules'); S.rules = r;
  const cards = r.cards;
  const cell = (a, b) => { if (a === b) return '<td>平</td>'; if (r.beats[a].includes(b)) return '<td class="win">勝</td>'; if (r.beats[b].includes(a)) return '<td>負</td>'; return '<td>－</td>'; };
  $('#rulesbody').innerHTML = `
    <p>2～4 人，每人隨機分到一個陣營：手牌＝<b>陣營牌 1 張＋平民 4 張</b>（小丑方的陣營牌就是小丑牌）。共 ${r.rounds} 回合，每回合每人<b>秘密選一張牌鎖定</b>，全員鎖定後同步翻開，用下表判定。每張牌只能出一次。</p>
    <table><tr><th>出牌＼對手</th>${cards.map(c => `<th>${c}</th>`).join('')}</tr>${cards.map(a => `<tr><th>${a}</th>${cards.map(b => cell(a, b)).join('')}</tr>`).join('')}</table>
    <p class="small">「－」＝互不相剋（平民對皇帝／騎士），雙方 0 分；「平」＝同牌平局。</p>
    <p><b>計分</b>：每組對決勝 +${r.score.win}、平局各 +${r.score.tie}。五回合後依積分排名，同分並列。</p>
    <p><b>小丑換牌</b>：每局一次，任一回合開始、出牌前，小丑方可翻開小丑牌，選一位其他玩家，從對方牌背盲選一張交換；小丑牌交給對方（對方之後可把它當小丑出）。</p>
    <p><b>模式</b>：雙人＝一對一；三人＝兩兩比較 3 組，若三張恰為皇帝、騎士、奴隸（三方互吃）改為特殊計分：奴隸 +${r.cycle_bonus['奴隸']}、騎士 +${r.cycle_bonus['騎士']}、皇帝 +${r.cycle_bonus['皇帝']}；2 對 2＝皇帝陣營（皇帝＋騎士）對反抗陣營（奴隸＋小丑），每人與兩名對手各比一次，個人分加總為隊伍分。</p>
    <p class="small">${cards.map(c => `<b>${c}</b>：${r.desc[c]}`).join('<br>')}</p>`;
  $('#versionbody').innerHTML = `<p>${r.version}。來源：期中報告 PDF、第一／二週學習單程式片段（本組沒有交 .py 檔）。下表是來源未寫清楚或互相矛盾時採用的<b>暫行設定</b>，待組員確認。</p>
    <table><tr><th>項目</th><th>來源寫法</th><th>本版採用</th><th>依據</th></tr>${r.provisional.map(p => `<tr><td>${esc(p.item)}</td><td>${esc(p.source)}</td><td>${esc(p.adopted)}</td><td>${esc(p.basis)}</td></tr>`).join('')}</table>`;
}

// 測試掛勾（只在測試模式）
if (window.EMPEROR_TEST) {
  world.onHold = async name => {
    if (!(window.__empHold || []).includes(name)) return;
    S.held = name; await new Promise(r => { S.release = r; }); S.held = null;
  };
  window.__empTestStart = body => { $('#setup').open && $('#setup').close(); return startGame(body); };
}

(async () => {
  world.snapView('full');
  await loadRules();
  seatRows();
  openSetup();
  setPhaseText('請選擇模式開局');
})();
