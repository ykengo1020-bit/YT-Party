// ===== メイン：画面遷移・入力・ロビー・同期 =====
'use strict';
(function () {
  const { CHARS, CHAR_KEYS, STATUS, ITEMS, SHOP_ITEMS, RANDOM_POOL, T } = GD;
  const $ = (id) => document.getElementById(id);
  const show = (id, on = true) => { $(id).classList.toggle('hidden', !on); if (id === 'pause' && on && typeof trainToolsShow === 'function') trainToolsShow(); };
  const SCREENS = ['title', 'select', 'lobby', 'vote'];
  const screen = (id) => SCREENS.forEach((s) => show(s, s === id));

  const S = {
    mode: 'title', role: 'solo', name: '', char: 'kenken',
    lobby: { members: [], lives: 2, cpu: 3, lvl: 5, mode: 0, teams: 2, ff: 0, cpuTeams: [], items: GD.SPAWN_ITEMS.slice(), itemRate: 2 },
    game: null, myPid: 0, peerMap: new Map(),
    snaps: [], fxQ: [], netAcc: 0, inAcc: 0, acc: 0,
    lastSnap: null, ended: false, paused: false, shopOpen: false,
  };
  let thumbs = {};
  const LV_NAMES = ['はじめて', 'よわい', 'ややよわい', 'ふつうより下', 'ふつう', 'ふつうより上', 'つよい', 'かなりつよい', '最強'];
  const input = { mx: 0, mz: 0, ay: 0, ap: 0, b: {}, c: {}, sel: 0, useHold: false, buy: null };
  const keys = {};
  const cam = { yaw: 0, pitch: 0.42 };

  // ---------- 初期化 ----------
  Render.init($('c'));
  Settings.init();
  Settings.onChange((st) => { Render.applySettings(st); Sfx.setVolumes(st.master, st.bgm, st.sfx); applyMobile(); updateKeyTexts(); S.faceSet = false; });
  thumbs = Render.thumbnails();
  Render.previewChar();
  S.name = localStorage.getItem('yb_name') || ('プレイヤー' + ((Math.random() * 90 + 10) | 0));
  S.char = localStorage.getItem('yb_char') || 'kenken';
  if (!CHARS[S.char]) S.char = 'kenken';
  $('name').value = S.name;

  function toast(s, ms = 2200) {
    const d = document.createElement('div'); d.className = 'toast'; d.textContent = s; document.body.appendChild(d);
    setTimeout(() => d.remove(), ms);
  }
  function saveName() { S.name = ($('name').value || 'プレイヤー').slice(0, 10); localStorage.setItem('yb_name', S.name); }

  // ---------- キャラ選択 ----------
  let selCb = null, selCur = null;
  function buildCards() {
    const g = $('cards'); g.innerHTML = '';
    for (const k of CHAR_KEYS) {
      const C = CHARS[k];
      const d = document.createElement('div'); d.className = 'card'; d.dataset.k = k;
      d.innerHTML = `<img src="${thumbs[k]}"><div class="nm">${C.name}</div><div class="bars">${['パワー', 'スピード', '重さ'].map((n, i) => `<div class="bar">${n}<i><b style="width:${C.stats[i] * 20}%"></b></i></div>`).join('')}</div>`;
      d.onclick = () => { if (selCur !== k) selSkill = 0; selCur = k; Sfx.init(); Sfx.play('click'); renderSel(); };
      g.appendChild(d);
    }
  }
  let selSkill = 0;
  const SP_VID = { ayu: 1, nimo: 1, takara: 1, hiro: 1, wikitto: 1 };
  function renderSel() {
    document.querySelectorAll('.card').forEach((c) => c.classList.toggle('sel', c.dataset.k === selCur));
    const C = CHARS[selCur];
    const resName = { low: '低い', slow: 'やや低い', normal: '普通', shigh: 'やや高い', high: '高い', iron: '鉄壁' }[C.res];
    const hasSp = !!SP_VID[selCur];
    if (selSkill === 'p' && !hasSp) selSkill = 0;
    if (selSkill !== 'p' && selSkill >= C.skills.length) selSkill = 0;
    $('detail').innerHTML = `<div>
        <div class="vbox"><video id="skVid" muted loop playsinline autoplay></video></div>
        <div class="row" style="align-items:baseline;gap:12px"><h3 style="flex:0 0 auto;margin:0">${C.name}</h3><div class="d">${C.desc}</div></div>
        <div class="d" style="margin:4px 0 6px">状態異常耐性：<b>${resName}</b>${C.weak.length ? '（' + C.weak.map((w) => STATUS[w].name).join('・') + 'にかかりやすい）' : ''}</div></div>
      <div><div class="tiny" style="margin-bottom:2px">技をクリックすると上に動画が出ます</div>
        <div class="sk ${hasSp ? 'click' : ''} ${selSkill === 'p' ? 'on' : ''}" data-s="p">${hasSp ? '<span class="play">▶ 動画</span>' : ''}<b>パッシブ【${C.passive.name}】</b><br>${keyDesc(C.passive.desc)}</div>
        ${C.skills.map((sk, i) => `<div class="sk click ${selSkill === i ? 'on' : ''}" data-s="${i}"><span class="play">▶ 動画</span><span class="key">${Settings.key('s' + (i + 1))}</span><span class="tp">TP${sk.tp}</span><b>${sk.name}</b><br>${sk.desc}</div>`).join('')}</div>`;
    const v = $('skVid');
    v.src = selSkill === 'p' ? `media/skills/sp_${selCur}.mp4` : `media/skills/sk_${selCur}_${selSkill}.mp4`;
    v.poster = v.src.replace('.mp4', '.jpg');
    const pr = v.play(); if (pr && pr.catch) pr.catch(() => {});
    $('detail').querySelectorAll('.sk.click').forEach((el) => (el.onclick = () => { selSkill = el.dataset.s === 'p' ? 'p' : +el.dataset.s; Sfx.play('click'); renderSel(); }));
  }
  let selBack = null;
  function openSelect(cb, back) {
    selCb = cb; selBack = back || null; selCur = S.char; buildCards(); renderSel(); screen('select');
  }
  // もどる：ロビーから来たらロビーへ、それ以外はタイトルへ
  $('bSelBack').onclick = () => { Sfx.play('click'); if (selBack) selBack(); else toTitle(); };
  $('bSelOk').onclick = () => { S.char = selCur; localStorage.setItem('yb_char', S.char); Sfx.play('pickup'); if (selCb) selCb(selCur); };

  // ---------- タイトル ----------
  $('bSolo').onclick = () => { Sfx.init(); saveName(); S.role = 'solo'; openSelect(() => enterLobby()); };
  $('bHost').onclick = () => { Sfx.init(); saveName(); $('roomName').value = (S.name || 'プレイヤー') + 'の部屋'; show('mkRoom'); };
  $('bJoin').onclick = async () => {
    Sfx.init(); saveName();
    const code = $('roomIn').value.trim().toUpperCase();
    if (code.length < 4) { $('tErr').textContent = '部屋コードを入れてください'; return; }
    $('tErr').textContent = '接続中…';
    setupClientNet();
    try {
      await Net.join(code);
      S.role = 'client'; S.code = code; $('tErr').textContent = '';
      openSelect((c) => { Net.sendHost({ t: 'char', char: c }); screen('lobby'); renderLobby(); });
      Net.sendHost({ t: 'hello', name: S.name, char: S.char });
    } catch (e) { $('tErr').textContent = e.message || String(e); Net.close(); }
  };
  $('roomIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('bJoin').click(); });
  $('bHelp').onclick = () => show('help'); $('bRules').onclick = () => openRules();
  $('bRules2').onclick = () => openRules();
  $('bSet').onclick = () => Settings.open(); $('bSet2').onclick = () => Settings.open();
  // ---------- ルール説明（動画つき）----------
  const K = (a) => '<kbd>' + Settings.key(a) + '</kbd>';
  const RULES = [
    { v: 'rule_punch', t: '殴ってヘロヘロ値を上げる', x: () => `${K('punch')}でパンチ。当てるたびに相手の<b>ヘロヘロ値（%）</b>が上がります。<b>3連続で当てるとコンボ</b>になり、3発目で大きく吹っ飛ばせます。<br>${K('punch')}を長押しすると<b>溜めパンチ</b>。手が光ったら離すと大きく吹っ飛ばせます。空中で押すとドロップキック。<br>ヘロヘロ値は時間では減らず、<b>100%を超えて999%まで</b>溜まります（落ちると0%に戻る）。` },
    { v: 'rule_smash', t: 'ヘロヘロ値が高いほど遠くへ吹っ飛ぶ', x: () => `ヘロヘロ値が高い相手ほど、同じ攻撃でも遠くまで飛びます。100%前後の溜めパンチなら中央からでも場外まで飛ぶことも。<br><b>場外に落ちるとストック-1</b>。ストックが0になると脱落、<b>最後の一人が優勝</b>です。落ちてもストックが残っていれば3秒後に空から復帰します。<br>ロビーの<b>「ルール」</b>で、ストック数（1〜9機）や<b>タイム制</b>（時間内に落とした数−落ちた数で勝負）、ふっとび率などを変えられます。` },
    { v: 'rule_grab', t: '掴んで、持ち上げて、投げる', x: () => `${K('grab')}を長押しすると目の前の相手を掴みます。<b>0.5秒以上掴むと持ち上げ</b>、ボタンを離すと向いている方向へ投げます。<br>掴んだまま場外のほうへ歩いて行って投げるのが一番の勝ち筋。<br>掴まれた側は ${K('punch')} や ${K('jump')} を連打すると振りほどけます。` },
    { v: 'rule_stun', t: '100%・150%・200%…で気絶', x: () => `ヘロヘロ値が<b>100%・150%・200%…と50%刻みのラインを超えるたびに約1.3秒気絶</b>します（頭の上に星）。<br>気絶した相手は掴んで運び放題。ヘロヘロ値が高いほど、掴まれたときに振りほどくのも大変になります。` },
    { v: 'rule_ledge', t: '二段ジャンプと崖つかまりで復帰', x: () => `空中でもう1回 ${K('jump')} が使えます（<b>二段ジャンプ</b>。宙返りしながら高く跳ぶ）。地面・浮き床・崖につかまると回復します。<br>ステージの端に手が届くと<b>自動で崖につかまり</b>ます。${K('jump')}で登る、${K('dash')}で手を離す。<br>崖につかまっている相手は殴ると手を離します。` },
    { v: 'rule_guard', t: 'ガードと頭突き', x: () => `${K('guard')}を長押しすると<b>正面からのパンチをほぼ防げます</b>（青い火花）。ただし掴みは防げません。<br>${K('head')}は頭突き。届く距離は短いけれどヘロヘロ値が大きく上がります。<br><b>強攻撃</b>（${K('heavy')}）は直前の攻撃で技が変わります：強だけ＝スマッシュ、弱→強＝アッパー（上に打ち上げ）、弱→弱→強＝回し蹴り（まわり全部）、空中で強＝メテオ（下にたたき落とす）、ダッシュ中に強＝タックル。` },
    { v: 'rule_item', t: 'アイテム', x: () => `ステージにはアイテムが湧きます。手ぶらで触れると拾います。<br><b>どのアイテムも ${K('use')} で使う</b>（武器なら撃つ・振る）、${K('drop')}で投げる。武器を持っていても ${K('punch')} は素手のパンチです。<br><table><tr><td>AR</td><td>長押しで連射して押し出す</td></tr><tr><td>SR</td><td>長押しで溜めて、離すと撃つ。大ふっとび</td></tr><tr><td>SG</td><td>近距離で特大ふっとび</td></tr><tr><td>モニター</td><td>振り回してモニターパンチ</td></tr><tr><td>ピコピコハンマー</td><td>振りかぶって叩く。真上に高くふっとぶ</td></tr><tr><td>ボム</td><td>投げると少しして爆発</td></tr><tr><td>バナナの皮</td><td>足元に置く。踏むとすべって転ぶ</td></tr><tr><td>バリア</td><td>6秒間ダメージとふっとびを大きく減らす</td></tr><tr><td>LANケーブル</td><td>投げて相手を5秒縛る</td></tr><tr><td>ゲーミングチェア</td><td>乗って突進</td></tr><tr><td>エナドリ／五苓散／デトックス</td><td>スピードアップ／状態異常回復／状態異常無効</td></tr></table>` },
    { v: null, t: '浮き床と地形', x: () => `ステージには高低差と<b>浮き床</b>があります。浮き床は<b>下からジャンプですり抜けて上に乗れます</b>。<br>浮き床から降りたいときは ${K('guard')} を押しながら ${K('jump')}。<br>動く浮き床は乗っている人を一緒に運びます。段差は普通のジャンプで登れる高さです。` },
    { v: null, t: 'マップの効果', x: () => `マップによっては特別な効果があります（ロビーの「ルール」→「マップの効果」でオフにもできる）。<table>${GD.MAP_KEYS.filter((k) => GD.MAPS[k].fxName).map((k) => `<tr><td><b>${GD.MAPS[k].name}</b></td><td><b>${GD.MAPS[k].fxName}</b>：${GD.MAPS[k].desc}</td></tr>`).join('')}<tr><td><b>港のコンテナ</b></td><td><b>海</b>：落ちると水しぶきを上げて即場外</td></tr></table>` },
    { v: null, t: 'チーム戦', x: () => `ロビーでホストが<b>「チーム戦」</b>を選ぶと、2〜4チームに分かれて戦えます。<br>自分のカードをクリックするとチームが変わります（ホストはCPUも含めて全員を変えられる）。<br>「味方への攻撃：当たらない」なら、味方にはパンチ・掴み・スキルが当たりません。「当たる」にすると巻き込み注意。<br><b>相手チームを全員脱落させたチームの勝ち</b>。足元の輪と名前の色が自分のチームの色です。` },
    { v: null, t: 'TP・スキル・交換券', x: () => `<b>TPは5秒ごとに1ずつ</b>自動で貯まります（最大30）。相手を落とすと+2、投げると+1。<br>${K('s1')}〜${K('s4')}でキャラごとのスキル（TPを消費）、${K('v')}でキャラ固有アクション。<br>スキルの中身はキャラ選択画面で<b>動画つきで確認</b>できます。<br>相手を3回落とすと<b>アイテム交換券</b>。${K('shop')}で好きなアイテムと交換できます。` },
    { v: null, t: '状態異常', x: () => `スキルで状態異常にかかることがあります。重ねがけされると段階（Lv）が上がり長引きます。<table>${GD.STATUS_KEYS.map((k) => `<tr><td><span class="chip" style="background:${STATUS[k].color}">${STATUS[k].name}</span></td><td>${STATUS_DESC[k]}</td></tr>`).join('')}</table>` },
    { v: 'rule_gachi', t: '時間で変わるステージ', x: () => `<table><tr><td><b>0:00〜3:00</b></td><td>ギミック期。1分ごとにギミックが変わる（強風・すべる床・ベルトコンベア・崩れる床・消える床・上下する床）</td></tr><tr><td><b>3:00〜</b></td><td>ガチ乱闘期。外周が赤く光ってから30秒ごとに崩れていく。復帰直後の無敵なし</td></tr></table>30秒ごとにイベント抽選：アイテムシャッフル／アイテム配布／停電（真っ暗→全員TP+5）／食中毒（全員5G）。<br>ギミック・時間で進むイベント・ランダムイベントは、ロビーの「ルール」でそれぞれオフにできます。` },
    { v: 'rule_mars', t: '9:00 Mars襲来', x: () => `決着がつかないまま9分経つと<b>Mars</b>が降ってきます。周りを叩きつけたり、隕石や流星群を落としてきます。<br>勝つ方法は2つ：<b>耐久値90を削り切る</b>か、<b>3分以内に状態異常を7回当てる</b>。勝てば生き残った全員の勝利。<br>3分を過ぎると毎20秒「★おしまい★」の抽選が始まり、当たると全員敗北です。` },
    { v: 'rule_cookie', t: 'クッキー☆アイテム', x: () => `Mars戦中は<b>SST</b>が出現します。${K('use')}でMarsに使うと<b>30%で撃退</b>（勝利ではなく、ゲームが続く）。<br>${K('use')}長押し＋TP20で<b>改造SST</b>に改造すると確定で撃退できます。<br>撃退すると18:00に<b>Mars（真）</b>が乱入。21:00までに優勝者が出なければ強制終了です。` },
  ];
  const STATUS_DESC = {
    majigire: 'パンチ1.5倍。でもガードできず、手を離すと勝手に前進', kyouki: '掴み・投げ2倍で振りほどかれない。ときどき操作が反転', lag: '入力が0.4秒遅れ、ときどき少し前の位置に戻る',
    nanchou: '音がほぼ聞こえず、名札と画面外の矢印が消える', g5: '10秒ごとにお腹を抱えて2秒動けない', gamechu: '画面の半分が別ゲーで埋まる',
    hagotae: '掴みが振りほどかれにくい。ときどき噛んで固まる、ジャンプが低い', hiroyuki: '殴られると自動で「論破！」して押し返す。自分のパンチは弱くなる',
    musicbot: 'BGMのビートに合わせて殴ると強化（ヒロは2倍）', takawarai: '笑いが止まらず2秒動けない', naeochi: '5秒棒立ち。TP-2',
    keyboard: 'パンチ・掴み・ジャンプ・ダッシュのどれか1つが使えない', tapioka: 'うぃきっとを攻撃できない。近くにいると動きが遅い',
  };
  let rulePage = 0;
  function openRules() { show('rules'); drawRules(); if (document.pointerLockElement) document.exitPointerLock(); }
  function drawRules() {
    const r = RULES[rulePage];
    $('rbNav').innerHTML = RULES.map((x, i) => `<button class="${i === rulePage ? 'on' : ''}" data-i="${i}"><span class="n">${i + 1}</span>${x.t}${x.v ? '<span class="v">▶</span>' : ''}</button>`).join('');
    $('rbNav').querySelectorAll('button').forEach((b) => (b.onclick = () => { rulePage = +b.dataset.i; Sfx.play('click'); drawRules(); }));
    $('rbTitle').textContent = r.t; $('rbText').innerHTML = r.x();
    const v = $('rbVid');
    show('rbNone', !r.v); v.classList.toggle('hidden', !r.v);
    if (r.v) { v.src = `media/rules/${r.v}.mp4`; v.poster = `media/rules/${r.v}.jpg`; const pr = v.play(); if (pr && pr.catch) pr.catch(() => {}); }
    else { v.removeAttribute('src'); v.load(); $('rbNone').textContent = r.t; }
    $('rbPage').textContent = `${rulePage + 1} / ${RULES.length}`;
    $('rbPrev').disabled = rulePage === 0; $('rbNext').disabled = rulePage === RULES.length - 1;
  }
  $('rbPrev').onclick = () => { if (rulePage > 0) { rulePage--; drawRules(); } };
  $('rbNext').onclick = () => { if (rulePage < RULES.length - 1) { rulePage++; drawRules(); } };

  // 操作説明などのキー表示を設定に合わせる
  function updateKeyTexts() {
    if (S.mobile) return updateKeyTextsMobile();
    const raw = (a) => Settings.get().keys[a];
    const cap = (a) => { const c = raw(a), l = Settings.key(a); return `<span class="cap ${c && c.startsWith('Mouse') ? 'm' : ''} ${l.length > 3 ? 'wide' : ''}">${esc(l)}</span>`; };
    const row = (keys, t, sub) => `<div class="hrow"><div class="ks">${keys}</div><div class="t">${t}${sub ? `<small>${sub}</small>` : ''}</div></div>`;
    const card = (title, color, body) => `<div class="hcard"><h4 style="background:${color}">${title}</h4><div class="hb">${body}</div></div>`;
    const plus = '<i>＋</i>';
    // マウスの図：割り当てられているボタンに色をつける
    const mb = (n) => Object.keys(Settings.get().keys).filter((a) => raw(a) === 'Mouse' + n).map((a) => (Settings.ACTIONS.find((x) => x[0] === a) || [0, a])[1].replace(/（.*?）/g, '')).join('／') || '—';
    const mouseSvg = `<svg width="62" height="88" viewBox="0 0 62 88"><rect x="3" y="3" width="56" height="82" rx="28" fill="#fff" stroke="#15121f" stroke-width="4"/><path d="M31 3 V38 M3 38 H59" stroke="#15121f" stroke-width="3"/><path d="M5 36 V30 A26 26 0 0 1 29 5 V36 Z" fill="#ff4d8d"/><path d="M33 5 A26 26 0 0 1 57 30 V36 H33 Z" fill="#3be2ff"/><rect x="27" y="12" width="8" height="16" rx="4" fill="#ffd23b" stroke="#15121f" stroke-width="2.5"/></svg>`;
    $('helpKeys').innerHTML = [
      card('移動', '#3b82f6',
        `<div class="hrow"><div class="wasd">${cap('fwd')}${cap('left')}${cap('back')}${cap('right')}</div><div class="t">移動<small>カメラの向きが「前」</small></div></div>` +
        row(cap('jump'), 'ジャンプ', '空中でもう1回＝二段ジャンプ。崖では登る') +
        row(cap('dash'), 'ダッシュ', '崖につかまっているときは手を離す') +
        row(cap('guard') + plus + cap('jump'), '浮き床から降りる')),
      card('攻撃', '#ef4444',
        row(cap('punch'), '弱攻撃（パンチ）', '左右交互。3連続で当てるとコンボで大きく吹っ飛ぶ') +
        row(cap('heavy'), '強攻撃', '強だけ=スマッシュ／弱→強=アッパー／弱→弱→強=回し蹴り／空中=メテオ／ダッシュ中=タックル') +
        row(cap('punch') + '<i>長押し</i>', '溜めパンチ', '手が光ったら離す') +
        row(cap('head'), '頭突き', '届く距離は短いがヘロヘロ値が大きく上がる') +
        row(cap('guard') + '<i>長押し</i>', 'ガード', '正面のパンチを防ぐ（掴みは防げない）')),
      card('掴み・投げ', '#f97316',
        row(cap('grab') + '<i>長押し</i>', '掴む', '0.5秒以上で持ち上げる') +
        row('<i>離す</i>', '投げる', '向いている方向へ。場外の近くで投げると強い') +
        row(cap('punch') + '<i>連打</i>', '掴まれたら振りほどく', 'ジャンプの連打でもOK。ヘロヘロ値が高いほど大変')),
      card('スキル', '#7c5cff',
        row(cap('s1') + cap('s2') + cap('s3') + cap('s4'), 'スキル', 'TPを使う。TPは5秒ごとに1ずつ貯まる') +
        row(cap('v'), 'キャラ固有アクション', 'ayuのバイク・にもの大鎌・タカラソドの武器呼び出し') +
        row('<span class="cap wide">ホイール</span>', '選ぶ', 'ロール付与の状態異常・呼び出す武器') +
        row(cap('g') + '<i>×8</i>', 'リズム（ヒロ専用）', '0.5秒間隔で刻むとアイテム')),
      card('アイテム', '#16a34a',
        row('<i>触れる</i>', '拾う', '手ぶらのときに近づくだけ') +
        row(cap('use'), '使う', 'どのアイテムもこのボタン。AR・SRは長押し、SRは離して撃つ') +
        row(cap('use') + '<i>長押し</i>', 'SSTを改造', 'TP20を使って確定で撃退できる改造SSTに') +
        row(cap('drop'), '投げる', '投げたアイテムは当たると少しダメージ') +
        row(cap('shop'), '交換所', '相手を3回落とすと交換券がもらえる')),
      card('カメラ・その他', '#64748b',
        `<div class="hrow"><div class="ks mouse">${mouseSvg}</div><div class="t">マウス<small><b style="color:#e11d74">左</b> ${mb(0)}<br><b style="color:#0891b2">右</b> ${mb(2)}<br><b style="color:#b45309">ホイール</b> 選ぶ</small></div></div>` +
        row(cap('camL') + cap('camR'), 'カメラを回す', 'マウスでも回せる（画面をクリックで固定）') +
        row(cap('help') + cap('mute'), '操作説明 ／ 音オンオフ') +
        row('<span class="cap wide">Esc</span>', 'メニュー', '設定・ルール説明・タイトルへ')),
    ].join('');
    $('helpSet').textContent = 'キーを変える';
    $('helpTip').innerHTML = 'キーやマウス感度は「設定」から好きなように変えられます。この画面の表示も変えたキーに合わせて変わります。';
    $('hint').textContent = `[${Settings.key('help')}] 操作説明　[${Settings.key('mute')}] 音　[Esc] 設定・メニュー`;
  }
  // 説明文の [V] [G] などを、いまのキー設定（モバイル版ならボタン名）に置き換える
  function keyDesc(t) { return String(t).replace('[V]', `[${Settings.key('v')}]`).replace('[G]', `[${Settings.key('g')}]`).replace('ホイールで', S.mobile ? '白い帯をタップして' : 'ホイールで'); }
  // モバイル版の操作説明
  function updateKeyTextsMobile() {
    const COL = { punch: '#ef4444', heavy: '#9333ea', jump: '#3b82f6', grab: '#f97316', guard: '#0ea5e9', head: '#e11d48', dash: '#6366f1', use: '#16a34a', drop: '#65a30d' };
    const bi = (a, txt) => `<span class="tbi" style="background:${COL[a] || '#7c5cff'}">${txt || Settings.key(a)}</span>`;
    const row = (k, t, sub) => `<div class="hrow"><div class="ks">${k}</div><div class="t">${t}${sub ? `<small>${sub}</small>` : ''}</div></div>`;
    const card = (title, color, body) => `<div class="hcard"><h4 style="background:${color}">${title}</h4><div class="hb">${body}</div></div>`;
    const ges = (t) => `<span class="gest">${t}</span>`;
    // 画面の配置図（実際のボタン位置から作る）
    const sw = !!Settings.get().tSwap, W = 300, H = 140, k = 0.36;
    let dots = '';
    document.querySelectorAll('#tBtns .tb').forEach((b) => {
      const cs = b.style, x = +cs.getPropertyValue('--x'), y = +cs.getPropertyValue('--y'), sz = +cs.getPropertyValue('--s');
      const r = (sz * k) / 2, cx = sw ? x * k + r + 6 : W - x * k - r - 6, cy = H - y * k - r - 6;
      dots += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${COL[b.dataset.a]}" stroke="#15121f" stroke-width="2"/><text x="${cx}" y="${cy + 3}" font-size="7.5" font-weight="900" text-anchor="middle" fill="#fff">${Settings.key(b.dataset.a)}</text>`;
    });
    const sx = sw ? W - 62 : 62;
    const diagram = `<svg viewBox="0 0 ${W} ${H}" class="phone"><rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="16" fill="#2a2140" stroke="#15121f" stroke-width="4"/>
      <rect x="${sw ? W * 0.6 : 6}" y="6" width="${W * 0.4 - 6}" height="${H - 12}" rx="12" fill="rgba(59,130,246,.18)" stroke="#3b82f6" stroke-dasharray="4 3"/>
      <circle cx="${sx}" cy="${H - 46}" r="24" fill="rgba(255,255,255,.25)" stroke="#fff" stroke-width="2"/><circle cx="${sx + 8}" cy="${H - 52}" r="11" fill="#fff"/>
      <text x="${sx}" y="20" font-size="9" font-weight="900" text-anchor="middle" fill="#93c5fd">ここをドラッグで移動</text>
      <text x="${W / 2}" y="${H / 2 - 8}" font-size="9" font-weight="900" text-anchor="middle" fill="#fde68a">空いている所を</text><text x="${W / 2}" y="${H / 2 + 4}" font-size="9" font-weight="900" text-anchor="middle" fill="#fde68a">ドラッグでカメラ</text>
      <g>${[0, 1, 2, 3].map((i) => `<rect x="${(sw ? 8 : W - 106) + i * 24}" y="8" width="20" height="15" rx="4" fill="#fff8ec" stroke="#15121f" stroke-width="1.5"/><text x="${(sw ? 18 : W - 96) + i * 24}" y="18.5" font-size="7" font-weight="900" text-anchor="middle">S${i + 1}</text>`).join('')}</g>
      <text x="${sw ? 108 : W - 110}" y="18.5" font-size="7" font-weight="900" fill="#fff" text-anchor="${sw ? 'start' : 'end'}">スキル（タップ）→</text>
      ${dots}</svg>`;
    $('helpKeys').innerHTML = `<div class="hcard wide"><h4 style="background:#15121f">画面の配置（スマホを横向きで）</h4><div class="hb" style="align-items:center">${diagram}</div></div>` + [
      card('移動', '#3b82f6',
        row(ges('左側をドラッグ'), '移動', '指を置いた所にスティックが出る。倒すほど速い') +
        row(bi('jump'), 'ジャンプ', '空中でもう1回＝二段ジャンプ。崖では登る') +
        row(bi('dash'), 'ダッシュ', '崖につかまっているときは手を離す') +
        row(bi('guard') + '<i>＋</i>' + bi('jump'), '浮き床から降りる', 'ガードを押したままジャンプ')),
      card('攻撃', '#ef4444',
        row(bi('punch'), '弱攻撃', '3連続で当てるとコンボで大きく吹っ飛ぶ') +
        row(bi('heavy'), '強攻撃', '弱→強でアッパー、弱→弱→強で回し蹴り、空中でメテオ、ダッシュ中はタックル') +
        row(bi('punch') + '<i>長押し</i>', '溜めパンチ', '手が光ったら指を離す') +
        row(bi('head'), '頭突き', '届く距離は短いがヘロヘロ値が大きく上がる') +
        row(bi('guard') + '<i>長押し</i>', 'ガード', '正面のパンチを防ぐ（掴みは防げない）')),
      card('掴み・投げ', '#f97316',
        row(bi('grab') + '<i>長押し</i>', '掴む', '0.5秒以上で持ち上げる') +
        row(ges('指を離す'), '投げる', 'カメラの向きへ投げる。場外の近くで投げると強い') +
        row(bi('punch') + '<i>連打</i>', '掴まれたら振りほどく', 'ジャンプの連打でもOK')),
      card('スキル', '#7c5cff',
        row(ges('右上のスキル'), 'スキル', 'タップで使う。TPは5秒ごとに1ずつ貯まる') +
        row(ges('ピンクの枠'), 'キャラ固有アクション', 'バイク・大鎌・武器呼び出し・リズム（ヒロ）') +
        row(ges('白い帯をタップ'), '選ぶ', 'ロール付与の状態異常・呼び出す武器を切り替え') +
        row(ges('向き'), '狙うスキル', 'カメラの向きにいる相手を狙う')),
      card('アイテム', '#16a34a',
        row(ges('触れる'), '拾う', '手ぶらのときに近づくだけ') +
        row(bi('use'), '使う', 'どのアイテムもこのボタン。AR・SRは長押し、SRは離して撃つ') +
        row(bi('use') + '<i>長押し</i>', 'SSTを改造', 'TP20を使って改造SSTに') +
        row(bi('drop'), '投げる', '当たると少しダメージ') +
        row('<span class="tbi sq">交換</span>', '交換所', '交換券を持っているときだけ右上に出る')),
      card('カメラ・その他', '#64748b',
        row(ges('右側をドラッグ'), 'カメラを回す', '感度は「設定」で変えられる') +
        row('<span class="tbi sq">Ⅱ</span>', '一時停止', '設定・ルール説明・タイトルへ') +
        row('<span class="tbi sq">？</span>', 'この操作説明') +
        row(ges('全画面'), '全画面にする', 'タイトルか一時停止メニューのボタンから')),
    ].join('');
    $('helpSet').textContent = 'ボタン設定';
    $('helpTip').innerHTML = 'ボタンの大きさ・濃さ・左右の入れ替え、カメラ感度は「設定」で変えられます。PCのキー操作に戻したいときはタイトルの「📱 モバイル版」ボタンでオフにしてください。';
    $('hint').textContent = '';
  }
  document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => b.closest('.ov').classList.add('hidden')));

  // ---------- ロビー ----------
  function enterLobby() {
    const L = S.lobby;
    if (S.role !== 'client') {
      const me = L.members.find((m) => m.key === 'me');
      if (me) { me.char = S.char; me.name = S.name; } else L.members.unshift({ key: 'me', name: S.name, char: S.char });
    }
    screen('lobby'); renderLobby(); pushLobby(); rankAutoStart();
  }
  function pushLobby() { if (S.role === 'host') Net.broadcast({ t: 'lobby', L: lobbyPublic() }); }
  function lobbyPublic() {
    const L = S.lobby; fixTeams();
    return { members: L.members.map((m) => ({ key: m.key, name: m.name, char: m.char, team: m.team | 0 })), lives: L.lives, rules: L.rules, cpu: L.cpu, lvl: L.lvl, mode: L.mode, teams: L.teams, ff: L.ff, cpuTeams: L.cpuTeams, items: L.items, itemRate: L.itemRate, playing: S.mode === 'game' && !S.ended, rv: S.rv ? { c: rvCounts(), w: S.rv.who, left: Math.max(0, Math.ceil((S.rv.end - Date.now()) / 1000)), win: S.rv.win } : null };
  }
  // チーム：人数が少ないチームへ自動で入れる。範囲外のチームは直す
  function cpuCount() { const L = S.lobby; return Math.max(0, Math.min(L.cpu, 8 - L.members.length)); }
  function smallestTeam(extra = []) {
    const L = S.lobby, n = Array(L.teams).fill(0);
    L.members.forEach((m) => { if (m.team < L.teams) n[m.team]++; });
    extra.forEach((t) => n[t]++);
    return n.indexOf(Math.min(...n));
  }
  function fixTeams() {
    const L = S.lobby;
    L.members.forEach((m) => { if (m.team === undefined || m.team >= L.teams) m.team = smallestTeam(); });
    const cpus = [];
    for (let i = 0; i < cpuCount(); i++) {
      let t = L.cpuTeams[i];
      if (t === undefined || t >= L.teams) t = smallestTeam(cpus);
      cpus.push(t);
    }
    L.cpuTeams = cpus;
  }
  function rebalance() { const L = S.lobby; L.members.forEach((m, k) => (m.team = k % L.teams)); L.cpuTeams = []; fixTeams(); }
  function cycleTeam(key) {
    const L = S.lobby;
    if (key.startsWith('cpu:')) { const i = +key.slice(4); L.cpuTeams[i] = ((L.cpuTeams[i] | 0) + 1) % L.teams; }
    else { const m = L.members.find((x) => x.key === key); if (m) m.team = ((m.team | 0) + 1) % L.teams; }
    Sfx.play('click'); renderLobby(); pushLobby();
  }
  function renderLobby() {
    const L = S.lobby;
    const isHost = S.role !== 'client';
    if (isHost) fixTeams();
    const team = !!L.mode;
    const myKey = S.role === 'client' ? Net.myId : 'me';
    $('lbTitle').textContent = S.role === 'solo' ? 'CPU戦の準備' : isHost ? 'ロビー（あなたがホスト）' : 'ロビー';
    show('codeBox', S.role !== 'solo');
    $('code').textContent = S.code || '-----';
    show('hostOpts', isHost && !S.ranked);
    show('rulePick', isHost && !S.ranked);
    show('teamOpts', isHost && team);
    $('bStart').classList.toggle('hidden', !isHost || !!S.ranked);
    renderRankVote();
    if (S.ranked) $('lbTitle').textContent = S.ranked.casual ? 'カジュアルマッチ' : 'ランクマッチ vs ' + S.ranked.opp.n + '（レート' + S.ranked.opp.r + '）';
    const badge = (t) => (team ? `<div class="tbadge" style="background:${GD.TEAMS[t].css}">${GD.TEAMS[t].name}チーム</div>` : '');
    const tstyle = (t) => (team ? `style="border-color:${GD.TEAMS[t].css};box-shadow:0 0 0 3px ${GD.TEAMS[t].css}55"` : '');
    const canClick = (key) => team && (isHost || key === myKey);
    const list = L.members.map((m) => `<div class="mem ${canClick(m.key) ? 'tclick' : ''} ${m.key === myKey ? 'mine' : ''}" data-key="${esc(m.key)}" ${tstyle(m.team | 0)}>${badge(m.team | 0)}<img src="${thumbs[m.char]}"><div>${esc(m.name)}${m.key === myKey ? '（あなた）' : ''}</div><div class="who">${CHARS[m.char].name}</div></div>`);
    const cpuN = Math.min(L.cpu, 8 - L.members.length);
    for (let i = 0; i < cpuN; i++) { const t = (L.cpuTeams && L.cpuTeams[i]) | 0; list.push(`<div class="mem cpu ${team && isHost ? 'tclick' : ''}" data-key="cpu:${i}" ${tstyle(t)}>${badge(t)}<img src="${thumbs[CHAR_KEYS[(i * 3 + 1) % 8]]}" style="opacity:.35"><div>CPU ${i + 1}</div><div class="who">ランダム</div></div>`); }
    $('members').innerHTML = list.join('');
    $('members').querySelectorAll('.tclick').forEach((el) => (el.onclick = () => {
      if (S.role === 'client') { Net.sendHost({ t: 'team' }); Sfx.play('click'); }
      else cycleTeam(el.dataset.key);
    }));
    const modeTxt = team ? `チーム戦（${L.teams}チーム・味方への攻撃${L.ff ? 'あり' : 'なし'}）` : '個人戦';
    $('lbNote').textContent = S.role === 'client'
      ? (L.playing ? '今は試合中です。終わったら次の試合から一緒に遊べます' : `ホストのスタート待ち… ${modeTxt}${team ? '・自分のカードをクリックでチーム変更' : ''}`)
      : S.role === 'host' ? `参加者 ${L.members.length}人 ／ 最大8人（CPU含む）　${modeTxt}${team ? '・カードをクリックでチーム変更' : ''}` : (team ? 'カードをクリックでチーム変更' : '');
    $('lvlName').textContent = 'Lv' + L.lvl + '・' + LV_NAMES[L.lvl - 1];
    ['segCpu', 'segLvl', 'segMode', 'segTeams', 'segFF'].forEach((id, i) => { const v = [L.cpu, L.lvl, L.mode, L.teams, L.ff][i]; $(id).querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.v === v)); });
    $('ruleSum').innerHTML = ruleSummary(L);
    $('bRuleSet').innerHTML = ICON('gear', 20) + (isHost ? 'ルール' : 'ルールを見る'); $('bItemSet').innerHTML = ICON('gift', 20) + (isHost ? 'アイテム' : 'アイテムを見る');
    renderRulePick();
    if (!$('ruleSet').classList.contains('hidden')) renderRules();
    if (!$('itemSet').classList.contains('hidden')) renderItems();
  }
  function seg(id, key, after) { $(id).querySelectorAll('button').forEach((b) => (b.onclick = () => { S.lobby[key] = +b.dataset.v; if (after) after(); Sfx.play('click'); saveLobbyOpts(); renderLobby(); pushLobby(); })); }
  // CPUの数・強さ・モードも次回まで覚えておく
  function saveLobbyOpts() { const L = S.lobby; try { localStorage.setItem('yb_lobby', JSON.stringify({ cpu: L.cpu, lv9: L.lvl, mode: L.mode, teams: L.teams, ff: L.ff })); } catch (e) { /* noop */ } }
  try { const o = JSON.parse(localStorage.getItem('yb_lobby') || 'null'); if (o) Object.assign(S.lobby, { cpu: o.cpu ?? 3, lvl: o.lv9 ?? ({ 1: 2, 2: 5, 3: 8 }[o.lvl] || 5), mode: o.mode ?? 0, teams: o.teams ?? 2, ff: o.ff ?? 0 }); } catch (e) { /* noop */ }
  seg('segMode', 'mode', rebalance); seg('segTeams', 'teams', rebalance); seg('segFF', 'ff');
  seg('segCpu', 'cpu'); seg('segLvl', 'lvl');
  // ---------- ルール設定（スマブラ風）----------
  const RULE_DEF = { mode: 'stock', stock: 2, time: 3, sd: true, kbRate: 1, startHero: 0, tpRate: 1, skills: true, gimmicks: true, mapfx: true, phases: true, events: true };
  const onoff = (v) => (v ? 'あり' : 'なし');
  const RULE_ROWS = [
    { k: 'mode', name: 'ルール', icon: 'trophy', vals: ['stock', 'time', 'stime'], label: (v) => ({ stock: 'ストック制', time: 'タイム制', stime: 'ストック＋時間' }[v]),
      desc: (v) => ({ stock: '決まった回数落ちたら脱落。最後まで残った人の勝ち', time: '時間内に何回落としたかで勝負。落とすと+1、落ちると−1', stime: 'ストック制に制限時間つき。時間切れは残りストックが多い人の勝ち' }[v]) },
    { k: 'stock', name: 'ストック', icon: 'heart', vals: [1, 2, 3, 4, 5, 6, 7, 8, 9], label: (v) => v + '機', show: (R) => R.mode !== 'time', desc: () => '場外に落ちてもいい回数' },
    { k: 'time', name: '制限時間', icon: 'clock', vals: [1, 2, 3, 4, 5, 6, 7, 8, 10, 15, 20], label: (v) => v + '分', show: (R) => R.mode !== 'stock', desc: () => '時間が来たら試合終了' },
    { k: 'sd', name: 'サドンデス', icon: 'skull', vals: [true, false], label: onoff, show: (R) => R.mode !== 'stock', desc: (v) => (v ? '同点ならヘロヘロ値300％・一撃で決着' : '同点なら引き分け') },
    { k: 'kbRate', name: 'ふっとび率', icon: 'wind', vals: [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.8, 2], label: (v) => v.toFixed(1) + '倍', desc: () => '大きいほど早く場外まで吹っ飛ぶ' },
    { k: 'startHero', name: '最初のヘロヘロ値', icon: 'dizzy', vals: [0, 50, 100, 150, 200, 300], label: (v) => v + '%', desc: () => '試合開始時のヘロヘロ値' },
    { k: 'tpRate', name: 'TPのたまる速さ', icon: 'bolt', vals: [0.5, 1, 1.5, 2, 3], label: (v) => v + '倍', desc: () => '大きいほどスキルをたくさん使える' },
    { k: 'skills', name: 'スキル', icon: 'sparkle', vals: [true, false], label: onoff, desc: (v) => (v ? 'スキル1〜4が使える' : 'パンチと掴みだけで勝負') },
    { k: 'gimmicks', name: 'ステージギミック', icon: 'swirl', vals: [true, false], label: onoff, desc: () => '強風・氷・ベルトコンベア・床崩れなど（1分ごとに変わる）' },
    { k: 'mapfx', name: 'マップの効果', icon: 'train', vals: [true, false], label: onoff, desc: () => '電車・溶岩の噴火・潮の満ち引き・落雷・バンパー・ワープ・竜巻など' },
    { k: 'phases', name: '時間で進むイベント', icon: 'flame', vals: [true, false], label: onoff, desc: () => '3分でガチ乱闘期（ステージが崩れる）、9分でMars襲来' },
    { k: 'events', name: 'ランダムイベント', icon: 'dice', vals: [true, false], label: onoff, desc: () => '停電・食中毒・アイテム配布・隕石など' },
  ];
  const RULE_PRESETS = [
    { n: 'スタンダード', d: 'いつもの乱闘', r: {}, items: null, rate: 2 },
    { n: 'タイム乱闘', d: '2分で撃墜数を競う', r: { mode: 'time', time: 2 }, rate: 2 },
    { n: 'タイマン', d: '3機・ギミックなし', r: { stock: 3, gimmicks: false, events: false }, rate: 1 },
    { n: 'ハチャメチャ', d: 'ふっとび1.5倍・TP3倍・アイテム多め', r: { kbRate: 1.5, tpRate: 3, startHero: 50 }, rate: 3 },
    { n: 'ガチ', d: 'アイテム・ギミック・イベントなし', r: { stock: 3, gimmicks: false, phases: false, events: false }, rate: 0 },
    { n: 'パンチだけ', d: 'スキルなし・アイテムなし', r: { skills: false, events: false }, rate: 0 },
  ];
  function loadRules() { try { return { ...RULE_DEF, ...JSON.parse(localStorage.getItem('yb_rules') || '{}') }; } catch (e) { return { ...RULE_DEF }; } }
  function saveRules() { try { localStorage.setItem('yb_rules', JSON.stringify(S.lobby.rules)); localStorage.setItem('yb_items', JSON.stringify({ items: S.lobby.items, rate: S.lobby.itemRate })); } catch (e) { /* noop */ } }
  S.lobby.rules = loadRules();
  try { const it = JSON.parse(localStorage.getItem('yb_items') || 'null'); if (it) { S.lobby.items = it.items.filter((k) => GD.SPAWN_ITEMS.includes(k)); S.lobby.itemRate = it.rate; } } catch (e) { /* noop */ }
  S.lobby.lives = S.lobby.rules.stock;
  function ruleSummary(L) {
    const R = L.rules || RULE_DEF;
    const main = R.mode === 'time' ? `タイム制 ${R.time}分` : R.mode === 'stime' ? `${R.stock}機・${R.time}分` : `ストック${R.stock}機`;
    const chips = [];
    if (R.kbRate !== 1) chips.push('ふっとび' + R.kbRate.toFixed(1) + '倍');
    if (R.startHero) chips.push('最初' + R.startHero + '%');
    if (R.tpRate !== 1) chips.push('TP' + R.tpRate + '倍');
    if (!R.skills) chips.push('スキルなし');
    if (!R.gimmicks) chips.push('ギミックなし');
    if (R.mapfx === false) chips.push('マップの効果なし');
    if (!R.phases) chips.push('進行イベントなし');
    if (!R.events) chips.push('ランダムイベントなし');
    const it = L.itemRate === 0 || !L.items.length ? 'アイテムなし' : `アイテム${L.items.length}種・${['なし', '少なめ', '普通', '多め'][L.itemRate]}`;
    return `<b class="rmain">${main}</b>${chips.map((c) => `<span class="rchip">${c}</span>`).join('')}<span class="rchip it">${it}</span>`;
  }
  function setRule(k, v) { const L = S.lobby; L.rules = { ...L.rules, [k]: v }; L.lives = L.rules.stock; saveRules(); renderRules(); renderLobby(); pushLobby(); }
  function renderRules() {
    const L = S.lobby, R = L.rules, can = S.role !== 'client';
    $('ruleRO').textContent = can ? '' : 'ホストだけが変えられます';
    const PS = allPresets(), curP = matchPreset(L);
    $('rulePresets').innerHTML = PS.map((p, i) => `<div class="rp ${curP === i ? 'on' : ''} ${p.user ? 'user' : ''}" data-i="${i}" role="button" tabindex="0" ${can ? '' : 'aria-disabled="true"'}>
        <b>${p.user ? ICON('star', 15) : ''}${esc(p.n)}</b><small>${esc(p.d || presetDesc(p))}</small>
        ${p.user && can ? `<span class="rpx"><button class="rpb" data-ed="${i}" title="今の設定で上書き">${ICON('pencil', 16)}</button><button class="rpb" data-del="${i}" title="削除">${ICON('trash', 16)}</button></span>` : ''}</div>`).join('')
      + (can ? `<div class="rp add" id="rpAdd" role="button" tabindex="0"><b>${ICON('plus', 18)}プリセットを作る</b><small>今のルールとアイテムを保存</small></div>` : '');
    if (can) {
      $('rulePresets').querySelectorAll('.rp[data-i]').forEach((el) => (el.onclick = (e) => { if (e.target.closest('.rpb')) return; applyPreset(PS[+el.dataset.i]); }));
      $('rulePresets').querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => { const p = PS[+b.dataset.del]; if (!confirm('プリセット「' + p.n + '」を削除しますか？')) return; savePresets(userPresets().filter((q) => q.id !== p.id)); renderRules(); renderRulePick(); }));
      $('rulePresets').querySelectorAll('[data-ed]').forEach((b) => (b.onclick = () => { const p = PS[+b.dataset.ed]; const name = prompt('プリセットの名前（今のルールとアイテムで上書きします）', p.n); if (name === null) return; savePresets(userPresets().map((q) => (q.id === p.id ? { ...q, n: (name.trim() || p.n).slice(0, 14), r: { ...L.rules }, items: L.items.slice(), rate: L.itemRate } : q))); toast('上書きしました', 1000); renderRules(); renderRulePick(); }));
      $('rpAdd').onclick = () => { $('rpNew').classList.remove('hidden'); $('rpName').value = 'マイルール' + (userPresets().length + 1); $('rpName').focus(); $('rpName').select(); };
    }
    $('ruleRows').innerHTML = RULE_ROWS.filter((r) => !r.show || r.show(R)).map((r) => {
      const v = R[r.k], i = r.vals.findIndex((x) => x === v), def = RULE_DEF[r.k] === v;
      return `<div class="rr ${def ? '' : 'chg'}" data-k="${r.k}"><span class="ri">${ICON(r.icon, 34)}</span><div class="rn"><b>${r.name}</b><small>${r.desc(v)}</small></div>
        <div class="rv"><button class="ra" data-d="-1" ${can ? '' : 'disabled'}>◀</button><span class="rvv">${r.label(v)}</span><button class="ra" data-d="1" ${can ? '' : 'disabled'}>▶</button></div></div>`;
    }).join('');
    $('ruleRows').querySelectorAll('.rr').forEach((el) => {
      const r = RULE_ROWS.find((x) => x.k === el.dataset.k);
      const step = (d) => { if (!can) return; const i = r.vals.findIndex((x) => x === R[r.k]); const n = r.vals[(Math.max(0, i) + d + r.vals.length) % r.vals.length]; Sfx.play('click'); setRule(r.k, n); };
      el.querySelectorAll('.ra').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); step(+b.dataset.d); }));
      el.querySelector('.rvv').onclick = () => step(1);
    });
    $('ruleMy').innerHTML = can ? `<div class="rpnew hidden" id="rpNew"><span class="lab" style="margin:0">新しいプリセットの名前</span><input class="txt" id="rpName" maxlength="14"><button class="btn small" id="rpSave">${ICON('check', 18)}保存</button><button class="linkb" id="rpCancel">やめる</button></div>
      <button class="linkb" id="ruleReset">${ICON('reset', 16)}初期設定に戻す</button><span class="tiny">プリセットは${userPresets().length}/${PRESET_MAX}個。このブラウザに保存されます</span>` : '';
    if (!can) return;
    const doSave = () => {
      const name = ($('rpName').value || '').trim().slice(0, 14); if (!name) { $('rpName').focus(); return; }
      const U = userPresets(); if (U.length >= PRESET_MAX) { toast('プリセットは' + PRESET_MAX + '個までです。いらないものを消してね', 2000); return; }
      U.push({ id: 'u' + Date.now().toString(36), n: name, r: { ...L.rules }, items: L.items.slice(), rate: L.itemRate, user: true });
      savePresets(U); Sfx.play('pickup'); toast('プリセット「' + name + '」を作りました', 1400); renderRules(); renderRulePick();
    };
    $('rpSave').onclick = doSave; $('rpName').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') doSave(); if (e.key === 'Escape') $('rpNew').classList.add('hidden'); };
    $('rpCancel').onclick = () => $('rpNew').classList.add('hidden');
    $('ruleReset').onclick = () => { L.rules = { ...RULE_DEF }; L.lives = 2; L.itemRate = 2; L.items = GD.SPAWN_ITEMS.slice(); saveRules(); renderRules(); renderLobby(); pushLobby(); };
  }
  // ---------- ルールのプリセット（自分で作れる）----------
  const PRESET_MAX = 12;
  function userPresets() {
    try {
      let U = JSON.parse(localStorage.getItem('yb_presets') || 'null');
      if (!U) { // 前のバージョンの「マイルール」を引き継ぐ
        const old = JSON.parse(localStorage.getItem('yb_myrules') || '[]').filter(Boolean);
        U = old.map((m, i) => ({ id: 'm' + i, n: m.name, r: m.rules, items: m.items, rate: m.rate, user: true }));
        localStorage.setItem('yb_presets', JSON.stringify(U));
      }
      return U.map((u) => ({ ...u, user: true }));
    } catch (e) { return []; }
  }
  function savePresets(U) { try { localStorage.setItem('yb_presets', JSON.stringify(U)); } catch (e) { /* noop */ } }
  function allPresets() { return RULE_PRESETS.map((p) => ({ ...p, r: { ...RULE_DEF, ...p.r } })).concat(userPresets().map((u) => ({ ...u, r: { ...RULE_DEF, ...u.r } }))); }
  function presetDesc(p) { const R = p.r; const m = R.mode === 'time' ? `タイム${R.time}分` : R.mode === 'stime' ? `${R.stock}機・${R.time}分` : `${R.stock}機`; return m + (R.kbRate !== 1 ? `・ふっとび${R.kbRate}倍` : '') + (p.rate === 0 ? '・アイテムなし' : ''); }
  function sameRules(a, b) { return Object.keys(RULE_DEF).every((k) => a[k] === b[k]); }
  function matchPreset(L) {
    const PS = allPresets();
    // 自分で作ったものを優先して、いまの設定と同じプリセットを探す
    for (let i = PS.length - 1; i >= 0; i--) { const p = PS[i]; if (!sameRules(p.r, L.rules) || (p.rate ?? 2) !== L.itemRate) continue; if (p.items && (p.items.length !== L.items.length || p.items.some((k) => !L.items.includes(k)))) continue; if (!p.items && p.rate && L.items.length !== GD.SPAWN_ITEMS.length) continue; return i; }
    return -1;
  }
  function applyPreset(p) {
    const L = S.lobby; L.rules = { ...RULE_DEF, ...p.r }; L.lives = L.rules.stock; L.itemRate = p.rate ?? 2;
    L.items = p.items ? p.items.filter((k) => GD.SPAWN_ITEMS.includes(k)) : GD.SPAWN_ITEMS.slice();
    saveRules(); Sfx.play('pickup'); toast('ルール「' + p.n + '」にしました', 1200);
    if (!$('ruleSet').classList.contains('hidden')) renderRules();
    renderLobby(); pushLobby();
  }
  // ロビーの帯からすぐ選べるプリセット
  function renderRulePick() {
    const sel = $('rulePick'), L = S.lobby, can = S.role !== 'client' && !S.ranked;
    show('rulePick', can);
    if (!can) return;
    const PS = allPresets(), cur = matchPreset(L);
    sel.innerHTML = `<option value="-1" ${cur < 0 ? 'selected' : ''}>${cur < 0 ? 'カスタム' : 'プリセット'}</option>` + PS.map((p, i) => `<option value="${i}" ${i === cur ? 'selected' : ''}>${p.user ? '★ ' : ''}${esc(p.n)}</option>`).join('');
    sel.onchange = () => { const i = +sel.value; if (i >= 0) applyPreset(PS[i]); };
  }
  // ---------- アイテム設定（画像つき）----------
  const ITEM_CATS = [
    { n: '武器', d: '[使う]で攻撃。弾がなくなると消える', ks: ['ar', 'sr', 'sg', 'monitor', 'hammer'] },
    { n: '投げ・置く・乗り物', d: '投げて爆発、置いてすべらせる、縛る、乗って突進', ks: ['bomb', 'banana', 'lan', 'chair'] },
    { n: '回復・サポート', d: '守ったり、状態異常を治したり、速くなったり', ks: ['barrier', 'detox', 'goreisan', 'energy'] },
  ];
  let itemImg = null;
  function renderItems() {
    const L = S.lobby, can = S.role !== 'client';
    if (!itemImg) itemImg = Render.itemThumbs(GD.SPAWN_ITEMS);
    $('itemRO').textContent = can ? '' : 'ホストだけが変えられます';
    $('segRate2').innerHTML = ['なし', '少なめ', '普通', '多め'].map((n, i) => `<button data-v="${i}" class="${L.itemRate === i ? 'on' : ''}" ${can ? '' : 'disabled'}>${n}</button>`).join('');
    $('segRate2').querySelectorAll('button').forEach((b) => (b.onclick = () => { L.itemRate = +b.dataset.v; Sfx.play('click'); saveRules(); renderItems(); renderLobby(); pushLobby(); }));
    $('itemCount').textContent = L.itemRate === 0 ? 'アイテムは出ません（交換所だけ使えます）' : `${L.items.length} / ${GD.SPAWN_ITEMS.length} 種類が出る`;
    const P = [['すべて', GD.SPAWN_ITEMS], ['なし', []], ['武器だけ', ITEM_CATS[0].ks], ['武器なし', GD.SPAWN_ITEMS.filter((k) => !ITEM_CATS[0].ks.includes(k))]];
    $('itemPresets').innerHTML = P.map(([n], i) => `<button class="linkb big" data-i="${i}" ${can ? '' : 'disabled'}>${n}</button>`).join('');
    $('itemPresets').querySelectorAll('button').forEach((b) => (b.onclick = () => { L.items = P[+b.dataset.i][1].slice(); if (L.items.length && !L.itemRate) L.itemRate = 2; Sfx.play('click'); saveRules(); renderItems(); renderLobby(); pushLobby(); }));
    $('itemCats').innerHTML = ITEM_CATS.map((c, ci) => `<div class="icat"><div class="ich"><b>${c.n}</b><small>${c.d}</small><button class="linkb" data-c="${ci}" ${can ? '' : 'disabled'}>${c.ks.every((k) => L.items.includes(k)) ? 'まとめてオフ' : 'まとめてオン'}</button></div>
      <div class="igrid">${c.ks.map((k) => { const on = L.items.includes(k); return `<button class="icard ${on ? 'on' : ''} ${L.itemRate === 0 ? 'dim' : ''}" data-k="${k}" ${can ? '' : 'disabled'}>
        <span class="isw">${on ? 'ON' : 'OFF'}</span><img src="${itemImg[k]}" alt=""><b>${ITEMS[k].name}</b><small>${keyDesc(ITEMS[k].desc).replace(/\[使う\]/g, '[' + Settings.key('use') + ']')}</small></button>`; }).join('')}</div></div>`).join('');
    $('itemCats').querySelectorAll('.icard').forEach((b) => (b.onclick = () => { const k = b.dataset.k; L.items = L.items.includes(k) ? L.items.filter((x) => x !== k) : L.items.concat(k); if (L.items.length && !L.itemRate) L.itemRate = 2; Sfx.play('click'); saveRules(); renderItems(); renderLobby(); pushLobby(); }));
    $('itemCats').querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { const ks = ITEM_CATS[+b.dataset.c].ks; const all = ks.every((k) => L.items.includes(k)); L.items = all ? L.items.filter((k) => !ks.includes(k)) : [...new Set(L.items.concat(ks))]; Sfx.play('click'); saveRules(); renderItems(); renderLobby(); pushLobby(); }));
  }
  $('bRuleSet').onclick = () => { renderRules(); show('ruleSet'); Sfx.play('click'); };
  $('bItemSet').onclick = () => { renderItems(); show('itemSet'); Sfx.play('click'); };

  $('bChar').onclick = () => openSelect((c) => { if (S.role === 'client') { Net.sendHost({ t: 'char', char: c }); screen('lobby'); renderLobby(); } else enterLobby(); }, () => { screen('lobby'); renderLobby(); });
  $('bCopy').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(S.code); toast('コピーしました：' + S.code); };
  $('bLeave').onclick = () => { if (S.role === 'host' && S.lobby.members.length > 1 && !confirm('部屋を閉じますか？（みんなの接続が切れます）')) return; toTitle(); };
  $('bStart').onclick = () => beginVote();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- ネット（ホスト側）----------
  function setupHostNet() {
    Net.on('join', (pid) => { /* helloを待つ */ });
    S.seen = new Map();
    clearInterval(S.hbTimer);
    // 接続の見張り：PeerJSは相手がタブを閉じても切断に気づかないことがあるので、合図が8秒来なければ抜けたことにする
    S.hbTimer = setInterval(() => {
      if (S.role !== 'host') { clearInterval(S.hbTimer); return; }
      Net.broadcast({ t: 'ping' });
      const now = performance.now();
      for (const [pid, at] of S.seen) if (now - at > 8000) { S.seen.delete(pid); Net.kick && Net.kick(pid); hostLeave(pid); }
    }, 2000);
    Net.on('data', (pid, d) => {
      if (!d || !d.t) return;
      S.seen.set(pid, performance.now());
      if (d.t === 'ping') return;
      if (d.t === 'hello') {
        const ex = S.lobby.members.find((m) => m.key === pid);
        if (ex) { ex.name = String(d.name || '?').slice(0, 10); if (CHARS[d.char]) ex.char = d.char; renderLobby(); pushLobby(); return; }
        if (S.lobby.members.length >= 8) { Net.send(pid, { t: 'full' }); return; }
        S.lobby.members.push({ key: pid, name: String(d.name || '?').slice(0, 10), char: CHARS[d.char] ? d.char : 'kenken', team: smallestTeam() });
        renderLobby(); pushLobby(); Sfx.play('pickup'); rankAutoStart();
        toast(d.name + ' が参加しました' + (S.mode === 'game' && !S.ended ? '（次の試合から）' : ''));
      } else if (d.t === 'team') {
        if (S.lobby.mode && !(S.mode === 'game' && !S.ended)) cycleTeam(pid);
      } else if (d.t === 'rvote') {
        if (S.rv && !S.rv.win && d.i >= 0 && d.i < RV.length) { S.rv.votes[pid] = d.i | 0; pushLobby(); renderLobby(); }
      } else if (d.t === 'char') {
        const m = S.lobby.members.find((x) => x.key === pid); if (m && CHARS[d.char]) { m.char = d.char; renderLobby(); pushLobby(); }
      } else if (d.t === 'mvote') {
        if (S.vote && GD.MAP_KEYS.concat('random').includes(d.map)) { S.vote.votes[pid] = d.map; voteUpdate(); }
      } else if (d.t === 'i') {
        const p = S.game && S.game.players.find((x) => x.id === S.peerMap.get(pid));
        if (p && !p.bot) p.input = sanitize(d.i);
      }
    });
    Net.on('leave', (pid) => hostLeave(pid));
  }
  function hostLeave(pid) {
    {
      if (S.seen) S.seen.delete(pid);
      const i = S.lobby.members.findIndex((m) => m.key === pid);
      if (i >= 0) { toast(S.lobby.members[i].name + ' が抜けました'); S.lobby.members.splice(i, 1); }
      if (S.game) { const p = S.game.players.find((x) => x.id === S.peerMap.get(pid)); if (p && !p.bot) { p.bot = true; p.cpu = 5; p.name += '(CPU)'; } }
      if (S.ranked && !S.ranked.casual && S.game && !S.game.over) S.game.finish({ type: 'win', winners: [S.myPid], text: '相手が抜けたので、あなたの勝ち！' });
      if (S.vote) { delete S.vote.votes[pid]; voteUpdate(); }
      renderLobby(); pushLobby();
    }
  }
  function sanitize(i) {
    const o = { mx: +i.mx || 0, mz: +i.mz || 0, ay: +i.ay || 0, ap: +i.ap || 0, b: {}, c: {}, sel: (i.sel | 0), useHold: !!i.useHold, buy: null };
    for (const k of ['jump', 'punch', 'grab', 'dash', 'guard', 'head', 'use']) o.b[k] = !!(i.b && i.b[k]);
    for (const k of ['jump', 'punch', 'heavy', 'head', 'use', 'drop', 's1', 's2', 's3', 's4', 'v', 'g', 'grabc']) o.c[k] = (i.c && i.c[k]) | 0;
    if (i.buy && typeof i.buy.item === 'string') o.buy = { seq: i.buy.seq | 0, item: i.buy.item };
    return o;
  }
  // ---------- ネット（参加者側）----------
  function setupClientNet() {
    S.hostSeen = performance.now();
    clearInterval(S.hbTimer);
    S.hbTimer = setInterval(() => {
      if (S.role !== 'client') { clearInterval(S.hbTimer); return; }
      Net.sendHost({ t: 'ping' });
      if (performance.now() - S.hostSeen > 10000) { clearInterval(S.hbTimer); toast('ホストとの接続が切れました', 3500); toTitle(); }
    }, 2000);
    Net.on('data', (pid, d) => {
      if (!d || !d.t) return;
      S.hostSeen = performance.now();
      if (d.t === 'ping') return;
      if (d.t === 'lobby') {
        Object.assign(S.lobby, d.L);
        if (S.mode === 'game' && S.ended) { endGameView(); S.mode = 'lobby'; }
        if (S.mode !== 'game' && $('select').classList.contains('hidden') && !S.voteView) { S.mode = 'lobby'; screen('lobby'); }
        renderLobby();
      } else if (d.t === 'vote') {
        openVote(d.left, d.opts);
      } else if (d.t === 'votes') {
        if (S.voteView) { S.voteView.tally = d.tally; S.voteView.left = d.left; S.voteView.voters = d.voters; drawVote(); }
      } else if (d.t === 'voteEnd') {
        if (S.voteView) { S.voteView.win = d.map; S.voteView.tally = d.tally; S.voteView.left = 0; drawVote(); }
      } else if (d.t === 'start') {
        S.voteView = null;
        S.myPid = d.you; Render.setMyId(d.you); S.snaps = []; S.fxQ = []; beginGameView();
      } else if (d.t === 's') {
        S.snaps.push({ at: performance.now(), s: d.s });
        if (S.snaps.length > 30) S.snaps.shift();
        if (d.f && d.f.length) S.fxQ.push(...d.f);
      } else if (d.t === 'busy') { $('tErr').textContent = 'その部屋は試合中です。終わるまで待ってね'; toTitle(true); }
      else if (d.t === 'full') { $('tErr').textContent = '部屋が満員です'; toTitle(true); }
    });
    Net.on('leave', () => {
      if (S.ranked && !S.ranked.casual && S.mode === 'game' && !S.ended && Account.get()) { // ランクで相手が抜けたら勝ち
        try { localStorage.removeItem('yb_rpend'); } catch (e) { /* noop */ }
        const ch = Account.applyResult(S.ranked.opp.r, 1, { opp: S.ranked.opp.n, char: S.char });
        toast(`相手が抜けたので勝ち扱い（+${ch ? ch.diff : 0}）`, 3500); Hub.pushMe(); accChip();
      } else toast('ホストとの接続が切れました', 3500);
      toTitle();
    });
  }

  // ---------- マップ投票 ----------
  const mapImg = {};
  GD.MAP_KEYS.forEach((k) => (mapImg[k] = Render.mapPreview(k)));
  const VOTE_SEC = 12;
  function beginVote() {
    const L = S.lobby;
    if (L.members.length + Math.min(L.cpu, 8 - L.members.length) < 2) { toast('CPUを1人以上にするか、友達を呼んでね'); return; }
    if (L.mode) { fixTeams(); const ts = new Set(L.members.map((m) => m.team).concat(L.cpuTeams)); if (ts.size < 2) { toast('チーム戦は2チーム以上に分かれてね（カードをクリックでチーム変更）'); return; } }
    // 毎回ランダムに7つのマップを候補にする（＋ランダム）
    const pool = GD.MAP_KEYS.slice(); for (let i = pool.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const opts = pool.slice(0, 7);
    S.vote = { votes: {}, end: performance.now() + VOTE_SEC * 1000, done: false, opts };
    openVote(VOTE_SEC, opts);
    if (S.role === 'host') Net.broadcast({ t: 'vote', left: VOTE_SEC, opts });
    clearInterval(S.voteTimer);
    S.voteTimer = setInterval(voteUpdate, 250);
    voteUpdate();
  }
  function tallyVotes() {
    const t = {}; for (const k of GD.MAP_KEYS.concat('random')) t[k] = 0;
    for (const v of Object.values(S.vote.votes)) t[v]++;
    return t;
  }
  function voteUpdate() {
    const V = S.vote; if (!V || V.done) return;
    const left = Math.max(0, (V.end - performance.now()) / 1000);
    const tally = tallyVotes();
    const humans = S.lobby.members.length, voted = Object.keys(V.votes).length;
    if (S.role === 'host') Net.broadcast({ t: 'votes', tally, left, voters: voted + '/' + humans });
    if (S.voteView) { S.voteView.tally = tally; S.voteView.left = left; S.voteView.voters = voted + '/' + humans; drawVote(); }
    if (left <= 0 || voted >= humans) {
      V.done = true; clearInterval(S.voteTimer);
      // 一番多いマップ（同票はランダム）。「ランダム」が勝ったら全マップから抽選
      let best = -1, cands = [];
      for (const [k, n] of Object.entries(tally)) { if (n > best) { best = n; cands = [k]; } else if (n === best) cands.push(k); }
      let win = cands[(Math.random() * cands.length) | 0];
      if (best === 0 || win === 'random') win = GD.MAP_KEYS[(Math.random() * GD.MAP_KEYS.length) | 0];
      if (S.role === 'host') Net.broadcast({ t: 'voteEnd', map: win, tally });
      if (S.voteView) { S.voteView.win = win; S.voteView.left = 0; drawVote(); }
      Sfx.play('start');
      setTimeout(() => { S.vote = null; startGame(win); }, 1800);
    }
  }
  function openVote(left, opts) {
    opts = (opts || GD.MAP_KEYS).filter((k) => GD.MAPS[k]);
    S.voteView = { mine: null, tally: {}, left, voters: '', win: null };
    if (document.pointerLockElement) document.exitPointerLock();
    show('result', false); show('hud', false);
    screen('vote');
    $('voteRule').innerHTML = ruleSummary(S.lobby);
    $('voteGrid').innerHTML = opts.concat('random').map((k) => {
      const M = GD.MAPS[k];
      return `<div class="card mapc" data-k="${k}">${M ? `<img src="${mapImg[k]}">` : '<div class="rnd">？</div>'}<div class="nm">${M ? M.name : 'ランダム'}</div><div class="d tiny">${M ? M.desc : 'どれになるかはお楽しみ'}</div><div class="cnt" id="vc_${k}"></div></div>`;
    }).join('');
    $('voteGrid').querySelectorAll('.mapc').forEach((c) => (c.onclick = () => castVote(c.dataset.k)));
    drawVote();
  }
  function castVote(k) {
    const V = S.voteView; if (!V || V.win) return;
    V.mine = k; Sfx.play('click');
    if (S.role === 'client') Net.sendHost({ t: 'mvote', map: k });
    else if (S.vote) { S.vote.votes.me = k; voteUpdate(); }
    drawVote();
  }
  function drawVote() {
    const V = S.voteView; if (!V) return;
    $('voteT').textContent = V.win ? '決定！ ' + GD.MAPS[V.win].name : '残り ' + Math.ceil(V.left) + '秒';
    $('voteN').textContent = V.voters ? '投票済み ' + V.voters : '';
    document.querySelectorAll('.mapc').forEach((c) => {
      const k = c.dataset.k;
      c.classList.toggle('sel', V.mine === k);
      c.classList.toggle('win', V.win === k);
      c.classList.toggle('lose', !!V.win && V.win !== k);
      const n = (V.tally && V.tally[k]) || 0;
      $('vc_' + k).innerHTML = '●'.repeat(n) || '&nbsp;';
    });
  }

  // ---------- 試合開始 ----------
  function startGame(map) {
    const L = S.lobby;
    S.training = false; S.tut = null; show('tutBar', false);
    fixTeams();
    const g = new Sim.Game({ lives: L.rules.stock, rules: L.rules, map, teamMode: !!L.mode, ff: !!L.ff, items: L.items, itemRate: L.itemRate });
    S.peerMap.clear();
    for (const m of L.members) {
      const p = g.addPlayer({ name: m.name, char: m.char, team: m.team | 0 });
      if (m.key === 'me') S.myPid = p.id; else S.peerMap.set(m.key, p.id);
    }
    const cpuN = Math.min(L.cpu, 8 - L.members.length);
    const used = new Set(L.members.map((m) => m.char));
    const pool = CHAR_KEYS.filter((k) => !used.has(k));
    for (let i = 0; i < cpuN; i++) {
      const ch = pool.length ? pool.splice((Math.random() * pool.length) | 0, 1)[0] : CHAR_KEYS[(Math.random() * 8) | 0];
      g.addPlayer({ name: 'CPU' + (i + 1), char: ch, bot: true, cpu: L.lvl, team: L.cpuTeams[i] | 0 });
    }
    if (g.players.length < 2) { toast('CPUを1人以上にするか、友達を呼んでね'); screen('lobby'); return; }
    if (L.mode && new Set(g.players.map((p) => p.team)).size < 2) { toast('チーム戦は2チーム以上に分かれてね'); screen('lobby'); return; }
    g.start();
    S.voteView = null;
    S.game = g;
    Render.setMyId(S.myPid);
    if (S.role === 'host') for (const [pid, id] of S.peerMap) Net.send(pid, { t: 'start', you: id });
    beginGameView();
  }
  function beginGameView() {
    if (S.ranked && !S.ranked.casual && Account.get()) try { localStorage.setItem('yb_rpend', JSON.stringify({ r: S.ranked.opp.r, n: S.ranked.opp.n })); } catch (e) { /* noop */ }
    S.mode = 'game'; S.ended = false; S.acc = 0; S.netAcc = 0; S.simLast = null; S.evQ = [];
    SCREENS.forEach((s) => show(s, false)); show('result', false);
    show('hud'); Render.clear();
    $('board').innerHTML = '';
    const me = () => (S.lastSnap ? S.lastSnap.p.find((p) => p.id === S.myPid) : null);
    S.faceSet = false;
    cam.yaw = 0; cam.pitch = 0.42;
    Sfx.bgm(true);
    if (S.mobile) { show('touch'); touchReset(); goFull(false); }
    checkRotate();
    requestLock();
    setTimeout(() => { if (!S.mobile && !S.noLock && S.mode === 'game' && document.pointerLockElement !== canvas) { show('pause'); $('pauseNote').textContent = '画面をクリック（または「つづける」）で操作開始'; } }, 400);
  }
  function endGameView() { show('touch', false); show('rotate', false); touchReset(); clearInterval(S.resTimer); $('arrows').innerHTML = ''; arrowEls.clear(); show('hud', false); show('result', false); show('gamechu', false); $('vig').className = ''; document.body.classList.remove('kyouki'); Sfx.bgm(false); }
  function toTitle(keepErr) {
    if (!keepErr) $('tErr').textContent = '';
    if (S.role === 'host' && S.pub && S.code) Hub.unregisterRoom(S.code);
    S.pub = false; if (S.ranked) rankCancel();
    Net.close();
    S.training = false; S.tut = null; show('tutBar', false); show('trainTools', false);
    S.mode = 'title'; S.role = 'solo'; S.game = null; S.lobby.members = []; S.ended = false;
    S.vote = null; S.voteView = null; clearInterval(S.voteTimer);
    endGameView(); show('pause', false); show('shop', false);
    Render.clear(); Render.previewChar(); screen('title');
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // ---------- 入力 ----------
  const canvas = $('c');
  // マウスの加速を切った生の移動量でロック（対応ブラウザのみ。だめなら普通にロック）
  // マウスを固定できない環境（unityroom などの埋め込み・iframe）では、固定なしでも遊べるようにする
  const inFrame = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
  const freeMouse = () => S.noLock && S.mode === 'game' && !S.ended && $('pause').classList.contains('hidden') && !S.shopOpen;
  if (inFrame) { document.body.classList.add('inframe'); canvas.addEventListener('mousedown', () => { try { window.focus(); } catch (e) { /* noop */ } }); }
  document.addEventListener('pointerlockerror', () => {
    if (S.mobile || S.noLock) return;
    // 1回目の失敗（生の移動量つきロックに未対応など）のあと普通のロックが通ることがあるので少し待って確かめる
    setTimeout(() => { if (document.pointerLockElement || S.noLock || S.mode !== 'game') return; noLockOn(); }, 700);
  });
  function noLockOn() {
    S.noLock = true;
    if (S.mode === 'game') { show('pause', false); S.paused = false; }
    toast('この画面ではマウスを固定できないので、マウスを動かすと視点が回ります（Escで一時停止）', 4000);
  }
  function requestLock() {
    if (S.noLock) { show('pause', false); S.paused = false; return; }
    if (S.mobile || S.mode !== 'game' || S.ended || S.shopOpen || !canvas.requestPointerLock) return;
    try {
      const r = canvas.requestPointerLock({ unadjustedMovement: true });
      if (r && r.catch) r.catch(() => { try { const r2 = canvas.requestPointerLock(); if (r2 && r2.catch) r2.catch(() => {}); } catch (e) { /* noop */ } });
    } catch (e) { try { canvas.requestPointerLock(); } catch (e2) { /* noop */ } }
  }
  let lockAt = 0;
  canvas.addEventListener('click', () => { Sfx.init(); requestLock(); });
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas;
    lockAt = performance.now();
    if (S.mode === 'game' && !S.ended && !locked && !S.shopOpen && $('help').classList.contains('hidden') && $('settings').classList.contains('hidden') && $('rules').classList.contains('hidden')) { show('pause'); $('pauseNote').textContent = S.role === 'solo' ? 'ゲームは一時停止しています' : 'オンライン対戦中はゲームは止まりません'; S.paused = S.role === 'solo'; }
    if (locked) { show('pause', false); S.paused = false; S.noLock = false; }
  });
  $('bResume').onclick = () => { show('pause', false); S.paused = false; requestLock(); };
  function openPause() { show('pause'); $('pauseNote').textContent = S.role === 'solo' ? 'ゲームは一時停止しています' : 'オンライン対戦中はゲームは止まりません'; S.paused = S.role === 'solo'; touchReset(); }
  $('bHelp2').onclick = () => show('help');
  $('bSet3').onclick = () => Settings.open();
  $('helpSet').onclick = () => { $('help').classList.add('hidden'); Settings.open(); };
  $('bQuit').onclick = () => { if (S.role === 'host' && !confirm('部屋を閉じますか？（みんなの接続が切れます）')) return; toTitle(); };
  document.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== canvas && !freeMouse()) return;
    // ロック直後と、ブラウザが時々送ってくる異常に大きな移動量は無視する（視点が飛ぶ対策）
    if (performance.now() - lockAt < 120) return;
    if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
    const st = Settings.get();
    cam.yaw -= e.movementX * 0.0026 * st.sens;
    cam.pitch = Math.max(-0.15, Math.min(1.25, cam.pitch + e.movementY * 0.0022 * st.sens * (st.invertY ? -1 : 1)));
  });
  const bump = (k) => { input.c[k] = (input.c[k] || 0) + 1; };
  const HOLD = { jump: 'jump', dash: 'dash', punch: 'punch', grab: 'grab', guard: 'guard', use: 'use' };
  // コード（キー or マウスボタン）が押された／離された
  function press(code) {
    if (Settings.isCapturing()) return;
    if (S.mode !== 'game') return;
    if (S.shopOpen) {
      if (Settings.get().keys.shop === code || code === 'Escape') closeShop();
      const n = code.startsWith('Digit') ? (code === 'Digit0' ? 10 : +code.slice(5)) : 0;
      const SL = (S.lastSnap && S.lastSnap.sh) || SHOP_ITEMS;
      if (n >= 1 && n <= SL.length) buy(SL[n - 1]);
      return;
    }
    if (keys[code]) return; keys[code] = true;
    for (const a of Settings.actionsFor(code)) actDown(a);
  }
  // 操作（キー・マウス・タッチ共通）
  function actDown(a) {
    {
      if (HOLD[a]) input.b[a] = true;
      if (a === 'jump') bump('jump');
      if (a === 'punch') bump('punch');
      if (a === 'grab') bump('grabc');
      if (a === 'head') bump('head');
      if (a === 'heavy') bump('heavy');
      if (a === 'use') { bump('use'); input.useHold = true; }
      if (a === 'drop') bump('drop');
      if (a === 'v') bump('v');
      if (a === 'g') { bump('g'); Sfx.play('beat'); }
      if (/^s[1-4]$/.test(a)) bump(a);
      if (a === 'shop') openShop();
      if (a === 'help') $('help').classList.toggle('hidden');
      if (a === 'mute') toast(Sfx.toggleMute() ? '音：オフ' : '音：オン', 900);
    }
  }
  function release(code) {
    keys[code] = false;
    for (const a of Settings.actionsFor(code)) actUp(a);
  }
  function actUp(a) {
    if (HOLD[a]) input.b[a] = false;
    if (a === 'use') input.useHold = false;
  }
  document.addEventListener('mousedown', (e) => {
    if (S.mode !== 'game' || (document.pointerLockElement !== canvas && !(freeMouse() && e.target === canvas))) return;
    press('Mouse' + e.button);
  });
  document.addEventListener('mouseup', (e) => release('Mouse' + e.button));
  document.addEventListener('contextmenu', (e) => { if (S.mode === 'game') e.preventDefault(); });
  document.addEventListener('wheel', (e) => { if (S.mode === 'game') { input.sel = (input.sel + (e.deltaY > 0 ? 1 : -1) + 110) % 11; Sfx.play('click'); } });
  document.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return;
    // Escで一番上の画面（操作説明・ルール・設定など）を閉じる
    if (e.key === 'Escape') {
      const open = [...document.querySelectorAll('.ov:not(.hidden)')].filter((o) => !['pause', 'result', 'shop', 'vote'].includes(o.id));
      if (open.length) { open[open.length - 1].classList.add('hidden'); e.preventDefault(); return; }
      if (S.noLock && S.mode === 'game' && !S.ended && !S.shopOpen) { if ($('pause').classList.contains('hidden')) openPause(); else $('bResume').click(); e.preventDefault(); return; }
    }
    if (S.mode === 'game' && (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
    press(e.code);
  });
  document.addEventListener('keyup', (e) => release(e.code));
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; input.b = {}; input.useHold = false; });
  // ---------- モバイル版（タッチ操作）----------
  const stick = { id: null, ox: 0, oy: 0, f: 0, r: 0 };
  const camTouch = { id: null, x: 0, y: 0 };
  const btnTouch = new Map(); // pointerId -> action
  function applyMobile() {
    const st = Settings.get();
    S.mobile = Settings.isMobile();
    const B = document.body;
    B.classList.toggle('mobile', S.mobile); B.classList.toggle('tswap', S.mobile && !!st.tSwap);
    B.style.setProperty('--ts', st.tSize); B.style.setProperty('--ta', st.tAlpha);
    // スキル欄と選択表示はモバイル版ではタッチできる場所へ移す
    const sk = $('hSk'), sel = $('hSel');
    if (S.mobile) { if (sk.parentNode !== $('tSkWrap')) $('tSkWrap').appendChild(sk); if (sel.parentNode !== $('touch')) $('touch').appendChild(sel); }
    else { const me = document.querySelector('#hud .me'); if (sk.parentNode !== me) me.insertBefore(sk, me.querySelector('.slot')); if (sel.parentNode !== $('hud')) $('hud').insertBefore(sel, $('hud').querySelector('.cross')); }
    const MN = { auto: '自動', on: 'オン', off: 'オフ' };
    $('bMobile').innerHTML = ICON('phone', 18) + `モバイル版：${MN[st.mobileMode]}${st.mobileMode === 'auto' ? (S.mobile ? '（オン）' : '（オフ）') : ''}`;
    const canFull = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
    show('bFull', S.mobile && canFull); show('bFull2', S.mobile && canFull);
    $('shopNote').textContent = S.mobile ? 'アイテムをタップで交換' : '数字キーかクリックで交換 ／ T か Esc でとじる';
    $('slotKeys').textContent = `アイテム [${Settings.key('use')}]使う [${Settings.key('drop')}]投げる`;
    if (S.mode === 'game') { show('touch', S.mobile); if (S.mobile && document.pointerLockElement) document.exitPointerLock(); }
  }
  $('bMobile').onclick = () => {
    const order = ['auto', 'on', 'off'], cur = Settings.get().mobileMode;
    Settings.setMobileMode(order[(order.indexOf(cur) + 1) % 3]); Sfx.play('click');
    toast(Settings.isMobile() ? 'モバイル版（タッチ操作）にしました' : 'PC版（キーボード・マウス）にしました', 1400);
  };
  function goFull(force) {
    if (!force && !Settings.get().tFull) return;
    const d = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) return;
    try {
      const r = (d.requestFullscreen || d.webkitRequestFullscreen).call(d, { navigationUI: 'hide' });
      const lock = () => { try { const o = window.screen.orientation && window.screen.orientation.lock && window.screen.orientation.lock('landscape'); if (o && o.catch) o.catch(() => {}); } catch (e) { /* noop */ } };
      if (r && r.then) r.then(lock).catch(() => {}); else lock();
    } catch (e) { /* noop */ }
  }
  $('bFull').onclick = () => goFull(true);
  $('bFull2').onclick = () => goFull(true);
  function touchReset() {
    for (const a of btnTouch.values()) actUp(a);
    btnTouch.clear(); stick.id = null; stick.f = stick.r = 0; camTouch.id = null;
    show('tStick', false);
    document.querySelectorAll('#touch .tb.on, #touch .skill.on').forEach((b) => b.classList.remove('on'));
  }
  function checkRotate() {
    const portrait = S.mobile && S.mode === 'game' && window.innerHeight > window.innerWidth * 1.05;
    show('rotate', portrait);
    // 縦向きの間は（ひとりプレイなら）ゲームを止める。横に戻したら一時停止メニューから再開
    if (portrait && S.role === 'solo' && !S.ended) { S.paused = true; S.rotPause = true; touchReset(); }
    else if (!portrait && S.rotPause) { S.rotPause = false; if (S.mode === 'game' && !S.ended) openPause(); }
  }
  // 向きを変えている途中も殴られないよう、回転が始まった瞬間に止める
  function rotStart() { if (S.mobile && S.mode === 'game' && S.role === 'solo' && !S.ended) { S.paused = true; S.rotPause = true; touchReset(); } setTimeout(checkRotate, 400); }
  window.addEventListener('resize', checkRotate);
  window.addEventListener('orientationchange', rotStart);
  try { if (window.screen.orientation) window.screen.orientation.addEventListener('change', rotStart); } catch (e) { /* noop */ }
  const tl = $('touch');
  // タッチした場所で何を操作するか決める
  function touchTarget(el) {
    const b = el.closest && el.closest('[data-a],[data-ui],.skill,#hSel');
    if (!b || !tl.contains(b)) return null;
    if (b.dataset.a) return { a: b.dataset.a, el: b };
    if (b.dataset.ui) return { ui: b.dataset.ui, el: b };
    if (b.id === 'hSel') return { ui: 'sel', el: b };
    if (b.id === 'skV') return { a: CHARS[S.myChar] && CHARS[S.myChar].passive.special === 'rhythm' ? 'g' : 'v', el: b };
    const m = /^sk(\d)$/.exec(b.id); if (m) return { a: 's' + (+m[1] + 1), el: b };
    return null;
  }
  tl.addEventListener('pointerdown', (e) => {
    if (!S.mobile || S.mode !== 'game') return;
    e.preventDefault(); Sfx.init();
    if (Settings.get().tFull) goFull(false);
    const t = touchTarget(e.target);
    if (t) {
      if (t.ui === 'pause') { openPause(); return; }
      if (t.ui === 'help') { show('help'); return; }
      if (t.ui === 'sel') { input.sel = (input.sel + 1) % 110; Sfx.play('click'); return; }
      if (S.paused) return;
      btnTouch.set(e.pointerId, t.a); t.el.classList.add('on');
      try { tl.setPointerCapture(e.pointerId); } catch (er) { /* noop */ }
      actDown(t.a);
      if (navigator.vibrate) try { navigator.vibrate(8); } catch (er) { /* noop */ }
      return;
    }
    const W = window.innerWidth;
    const stickSide = Settings.get().tSwap ? e.clientX > W * 0.6 : e.clientX < W * 0.4;
    if (stickSide && stick.id === null) {
      stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY; stick.f = stick.r = 0;
      const el = $('tStick'); el.style.left = e.clientX + 'px'; el.style.top = e.clientY + 'px'; show('tStick');
      el.querySelector('.knob').style.transform = 'translate(-50%,-50%)';
    } else if (camTouch.id === null) { camTouch.id = e.pointerId; camTouch.x = e.clientX; camTouch.y = e.clientY; }
    else return;
    try { tl.setPointerCapture(e.pointerId); } catch (er) { /* noop */ }
  }, { passive: false });
  tl.addEventListener('pointermove', (e) => {
    if (e.pointerId === stick.id) {
      const R = 56 * Settings.get().tSize;
      let dx = e.clientX - stick.ox, dy = e.clientY - stick.oy; const d = Math.hypot(dx, dy);
      // 指が大きく離れたらスティックの中心もついてくる
      if (d > R * 1.6) { const k = (d - R * 1.6) / d; stick.ox += dx * k; stick.oy += dy * k; dx = e.clientX - stick.ox; dy = e.clientY - stick.oy; const el = $('tStick'); el.style.left = stick.ox + 'px'; el.style.top = stick.oy + 'px'; }
      const dd = Math.min(R, Math.hypot(dx, dy)), a = Math.atan2(dy, dx);
      const kx = Math.cos(a) * dd, ky = Math.sin(a) * dd;
      $('tStick').querySelector('.knob').style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
      const m = dd / R < 0.15 ? 0 : dd / R; // 中心付近は遊び
      stick.r = Math.cos(a) * m; stick.f = -Math.sin(a) * m;
    } else if (e.pointerId === camTouch.id) {
      const st = Settings.get(), dx = e.clientX - camTouch.x, dy = e.clientY - camTouch.y;
      camTouch.x = e.clientX; camTouch.y = e.clientY;
      if (Math.abs(dx) > 200 || Math.abs(dy) > 200) return;
      cam.yaw -= dx * 0.0062 * st.tSens;
      cam.pitch = Math.max(-0.15, Math.min(1.25, cam.pitch + dy * 0.005 * st.tSens * (st.tInvertY ? -1 : 1)));
    }
  });
  function tEnd(e) {
    if (btnTouch.has(e.pointerId)) {
      const a = btnTouch.get(e.pointerId); btnTouch.delete(e.pointerId); actUp(a);
      document.querySelectorAll(`#touch [data-a="${a}"].on`).forEach((b) => b.classList.remove('on'));
      document.querySelectorAll('#touch .skill.on').forEach((b) => b.classList.remove('on'));
    }
    if (e.pointerId === stick.id) { stick.id = null; stick.f = stick.r = 0; show('tStick', false); }
    if (e.pointerId === camTouch.id) camTouch.id = null;
  }
  tl.addEventListener('pointerup', tEnd); tl.addEventListener('pointercancel', tEnd); tl.addEventListener('lostpointercapture', tEnd);
  tl.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('visibilitychange', () => { if (document.hidden) { touchReset(); if (S.mode === 'game' && S.role === 'solo' && !S.ended && !S.paused) openPause(); } });

  applyMobile(); updateKeyTexts();
  function buildInput() {
    const K = Settings.get().keys;
    let f = 0, r = 0;
    if (keys[K.fwd]) f += 1; if (keys[K.back]) f -= 1;
    if (keys[K.right]) r += 1; if (keys[K.left]) r -= 1;
    if (S.mobile && stick.id !== null) { f += stick.f; r += stick.r; }
    const m = Math.hypot(f, r); if (m > 1) { f /= m; r /= m; }
    if (keys[K.camL]) cam.yaw += 0.04 * Settings.get().sens; if (keys[K.camR]) cam.yaw -= 0.04 * Settings.get().sens;
    const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw), rx = -fz, rz = fx;
    input.mx = fx * f + rx * r; input.mz = fz * f + rz * r;
    input.ay = cam.yaw; input.ap = Math.max(-0.4, Math.min(1.2, 0.7 - cam.pitch));
    return input;
  }
  // 交換所
  function openShop() {
    const me = S.lastSnap && S.lastSnap.p.find((p) => p.id === S.myPid);
    if (!me || me.tk <= 0) { toast('アイテム交換券がありません（相手を3回落とすともらえる）', 1500); return; }
    S.shopOpen = true; show('shop');
    if (document.pointerLockElement) document.exitPointerLock();
    $('shopTk').textContent = '交換券 ×' + me.tk;
    const SL = S.lastSnap.sh || SHOP_ITEMS;
    $('shopGrid').innerHTML = SL.map((k, i) => `<div class="it" data-k="${k}"><span>${(i + 1) % 10}</span>${ITEMS[k].name}<div class="tiny">${ITEMS[k].desc}</div></div>`).join('');
    $('shopGrid').querySelectorAll('.it').forEach((d) => (d.onclick = () => buy(d.dataset.k)));
  }
  function closeShop() { S.shopOpen = false; show('shop', false); requestLock(); }
  $('shopClose').onclick = () => closeShop();
  function buy(item) { input.buy = { seq: (input.buy ? input.buy.seq : 0) + 1, item }; Sfx.play('pickup'); closeShop(); }

  // ---------- HUD ----------
  let bannerT = 0;
  function banner(s, c) {
    const d = document.createElement('div'); d.className = 'banner'; d.textContent = s; d.style.color = c || '#fff';
    const box = $('banners'); box.innerHTML = ''; box.appendChild(d); bannerT = 3;
    if (s.length > 22) d.style.fontSize = '28px';
  }
  const fmt = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  const PH = { gimmick: 'ギミック期', gachi: 'ガチ乱闘期', mars: 'Mars襲来', curtain: 'カーテンコール' };
  function hud(s, dt) {
    const sc = Math.max(0.5, Math.min(1.3, window.innerWidth / 1380, window.innerHeight / 760));
    document.documentElement.style.setProperty('--hs', sc.toFixed(3));
    const me = s.p.find((p) => p.id === S.myPid);
    const ru = s.ru || { mo: 'stock', tl: 0, sd: 0, ph: 1 };
    const timeMode = ru.mo === 'time' && !ru.sd;
    // 制限時間があるときは残り時間を大きく表示（残り10秒は赤く点滅）
    if (ru.tl && !ru.sd) { const left = Math.max(0, ru.tl - s.t); $('hT').textContent = fmt(Math.ceil(left)); $('hT').classList.toggle('hurry', left <= 10); }
    else { $('hT').textContent = ru.sd ? 'サドンデス' : fmt(s.t); $('hT').classList.toggle('hurry', !!ru.sd); }
    $('hPh').textContent = (ru.ph ? PH[s.ph] : 'ルール：' + (ru.mo === 'time' ? 'タイム制' : 'ストック制')) + (s.ph === 'gimmick' && s.g !== 'none' ? '：' + GD.GIMMICKS[s.g].name : '');
    let nx = '';
    if (!ru.ph) nx = ru.tl ? '' : '経過 ' + fmt(s.t);
    else if (s.t < T.GACHI) nx = 'ガチ乱闘まで ' + fmt(T.GACHI - s.t);
    else if (s.t < T.MARS && !s.m) nx = 'Mars襲来まで ' + fmt(T.MARS - s.t);
    else if (s.ph === 'mars' && !s.m && s.t < T.CURTAIN) nx = 'Mars（真）乱入まで ' + fmt(T.CURTAIN - s.t);
    else if (s.ph === 'curtain') nx = '強制終了まで ' + fmt(Math.max(0, T.END - s.t));
    $('hNx').textContent = nx;
    // Mars
    show('marsbar', !!s.m);
    if (s.m) {
      $('mName').textContent = s.m.tr ? 'Mars（真）' : 'Mars';
      $('mHp').style.width = Math.max(0, (s.m.hp / 90) * 100) + '%';
      $('mSub').textContent = s.m.tr ? '何度でも蘇る…21:00までに優勝者を出せ' : `耐久 ${Math.ceil(s.m.hp)}/90　状態異常 ${s.m.sc}/7　${s.m.age > 180 ? '★おしまい★ ' + Math.round(s.m.os * 100) + '%' : 'おしまいまで ' + fmt(Math.max(0, 180 - s.m.age))}`;
    }
    // スコアボード
    const row = (p) => {
      const col = '#' + CHARS[p.c].color.toString(16).padStart(6, '0');
      return `<div class="r ${p.e ? 'out' : ''} ${p.id === S.myPid ? 'mine' : ''}"><span class="dot" style="background:${col}"></span>${esc(p.n)}${p.mi ? '（手下）' : ''}<span class="h">${timeMode ? `<b class="scv">${p.sc > 0 ? '+' : ''}${p.sc | 0}</b>` : '●'.repeat(Math.min(p.l, 9))} ${p.e ? '脱落' : p.h + '%'}</span></div>`;
    };
    const sorted = s.p.slice().sort((a, b) => timeMode ? ((b.sc | 0) - (a.sc | 0)) || (b.k - a.k) : (a.e - b.e) || (b.l - a.l) || (b.k - a.k));
    let rows = '';
    if (s.tmode) {
      const ts = [...new Set(s.p.map((p) => p.tm))].sort();
      rows = ts.map((t) => { const ps = sorted.filter((p) => p.tm === t); const left = ps.filter((p) => !p.e).length;
        return `<div class="thead" style="background:${GD.TEAMS[t].css}">${GD.TEAMS[t].name}チーム <span>残り${left}人</span></div>` + ps.map(row).join(''); }).join('');
    } else rows = sorted.map(row).join('');
    $('board').innerHTML = `<div class="tiny">${s.tmode ? 'チーム戦 ／ ' : ''}${ru.sd ? 'サドンデス' : timeMode ? 'タイム制：落とす+1／落ちる−1' : 'ストック ' + s.lives} ／ 撃墜でTP+2</div>` + rows;
    if (!me) return;
    if (!S.faceSet) { $('hFace').src = thumbs[me.c]; S.faceSet = true; renderSkills(me); }
    const hc = me.h < 50 ? '#ffffff' : me.h < 100 ? '#ffd23b' : me.h < 150 ? '#ff9f43' : '#ff3b3b';
    $('hHero').innerHTML = `<span style="color:${hc}">${me.h}</span><small style="color:${hc}">%</small>`;
    $('hLives').innerHTML = timeMode ? `<span class="hsc">スコア ${me.sc > 0 ? '+' : ''}${me.sc | 0}</span>` : Array.from({ length: Math.min(ru.sd ? 1 : s.lives, 9) }, (_, i) => `<i class="${i < me.l ? '' : 'off'}"></i>`).join('');
    $('hKills').textContent = '撃墜 ' + me.k;
    $('hTp').style.width = (me.tp / 30) * 100 + '%'; $('hTpN').textContent = 'TP ' + me.tp + '/30';
    // スキル
    const C = CHARS[me.c];
    C.skills.forEach((sk, i) => { const el = $('sk' + i); if (!el) return; el.classList.toggle('na', me.tp < sk.tp); el.classList.toggle('ready', me.tp >= sk.tp); });
    if (C.passive.special && C.passive.special !== 'rhythm') {
      const c = $('spCD');
      if (c) { c.classList.toggle('hidden', me.sp <= 0); c.textContent = Math.ceil(me.sp); }
    }
    if (C.passive.special === 'rhythm') { const c = $('spCD'); if (c) { c.classList.toggle('hidden', me.rh === 0); c.textContent = me.rh + '/8'; } }
    $('hItem').textContent = me.it ? ITEMS[me.it].name + (ITEMS[me.it].weapon ? ' ×' + me.am : '') : 'なし';
    $('hTk').textContent = me.tk ? `交換券 ×${me.tk}　[${Settings.key('shop')}]で使う` : `交換券まで あと${3 - me.tkp}撃墜`;
    if (S.mobile) {
      show('tShop', me.tk > 0);
      const ub = document.querySelector('#tBtns [data-a="use"]'), lbl = me.it ? ITEMS[me.it].name + (ITEMS[me.it].weapon ? ' ×' + me.am : '') : '';
      if (ub.dataset.l !== lbl) { ub.dataset.l = lbl; ub.innerHTML = '使う' + (lbl ? `<small>${esc(lbl)}</small>` : ''); ub.classList.toggle('has', !!lbl); }
    }
    // 選択表示
    let sel = '';
    if (me.c === 'ayu') sel = 'ロール付与：' + STATUS[RANDOM_POOL[input.sel % RANDOM_POOL.length]].name + (S.mobile ? '（タップで変更）' : '（ホイールで変更）');
    if (me.c === 'takara') sel = '呼び出す武器：' + ['AR', 'SR', 'SG'][input.sel % 3] + (S.mobile ? '（タップで変更）' : '（ホイールで変更）');
    if (me.it === 'sst') sel = `SST：[${Settings.key('use')}]で使う（30%）／長押し＋TP20で改造`;
    show('hSel', !!sel); $('hSel').textContent = sel;
    // 状態異常
    $('sts').innerHTML = me.st.map((x) => `<span class="chip" style="background:${STATUS[x[0]].color}">${STATUS[x[0]].name}${x[2] > 1 ? ' Lv' + x[2] : ''} ${Math.ceil(x[1])}s${x[0] === 'keyboard' ? '（' + { punch: 'パンチ', grab: '掴み', jump: 'ジャンプ', dash: 'ダッシュ' }[x[3]] + '不可）' : ''}</span>`).join('')
      + me.bf.filter((b) => ['bike', 'chair', 'mt', 'rhythmrev', 'tpx2', 'energy', 'detox'].includes(b[0])).map((b) => `<span class="chip" style="background:#3b82f6">${{ bike: 'バイク', chair: 'チェア', mt: 'MT', rhythmrev: 'リズムレボリューション', tpx2: 'TP2倍', energy: 'エナドリ', detox: 'デトックス' }[b[0]]} ${Math.ceil(b[1])}s</span>`).join('')
      + (me.ca ? `<span class="chip" style="background:#fda4af">キャシー塚本 ×${me.ca}</span>` : '')
      + (me.bd ? `<span class="chip" style="background:#3b82f6">縛られ中</span>` : '')
      + (me.cb ? `<span class="chip" style="background:#7c3aed">操作を乗っ取られ中！</span>` : '')
      + (me.ct ? `<span class="chip" style="background:#7c3aed">相手を操作中（${S.mobile ? 'スティック' : 'WASD'}）</span>` : '');
    // 復帰／脱落
    show('hResp', me.e || me.rs > 0);
    $('hResp').innerHTML = me.e ? '脱落…<div style="font-size:22px">観戦中</div>' : '復帰まで ' + Math.ceil(me.rs);
    // 画面効果
    const has = (k) => me.st.some((x) => x[0] === k);
    $('vig').className = has('majigire') ? 'maji' : '';
    document.body.classList.toggle('kyouki', has('kyouki') && me.c !== 'yururu');
    show('gamechu', has('gamechu') && me.c !== 'hiro');
    Sfx.setDeaf(has('nanchou'));
    Render.setHideTags(has('nanchou'));
    drawArrows(s, me, has('nanchou'));
    if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $('banners').innerHTML = ''; }
  }
  // 画面外のプレイヤー矢印
  const arrowEls = new Map();
  function drawArrows(s, me, off) {
    const box = $('arrows'); const seen = new Set();
    const W = window.innerWidth, H = window.innerHeight, M = 46;
    if (Settings.get().arrows && !off && !me.e) for (const p of s.p) {
      if (p.id === S.myPid || p.e || p.rs > 0) continue;
      const v = Render.project(p.x, p.y + 1, p.z);
      const onScreen = !v.behind && v.x > 0 && v.x < W && v.y > 0 && v.y < H;
      if (onScreen) continue;
      let dx = v.x - W / 2, dy = v.y - H / 2; if (v.behind) { dx = -dx; dy = -dy; if (Math.abs(dy) < 1) dy = 1; }
      const k = Math.min((W / 2 - M) / Math.abs(dx || 1e-3), (H / 2 - M) / Math.abs(dy || 1e-3));
      let el = arrowEls.get(p.id);
      if (!el) { el = document.createElement('div'); el.className = 'ar'; box.appendChild(el); arrowEls.set(p.id, el); }
      el.style.left = W / 2 + dx * k + 'px'; el.style.top = H / 2 + dy * k + 'px';
      el.style.background = s.tmode ? GD.TEAMS[p.tm].css : '#' + CHARS[p.c].color.toString(16).padStart(6, '0');
      el.style.setProperty('--r', Math.atan2(dy, dx) + 'rad');
      el.textContent = p.h + '%';
      seen.add(p.id);
    }
    for (const [id, el] of arrowEls) if (!seen.has(id)) { el.remove(); arrowEls.delete(id); }
  }
  function renderSkills(me) {
    const C = CHARS[me.c]; S.myChar = me.c;
    let h = C.skills.map((sk, i) => `<div class="skill" id="sk${i}"><span class="k">${Settings.key('s' + (i + 1))}</span><div class="n">${sk.name}</div><div class="c">TP ${sk.tp}</div></div>`).join('');
    if (C.passive.special) h += `<div class="skill sp" id="skV"><span class="k">${Settings.key(C.passive.special === 'rhythm' ? 'g' : 'v')}</span><div class="n">${C.passive.name}</div><div class="c">${C.passive.special === 'rhythm' ? 'リズム' : 'CT ' + C.passive.cd + '秒'}</div><div class="cd hidden" id="spCD"></div></div>`;
    $('hSk').innerHTML = h;
  }

  // ゲーム中毒の別ゲー画面
  const gc = $('gamechu').querySelector('canvas'), gx = gc.getContext('2d');
  const blocks = [];
  function drawGamechu(dt) {
    if ($('gamechu').classList.contains('hidden')) return;
    if (Math.random() < 0.08) blocks.push({ x: (Math.random() * 10 | 0) * 40, y: -40, c: ['#f43f5e', '#22d3ee', '#facc15', '#a3e635', '#c084fc'][(Math.random() * 5) | 0], v: 120 + Math.random() * 200 });
    gx.fillStyle = '#0b0b14'; gx.fillRect(0, 0, 400, 600);
    for (let i = blocks.length - 1; i >= 0; i--) { const b = blocks[i]; b.y += b.v * dt; gx.fillStyle = b.c; gx.fillRect(b.x + 2, b.y, 36, 36); if (b.y > 600) blocks.splice(i, 1); }
    gx.fillStyle = '#fff'; gx.font = 'bold 26px sans-serif'; gx.fillText('SCORE ' + ((performance.now() / 10) | 0), 120, 580);
  }

  // ---------- 結果 ----------
  function showResult(res, s) {
    if (S.ended) return;
    S.ended = true;
    if (document.pointerLockElement) document.exitPointerLock();
    show('pause', false);
    $('resT').textContent = res.text;
    if (!$('resRank')) { const d = document.createElement('div'); d.id = 'resRank'; d.className = 'resrank hidden'; $('resT').after(d); }
    show('resRank', false); rankResult(res, s);
    const tm = s.ru && s.ru.mo === 'time';
    const rows = s.p.filter((p) => !p.mi || !p.e).slice().sort((a, b) => (res.winners.includes(b.id) - res.winners.includes(a.id)) || (tm ? ((b.sc | 0) - (a.sc | 0)) : (a.e - b.e) || (b.l - a.l)) || (b.k - a.k));
    $('resTb').innerHTML = `<tr><th>#</th>${s.tmode ? '<th>チーム</th>' : ''}<th>プレイヤー</th><th>キャラ</th><th>撃墜</th><th>落下</th><th>${tm ? 'スコア' : 'ストック'}</th></tr>` + rows.map((p, i) => `<tr class="${res.winners.includes(p.id) ? 'win' : ''}"><td>${i + 1}</td>${s.tmode ? `<td><span class="tbadge" style="position:static;background:${GD.TEAMS[p.tm].css}">${GD.TEAMS[p.tm].name}</span></td>` : ''}<td>${esc(p.n)}</td><td>${CHARS[p.c].name}</td><td>${p.k}</td><td>${(p.k - (p.sc | 0))}</td><td>${tm ? ((p.sc > 0 ? '+' : '') + (p.sc | 0)) : p.e ? '脱落' : p.l}</td></tr>`).join('');
    const isHost = S.role !== 'client';
    $('bResLobby').classList.toggle('hidden', !isHost || !!S.ranked);
    $('bResLobby').textContent = S.role === 'solo' ? 'もう一回！' : 'すぐロビーへ';
    $('bResTitle').textContent = S.role === 'solo' || S.ranked ? 'タイトルへ' : S.role === 'host' ? '部屋を閉じる' : '部屋を抜ける';
    setTimeout(() => show('result'), 1200);
    Sfx.bgm(false);
    // オンラインでは部屋はそのまま。少ししたら全員ロビーへ戻る
    clearInterval(S.resTimer);
    if (S.ranked) $('resNote').textContent = 'ランクマッチ終了！「タイトルへ」からもう一度マッチングできます';
    else if (S.role !== 'solo') {
      const until = performance.now() + 11200;
      const tick = () => {
        const left = Math.ceil((until - performance.now()) / 1000);
        $('resNote').textContent = left > 0 ? `部屋はそのままです。${left}秒後に全員ロビーへ戻ります` : 'ロビーへ戻っています…';
        if (left <= 0) { clearInterval(S.resTimer); if (S.role === 'host' && S.ended && S.mode === 'game') backToLobby(); }
      };
      tick(); S.resTimer = setInterval(tick, 250);
    } else $('resNote').textContent = '';
  }
  function backToLobby() { clearInterval(S.resTimer); endGameView(); S.mode = 'lobby'; S.game = null; enterLobby(); }
  $('bResTitle').onclick = () => { if (S.role === 'host' && !S.ranked && !confirm('部屋を閉じますか？（みんなの接続が切れます）')) return; toTitle(); };
  $('bResLobby').onclick = () => backToLobby();

  // ---------- メインループ ----------
  let last = performance.now();
  const STEP = 1 / 60;
  function interp(now) {
    const rt = now - 90;
    const B = S.snaps;
    if (!B.length) return null;
    let a = B[0], b = B[B.length - 1];
    for (let i = B.length - 1; i > 0; i--) { if (B[i - 1].at <= rt) { a = B[i - 1]; b = B[i]; break; } }
    if (a === b) return b.s;
    const k = Math.max(0, Math.min(1, (rt - a.at) / (b.at - a.at || 1)));
    const s = JSON.parse(JSON.stringify(b.s));
    const pa = new Map(a.s.p.map((p) => [p.id, p]));
    for (const p of s.p) {
      const q = pa.get(p.id); if (!q || Math.abs(q.x - p.x) > 6) continue;
      p.x = q.x + (p.x - q.x) * k; p.y = q.y + (p.y - q.y) * k; p.z = q.z + (p.z - q.z) * k; p.yw = Sim.lerpAngle(q.yw, p.yw, k);
    }
    return s;
  }
  // ホスト／ソロのゲーム計算。画面の描画とは切り離し、ホストのタブが裏に回っても止まらないようにする
  function simTick(now) {
    const g = S.game; if (!g || S.mode !== 'game') return;
    if (S.simLast === undefined || S.simLast === null) S.simLast = now;
    const dt = Math.min(0.25, Math.max(0, (now - S.simLast) / 1000)); S.simLast = now;
    if (!S.paused) {
      S.acc += dt;
      let n = 0;
      while (S.acc >= STEP && n < 16) {
        S.acc -= STEP; n++;
        for (const p of g.players) if (p.bot || p.minion) AI.think(g, p, STEP);
        g.step(STEP);
        if (S.tut) tutTick();
      }
      if (S.acc > STEP) S.acc = 0;
    }
    const ev = g.fx.splice(0);
    if (!document.hidden) S.evQ.push(...ev); else S.evQ.length = 0;
    if (S.role === 'host') {
      S.pendFx = (S.pendFx || []).concat(ev);
      S.netAcc += dt;
      if (S.netAcc >= 0.05) { S.netAcc = 0; Net.broadcast({ t: 's', s: g.snapshot(), f: S.pendFx }); S.pendFx = []; }
    }
  }
  S.evQ = [];
  // 裏のタブでも動くタイマー（Workerのタイマーはブラウザに間引かれにくい）
  try {
    const wk = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),1000/60)'], { type: 'text/javascript' })));
    wk.onmessage = () => { if (document.hidden && S.role === 'host' && S.mode === 'game') simTick(performance.now()); };
  } catch (e) { /* Workerが使えないときは描画と一緒に動く */ }
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (S.mode !== 'game') { Render.idle(dt); return; }
    const inp = buildInput();
    let snap = null, events = [];
    if (S.role === 'client') {
      S.inAcc += dt;
      if (S.inAcc > 1 / 30) { S.inAcc = 0; Net.sendHost({ t: 'i', i: inp }); }
      snap = interp(now);
      events = S.fxQ.splice(0);
    } else {
      const g = S.game;
      const me = g.players.find((p) => p.id === S.myPid);
      if (me) me.input = { ...inp, b: { ...inp.b }, c: { ...inp.c } };
      simTick(now);
      events = S.evQ.splice(0);
      snap = g.snapshot();
    }
    if (!snap) { Render.idle(dt); return; }
    S.lastSnap = snap;
    for (const e of events) {
      if (e.k === 'sfx') Sfx.play(e.n);
      else if (e.k === 'banner') banner(e.s, e.c);
      else if (e.k === 'deny' && e.id === S.myPid) { Sfx.play('deny'); }
      else if (e.k === 'beat' && e.id === S.myPid && e.n > 1) { /* ok */ }
    }
    Render.update(snap, events, dt, { camYaw: cam.yaw, camPitch: cam.pitch });
    hud(snap, dt);
    drawGamechu(dt);
    if (snap.ov && !S.ended) showResult(snap.ov, snap);
  }
  // ---------- 更新履歴 ----------
  const LOG_TAG = { new: ['新機能', '#16a34a'], fix: ['バグ修正', '#dc2626'], bal: ['バランス', '#7c3aed'], fx: ['演出・見た目', '#0891b2'] };
  let logFilter = 'all';
  function renderLog() {
    const L = window.CHANGELOG || [];
    $('logVer').textContent = L.length ? `現在のバージョン v${L[0].v}` : '';
    $('logFilter').innerHTML = [['all', 'すべて', '#15121f']].concat(Object.entries(LOG_TAG).map(([k, [n, c]]) => [k, n, c]))
      .map(([k, n, c]) => `<button class="lf ${logFilter === k ? 'on' : ''}" data-f="${k}" style="--c:${c}">${n}</button>`).join('');
    $('logFilter').querySelectorAll('button').forEach((b) => (b.onclick = () => { logFilter = b.dataset.f; renderLog(); Sfx.play('click'); }));
    const seen = localStorage.getItem('yb_logSeen');
    $('logList').innerHTML = L.map((r, i) => {
      const its = r.items.filter(([t]) => logFilter === 'all' || t === logFilter);
      if (!its.length) return '';
      const isNew = i === 0 || (seen && r.v > seen);
      return `<div class="logv ${i === 0 ? 'latest' : ''}"><div class="lh"><span class="vv">v${r.v}</span><b>${esc(r.title)}</b>${isNew && i === 0 ? '<span class="newdot">最新</span>' : ''}<span class="dt">${r.date}</span></div>
        <ul>${its.map(([t, txt]) => `<li><span class="lt" style="background:${LOG_TAG[t][1]}">${LOG_TAG[t][0]}</span>${esc(txt)}</li>`).join('')}</ul></div>`;
    }).join('') || '<div class="tiny">この種類の更新はまだありません</div>';
  }
  function logLatest() { const L = window.CHANGELOG || []; return L.length ? L[0].v : ''; }
  document.querySelectorAll('[data-ico]').forEach((el) => { el.outerHTML = ICON(el.dataset.ico, +(el.dataset.size || 20), el.className); });
  const openLog = () => { renderLog(); show('changelog'); Sfx.play('click'); try { localStorage.setItem('yb_logSeen', logLatest()); } catch (e) { /* noop */ } show('logNew', false); };
  $('bLog2').onclick = openLog; $('bLog3').onclick = openLog;
  $('bLog').onclick = () => { renderLog(); show('changelog'); Sfx.play('click'); try { localStorage.setItem('yb_logSeen', logLatest()); } catch (e) { /* noop */ } show('logNew', false); };
  try { show('logNew', localStorage.getItem('yb_logSeen') !== logLatest()); } catch (e) { /* noop */ }
  $('verTag').textContent = logLatest() ? 'v' + logLatest() : '';
  $('logVerBtn').textContent = logLatest() ? 'v' + logLatest() : '';
  // ---------- タイトル：シングル／マルチ ----------
  function titlePane(id) { ['tMain', 'tSingle', 'tMulti'].forEach((k) => show(k, k === id)); }
  $('bGoSingle').onclick = () => { Sfx.init(); Sfx.play('click'); titlePane('tSingle'); };
  $('bGoMulti').onclick = () => { Sfx.init(); Sfx.play('click'); titlePane('tMulti'); Hub.start(); };
  document.querySelectorAll('[data-tback]').forEach((b) => (b.onclick = () => { Sfx.play('click'); titlePane('tMain'); }));

  // ---------- トレーニング（デバッグモード）----------
  const TRAIN_ITEMS = ['ar', 'sr', 'sg', 'monitor', 'hammer', 'bomb', 'banana', 'barrier', 'lan', 'chair', 'energy', 'goreisan', 'detox'].filter((k) => ITEMS[k]);
  const TS = { lvl: 5, dummy: 'stand' };
  function startTraining(tut) {
    S.role = 'solo'; S.training = true; S.tut = tut ? { i: 0, n: 0, base: null, done: false } : null; S.ranked = null;
    const g = new Sim.Game({ training: true, lives: 99, rules: { ...RULE_DEF }, map: 'training', items: [], itemRate: 0 });
    const me = g.addPlayer({ name: S.name || 'あなた', char: S.char });
    S.myPid = me.id; S.peerMap.clear();
    g.start();
    me.x = 0; me.z = -4; me.y = 1; me.yaw = 0;
    const d = g.trainAdd('dummy', CHAR_KEYS.find((k) => k !== S.char) || 'ayu', 1, me.id); d.x = 0; d.z = 1; d.y = 1; d.yaw = Math.PI;
    if (tut) d.dummy = 'stand';
    S.voteView = null; S.game = g; Render.setMyId(S.myPid);
    beginGameView();
    show('tutBar', !!tut); if (tut) tutShow();
  }
  $('bTrain').onclick = () => { Sfx.init(); saveName(); S.role = 'solo'; openSelect(() => startTraining(false)); };
  $('bTut').onclick = () => { Sfx.init(); saveName(); startTraining(true); };
  function trainToolsShow() {
    show('bTutSkip2', !!(S.tut && !S.tut.done));
    const on = S.mode === 'game' && S.training && !S.tut;
    show('trainTools', on);
    if (!on) return;
    const g = S.game, n = g.players.filter((q) => q.dummy).length, b = g.players.filter((q) => q.bot).length;
    $('trainTools').innerHTML = `<div class="h1" style="font-size:24px">トレーニング</div>
      <div class="lab">アイテムを出す（目の前に落ちる）</div>
      <div class="ttgrid">${TRAIN_ITEMS.map((k) => `<button class="ttb" data-it="${k}"><img src="${(itemImg || (itemImg = Render.itemThumbs(GD.SPAWN_ITEMS)))[k] || ''}" alt=""><span>${ITEMS[k].name}</span></button>`).join('')}</div>
      <div class="lab">相手を出す（いま カカシ${n}・CPU${b}／全員で8人まで）</div>
      <div class="row wrap"><button class="btn small yel" data-add="dummy">カカシを出す</button><button class="btn small cyan" data-add="bot">CPUを出す</button><button class="btn small white" data-rm="1">最後の1人を消す</button><button class="btn small white" data-rm="all">全員消す</button></div>
      <div class="lab">CPUの強さ（Lv${TS.lvl}）</div><div class="seg lvl9 tt">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((v) => `<button data-lv="${v}" class="${v === TS.lvl ? 'on' : ''}">${v}</button>`).join('')}</div>
      <div class="lab">カカシの動き</div><div class="seg tt">${[['stand', '立つ'], ['walk', '歩く'], ['jump', 'ジャンプ'], ['guard', 'ガード']].map(([v, t]) => `<button data-dm="${v}" class="${v === TS.dummy ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div class="lab">カカシのヘロヘロ値（ふっとびやすさ）</div><div class="seg tt">${[0, 50, 100, 150, 200, 300].map((v) => `<button data-hp="${v}">${v}%</button>`).join('')}</div>
      <div class="row wrap" style="margin-top:8px"><button class="btn small ${g.trainOpt.tp ? 'pink' : 'white'}" data-tp="1">TP無限・スキル使い放題：${g.trainOpt.tp ? 'ON' : 'OFF'}</button><button class="btn small white" data-me0="1">自分のヘロヘロ値を0に</button></div>`;
    const T = $('trainTools');
    T.querySelectorAll('[data-it]').forEach((x) => (x.onclick = () => { g.trainItem(x.dataset.it, S.myPid); Sfx.play('pickup'); toast(ITEMS[x.dataset.it].name + 'を出しました', 900); }));
    T.querySelectorAll('[data-add]').forEach((x) => (x.onclick = () => {
      const used = new Set(g.players.map((q) => q.char)), ch = CHAR_KEYS.filter((k) => !used.has(k)); const c = ch.length ? ch[(Math.random() * ch.length) | 0] : CHAR_KEYS[(Math.random() * 8) | 0];
      const q = g.trainAdd(x.dataset.add, c, TS.lvl, S.myPid); if (!q) return toast('8人までです', 1200);
      if (q.dummy) q.dummy = TS.dummy; Sfx.play('pickup'); trainToolsShow();
    }));
    T.querySelectorAll('[data-rm]').forEach((x) => (x.onclick = () => { g.trainRemove(x.dataset.rm === 'all'); Sfx.play('click'); trainToolsShow(); }));
    T.querySelectorAll('[data-lv]').forEach((x) => (x.onclick = () => { TS.lvl = +x.dataset.lv; g.players.forEach((q) => { if (q.bot) q.cpu = TS.lvl; }); Sfx.play('click'); trainToolsShow(); }));
    T.querySelectorAll('[data-dm]').forEach((x) => (x.onclick = () => { TS.dummy = x.dataset.dm; g.trainSet('dummy', TS.dummy); Sfx.play('click'); trainToolsShow(); }));
    T.querySelectorAll('[data-hp]').forEach((x) => (x.onclick = () => { g.trainSet('hero', +x.dataset.hp); Sfx.play('click'); toast('カカシを' + x.dataset.hp + '%にしました', 900); }));
    T.querySelector('[data-tp]').onclick = () => { g.trainSet('tp', !g.trainOpt.tp); Sfx.play('click'); trainToolsShow(); };
    T.querySelector('[data-me0]').onclick = () => { const me = g.players.find((q) => q.id === S.myPid); if (me) { me.hero = 0; me.nextStun = 100; } Sfx.play('click'); };
  }

  // ---------- チュートリアル ----------
  const TUT = [
    { t: '移動', m: () => `${keyMove()}で動いてみよう`, ok: (c) => c.moved > 5 },
    { t: 'ジャンプ', m: () => `${K('jump')}でジャンプ。空中でもう一度押すと二段ジャンプ`, ok: (c) => c.jumps >= 2 },
    { t: '弱攻撃', m: () => `カカシに近づいて${K('punch')}で弱攻撃。連打で3段コンボ（3回当てよう）`, ok: (c) => c.hits >= 3 },
    { t: '強攻撃', m: () => `${K('heavy')}で強攻撃。弱→強でアッパー、弱→弱→強で回し蹴り、空中で強はメテオ`, ok: (c) => c.heavy >= 1 },
    { t: '掴み・投げ', m: () => `${K('grab')}を長押しで掴む。離すと投げる`, ok: (c) => c.thrown >= 1 },
    { t: 'ガード', m: () => `${K('guard')}を長押しでガード（1秒）。正面からの攻撃をほぼ防げる`, ok: (c) => c.guard >= 1 },
    { t: 'スキル', m: () => `${K('s1')}〜${K('s4')}でキャラのスキル。TPを使う（左下のゲージ）`, ok: (c) => c.skill >= 1 },
    { t: '場外に落とす', m: () => `攻撃でヘロヘロ値（%）がたまるほど遠くへふっとぶ。カカシをステージの外へ落とそう！`, ok: (c) => c.ko >= 1 },
  ];
  const keyMove = () => (S.mobile ? '<b class="kk">左スティック</b>' : ['fwd', 'left', 'back', 'right'].map((a) => K(a)).join(''));
  function tutShow() {
    const T = S.tut; if (!T) return;
    if (T.done) { if (document.pointerLockElement) document.exitPointerLock(); setTimeout(() => { show('pause', false); S.paused = false; }, 50); $('tutStep').textContent = 'クリア！'; $('tutMsg').innerHTML = 'チュートリアル完了！ 好きなだけ練習しよう。<button class="btn small yel" id="bTutTrain">トレーニングへ</button> <button class="btn small white" id="bTutEnd">タイトルへ</button>'; $('bTutTrain').onclick = () => { S.tut = null; show('tutBar', false); requestLock(); toast(`トレーニングモード：${S.mobile ? 'Ⅱボタン' : 'Esc'}でメニュー（アイテム・カカシ・CPUを出せる）`, 3500); }; $('bTutEnd').onclick = () => toTitle(); $('tutProg').innerHTML = ''; $('bTutSkip').classList.add('hidden'); return; }
    $('bTutSkip').classList.remove('hidden');
    $('tutStep').textContent = `${T.i + 1}/${TUT.length}　${TUT[T.i].t}`;
    $('tutMsg').innerHTML = TUT[T.i].m();
    $('tutProg').innerHTML = TUT.map((_, k) => `<i class="${k < T.i ? 'ok' : k === T.i ? 'now' : ''}"></i>`).join('');
  }
  $('bTutSkip').onclick = () => { if (!S.tut) return; Sfx.play('click'); S.tut.done = true; tutShow(); };
  $('bTutSkip2').onclick = () => { $('bTutSkip').click(); show('pause', false); S.paused = false; };
  function tutTick() {
    const T = S.tut; if (!T || T.done || !S.game) return;
    const g = S.game, me = g.players.find((q) => q.id === S.myPid); if (!me) return;
    const d = g.players.find((q) => q.dummy);
    const c = T.c || (T.c = { moved: 0, jumps: 0, hits: 0, heavy: 0, thrown: 0, guard: 0, skill: 0, ko: 0, lx: me.x, lz: me.z, lg: true, lh: d ? d.hero : 0, gt: 0, lf: d ? d.falls : 0 });
    c.moved += Math.hypot(me.x - c.lx, me.z - c.lz); c.lx = me.x; c.lz = me.z;
    if (c.lg && !me.ground && me.vy > 3) c.jumps++; if (!me.ground && me.airJ === 0 && !c.dj) { c.dj = true; c.jumps++; } if (me.ground) c.dj = false; c.lg = me.ground;
    if (d) {
      if (d.hero > c.lh) { if (me.hvT > 0) c.heavy++; else if (me.punchT > 0) c.hits++; }
      c.lh = d.hero;
      if (d.grabbedBy === me.id) c.held = true; if (c.held && !d.grabbedBy) { c.held = false; c.thrown++; }
      if (d.falls > c.lf) { c.ko++; c.lf = d.falls; d.hero = 0; }
    }
    if (me.guard) { c.gt += STEP; if (c.gt > 1) c.guard = 1; } else c.gt = 0;
    if (me.castT > 0) c.skill = 1;
    if (T.i === 6 && me.tp < 6) me.tp = 10; // スキルの練習ではTPを補充
    if (T.i === 7 && d && d.hero < 80) d.hero = 80; // 落としやすくしておく
    if (TUT[T.i].ok(c)) {
      T.i++; Sfx.play('pickup');
      if (T.i >= TUT.length) T.done = true;
      tutShow();
    }
  }
  // ---------- 公開部屋・アカウント・ランクマッチ・ランキング（サーバーなし）----------
  const RANK_RULES = { ...RULE_DEF, mode: 'stime', stock: 3, time: 6, sd: true };
  const CASUAL_RULES = { ...RULE_DEF, mode: 'stime', stock: 3, time: 7, sd: true };
  // ランク・カジュアルのルール投票のプリセット
  const RV = [
    { n: 'スタンダード', d: '3機・6分・アイテム少なめ', icon: 'trophy', r: { mode: 'stime', stock: 3, time: 6 }, ir: 1 },
    { n: 'ガチ1ストック', d: '1機・3分・アイテムなし', icon: 'heart', r: { mode: 'stime', stock: 1, time: 3 }, ir: 0 },
    { n: 'アイテム祭り', d: '3機・6分・アイテム多め', icon: 'dice', r: { mode: 'stime', stock: 3, time: 6 }, ir: 3 },
    { n: 'タイム制', d: '4分で落とした数の勝負', icon: 'star', r: { mode: 'time', time: 4 }, ir: 1 },
  ];
  function rvCounts() { const c = RV.map(() => 0); if (S.rv) for (const k in S.rv.votes) c[S.rv.votes[k]]++; return c; }
  function renderRankVote() {
    const L = S.lobby, rv = S.role === 'host' ? (S.rv ? { c: rvCounts(), left: Math.max(0, Math.ceil((S.rv.end - Date.now()) / 1000)), win: S.rv.win } : null) : L.rv;
    show('rankVote', !!(S.ranked && rv));
    if (!S.ranked || !rv) return;
    $('rankVote').innerHTML = `<div class="rvh"><b>${rv.win ? `ルール決定：${RV[rv.win - 1].n}` : 'ルールを投票しよう'}</b><span>${rv.win ? 'まもなく開始！' : `のこり ${rv.left}秒`}</span></div>
      <div class="rvgrid">${RV.map((P, i) => `<button class="rvc ${S.myVote === i ? 'mine' : ''} ${rv.win === i + 1 ? 'win' : ''} ${rv.win && rv.win !== i + 1 ? 'lose' : ''}" data-rv="${i}" ${rv.win ? 'disabled' : ''}>${ICON(P.icon, 30)}<b>${P.n}</b><small>${P.d}</small><span class="rvn">${'●'.repeat(rv.c[i])}<i>${rv.c[i]}票</i></span></button>`).join('')}</div>`;
    $('rankVote').querySelectorAll('[data-rv]').forEach((b) => (b.onclick = () => {
      const i = +b.dataset.rv; S.myVote = i; Sfx.play('click');
      if (S.role === 'host') { if (S.rv && !S.rv.win) { S.rv.votes.me = i; pushLobby(); } } else Net.sendHost({ t: 'rvote', i });
      renderRankVote();
    }));
  }
  function accChip() {
    const a = Account.get();
    if (!a) { $('bAcc').innerHTML = `${ICON('plus', 20)}<span>アカウントを作る</span><small>ランクマッチ・ランキングに参加</small>`; return; }
    const t = Account.tier(a.r);
    $('bAcc').innerHTML = `<span class="tierb" style="background:${t.color}">${t.name}</span><span><b>${esc(a.name)}</b> レート ${Math.round(a.r)}</span><small>${a.w}勝 ${a.l}敗${a.d ? ' ' + a.d + '分' : ''}</small>`;
  }
  function hubLine() {
    const st = Hub.status, v = Hub.view;
    $('hubSt').innerHTML = st === 'online' ? `<i class="dot on"></i>オンライン：${v.online || 1}人がゲームを開いています${v.rooms.length ? `・公開部屋 ${v.rooms.length}` : ''}${v.q ? `・ランク待ち ${v.q}人` : ''}` : st === 'connecting' ? '<i class="dot"></i>オンラインにつないでいます…' : '<i class="dot off"></i>オフライン（公開部屋・ランクマッチは使えません）';
  }
  Hub.on('status', () => { hubLine(); if (!$('roomsOv').classList.contains('hidden')) renderRooms(); if (!$('rankOv').classList.contains('hidden')) renderRank(); });
  Hub.on('rooms', () => { hubLine(); if (!$('roomsOv').classList.contains('hidden')) renderRooms(); if (!$('rankOv').classList.contains('hidden')) renderRank(); });
  Hub.on('lb', () => { if (!$('lbOv').classList.contains('hidden')) renderBoard(); });
  // 部屋を作る（公開／非公開）
  let mkPub = 1;
  $('mkRoom').querySelectorAll('.pp').forEach((b) => (b.onclick = () => { mkPub = +b.dataset.v; $('mkRoom').querySelectorAll('.pp').forEach((x) => x.classList.toggle('on', x === b)); Sfx.play('click'); }));
  $('bMkGo').onclick = async () => {
    show('mkRoom', false); saveName(); $('tErr').textContent = '部屋を作っています…';
    try {
      const code = await Net.host();
      S.role = 'host'; S.code = code; S.pub = !!mkPub; S.roomName = ($('roomName').value.trim() || S.name + 'の部屋').slice(0, 20); $('tErr').textContent = '';
      setupHostNet(); openSelect(() => enterLobby());
    } catch (e) { $('tErr').textContent = e.message || String(e); Net.close(); }
  };
  // 公開部屋をハブに知らせ続ける
  setInterval(() => {
    if (S.role !== 'host' || !S.pub || S.ranked) return;
    const L = S.lobby;
    Hub.registerRoom({ code: S.code, name: S.roomName, host: S.name, n: L.members.length, mode: (L.mode ? 'チーム戦' : '個人戦') + (L.cpu ? `・CPU${L.cpu}` : ''), rule: ruleSummary(L).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), st: S.mode === 'game' && !S.ended ? 'game' : 'lobby' });
  }, 4000);
  function renderRooms() {
    const v = Hub.view;
    $('roomsSt').innerHTML = Hub.status === 'online' ? `${v.online || 1}人がゲームを開いています。部屋は「オンラインの部屋を作る」→「公開」で作れます。` : 'オンラインにつないでいます…（ネット接続を確認してください）';
    $('roomList').innerHTML = v.rooms.length ? v.rooms.map((r) => `<div class="roomc ${r.st === 'game' ? 'busy' : ''}"><div class="rn"><b>${esc(r.name)}</b><small>ホスト：${esc(r.host)}・${esc(r.mode)}</small><small class="rr2">${esc(r.rule)}</small></div>
      <div class="rc"><span class="rcnt">${r.n}/8</span><span class="rst">${r.st === 'game' ? '試合中' : 'ロビー'}</span><button class="btn small cyan" data-code="${esc(r.code)}" ${r.n >= 8 ? 'disabled' : ''}>参加</button></div></div>`).join('')
      : `<div class="empty">${ICON('dice', 48)}<b>公開部屋はまだありません</b><small>自分で作って、友達やほかの人を待ってみよう</small><button class="btn small pink" id="bRoomsMk">公開部屋を作る</button></div>`;
    $('roomList').querySelectorAll('[data-code]').forEach((b) => (b.onclick = () => { show('roomsOv', false); $('roomIn').value = b.dataset.code; $('bJoin').click(); }));
    const mk = $('bRoomsMk'); if (mk) mk.onclick = () => { show('roomsOv', false); $('bHost').click(); };
  }
  $('bRooms').onclick = () => { Sfx.init(); Hub.start(); Hub.refresh(); renderRooms(); show('roomsOv'); };
  $('bRoomsRe').onclick = () => { Hub.refresh(); Sfx.play('click'); renderRooms(); };
  // アカウント
  function renderAcc() {
    const a = Account.get(), B = $('accBody');
    if (!a) {
      B.innerHTML = `<p class="tiny">アカウントは<b>このブラウザに保存</b>されます（サーバーには送りません）。ランクマッチのレートと戦績が記録され、ランキングに載ります。別の端末へは「引っ越しコード」で移せます。</p>
        <label class="lab">名前</label><input id="accName" class="txt" maxlength="10" value="${esc(S.name)}"><div class="row" style="margin-top:10px"><button class="btn pink" id="accMk">アカウントを作る</button></div>
        <details style="margin-top:14px"><summary class="lab">引っ越しコードで復元する</summary><textarea id="accCode" class="txt" rows="3" style="width:100%"></textarea><button class="btn small" id="accRestore">復元する</button></details>`;
      $('accMk').onclick = async () => { try { await Account.create($('accName').value.trim() || S.name); S.name = Account.get().name; $('name').value = S.name; saveName(); Sfx.play('pickup'); toast('アカウントを作りました！', 1400); accChip(); renderAcc(); Hub.start(); Hub.pushMe(); } catch (e) { toast(e.message, 2500); } };
      $('accRestore').onclick = async () => { try { await Account.restore($('accCode').value); toast('復元しました', 1200); accChip(); renderAcc(); Hub.pushMe(); } catch (e) { toast(e.message || 'コードが正しくありません', 2500); } };
      return;
    }
    const t = Account.tier(a.r), nx = t.next ? `次の${Account.tier(t.next).name}まで あと${t.next - Math.round(a.r)}` : '最高ランク！';
    const pct = t.next ? Math.round(((a.r - t.min) / (t.next - t.min)) * 100) : 100;
    B.innerHTML = `<div class="acccard"><div class="tierbig" style="background:${t.color}">${ICON('trophy', 40)}<b>${t.name}</b></div><div class="accinfo"><div class="an"><input id="accName2" class="txt" maxlength="10" value="${esc(a.name)}"><button class="linkb" id="accRen">名前を変える</button></div>
        <div class="ar">レート <b>${Math.round(a.r)}</b>（最高 ${Math.round(a.best || a.r)}）</div><div class="tbar"><i style="width:${pct}%;background:${t.color}"></i></div><small>${nx}</small>
        <div class="ast"><span><b>${a.g}</b>試合</span><span><b>${a.w}</b>勝</span><span><b>${a.l}</b>敗</span><span><b>${a.g ? Math.round((a.w / a.g) * 100) : 0}%</b>勝率</span><span><b>${a.ko || 0}</b>撃墜</span></div></div></div>
      <div class="lab" style="margin-top:12px">最近のランクマッチ</div>
      <div class="hist">${(a.hist || []).length ? a.hist.slice(0, 10).map((h) => `<div class="hr ${h.res === 1 ? 'w' : h.res === 0 ? 'l' : 'd'}"><b>${h.res === 1 ? '勝ち' : h.res === 0 ? '負け' : '引分'}</b><span>vs ${esc(h.opp)}（${h.oppR}）</span><span>${h.c && CHARS[h.c] ? CHARS[h.c].name : ''}</span><span class="dr">${h.after - h.before >= 0 ? '+' : ''}${h.after - h.before}</span></div>`).join('') : '<div class="tiny">まだありません。ランクマッチで遊ぶとここに出ます</div>'}</div>
      <details style="margin-top:12px"><summary class="lab">引っ越しコード（別の端末へアカウントを移す）</summary><p class="tiny">このコードを別の端末の「引っ越しコードで復元する」に貼ると同じアカウントになります。<b>人に教えると乗っ取られる</b>ので注意。</p><textarea class="txt" rows="3" style="width:100%" readonly id="accCodeOut">${Account.backup()}</textarea><button class="btn small" id="accCopy">コピー</button></details>
      <div class="row" style="margin-top:12px"><button class="linkb" id="accDel">${ICON('trash', 16)}このブラウザからアカウントを消す</button></div>`;
    $('accRen').onclick = () => { Account.rename($('accName2').value.trim()); S.name = Account.get().name; $('name').value = S.name; saveName(); accChip(); Hub.pushMe(); toast('名前を変えました', 1000); };
    $('accCopy').onclick = () => { const t2 = $('accCodeOut'); t2.select(); try { navigator.clipboard.writeText(t2.value); } catch (e) { document.execCommand('copy'); } toast('コピーしました', 1000); };
    $('accDel').onclick = () => { if (!confirm('アカウントを消しますか？引っ越しコードを控えていないと元に戻せません')) return; Account.remove(); accChip(); renderAcc(); };
  }
  $('bAcc').onclick = () => { Sfx.init(); renderAcc(); show('accOv'); };
  // ランキング
  // ランキングの種類
  const kd = (e) => (e.k || 0) / Math.max(1, e.f || 0);
  const wr = (e) => (e.tw || 0) / Math.max(1, e.tg || 0);
  const LB_KINDS = [
    { k: 'rate', name: 'レート', ok: (e) => e.g > 0, sort: (e) => e.r, val: (e) => `<b>${e.r}</b>`, sub: (e) => `${e.w}勝${e.l}敗`, note: 'ランクマッチのレート' },
    { k: 'wins', name: '勝利数', ok: (e) => (e.tw || e.w) > 0, sort: (e) => e.tw || e.w || 0, val: (e) => `<b>${e.tw || e.w || 0}</b>勝`, sub: (e) => `${e.tg || e.g || 0}試合`, note: 'ランク＋カジュアルの通算勝利数' },
    { k: 'wr', name: '勝率', ok: (e) => (e.tg || 0) >= 5, sort: wr, val: (e) => `<b>${Math.round(wr(e) * 100)}</b>%`, sub: (e) => `${e.tw || 0}/${e.tg || 0}`, note: '5試合以上した人の勝率' },
    { k: 'kills', name: 'キル数', ok: (e) => (e.k || 0) > 0, sort: (e) => e.k || 0, val: (e) => `<b>${e.k || 0}</b>`, sub: (e) => `${e.tg || 0}試合`, note: '通算で相手を落とした回数' },
    { k: 'kd', name: 'キルデス比', ok: (e) => (e.tg || 0) >= 3, sort: kd, val: (e) => `<b>${kd(e).toFixed(2)}</b>`, sub: (e) => `${e.k || 0}キル/${e.f || 0}デス`, note: '3試合以上した人の（キル÷落ちた回数）' },
    { k: 'streak', name: '最高連勝', ok: (e) => (e.bs || 0) > 0, sort: (e) => e.bs || 0, val: (e) => `<b>${e.bs || 0}</b>連勝`, sub: (e) => (e.st ? `いま${e.st}連勝中` : ''), note: 'ランクマッチの最高連勝数' },
  ];
  let lbKind = 'rate';
  function lbRows(kind, max) {
    const K = LB_KINDS.find((x) => x.k === kind) || LB_KINDS[0];
    return (Hub.view.lb || []).filter(K.ok).sort((a, b) => K.sort(b) - K.sort(a)).slice(0, max || 200);
  }
  function renderBoard() {
    const K = LB_KINDS.find((x) => x.k === lbKind), me = Account.get(), L = lbRows(lbKind);
    $('lbTabs').innerHTML = LB_KINDS.map((x) => `<button class="${x.k === lbKind ? 'on' : ''}" data-k="${x.k}">${x.name}</button>`).join('');
    $('lbTabs').querySelectorAll('button').forEach((b) => (b.onclick = () => { lbKind = b.dataset.k; Sfx.play('click'); renderBoard(); }));
    $('lbSt').textContent = (Hub.status === 'online' ? '' : 'オフライン：前に見たランキングです。') + K.note + `（${L.length}人）`;
    $('lbList').innerHTML = L.length ? `<table class="lbt"><tr><th>順位</th><th>名前</th><th>ランク</th><th>${K.name}</th><th></th></tr>${L.map((e, i) => { const t = Account.tier(e.r); return `<tr class="${me && e.id === me.id ? 'isme' : ''}"><td class="rk">${i < 3 ? ICON('trophy', 18) : ''}${i + 1}</td><td><b>${esc(e.n)}</b></td><td>${e.g ? `<span class="tierb" style="background:${t.color}">${t.name}</span>` : '<small>-</small>'}</td><td>${K.val(e)}</td><td><small>${K.sub(e)}</small></td></tr>`; }).join('')}</table>`
      : `<div class="empty">${ICON('chart', 48)}<b>まだだれもいません</b><small>アカウントを作ってランクマッチかカジュアルマッチで遊ぶと載ります</small></div>`;
    const k = me ? L.findIndex((e) => e.id === me.id) : -1;
    $('lbMe').innerHTML = !me ? 'アカウントを作ると、ここに自分の順位が出ます' : k >= 0 ? `<span class="rk">${k + 1}位</span><b>${esc(L[k].n)}</b><small>あなた</small><span class="v">${K.val(L[k])}</span><small>${K.sub(L[k])}</small>` : `<b>${esc(me.name)}</b><small>あなた</small><span class="v">まだ記録なし</span>`;
  }
  // 横長の画面：左右の空きにランキング掲示板
  let sideKind = 1;
  function renderSide() {
    if (S.mode && S.mode !== 'title') return;
    const wide = window.innerWidth >= 1180 && window.innerWidth > window.innerHeight * 1.3;
    $('sideL').classList.toggle('on', wide); $('sideR').classList.toggle('on', wide);
    if (!wide) return;
    const me = Account.get();
    const box = (K, n, icon) => {
      const all = lbRows(K.k), L = all.slice(0, n), rows = [];
      for (let i = 0; i < n; i++) { const e = L[i]; rows.push(e ? `<li class="${me && e.id === me.id ? 'isme' : ''}"><span class="sr">${i + 1}</span><span class="sn">${esc(e.n)}</span><span class="sv">${K.val(e)}</span></li>` : `<li class="empty"><span class="sr">${i + 1}</span><span class="sn">${i === 0 && !L.length ? 'まだだれもいません' : '―'}</span><span></span></li>`); }
      // 自分の順位はいつも一番下に出す（上位に入っていれば2回出る）
      let mine;
      if (!me) mine = `<div class="sbme none"><span class="sn">アカウントを作ると、ここに自分の順位が出ます</span></div>`;
      else { const k = all.findIndex((e) => e.id === me.id); mine = k >= 0 ? `<div class="sbme"><span class="sr">${k + 1}</span><span class="sn">${esc(all[k].n)}<small>あなた</small></span><span class="sv">${K.val(all[k])}</span></div>` : `<div class="sbme none"><span class="sr">-</span><span class="sn">${esc(me.name)}<small>あなた</small></span><span class="sv"><small>まだ記録なし</small></span></div>`; }
      return `<div class="sbh">${ICON(icon, 30)}<b>${K.name}</b><small>ランキング</small></div><ol>${rows.join('')}</ol>${mine}`;
    };
    $('sideL').innerHTML = box(LB_KINDS[0], 10, 'crown') + `<div class="sbf">${Hub.status === 'online' ? `<i class="dot on"></i>${Hub.view.online || 1}人がオンライン` : '<i class="dot"></i>オンラインにつないでいます…'}</div>`;
    const K2 = LB_KINDS[sideKind];
    $('sideR').innerHTML = box(K2, 10, 'chart') + `<div class="sbf">${LB_KINDS.slice(1).map((x, i) => `<i class="pg ${i + 1 === sideKind ? 'on' : ''}"></i>`).join('')}</div>`;
  }
  setInterval(() => { sideKind = (sideKind % (LB_KINDS.length - 1)) + 1; renderSide(); }, 7000);
  window.addEventListener('resize', renderSide);
  Hub.on('lb', renderSide); Hub.on('status', renderSide); Hub.on('rooms', renderSide);
  setTimeout(renderSide, 300);
  $('bBoard').onclick = () => { Sfx.init(); Hub.start(); Hub.refresh(); renderBoard(); show('lbOv'); };
  // ランクマッチ
  let rq = null; // 待っている状態
  let rqMode = 'rank'; // rank | casual
  function renderRank() {
    const a = Account.get(), B = $('rankBody');
    $('rankTitle').textContent = rqMode === 'casual' ? 'カジュアルマッチ' : 'ランクマッチ';
    if (rqMode === 'casual') {
      if (!rq) {
        B.innerHTML = `<p class="tiny">ランクに関係なく、いまマッチングしている人と気軽に対戦します（2〜4人）。レートは変わりません。勝利数・撃墜数はアカウントの戦績に入ります${a ? '' : '（アカウントがなくても遊べます）'}。<br>ルール：3機・7分・アイテムふつう</p>
          <div class="tiny">${Hub.status === 'online' ? `いま待っている人：${Hub.view.q || 0}人` : 'オンラインにつないでいます…'}</div>
          <button class="btn cyan big" id="rkGo" ${Hub.status === 'online' ? '' : 'disabled'}>マッチングを始める</button>`;
        $('rkGo').onclick = async () => { saveName(); if (!(await Hub.queue('casual', S.name))) return; rq = { at: Date.now() }; Sfx.play('pickup'); renderRank(); };
        return;
      }
      const sec = Math.floor((Date.now() - rq.at) / 1000);
      B.innerHTML = `<div class="mmwait"><div class="spin"></div><b>${rq.found ? '対戦相手が見つかりました！' : '対戦相手をさがしています…'}</b><small>${rq.found ? `vs ${esc(rq.found.n)}　部屋につないでいます…` : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}　・待っている人 ${Hub.view.q || 0}人（2人以上そろうと始まります）`}</small></div>
        ${rq.found ? '' : '<button class="btn white" id="rkStop">やめる</button>'}`;
      const sb = $('rkStop'); if (sb) sb.onclick = () => { Hub.unqueue(); rq = null; renderRank(); };
      return;
    }
    if (!a) { B.innerHTML = `<p>ランクマッチにはアカウントが必要です（このブラウザに保存されるだけで、登録やメールは不要）。</p><button class="btn pink" id="rkAcc">アカウントを作る</button>`; $('rkAcc').onclick = () => { show('rankOv', false); renderAcc(); show('accOv'); }; return; }
    const t = Account.tier(a.r);
    const rule = `1対1・3機・6分（時間切れは残りストック、同点はサドンデス）・アイテム少なめ`;
    if (!rq) {
      B.innerHTML = `<div class="acccard sm"><div class="tierbig" style="background:${t.color}">${ICON('trophy', 32)}<b>${t.name}</b></div><div class="accinfo"><div class="ar"><b>${esc(a.name)}</b>　レート <b>${Math.round(a.r)}</b></div><small>${a.w}勝 ${a.l}敗</small></div></div>
        <p class="tiny">レートが近い人と自動でマッチします。勝つとレートが上がり、負けると下がります。<b>連勝するとボーナス</b>（2連勝目から上がり幅+10%ずつ、最大+50%）${a.st >= 1 ? `　<b class="streak">いま${a.st}連勝中！</b>` : ''}<br>ルール：${rule}</p>
        <div class="tiny">${Hub.status === 'online' ? `いまランク待ちの人：${Hub.view.q || 0}人` : 'オンラインにつないでいます…'}</div>
        <button class="btn pink big" id="rkGo" ${Hub.status === 'online' ? '' : 'disabled'}>マッチングを始める</button>`;
      $('rkGo').onclick = async () => { if (!(await Hub.queue())) return; rq = { at: Date.now() }; Sfx.play('pickup'); renderRank(); };
    } else {
      const sec = Math.floor((Date.now() - rq.at) / 1000);
      B.innerHTML = `<div class="mmwait"><div class="spin"></div><b>${rq.found ? '対戦相手が見つかりました！' : '対戦相手をさがしています…'}</b><small>${rq.found ? `vs ${esc(rq.found.n)}（レート ${rq.found.r}）　部屋につないでいます…` : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}　・ランク待ち ${Hub.view.q || 0}人`}</small></div>
        ${rq.found ? '' : '<button class="btn white" id="rkStop">やめる</button>'}`;
      const sb = $('rkStop'); if (sb) sb.onclick = () => { Hub.unqueue(); rq = null; renderRank(); };
    }
  }
  setInterval(() => { if (rq && !rq.found && !$('rankOv').classList.contains('hidden')) renderRank(); }, 1000);
  $('bRank').onclick = () => { if (rq) return show('rankOv'); rqMode = 'rank'; Sfx.init(); Hub.start(); renderRank(); show('rankOv'); };
  $('bCasual').onclick = () => { if (rq) return show('rankOv'); rqMode = 'casual'; Sfx.init(); Hub.start(); renderRank(); show('rankOv'); };
  $('bRankClose').onclick = () => { if (rq && !rq.found) { Hub.unqueue(); rq = null; } show('rankOv', false); };
  Hub.on('match', async (m) => {
    if (!rq || rq.found) return;
    rq.found = m.opp; renderRank(); Sfx.play('phase');
    S.ranked = { opp: m.opp, code: m.code, host: m.host, casual: m.mode === 'casual', n: m.n || 2 };
    try {
      if (m.host) {
        await Net.host(m.code);
        S.role = 'host'; S.code = m.code; S.pub = false; setupHostNet();
        S.rankBak = { rules: S.lobby.rules, items: S.lobby.items, itemRate: S.lobby.itemRate, cpu: S.lobby.cpu, mode: S.lobby.mode };
        Object.assign(S.lobby, S.ranked.casual ? { rules: { ...CASUAL_RULES }, lives: 3, items: GD.SPAWN_ITEMS.slice(), itemRate: 2, cpu: 0, mode: 0 } : { rules: { ...RANK_RULES }, lives: 3, items: GD.SPAWN_ITEMS.slice(), itemRate: 1, cpu: 0, mode: 0 });
        S.rankWait = setTimeout(() => { if (S.ranked && S.lobby.members.length < 2) { toast('相手がつながりませんでした', 2500); toTitle(); } else rankAutoStart(true); }, 30000);
      } else {
        setupClientNet();
        let ok = false;
        for (let i = 0; i < 10 && !ok && S.ranked; i++) { try { await Net.join(m.code); ok = true; } catch (e) { Net.close(); setupClientNet(); await new Promise((r) => setTimeout(r, 1500)); } }
        if (!ok) throw new Error('相手の部屋につながりませんでした');
        S.role = 'client'; S.code = m.code;
      }
      show('rankOv', false); rq = null;
      if (m.host) openSelect(() => enterLobby());
      else { openSelect((c) => { Net.sendHost({ t: 'char', char: c }); screen('lobby'); renderLobby(); }); Net.sendHost({ t: 'hello', name: S.name, char: S.char, acc: Account.get() && Account.get().id }); }
    } catch (e) { toast(e.message || '接続できませんでした', 2500); Net.close(); toTitle(); }
  });
  // 試合中に抜けたら負け扱い（切断・タブを閉じた場合は次に開いたとき）
  function rankPenalty() {
    let p = null; try { p = JSON.parse(localStorage.getItem('yb_rpend') || 'null'); localStorage.removeItem('yb_rpend'); } catch (e) { /* noop */ }
    if (!p || !Account.get()) return;
    const ch = Account.applyResult(p.r, 0, { opp: p.n });
    if (ch) { toast(`ランクマッチを途中で抜けたので負け扱い（${ch.diff}）`, 3000); accChip(); Hub.pushMe(); }
  }
  setTimeout(rankPenalty, 1500);
  function rankCancel() {
    clearTimeout(S.rankWait); clearTimeout(S.rankStart);
    rankPenalty();
    if (S.rankBak) { Object.assign(S.lobby, S.rankBak); S.lobby.lives = S.lobby.rules.stock; S.rankBak = null; }
    S.ranked = null; rq = null; S.rv = null; S.myVote = null; clearInterval(S.rvTimer); show('rankOv', false);
  }
  // ランクマッチ：2人そろったら自動で開始
  function rankAutoStart() {
    if (!S.ranked || S.role !== 'host' || S.mode === 'game') return;
    clearTimeout(S.rankStart);
    if (S.lobby.members.length < 2 || !S.lobby.members.some((m) => m.key === 'me')) return;
    // カジュアルは全員そろうまで待つ（そろわなくても30秒で始める）
    if (S.ranked.casual && S.lobby.members.length < S.ranked.n && arguments[0] !== true) { toast(`${S.lobby.members.length}/${S.ranked.n}人そろいました`, 1500); return; }
    clearTimeout(S.rankWait);
    // 4つのプリセットからルールを投票（10秒）。多い順、同数ならその中からランダム
    if (S.rv && !S.rv.win) return;
    S.rv = { votes: {}, end: Date.now() + 10000, win: null, who: {} };
    toast('対戦相手がそろいました！ルールを投票してね（10秒）', 2500);
    pushLobby(); renderLobby();
    clearInterval(S.rvTimer);
    S.rvTimer = setInterval(() => {
      if (!S.ranked || S.mode === 'game' || !S.rv) { clearInterval(S.rvTimer); return; }
      if (Date.now() < S.rv.end && Object.keys(S.rv.votes).length < S.lobby.members.length) { pushLobby(); renderLobby(); return; }
      clearInterval(S.rvTimer);
      const c = rvCounts(), mx = Math.max(...c), top = c.map((v, i) => (v === mx ? i : -1)).filter((i) => i >= 0);
      const win = mx === 0 ? 0 : top[(Math.random() * top.length) | 0];
      S.rv.win = win + 1;
      const P = RV[win]; Object.assign(S.lobby, { rules: { ...(S.ranked.casual ? CASUAL_RULES : RANK_RULES), ...P.r }, itemRate: P.ir }); S.lobby.lives = S.lobby.rules.stock;
      toast(`ルールは「${P.n}」に決まりました！`, 2500); Sfx.play('phase');
      pushLobby(); renderLobby();
      S.rankStart = setTimeout(() => { if (S.ranked && S.lobby.members.length >= 2 && S.mode !== 'game') $('bStart').click(); }, 2500);
    }, 500);
  }
  // 結果でレートを更新
  function rankResult(res, s) {
    if (!S.ranked || !Account.get()) return;
    try { localStorage.removeItem('yb_rpend'); } catch (e) { /* noop */ }
    const me = s.p.find((p) => p.id === S.myPid);
    const r = res.type === 'draw' || !res.winners.length ? 0.5 : res.winners.includes(S.myPid) ? 1 : 0;
    const info = { opp: S.ranked.opp.n, ko: me ? me.k : 0, falls: me ? Math.max(0, me.k - me.sc) : 0, char: S.char };
    if (S.ranked.casual) { Account.casualResult(r, info); $('resRank').innerHTML = `カジュアルマッチ：${r === 1 ? '勝ち！' : r === 0 ? '負け' : '引き分け'}（通算 ${Account.get().tw || 0}勝・${Account.get().k || 0}撃墜）`; show('resRank', true); Hub.pushMe(); accChip(); return; }
    const ch = Account.applyResult(S.ranked.opp.r, r, info);
    if (!ch) return;
    const t = Account.tier(ch.after), t0 = Account.tier(ch.before);
    $('resRank').innerHTML = `<span class="tierb" style="background:${t.color}">${t.name}</span> レート ${ch.before} → <b>${ch.after}</b> <b class="${ch.diff >= 0 ? 'up' : 'down'}">${ch.diff >= 0 ? '+' : ''}${ch.diff}</b>${ch.bonus ? `<b class="streak">${ch.streak}連勝ボーナス +${Math.round(ch.bonus * 100)}%</b>` : ''}${t.name !== t0.name ? `<b class="rankup">${ch.after > ch.before ? 'ランクアップ！' : 'ランクダウン…'}</b>` : ''}`;
    show('resRank', true); Hub.pushMe(); accChip();
  }
  accChip(); hubLine();
  // ゲームを開いたらオンラインにつなぐ（公開部屋の受付をみんなで回すため）
  setTimeout(() => Hub.start(), 800);
  window.addEventListener('pagehide', () => { try { Hub.stop(); } catch (e) { /* noop */ } });
  // タブを閉じたらすぐ切断を知らせる
  window.addEventListener('pagehide', () => { try { Net.close(); } catch (e) { /* noop */ } });
  Settings.apply();
  requestAnimationFrame(frame);
  window.__S = S; window.__cam = cam; // デバッグ用
})();
