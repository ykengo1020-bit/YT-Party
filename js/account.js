// ===== アカウント（このブラウザに保存。サーバーは使わない）=====
// 名前・レート・戦績を保存する。ランキングに載せる情報には署名をつけて、
// 他の人が勝手に自分の名前やレートを書き換えられないようにしている。
'use strict';
window.Account = (function () {
  const KEY = 'yb_acc';
  let acc = null;
  try { acc = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { acc = null; }
  const enc = new TextEncoder();
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function sha(s) { return b64(await crypto.subtle.digest('SHA-256', enc.encode(s))).replace(/[^A-Za-z0-9]/g, '').slice(0, 12); }
  const canSign = !!(window.crypto && crypto.subtle);
  function save() { try { localStorage.setItem(KEY, JSON.stringify(acc)); } catch (e) { /* noop */ } }
  // ランクの名前
  const TIERS = [[0, 'ブロンズ', '#b45309'], [1100, 'シルバー', '#94a3b8'], [1250, 'ゴールド', '#eab308'], [1400, 'プラチナ', '#22d3ee'], [1550, 'ダイヤ', '#818cf8'], [1700, 'マスター', '#f43f5e']];
  function tier(r) { let t = TIERS[0]; for (const x of TIERS) if (r >= x[0]) t = x; return { name: t[1], color: t[2], min: t[0], next: (TIERS[TIERS.indexOf(t) + 1] || [null])[0] }; }
  async function create(name) {
    if (!canSign) throw new Error('このブラウザではアカウントを作れません（https で開いてください）');
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pub = await crypto.subtle.exportKey('jwk', kp.publicKey), priv = await crypto.subtle.exportKey('jwk', kp.privateKey);
    const id = await sha(pub.x + pub.y);
    acc = { v: 1, id, name: String(name || 'プレイヤー').slice(0, 10), pub: { x: pub.x, y: pub.y }, priv, r: 1000, w: 0, l: 0, d: 0, g: 0, ko: 0, best: 1000, created: Date.now(), hist: [] };
    save(); return acc;
  }
  function get() { return acc; }
  function rename(n) { if (!acc) return; acc.name = String(n || acc.name).slice(0, 10); save(); }
  // ランキング用の公開情報（署名つき）
  async function entry() {
    if (!acc) return null;
    const e = { v: 2, id: acc.id, pub: acc.pub, n: acc.name, r: Math.round(acc.r), w: acc.w, l: acc.l, d: acc.d, g: acc.g, tw: acc.tw || 0, tg: acc.tg || 0, k: acc.k || 0, f: acc.f || 0, st: acc.st || 0, bs: acc.bs || 0, ts: Date.now() };
    try {
      const key = await crypto.subtle.importKey('jwk', acc.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
      e.sig = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(msg(e))));
    } catch (er) { return null; }
    return e;
  }
  function msg(e) { return [e.id, e.n, e.r, e.w, e.l, e.d, e.g, e.ts].concat(e.v === 2 ? [e.tw, e.tg, e.k, e.f, e.st, e.bs] : []).join('|'); }
  async function verify(e) {
    try {
      if (!e || !e.pub || !e.sig || typeof e.n !== 'string' || !Number.isFinite(e.r)) return false;
      if ((await sha(e.pub.x + e.pub.y)) !== e.id) return false;
      const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: e.pub.x, y: e.pub.y, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64(e.sig), enc.encode(msg(e)));
    } catch (er) { return false; }
  }
  // ランクマッチの結果でレートを更新（イロレーティング）。res: 1=勝ち 0=負け 0.5=引き分け
  function applyResult(oppR, res, info) {
    if (!acc) return null;
    const K = acc.g < 10 ? 48 : 32;
    const exp = 1 / (1 + Math.pow(10, (oppR - acc.r) / 400));
    const before = acc.r;
    // 連勝ボーナス：2連勝目から上がり幅が10%ずつ増える（最大+50%）
    acc.st = res === 1 ? (acc.st || 0) + 1 : 0; acc.bs = Math.max(acc.bs || 0, acc.st);
    const bonus = res === 1 && acc.st >= 2 ? Math.min(0.5, (acc.st - 1) * 0.1) : 0;
    acc.r = Math.max(100, Math.round(acc.r + K * (res - exp) * (1 + bonus)));
    acc.g++; if (res === 1) acc.w++; else if (res === 0) acc.l++; else acc.d++;
    acc.ko += (info && info.ko) || 0;
    stats(res, info);
    acc.best = Math.max(acc.best || 1000, acc.r);
    acc.hist = [{ t: Date.now(), opp: (info && info.opp) || '?', oppR: Math.round(oppR), res, before, after: acc.r, c: info && info.char }].concat(acc.hist || []).slice(0, 30);
    save(); return { before, after: acc.r, diff: acc.r - before, streak: acc.st, bonus };
  }
  // 全試合（ランク・カジュアル）の通算成績：勝利数・試合数・撃墜・落下
  function stats(res, info) { acc.tg = (acc.tg || 0) + 1; if (res === 1) acc.tw = (acc.tw || 0) + 1; acc.k = (acc.k || 0) + ((info && info.ko) || 0); acc.f = (acc.f || 0) + ((info && info.falls) || 0); }
  function casualResult(res, info) { if (!acc) return null; stats(res, info); save(); return { tw: acc.tw, tg: acc.tg }; }
  // 別のブラウザへ引っ越すためのコード
  function backup() { return acc ? btoa(unescape(encodeURIComponent(JSON.stringify(acc)))) : ''; }
  async function restore(code) {
    const a = JSON.parse(decodeURIComponent(escape(atob(String(code).trim()))));
    if (!a || !a.id || !a.priv || !a.pub) throw new Error('コードが正しくありません');
    if ((await sha(a.pub.x + a.pub.y)) !== a.id) throw new Error('コードが壊れています');
    acc = a; save(); return acc;
  }
  function remove() { acc = null; try { localStorage.removeItem(KEY); } catch (e) { /* noop */ } }
  return { create, get, rename, casualResult, entry, verify, applyResult, backup, restore, remove, tier, TIERS, canSign };
})();
