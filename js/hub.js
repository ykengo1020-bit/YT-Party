// ===== 公開部屋一覧・ランクマッチ・ランキング（サーバーなし）=====
// 決まった名前（HUB_ID）のPeerJS接続を、ゲームを開いている誰かのブラウザが「受付係」として引き受ける。
// 受付係が閉じたら、残っている人の中から自動で次の受付係が決まる。
// 新しいサービスは使わず、今のオンライン対戦と同じPeerJSの無料の仲介サーバーだけで動く。
'use strict';
window.Hub = (function () {
  const HUB_ID = 'yujo-brk-hub-v1';
  const LB_MAX = 200;
  let peer = null, hubPeer = null, conn = null, isHub = false, starting = false, stopped = false;
  const clients = new Map(); // 受付係のとき：peerId -> conn
  const st = { rooms: new Map(), queue: new Map(), lb: new Map(), online: 0 };
  const H = {};
  const on = (ev, fn) => { (H[ev] = H[ev] || []).push(fn); };
  const fire = (ev, ...a) => (H[ev] || []).forEach((f) => { try { f(...a); } catch (e) { console.error(e); } });
  let status = 'off'; // off | connecting | online
  const setStatus = (s) => { status = s; fire('status', s, isHub); };
  // 手元にもランキングを保存（受付係が変わっても消えないように、つないだら受付係へ渡す）
  let lbCache = []; try { lbCache = JSON.parse(localStorage.getItem('yb_lb') || '[]'); } catch (e) { lbCache = []; }
  const saveLb = (list) => { lbCache = list.slice(0, LB_MAX); try { localStorage.setItem('yb_lb', JSON.stringify(lbCache)); } catch (e) { /* noop */ } };

  function start() { stopped = false; if (peer || starting) return; connect(); }
  function connect() {
    if (stopped) return;
    starting = true; setStatus('connecting');
    try { peer = new Peer(undefined, Net.peerOpts()); } catch (e) { starting = false; setStatus('off'); return; }
    peer.on('open', () => tryHub());
    peer.on('error', (e) => {
      if (e.type === 'peer-unavailable') becomeHub();
      else if (!isHub) { starting = false; setStatus('off'); retryLater(8000); }
    });
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { /* noop */ } });
  }
  let retryT = null;
  function retryLater(ms) { clearTimeout(retryT); retryT = setTimeout(() => { if (!stopped && !conn && !isHub) { cleanup(); connect(); } }, ms); }
  function tryHub() {
    let done = false;
    const c = peer.connect(HUB_ID, { serialization: 'json', reliable: true });
    const to = setTimeout(() => { if (!done) { done = true; try { c.close(); } catch (e) { /* noop */ } becomeHub(); } }, 5000);
    c.on('open', async () => {
      if (done) return; done = true; clearTimeout(to); conn = c; starting = false; setStatus('online');
      c.send({ t: 'hello', me: await Account.entry(), lb: lbCache.slice(0, 60) });
    });
    c.on('data', (d) => onMsg(d));
    c.on('close', () => { if (conn === c) { conn = null; setStatus('connecting'); retryLater(300 + Math.random() * 1500); } });
    c.on('error', () => { if (!done) { done = true; clearTimeout(to); becomeHub(); } });
  }
  // 受付係になる（だれもいなかったとき）
  function becomeHub() {
    if (isHub || hubPeer || stopped) return;
    try { hubPeer = new Peer(HUB_ID, Net.peerOpts()); } catch (e) { return; }
    hubPeer.on('open', () => {
      isHub = true; starting = false; setStatus('online');
      for (const e of lbCache) st.lb.set(e.id, e);
      Account.entry().then((e) => e && mergeLb([e]));
    });
    hubPeer.on('error', (e) => {
      if (e.type === 'unavailable-id') { try { hubPeer.destroy(); } catch (er) { /* noop */ } hubPeer = null; retryLater(400 + Math.random() * 800); } // ほかの人が先に受付係になった
    });
    hubPeer.on('connection', (c) => {
      clients.set(c.peer, c);
      c.on('open', () => { clients.set(c.peer, c); st.online = clients.size + 1; });
      c.on('data', (d) => hubHandle(c.peer, d));
      c.on('close', () => { clients.delete(c.peer); st.queue.delete(c.peer); for (const [k, r] of st.rooms) if (r.from === c.peer) st.rooms.delete(k); st.online = clients.size + 1; pushRooms(); });
    });
    hubPeer.on('disconnected', () => { try { hubPeer.reconnect(); } catch (e) { /* noop */ } });
  }
  // ---- 受付係の仕事 ----
  function hubSend(pid, d) { if (pid === 'self') { onMsg(d); return; } const c = clients.get(pid); if (c && c.open) c.send(d); }
  function roomList() { const now = Date.now(); return [...st.rooms.values()].filter((r) => now - r.at < 20000).map(({ from, at, ...r }) => r); }
  function pushRooms() { const d = { t: 'rooms', list: roomList(), online: clients.size + 1, q: st.queue.size }; onMsg(d); for (const c of clients.values()) if (c.open) c.send(d); }
  async function mergeLb(list) {
    let changed = false;
    for (const e of (list || []).slice(0, 80)) {
      const old = st.lb.get(e.id);
      if (old && old.ts >= e.ts) continue;
      if (!(await Account.verify(e))) continue;
      st.lb.set(e.id, e); changed = true;
    }
    if (changed) {
      const top = [...st.lb.values()].sort((a, b) => b.r - a.r).slice(0, LB_MAX);
      st.lb = new Map(top.map((e) => [e.id, e]));
      const d = { t: 'lb', list: top };
      onMsg(d); for (const c of clients.values()) if (c.open) c.send(d);
    }
  }
  function hubHandle(pid, d) {
    if (!d || !d.t) return;
    const now = Date.now();
    if (d.t === 'hello') { mergeLb([d.me].concat(d.lb || []).filter(Boolean)); hubSend(pid, { t: 'rooms', list: roomList(), online: clients.size + 1, q: st.queue.size }); hubSend(pid, { t: 'lb', list: [...st.lb.values()].sort((a, b) => b.r - a.r).slice(0, LB_MAX) }); }
    else if (d.t === 'reg' && d.room && d.room.code) { const r = d.room; st.rooms.set(r.code, { code: String(r.code).slice(0, 6), name: String(r.name || '').slice(0, 20), host: String(r.host || '').slice(0, 10), n: r.n | 0, max: 8, mode: String(r.mode || '').slice(0, 30), rule: String(r.rule || '').slice(0, 40), st: r.st === 'game' ? 'game' : 'lobby', from: pid, at: now }); pushRooms(); }
    else if (d.t === 'unreg') { const r = st.rooms.get(d.code); if (r && r.from === pid) { st.rooms.delete(d.code); pushRooms(); } }
    else if (d.t === 'list') hubSend(pid, { t: 'rooms', list: roomList(), online: clients.size + 1, q: st.queue.size });
    else if (d.t === 'q' && d.me) { st.queue.set(pid, { pid, id: String(d.me.id || pid).slice(0, 16), n: String(d.me.n || '').slice(0, 10), r: +d.me.r || 1000, at: now, mode: d.mode === 'casual' ? 'casual' : 'rank' }); matchmake(); pushRooms(); }
    else if (d.t === 'unq') { st.queue.delete(pid); pushRooms(); }
    else if (d.t === 'lb') mergeLb(d.list || []);
    else if (d.t === 'lbget') hubSend(pid, { t: 'lb', list: [...st.lb.values()].sort((a, b) => b.r - a.r).slice(0, LB_MAX) });
  }
  // レートが近い人同士を組み合わせる（待つほど幅を広げる）
  function matchmake() {
    const now = Date.now();
    // カジュアル：レート関係なし。4人そろうか、2人以上で8秒待ったら開始
    const cq = [...st.queue.values()].filter((e) => e.mode === 'casual').sort((a, b) => a.at - b.at);
    if (cq.length >= 4 || (cq.length >= 2 && now - cq[0].at > 8000)) {
      const grp = cq.slice(0, 4), code = 'C' + Math.random().toString(36).slice(2, 6).toUpperCase();
      grp.forEach((e, i) => { st.queue.delete(e.pid); hubSend(e.pid, { t: 'match', mode: 'casual', code, host: i === 0, n: grp.length, opp: { id: grp[0].id, n: grp.filter((x) => x !== e).map((x) => x.n).join('・'), r: 0 } }); });
    }
    const q = [...st.queue.values()].filter((e) => e.mode !== 'casual').sort((a, b) => a.r - b.r);
    const used = new Set();
    for (let i = 0; i < q.length; i++) {
      const a = q[i]; if (used.has(a.pid)) continue;
      let best = null, bd = 1e9;
      for (let j = 0; j < q.length; j++) {
        const b = q[j]; if (i === j || used.has(b.pid) || b.id === a.id) continue;
        const win = 150 + 30 * Math.min((now - a.at) / 1000, (now - b.at) / 1000);
        const d = Math.abs(a.r - b.r); if (d <= win && d < bd) { bd = d; best = b; }
      }
      if (!best) continue;
      used.add(a.pid); used.add(best.pid); st.queue.delete(a.pid); st.queue.delete(best.pid);
      const code = 'R' + Math.random().toString(36).slice(2, 6).toUpperCase();
      hubSend(a.pid, { t: 'match', code, host: true, opp: { id: best.id, n: best.n, r: best.r } });
      hubSend(best.pid, { t: 'match', code, host: false, opp: { id: a.id, n: a.n, r: a.r } });
    }
  }
  setInterval(() => {
    if (!isHub) return;
    const now = Date.now(); let ch = false;
    for (const [k, r] of st.rooms) if (now - r.at > 20000) { st.rooms.delete(k); ch = true; }
    for (const [k, e] of st.queue) if (now - e.at > 120000) { st.queue.delete(k); ch = true; }
    matchmake();
    if (ch) pushRooms();
  }, 1000);
  // ---- だれでも（受付係も自分あてにはここを通る）----
  const view = { rooms: [], online: 0, q: 0, lb: lbCache };
  function onMsg(d) {
    if (!d || !d.t) return;
    if (d.t === 'rooms') { view.rooms = d.list || []; view.online = d.online || 0; view.q = d.q || 0; fire('rooms', view); }
    else if (d.t === 'lb') { view.lb = d.list || []; saveLb(view.lb); fire('lb', view.lb); }
    else if (d.t === 'match') fire('match', d);
  }
  function send(d) { if (isHub) hubHandle('self', d); else if (conn && conn.open) conn.send(d); }
  function registerRoom(room) { send({ t: 'reg', room }); }
  function unregisterRoom(code) { send({ t: 'unreg', code }); }
  async function queue(mode, name) {
    if (mode === 'casual') { const a = Account.get(); send({ t: 'q', mode: 'casual', me: { id: a ? a.id : 'g' + Math.random().toString(36).slice(2, 9), n: a ? a.name : name || 'プレイヤー', r: 1000 } }); return true; }
    const me = await Account.entry(); if (!me) return false; send({ t: 'q', me }); return true;
  }
  function unqueue() { send({ t: 'unq' }); }
  async function pushMe() { const me = await Account.entry(); if (me) send({ t: 'lb', list: [me] }); }
  function refresh() { send({ t: 'list' }); send({ t: 'lbget' }); }
  function cleanup() {
    try { if (conn) conn.close(); } catch (e) { /* noop */ }
    try { if (peer) peer.destroy(); } catch (e) { /* noop */ }
    try { if (hubPeer) hubPeer.destroy(); } catch (e) { /* noop */ }
    conn = null; peer = null; hubPeer = null; isHub = false; starting = false; clients.clear();
  }
  function stop() { stopped = true; cleanup(); setStatus('off'); }
  return { start, stop, on, registerRoom, unregisterRoom, queue, unqueue, pushMe, refresh, view, get status() { return status; }, get isHub() { return isHub; } };
})();
