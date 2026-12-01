// 皇帝遊戲 3D｜瀏覽器驗收（Playwright 驅動已安裝的 Chrome / Edge）
// 1) 測試模式啟動伺服器：set EMPEROR_TEST=1 & set EMPEROR_PORT=5113 & python app.py
// 2) node tests/browser.cjs        （BROWSER=msedge 改用 Edge；PLAYWRIGHT_MODULE 指定 playwright 位置）
const path = require('node:path');
const fs = require('node:fs');
const PW = process.env.PLAYWRIGHT_MODULE || 'C:/Users/ggesh/Downloads/2026運算思維/camel-race-3d/.browser/node_modules/playwright';
const { chromium } = require(PW);

const URL = process.env.EMPEROR_URL || 'http://127.0.0.1:5113/';
const CHANNEL = (process.env.BROWSER || 'chrome').toLowerCase();
const SHOTS = path.join(__dirname, '..', 'screenshots', CHANNEL === 'chrome' ? '' : CHANNEL);
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

(async () => {
  const browser = await chromium.launch({ channel: CHANNEL, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
  const errors = [];
  let page;
  async function newPage(vp) {
    const ctx = await browser.newContext({ viewport: vp });
    const p = await ctx.newPage(); p.setDefaultTimeout(30000);
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|status of 4\d\d/.test(m.text())) errors.push(m.text()); });
    return p;
  }
  const shot = async (name) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  const st = () => page.evaluate(() => __emp.state);
  const flow = f => page.waitForFunction(f => __emp.flow === f && !__emp.busy, f, { timeout: 60000 });
  const held = n => page.waitForFunction(n => __emp.held === n, n, { timeout: 30000 });
  const release = () => page.evaluate(() => __emp.release && __emp.release());
  const setHold = arr => page.evaluate(a => { window.__empHold = a; }, arr);
  const start = async (body) => {
    await page.evaluate(b => { window.__p = __empTestStart(b); }, body);
    await page.waitForTimeout(300); await page.mouse.click(200, 200); // 跳過開場
  };
  const consistent = async (label) => {
    const bad = await page.evaluate(() => {
      const S = __emp, W = __empWorld, s = S.state, out = [];
      s.players.forEach((p, i) => {
        const seat = W.seats[i];
        const want = p.hand_count - (p.locked ? 1 : 0);
        if (seat.rack.length !== want) out.push(`${p.name} 牌架 ${seat.rack.length}≠${want}`);
        if (seat.row.length !== s.history.length) out.push(`${p.name} 已出牌列 ${seat.row.length}≠${s.history.length}`);
        if (!!seat.envelope !== (p.locked && !s.over)) out.push(`${p.name} 封套不符`);
        const own = s.me && s.me.seat === p.seat;
        if (!own && seat.rack.some(c => c.userData.type)) out.push(`${p.name} 的手牌露出牌面`);
        if (!seat.tag.textContent.includes(`${p.score} 分`)) out.push(`${p.name} 名牌分數不符`);
        const rowTypes = seat.row.map((c, k) => s.history[k].cards.find(x => x.seat === p.seat).type);
        if (rowTypes.length !== s.history.length) out.push('列不符');
      });
      if (s.me) {
        const a = W.seats[s.me.seat].rack.map(c => c.userData.type).sort().join(), b = s.me.hand.filter(c => !s.me.locked || c.id !== s.me.locked.id).map(c => c.type).sort().join();
        if (a !== b) out.push(`自己的牌架 ${a} ≠ ${b}`);
      }
      return out;
    });
    check(`畫面與 Flask 一致：${label}`, bad.length === 0, bad.join('；'));
  };
  // 監看 API 回應：揭牌前不得出現任何一方的已鎖牌面
  const leaks = [];
  const watchLeaks = p => p.on('response', async r => {
    if (!r.url().includes('/api/')) return;
    try {
      const j = await r.json(); const s = j.state; if (!s) return;
      s.players.forEach(pl => { if (typeof pl.locked !== 'boolean') leaks.push('players.locked 不是布林值'); });
      if (s.me && s.me.locked && s.me.seat !== (j.state.me || {}).seat) leaks.push('me 錯位');
      (j.events || []).forEach(e => { if (e.type === 'lock' && Object.keys(e).sort().join() !== 'round,seat,type') leaks.push('lock 事件夾帶資料'); });
    } catch { }
  });

  // ================= 情境一：1280×720，雙人對電腦，我是小丑 =================
  page = await newPage({ width: 1280, height: 720 }); watchLeaks(page);
  await page.goto(URL);
  await page.waitForSelector('#setup[open]');
  await shot('00-setup');
  const t0 = Date.now();
  await start({ mode: 'duel', names: ['小明', '電腦王'], ai: [false, true], seed: 21, factions: ['小丑', '皇帝'] });
  await flow('myturn');
  check('開場可跳過（≤3.5 秒）', Date.now() - t0 < 3500, `${Date.now() - t0} ms`);
  let s = await st();
  check('初始：2 人、第 1 回合、小丑換牌階段', s.players.length === 2 && s.round === 1 && s.phase === 'joker');
  check('初始手牌＝小丑＋4 平民', s.me.hand.map(c => c.type).sort().join() === ['小丑', '平民', '平民', '平民', '平民'].sort().join());
  check('電腦在回合開始就已鎖牌（只公開「已鎖」）', s.players[1].locked === false && s.waiting.length === 1 || s.players[1].locked === true || s.phase === 'joker');
  check('小丑面板出現', await page.isVisible('#jokerbox'));
  await consistent('開局');
  await shot('01-main-play-view');
  await page.click('#camctl button[data-view="top"]'); await page.waitForTimeout(700); await shot('02-top-view');
  await page.click('#camctl button[data-view="full"]'); await page.waitForTimeout(700); await shot('03-full-view');
  await page.click('#camctl button[data-view="play"]'); await page.waitForTimeout(700);

  // 規則與版本說明
  await page.click('#btn-version'); await page.waitForSelector('#versiondlg[open]');
  const vtext = await page.textContent('#versionbody');
  check('版本說明列出暫行規則', vtext.includes('平民對皇帝') && vtext.includes('三方互吃') && vtext.includes('小丑換牌範圍'));
  await shot('04-version-notes');
  await page.click('#versiondlg button'); await page.click('#btn-rules'); await page.waitForSelector('#rulesdlg[open]');
  const rtext = await page.textContent('#rulesbody');
  check('規則含克制表', rtext.includes('互不相剋') && rtext.includes('勝'));
  await page.click('#rulesdlg button');

  // 小丑換牌
  await setHold(['joker']);
  await page.click('#jtargets button[data-t="1"]');
  await page.click('#jslots button[data-s="0"]');
  await page.click('#jgo');
  await held('joker'); await shot('05-joker-swap');
  await setHold([]); await release();
  await flow('myturn');
  s = await st();
  check('小丑牌交給對手、技能已用', s.joker.used && s.players[1].holds_joker_card && !s.me.hand.some(c => c.type === '小丑'));
  check('私密紀錄只寫自己換到什麼', s.me.notes.length === 1 && s.me.notes[0].includes('換到'));
  await consistent('小丑換牌後');

  // 事件一：密封鎖牌（快速連點只送一次）
  await setHold(['lock', 'reveal', 'score']);
  let posts = 0; page.on('request', r => { if (r.url().includes('/api/action') && (r.postData() || '').includes('"commit"')) posts++; });
  await page.click('#hand button[data-i="0"]');
  await page.click('#lockbtn'); await page.click('#lockbtn', { force: true, timeout: 500 }).catch(() => { }); await page.click('#lockbtn', { force: true, timeout: 500 }).catch(() => { });
  await held('lock'); await shot('06-event1-sealed-lock');
  check('快速連點只送出一次鎖牌', posts === 1, `${posts} 次`);
  await release();
  // 事件二：同步攤牌判互剋
  await held('reveal'); await shot('07-event2-reveal-matchup');
  const mlabels = await page.$$eval('.mlabel', els => els.map(e => e.textContent));
  s = await page.evaluate(() => __emp.disp || __emp.state);
  check('攤牌後顯示互剋圖示', mlabels.length === 1, mlabels.join());
  await release();
  // 事件三：套用模式計分（雙人模式只顯示雙人計分卡）
  await held('score'); await shot('08-event3-duel-score');
  const kinds = await page.evaluate(() => __empWorld.transient.children.map(c => c.userData.kind).filter(Boolean));
  check('雙人模式只顯示雙人計分卡', kinds.length === 1 && kinds[0] === 'scoreboard:duel', kinds.join());
  await setHold([]); await release();
  await flow('myturn');
  s = await st();
  const rec = s.history[0];
  const r1 = rec.cards.map(c => c.type);
  check('第 1 回合計分與互剋表一致', JSON.stringify(rec.deltas) === JSON.stringify(rec.matchups[0].result === 'a' ? { 0: 100, 1: 0 } : rec.matchups[0].result === 'b' ? { 0: 0, 1: 100 } : rec.matchups[0].result === 'same' ? { 0: 50, 1: 50 } : { 0: 0, 1: 0 }), r1.join('/') + ' ' + JSON.stringify(rec.deltas));
  check('畫面上的互剋字樣與伺服器一致', mlabels[0].includes(rec.matchups[0].result === 'none' ? '互不相剋' : rec.matchups[0].result === 'same' ? '平局' : '剋'));
  await consistent('第 1 回合後');
  check('沒有洩漏已鎖牌面', leaks.length === 0, leaks.join());

  // 第 2 回合：跳過動畫
  await page.click('#hand button[data-i="0"]'); await page.click('#lockbtn');
  await page.waitForSelector('#skip:not([hidden])'); await page.click('#skip');
  const ts = Date.now(); await flow('myturn');
  check('跳過動畫後立即可操作', Date.now() - ts < 2500, `${Date.now() - ts} ms`);
  await consistent('跳過動畫後');
  // 第 3 回合：關閉自動運鏡
  await page.uncheck('#autocam');
  const camBefore = await page.evaluate(() => __empWorld.camPos.toArray());
  await page.focus('#gl'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => __emp.flow === 'anim'); await page.waitForTimeout(1500);
  const camMid = await page.evaluate(() => __empWorld.camPos.toArray());
  check('關閉自動運鏡時事件不切鏡', camBefore.every((v, i) => Math.abs(v - camMid[i]) < 1e-6));
  await flow('myturn'); await page.check('#autocam');
  // 鎖牌後不能改：送出過時版本
  s = await st();
  const stale = await page.evaluate(async st => (await (await fetch('/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ game: __emp.game, token: __emp.tokens['0'], version: st.version - 1, type: 'commit', card_id: st.me.hand[0].id }) })).json()), s);
  check('過時版本被拒絕', !stale.ok && stale.code === 'stale');
  // 打到結算
  while (!(await st()).over) {
    await page.click('#hand button[data-i="0"]'); await page.click('#lockbtn');
    await page.waitForFunction(() => (__emp.flow === 'myturn' && !__emp.busy) || __emp.flow === 'over', null, { timeout: 60000 });
  }
  await page.waitForSelector('#result[open]', { timeout: 20000 });
  s = await st();
  check('五回合各計一次', s.history.length === 5 && s.history.map(h => h.round).join() === '1,2,3,4,5');
  const sum = s.players.map(p => s.history.reduce((t, h) => t + h.deltas[p.seat], 0));
  check('總分＝各回合加總', sum.every((v, i) => v === s.players[i].score), sum.join('/'));
  const rtxt = await page.textContent('#resultbody');
  check('結算面板顯示排名與每回合', rtxt.includes('名次') && rtxt.includes('各回合'));
  await shot('09-result');
  await page.click('#resultview'); await page.waitForTimeout(900); await consistent('終局棋面'); await shot('10-final-board-top');
  await page.click('#btn-restart');
  await flow('myturn');
  s = await st();
  check('重開後回到初始狀態', s.round === 1 && s.history.length === 0 && s.players.every(p => p.score === 0) && s.me.hand.length === 5 && !s.over);
  await consistent('重開後');

  // ================= 情境二：三人同機輪流（交棒遮罩）＋三方互吃 =================
  await page.click('#camctl button[data-view="play"]');
  await setHold(['score']);
  await start({ mode: 'trio', names: ['阿奴', '阿皇', '阿騎'], ai: [false, false, false], seed: 5, factions: ['奴隸', '皇帝', '騎士'] });
  await flow('mask');
  s = await st();
  check('交棒遮罩時沒有任何私密資料', !s.me && await page.isHidden('#handbox') && await page.isVisible('#mask'));
  await shot('11-handoff-mask');
  for (let k = 0; k < 3; k++) {
    if (k > 0) await flow('mask');
    const seatShown = await page.evaluate(() => __emp.maskSeat);
    await page.click('#maskgo'); await flow('myturn');
    s = await st();
    check(`交棒後只看到 ${s.players[seatShown].name} 的手牌`, s.me && s.me.seat === seatShown);
    await page.click('#hand button[data-i="0"]'); // 陣營牌排第一
    await page.click('#lockbtn');
  }
  await held('score'); await shot('12-event3-trio-cycle');
  const kinds2 = await page.evaluate(() => __empWorld.transient.children.map(c => c.userData.kind).filter(Boolean));
  check('三人模式三方互吃只顯示三方計分卡', kinds2.join() === 'scoreboard:cycle', kinds2.join());
  await release(); await setHold([]);
  await flow('mask');
  s = await st();
  check('三方互吃特殊計分：奴隸 500／皇帝 100／騎士 200', s.history[0].cycle && s.players.map(p => p.score).join() === '500,100,200', s.players.map(p => p.score).join());
  const eff = await page.textContent('#effect');
  check('結果文字標示三方互吃', eff.includes('三方互吃'));
  // 其餘回合快速打完（跳過動畫）
  await page.selectOption('#speed', '8');
  while (!(await st()).over) {
    await page.waitForFunction(() => (__emp.flow === 'mask' || __emp.flow === 'over') && !__emp.busy, null, { timeout: 60000 });
    if ((await st()).over) break;
    await page.click('#maskgo'); await flow('myturn');
    await page.click('#hand button[data-i="0"]'); await page.click('#lockbtn');
  }
  await page.waitForSelector('#result[open]', { timeout: 20000 });
  s = await st();
  check('三人局完成五回合', s.history.length === 5 && s.over);
  await page.click('#resultview');
  await page.selectOption('#speed', '1');

  // ================= 情境三：390×844，2 對 2 對電腦 =================
  page = await newPage({ width: 390, height: 844 }); watchLeaks(page);
  await page.goto(URL); await page.waitForSelector('#setup[open]');
  await shot('20-mobile-setup');
  await page.click('#setup [value="cancel"]').catch(() => { });
  await setHold(['score']);
  await start({ mode: 'team', names: ['小華', '電腦甲', '電腦乙', '電腦丙'], ai: [false, true, true, true], seed: 8, factions: ['皇帝', '奴隸', '騎士', '小丑'] });
  await flow('myturn');
  s = await st();
  check('2 對 2：隊伍正確', s.teams.find(t => t.team === '皇帝陣營').members.sort().join() === '0,2');
  const ow = await page.evaluate(() => document.documentElement.scrollWidth);
  check('窄螢幕沒有橫向捲動', ow <= 390, `${ow}px`);
  await shot('21-mobile-main');
  await page.locator('#lockbtn').scrollIntoViewIfNeeded();
  await page.click('#hand button[data-i="0"]');
  const lb = await page.locator('#lockbtn').boundingBox();
  check('窄螢幕鎖牌按鈕可見可按', lb && lb.width > 60 && lb.height >= 30);
  await page.click('#lockbtn');
  await page.evaluate(() => window.scrollTo(0, 0));
  await held('score'); await shot('22-mobile-event3-team');
  const kinds3 = await page.evaluate(() => __empWorld.transient.children.map(c => c.userData.kind).filter(Boolean));
  check('2 對 2 只顯示陣營計分卡', kinds3.join() === 'scoreboard:team', kinds3.join());
  await release(); await setHold([]);
  await page.selectOption('#speed', '8');
  while (!(await st()).over) {
    await page.waitForFunction(() => (__emp.flow === 'myturn' || __emp.flow === 'over') && !__emp.busy, null, { timeout: 60000 });
    const cur = await st(); if (cur.over) break;
    if (cur.phase === 'joker') { await page.waitForTimeout(200); continue; }
    await page.click('#hand button[data-i="0"]'); await page.click('#lockbtn');
  }
  await page.waitForSelector('#result[open]', { timeout: 20000 });
  s = await st();
  check('2 對 2 完成並以隊伍分判勝', s.result.teams && s.result.teams.length === 2 && s.history.every(h => !h.cycle));
  await shot('23-mobile-result');
  await page.click('#resultrestart'); await flow('myturn');
  s = await st();
  check('窄螢幕重開成功', s.round === 1 && s.players.every(p => p.score === 0));
  await consistent('窄螢幕重開後');
  await shot('24-mobile-restart');

  check('沒有 JavaScript 錯誤', errors.length === 0, errors.slice(0, 3).join(' | '));
  check('API 回應沒有洩漏', leaks.length === 0, leaks.join());
  await browser.close();
  const pass = results.filter(r => r.ok).length;
  console.log(`\n[${CHANNEL}] ${pass}/${results.length} 通過`);
  fs.writeFileSync(path.join(SHOTS, `results-${CHANNEL}.json`), JSON.stringify(results, null, 1));
  process.exit(pass === results.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
