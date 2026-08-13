(function () {
  let tasks = [], filter = 'all', compact = false, onTop = true;
  let editingId = null;      // 編集中タスクのid（編集中は自動再描画を止める）
  let deletedStack = [];     // 完了/削除したタスク（元に戻す用）
  let tone = 'normal';       // 催促文のトーン（soft / normal / rush）
  const $ = s => document.querySelector(s);

  // ---- 相棒キャラ「玉やん」の関西弁メッセージ集（労い・褒め専門／絵文字なし）----
  const MSG = {
    start: [
      'おかえり〜！玉やんが今日もついとるで',
      'よっしゃ来たな！一緒にがんばろな',
      'お、待っとったで。今日もぼちぼち行こか',
      'おっす！今日のボール、玉やんがちゃんと見張っとくで',
      'さ、始めよか。しんどい時は玉やんに任せとき',
      'やっほー！今日も自分のペースでやっていこな'
    ],
    done: [
      'ナイスや！ひとつ片付いたで',
      'さすがやん、その調子や',
      'ようやった！えらいぞ〜',
      'ぐっじょぶ！着実に進んどるで',
      'おー、また一個返したな。かっこええで',
      'よっしゃ！ひとつ肩の荷下りたな',
      'ええ仕事やん、その手際'
    ],
    allClear: [
      'ぜんぶ片付いたやん！めっちゃえらいで',
      'お見事や〜！ボール全部返しきったな',
      'すっきり完了や！自分、ほんまようやったわ',
      'パーフェクト！非の打ち所ないわ',
      '全部さばけたで！今日の自分、100点満点や',
      'やりきったな〜！ほんま頑張り屋さんやで'
    ],
    placeholder: [
      'タスク管理は玉やんに任せてや',
      '誰に何を？ 俺が代わりに覚えとくで',
      'ここに書いとき、あとは玉やんが見とくわ',
      '気になること、ぜんぶ玉やんに投げてや',
      'やること放り込んで。管理は任しとき',
      '忘れんうちに書いとこ、玉やんが預かるで'
    ],
    copied: [
      '催促文コピーしたで！LINEに貼ったってや',
      'はい催促文。ええ感じに送っとき〜',
      'コピー完了や。あとは貼るだけやで',
      '催促の一言、用意したで。しれっと送ろ'
    ]
  };
  const lastMsg = {};
  function pick(key) {
    const arr = MSG[key];
    let i = Math.floor(Math.random() * arr.length);
    if (arr.length > 1 && arr[i] === lastMsg[key]) i = (i + 1) % arr.length; // 直前と同じは避ける
    lastMsg[key] = arr[i];
    return arr[i];
  }
  let toastTimer = null;
  function toast(key) {
    $('#panel').classList.remove('show');      // 他パネルが出てたら引っ込める
    $('#settings-panel').classList.remove('show');
    $('#toast-msg').textContent = pick(key);
    $('#toast').classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 3400);
  }

  // 入力欄のヒント文を玉やんの関西弁でランダム表示
  function setPlaceholder() { $('#inp').placeholder = pick('placeholder'); }

  // ---- 催促文の生成（ビジネスLINE向け・テンプレ型）----
  // タスク名から「用件」を取り出す（宛先や語尾を削ってコアだけ残す）
  function subjectOf(title) {
    let s = (title || '').trim();
    s = s.replace(/^\S{1,12}?(さん|様|君|くん|部長|課長|係長|主任|社長|専務|常務|店長|先生|殿)\s*[にへ]\s*/, ''); // 「◯◯さんに」を除去
    s = s.replace(/[。．.！!？?、,\s]+$/, '');
    let core = s.replace(/(を)?(お願いします|お願いいたします|お願い致します|お願い|してください|して下さい|します)$/, '').trim();
    core = core.replace(/(の)?(確認|再確認|返信|ご返信|連絡|ご連絡|チェック|回答|ご回答)$/, '').trim();
    if (!core) core = s;
    return core || (title || '').trim();
  }
  function kenPhrase(s) {
    return /(の件|について|の相談|の可否|の有無)$/.test(s) ? s : s + 'の件';
  }
  // 催促文テンプレ（{件} が用件に置き換わる）。設定で編集可能
  const DEFAULT_TEMPLATES = {
    soft: [
      'お世話になっております！',
      '{件}、その後いかがでしょうか？',
      'お手すきのタイミングで教えていただけますと幸いです！',
      'よろしくお願いいたします！'
    ].join('\n'),
    normal: [
      'お世話になっております！',
      '{件}、その後いかがでしょうか？',
      'お忙しいところすみません！',
      'よろしくお願いいたします！'
    ].join('\n'),
    rush: [
      'お世話になっております！',
      '{件}、その後ご進捗いかがでしょうか？',
      '少し急ぎで恐れ入りますが、わかり次第ご連絡いただけると助かります！',
      'お忙しいところ恐れ入ります！',
      'よろしくお願いいたします！'
    ].join('\n')
  };
  let templates = Object.assign({}, DEFAULT_TEMPLATES);

  function reminderText(title, t) {
    const ken = kenPhrase(subjectOf(title));
    const tmpl = templates[t] || DEFAULT_TEMPLATES[t] || '';
    return tmpl.replace(/\{件\}/g, ken);
  }

  // 催促パネル（玉やん付きプレビュー）の表示制御
  let panelTitle = '';
  function paintPanelText() {
    $('#panel-text').textContent = reminderText(panelTitle, tone);
    document.querySelectorAll('.tones button').forEach(b => b.classList.toggle('on', b.dataset.tone === tone));
  }
  function openPanel(title) {
    panelTitle = title;
    $('#toast').classList.remove('show');
    $('#settings-panel').classList.remove('show');
    paintPanelText();
    $('#panel').classList.add('show');
  }

  // ---- 設定（ボール種類・メニューバー表示）----
  function applyBallImages(v) {
    document.querySelectorAll('img.tama').forEach(i => i.src = 'ball-' + v + '.png');
    document.querySelectorAll('#ball-grid button').forEach(b => b.classList.toggle('on', b.dataset.ball === v));
  }
  function paintMenuToggle(on) { $('#menu-toggle').classList.toggle('on', !!on); }
  function paintLoginToggle(on) { $('#login-toggle').classList.toggle('on', !!on); }

  // 催促テンプレ編集
  let editTone = 'normal';
  function loadTmplEditor() {
    $('#tmpl-text').value = templates[editTone] || '';
    document.querySelectorAll('#tmpl-tones button').forEach(b => b.classList.toggle('on', b.dataset.tone === editTone));
  }
  async function saveTemplates() { try { await window.api.setTemplates(templates); } catch (e) {} }

  function openSettings() {
    $('#toast').classList.remove('show');
    $('#panel').classList.remove('show');
    $('#settings-panel').classList.add('show');
  }
  function openManual() {
    $('#settings-panel').classList.remove('show');
    $('#manual').classList.add('show');
  }

  // 追加／編集の日時表示（例: 7/3 21:46）
  function fmtDate(ts) {
    const d = new Date(ts);
    const p = n => (n < 10 ? '0' : '') + n;
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + p(d.getMinutes());
  }

  // ---- 永続保存（Electronのメインプロセス経由でJSONに保存）----
  async function load() {
    try { tasks = await window.api.loadTasks(); } catch (e) { tasks = []; }
    if (!Array.isArray(tasks)) tasks = [];
  }
  async function save() {
    try { await window.api.saveTasks(tasks); } catch (e) {}
  }

  function ago(ts) {
    const m = Math.floor((Date.now() - ts) / 60000);
    if (m < 1) return 'たった今';
    if (m < 60) return m + '分';
    const h = Math.floor(m / 60);
    if (h < 24) return h + '時間' + (m % 60 ? (m % 60) + '分' : '');
    return Math.floor(h / 24) + '日';
  }
  // 相手待ちの経過時間で色分け：30分→黄, 1時間→橙, 2時間→赤, 4時間→濃赤
  function heat(ts, waiting) {
    if (!waiting) return null;
    const m = (Date.now() - ts) / 60000; // 経過「分」
    const th = [30, 60, 120, 240];       // 30分・1時間・2時間・4時間
    let step = 0;
    for (let i = 0; i < th.length; i++) if (m >= th[i]) step = i + 1;
    if (step === 0) return null;
    return { c: '--h' + step + '-t', b: '--h' + step + '-b', bg: '--h' + step + '-bg' };
  }
  // 「明日に回す」：今日の終わりまで下げておく。日付が変われば自動で通常に戻る
  function endOfToday() { const d = new Date(); d.setHours(23, 59, 59, 999); return d.getTime(); }
  function isDeferred(t) { return t.deferredUntil && Date.now() < t.deferredUntil; }
  function esc(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

  // 並び順キーの調整：カテゴリ変更直後は順番を保持し、10分経過で経過時間順へ
  function reconcileOrder() {
    const now = Date.now();
    let changed = false;
    tasks.forEach(t => {
      if (t.order == null) { t.order = t.since || t.created || t.id; changed = true; }
      if (t.reorderAt && now >= t.reorderAt) { t.order = t.since; delete t.reorderAt; changed = true; }
      if (t.deferredUntil && now >= t.deferredUntil) { delete t.deferredUntil; changed = true; } // 日付が変わったら復帰
    });
    if (changed) save();
  }

  function render() {
    reconcileOrder();
    let vis = tasks.filter(t => {
      if (filter === 'waiting') return t.waiting;
      if (filter === 'mine') return !t.waiting;
      return true;
    });
    // 明日回しは一番下へ。それ以外は経過時間順（古い＝時間が経ってるものが上）
    vis = vis.slice().sort((a, b) => {
      const da = isDeferred(a) ? 1 : 0, db = isDeferred(b) ? 1 : 0;
      if (da !== db) return da - db;
      return (a.order || a.since) - (b.order || b.since);
    });

    const list = $('#list'); list.innerHTML = '';
    vis.forEach(t => {
      const deferred = isDeferred(t);
      const h = deferred ? null : heat(t.since, t.waiting);
      const row = document.createElement('div');
      const pad = compact ? '0.4rem 0.6rem' : '0.6rem 0.8rem';
      const bg = h ? 'var(' + h.bg + ')' : 'var(--surface-2)';
      const bord = h ? 'transparent' : 'var(--border)';
      row.style.cssText = 'display:flex; align-items:center; gap:9px; background:' + bg + '; border:0.5px solid ' + bord + '; border-radius:14px; padding:' + pad + '; box-shadow:0 1px 2px rgba(0,0,0,0.04)' + (deferred ? '; opacity:0.5;' : ';');

      const ballBtn = '<button class="ball" title="ボール切替" style="flex-shrink:0; padding:4px 11px; border-radius:999px; border:none; background:' + (t.waiting ? (h ? 'var(--surface-2)' : 'var(--bg-accent)') : 'var(--surface-1)') + '; color:' + (t.waiting ? 'var(--text-accent)' : 'var(--text-secondary)') + '; font-size:11px; font-weight:500; white-space:nowrap;">' +
        (t.waiting ? '相手' : '自分') + '</button>';

      if (editingId === t.id) {
        // ---- 編集モード：タイトルを入力欄にする ----
        row.innerHTML =
          ballBtn +
          '<input class="edit" type="text" style="flex:1; min-width:0; height:30px;" />' +
          '<button class="save" title="保存" style="flex-shrink:0; width:28px; height:28px; padding:0; border:none; background:transparent; color:var(--text-success); font-size:16px;">✓</button>';
        const ei = row.querySelector('.edit');
        ei.value = t.title;
        const commit = () => {
          const v = ei.value.trim();
          if (v && v !== t.title) { t.title = v; t.created = Date.now(); } // 編集したら日時を更新
          editingId = null; save(); render();
        };
        const cancel = () => { editingId = null; render(); };
        ei.onkeydown = e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') cancel(); };
        ei.onblur = commit;
        row.querySelector('.save').onmousedown = e => { e.preventDefault(); commit(); };
        list.appendChild(row);
        setTimeout(() => { ei.focus(); ei.select(); }, 0);
        return;
      }

      const stamp = t.created || t.since;
      row.innerHTML =
        ballBtn +
        '<div style="flex:1; min-width:0;">' +
          '<div class="ttl" title="クリックで編集" style="font-size:14px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; cursor:text;">' + esc(t.title) + '</div>' +
          (compact ? '' : '<div style="font-size:11px; color:' + (h ? 'var(' + h.c + ')' : 'var(--text-muted)') + '; margin-top:2px;">🕐 ' + ago(t.since) + '</div>') +
          (compact ? '' : '<div style="font-size:10px; color:var(--text-muted); margin-top:1px;">' + fmtDate(stamp) + '</div>') +
        '</div>' +
        (compact && h ? '<span style="font-size:11px; color:var(' + h.c + '); white-space:nowrap;">' + ago(t.since) + '</span>' : '') +
        '<button class="defer" title="' + (deferred ? '今日やる（通常に戻す）' : '明日に回す（今日は一番下）') + '" style="flex-shrink:0; padding:3px 8px; border-radius:8px; border:0.5px solid var(--border); background:transparent; color:var(--text-muted); font-size:11px; white-space:nowrap;">' + (deferred ? '明日' : '今日') + '</button>' +
        ((t.waiting && !deferred) ? '<button class="remind" title="催促文をコピー" style="flex-shrink:0; padding:3px 8px; border-radius:8px; border:0.5px solid var(--border-strong); background:var(--surface-1); color:var(--text-secondary); font-size:11px; white-space:nowrap;">催促</button>' : '') +
        '<button class="done" title="完了" style="flex-shrink:0; width:28px; height:28px; padding:0; border:none; background:transparent; color:var(--text-muted); font-size:16px;">✓</button>';

      row.querySelector('.ball').onclick = () => {
        t.waiting = !t.waiting;
        t.since = Date.now();                       // 経過時間・色はリセット
        t.notified = false;
        t.reorderAt = Date.now() + 10 * 60000;      // 今は順番を動かさず、10分後に経過時間順へ
        save(); render();
      };
      row.querySelector('.ttl').onclick = () => { editingId = t.id; render(); }; // ワンクリックで編集
      row.querySelector('.defer').onclick = () => {
        if (isDeferred(t)) delete t.deferredUntil;   // 今日やるに戻す
        else t.deferredUntil = endOfToday();          // 明日に回す（当日中は一番下）
        save(); render();
      };
      if (t.waiting && !deferred) {
        row.querySelector('.remind').onclick = () => openPanel(t.title);
      }
      row.querySelector('.done').onclick = () => {
        deletedStack.push(t);                       // 元に戻す用に退避
        tasks = tasks.filter(x => x.id !== t.id);
        save(); render();
        toast(tasks.length === 0 ? 'allClear' : 'done'); // 完了を褒める／全完了を労う
      };
      list.appendChild(row);
    });

    $('#empty').style.display = vis.length ? 'none' : 'flex';
    const w = tasks.filter(t => t.waiting).length, m = tasks.filter(t => !t.waiting).length;
    $('#count').textContent = '相手 ' + w + ' ・ 自分 ' + m;

    document.querySelectorAll('.filt').forEach(b => {
      if (!b.dataset.f) return;
      const on = b.dataset.f === filter;
      b.style.background = on ? 'var(--bg-accent)' : 'transparent';
      b.style.color = on ? 'var(--text-accent)' : 'var(--text-primary)';
      b.style.borderColor = on ? 'transparent' : 'var(--border)';
      b.style.fontWeight = on ? '500' : '400';
    });

    $('#undo').disabled = deletedStack.length === 0;
  }

  function add() {
    const v = $('#inp').value.trim(); if (!v) return;
    const now = Date.now();
    tasks.push({ id: now, title: v, waiting: true, since: now, created: now, order: now, notified: false });
    $('#inp').value = ''; save(); render();
    setPlaceholder(); // 次のヒント文を差し替え
  }

  // ---- 3時間放置チェック → OS通知（各タスク1回だけ）----
  function checkNotify() {
    const now = Date.now();
    let changed = false;
    tasks.forEach(t => {
      if (t.waiting && !t.notified && (now - t.since) >= 180 * 60000) {
        window.api.notify('催促どきやで！', t.title + '（3時間返事待ちや）');
        t.notified = true; changed = true;
      }
    });
    if (changed) save();
  }

  // ---- イベント登録 ----
  $('#inp').addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
  document.querySelectorAll('.filt[data-f]').forEach(b => b.onclick = () => { filter = b.dataset.f; render(); });

  // ホットキー／トレイからの呼び出しで入力欄にフォーカス
  if (window.api && window.api.onFocusInput) {
    window.api.onFocusInput(() => { const i = $('#inp'); i.focus(); i.select(); });
  }

  // 催促パネル：トーンをワンクリックで切替（その場で文面再生成）
  document.querySelectorAll('.tones button').forEach(b => {
    b.onclick = () => { tone = b.dataset.tone; paintPanelText(); };
  });
  $('#panel-copy').onclick = async () => {
    try { await window.api.copyText($('#panel-text').textContent); } catch (e) {}
    toast('copied'); // toast側でパネルは閉じる
  };
  $('#panel-close').onclick = () => $('#panel').classList.remove('show');

  // 設定パネルの開閉（右下の歯車）
  $('#gear').onclick = openSettings;
  $('#settings-close').onclick = () => $('#settings-panel').classList.remove('show');

  // マニュアル（上部メニュー／設定内ボタンから）
  $('#manual-open').onclick = openManual;
  $('#manual-close').onclick = () => $('#manual').classList.remove('show');
  if (window.api && window.api.onOpenManual) {
    window.api.onOpenManual(() => $('#manual').classList.add('show'));
  }
  // ボール種類の切替（即反映＆保存）
  document.querySelectorAll('#ball-grid button').forEach(b => {
    b.onclick = async () => {
      applyBallImages(b.dataset.ball);
      try { await window.api.setBall(b.dataset.ball); } catch (e) {}
    };
  });
  // 上部メニューバーの表示ON/OFF
  $('#menu-toggle').onclick = async () => {
    const next = !$('#menu-toggle').classList.contains('on');
    paintMenuToggle(next);
    try { await window.api.setMenuVisible(next); } catch (e) {}
  };
  // PC起動時の自動常駐ON/OFF
  $('#login-toggle').onclick = async () => {
    const next = !$('#login-toggle').classList.contains('on');
    paintLoginToggle(next);
    try { await window.api.setLogin(next); } catch (e) {}
  };
  // 催促テンプレの編集
  document.querySelectorAll('#tmpl-tones button').forEach(b => {
    b.onclick = () => {
      templates[editTone] = $('#tmpl-text').value; // 編集中の内容を保持
      editTone = b.dataset.tone;
      loadTmplEditor();
      saveTemplates();
    };
  });
  $('#tmpl-text').onchange = () => { templates[editTone] = $('#tmpl-text').value; saveTemplates(); };
  $('#tmpl-reset').onclick = () => { templates[editTone] = DEFAULT_TEMPLATES[editTone]; loadTmplEditor(); saveTemplates(); };

  // 消したタスクを元に戻す（新しく消した順に復活）
  $('#undo').onclick = () => {
    const t = deletedStack.pop();
    if (!t) return;
    if (!tasks.some(x => x.id === t.id)) tasks.push(t);
    save(); render();
  };

  $('#compact').onclick = () => {
    compact = !compact;
    $('#compact').style.background = compact ? 'var(--surface-1)' : 'transparent';
    $('#compact').style.borderColor = compact ? 'var(--border-strong)' : 'var(--border)';
    render();
  };

  // 常に最前面 トグルスイッチ（〇左=OFF / 〇右=ON）
  function paintPin() {
    $('#pin').classList.toggle('on', onTop);
    $('#pin').title = onTop ? '常に最前面：ON（クリックで解除）' : '常に最前面：OFF（クリックで固定）';
  }
  $('#pin').onclick = async () => {
    onTop = await window.api.toggleOnTop();
    paintPin();
  };

  // 1分ごとに再描画（経過時間更新）＋通知チェック（編集中は再描画しない）
  setInterval(() => { checkNotify(); if (tasks.length && editingId === null) render(); }, 60000);

  // 起動時：データ読み込み＋最前面ボタンの初期状態反映
  (async () => {
    await load();
    try { onTop = await window.api.getOnTop(); } catch (e) {}
    paintPin();
    try {
      const s = await window.api.getSettings();
      applyBallImages(s && s.ball ? s.ball : 'default');
      paintMenuToggle(!s || s.menuBar !== false);
      paintLoginToggle(s && s.autoLaunch);
      if (s && s.templates) templates = Object.assign({}, DEFAULT_TEMPLATES, s.templates);
      loadTmplEditor();
    } catch (e) { applyBallImages('default'); paintMenuToggle(true); loadTmplEditor(); }
    setPlaceholder();
    render();
    checkNotify();
    setTimeout(() => toast('start'), 400); // 起動のあいさつ
  })();
})();
