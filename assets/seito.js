// 生徒の画面。AI とのやりとりはない。「問いの階段」の問いは config.js に書いてあるものを出し分けるだけ。
// 生徒の文は textContent でだけ出す
(function () {
  const C = window.MACHI_CONFIG;
  const $ = id => document.getElementById(id);
  const KEY = 'machi_code';
  const ERR = {
    bad_code: '合言葉がちがうようです。もう一度たしかめてください。',
    too_many: 'しばらく使えません。先生に知らせてください。',
    not_ready: '準備中です。先生に知らせてください。',
    bad_text: '文字が入っていないか、長すぎます。',
    not_found: '見つかりませんでした。ページを開きなおしてください。',
    busy: 'いま こみあっています。書いた文は消えていません。少し待って、もう一度おしてください。',
    net: 'つながりませんでした。書いた文は消えていません。少し待って、もう一度おしてください。',
    too_big: '文が長すぎます。みじかくして、もう一度おくってください。',
    bad_kamei: '仮名は10文字まで。数字と @ は使えません。',
    same_kamei: 'その仮名は、ほかの人が使っています。べつの仮名にしよう。',
    already: 'この問題は、いまの練習がまだ終わっていません（大人が確かめたあとで、もう一度できます）。',
    not_yet: 'まだヒントが出ていません。大人が確かめるまで待ってね。',
    done: 'この練習は、大人が確かめ終わっています。',
    too_many_q: '社長が答え方を決める前の問題が5つあります。決まるまで待ってね。',
    too_many_yaru: 'やることが30こあります。できたものに印をつけるか、いらないものを消してから足してね。',
  };
  let code = '', me = null;

  function el(tag, attrs, kids) {
    const e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(k => {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'on') Object.keys(attrs.on).forEach(ev => e.addEventListener(ev, attrs.on[ev]));
      else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    (kids || []).forEach(k => e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k));
    return e;
  }
  async function api(action, more) {
    if (!C.GAS_URL) return { ok: false, error: 'not_ready' };
    try {
      // text/plain で送る（プリフライトを避ける）。合言葉は本文に入れ、URL には乗せない
      const r = await fetch(C.GAS_URL, { method: 'POST', body: JSON.stringify(Object.assign({ action, code }, more)) });
      return await r.json();
    } catch (e) { return { ok: false, error: 'net' }; }
  }
  const msgOf = r => ERR[r.error] || 'うまくいきませんでした。もう一度ためしてください。';
  const store = {
    get() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } },
    set(v) { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch (e) {} },
  };
  const md = ymd => Number(ymd.slice(5, 7)) + '/' + Number(ymd.slice(8, 10));
  // 書きかけの対話。まちがって読みこみなおしても消えないよう、このタブの中にだけ置く（タブを閉じる・「とじる」をおすと消える）
  const DKEY = 'machi_draft';
  const draft = {
    get() { try { const d = JSON.parse(sessionStorage.getItem(DKEY) || 'null'); return d && d.no === me.no && d.L && d.L.kizuki ? d.L : null; } catch (e) { return null; } },
    set() {
      try {
        if (!L || !L.kizuki || L.phase === 'done') return sessionStorage.removeItem(DKEY);
        sessionStorage.setItem(DKEY, JSON.stringify({ no: me.no, L: { kizuki: L.kizuki, steps: L.steps, tankyu: L.tankyu, machi: L.machi, tachiba: L.tachiba, entry: L.entry, from: L.from, token: L.token } }));
      } catch (e) {}
    },
    clear() { try { sessionStorage.removeItem(DKEY); } catch (e) {} },
  };

  // ── 入口 ──
  async function open(given, quiet) {
    code = given;
    $('loginBtn').disabled = true;
    const r = await api('me');
    $('loginBtn').disabled = false;
    if (!r.ok) {
      code = '';
      if (r.error === 'bad_code') store.set('');
      if (!quiet || r.error !== 'bad_code') { $('loginMsg').textContent = msgOf(r); $('loginMsg').hidden = false; }
      return false;
    }
    me = r;
    $('login').hidden = true; $('app').hidden = false;
    $('who').hidden = false; $('logout').hidden = false;
    render();
    renderOkane();
    KD = {}; KDirty = {}; KMine = null; renderKeikaku();
    renderSakusen();
    const d = draft.get();
    if (d) resumeKaidan(d); else startKaidan();
    return true;
  }
  $('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('loginMsg').hidden = true;
    const v = $('code').value.trim();
    if (await open(v)) { store.set(C.REMEMBER && $('remember').checked ? v : ''); $('code').value = ''; }
  });
  $('logout').addEventListener('click', async () => {
    if (L && L.kizuki && L.phase !== 'done' && !confirm('書きかけの対話があります。とじると消えます。とじますか？')) return;
    if ((Object.keys(KDirty).length || KMine !== null) && !(await kSave()) && !confirm('計画書の書いた分が保存できていません。とじると消えます。とじますか？')) return;
    clearTimeout(KTimer); KDirty = {}; KMine = null;
    store.set(''); draft.clear(); okaneStore.clear(); sakusenStore.clear(); O = null; SK = null; code = ''; me = null; L = null;
    $('app').hidden = true; $('login').hidden = false; $('who').hidden = true; $('logout').hidden = true; showTab('kyou');
    $('code').focus();
  });
  async function reload() { const r = await api('me'); if (r.ok) { me = r; render(); } }

  // ── タブ ──
  const TABS = ['kyou', 'kotae', 'okane', 'sakusen', 'keikaku', 'tsucho', 'map', 'michi'];
  function showTab(name) {
    if (name !== 'keikaku' && (Object.keys(KDirty).length || KMine !== null)) kSave();
    document.querySelectorAll('nav.bar button').forEach(x => x.setAttribute('aria-selected', String(x.dataset.tab === name)));
    TABS.forEach(t => { $('tab-' + t).hidden = t !== name; });
    if (name === 'sakusen' && me) renderSakusen(); // お金の計画で直した値段・かかるお金を写しなおす（空のときだけ）
    window.scrollTo(0, 0);
  }
  document.querySelectorAll('nav.bar button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));

  // ── 出す ──
  function render() {
    // 呼び名は、大人が確かめた仮名だけ。確かめるまでは「じぶんのページ」（番号では呼ばない。2026-11-24 社長）
    $('who').textContent = me.kamei.status === '確認済み' ? me.kamei.name + ' さんのページ' : 'じぶんのページ';
    renderKamei();
    $('toiText').textContent = me.toi || 'まだ書いていません。「書きかえる」から書こう。';
    renderCard();
    renderYaru(); renderTsucho(); renderMap(); renderMichi(); renderRenshu();
  }

  // ── 仮名（呼び名）。自分で決めて、大人が確かめる ──
  function renderKamei() {
    const box = $('kameiBox'), k = me.kamei;
    box.hidden = k.status === '確認済み';
    if (box.hidden) return;
    box.replaceChildren(el('h2', { text: '呼び名（仮名）を決めよう' }));
    if (k.status === '確認待ち') {
      box.appendChild(el('p', {}, ['「', el('strong', { text: k.name }), '」で、大人が確かめています。確かめたら、この名前で呼びます。']));
      box.appendChild(el('p', { class: 'note', text: 'かえたいときは、下で書き直せます。' }));
    } else if (k.status === '戻す') {
      box.appendChild(el('p', { class: 'alert', text: '「' + k.name + '」は使えませんでした。べつの仮名にしよう。' }));
    }
    box.appendChild(el('p', { class: 'note', text: '本名・名字・本人だとわかる言葉（学年・クラス・家・部活など）は使いません。好きなもの・動物・食べ物などから、10文字まで。数字は使えません。' }));
    const input = el('input', { type: 'text', id: 'kameiInput', maxlength: 10, 'aria-label': '仮名', placeholder: '例: シーサー' });
    const msg = el('span', { class: 'note', role: 'status' });
    const form = el('form', {}, [input, el('div', { class: 'row' }, [el('button', { class: 'main', text: k.status === '確認待ち' ? '書き直す' : 'これにする' }), msg])]);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const r = await api('kamei', { kamei: input.value });
      if (!r.ok) { msg.textContent = msgOf(r); return; }
      reload();
    });
    box.appendChild(form);
  }

  // ── 答える練習（AI の答えは出さない。大人が確かめたヒントだけが出る） ──
  let RQ = null; // いまひらいている問題の番号
  const STATE_LABEL = n => !n ? 'まだ' : n.checked ? '確かめた' : n.naoshi ? '直した（確かめ中）' : n.waiting ? '社長に聞いています' : n.noHint ? 'ヒントなし' : 'ヒントあり';
  function renderRenshu() {
    $('qList').replaceChildren(...me.renshu.map(q => el('button', { type: 'button', role: 'listitem', class: RQ === q.id ? 'on' : '', 'aria-pressed': String(RQ === q.id), on: { click: () => { RQ = q.id; renderRenshu(); $('renshuBox').scrollIntoView({ behavior: 'smooth' }); } } },
      [el('small', { class: 'ex', text: q.id + '　' + q.kata }), q.q, el('span', { class: 'tag', text: STATE_LABEL(q.now) })])));
    $('jibunqBox').hidden = false;
    renderRenshuBox();
    renderHcards();
  }
  function cardView(c, full) {
    const kids = [el('div', {}, [el('span', { class: 'tag', text: c.no }), el('strong', { text: c.ichibun || '（' + c.no + ' を下のカードで見てみよう）' })])];
    if (full) {
      if (c.naze) kids.push(el('div', { class: 'note', text: 'なぜ: ' + c.naze }));
      if (c.basho) kids.push(el('div', { class: 'note', text: '使う場面: ' + c.basho }));
      if (c.tsukawanai) kids.push(el('div', { class: 'note', text: '使わない場面: ' + c.tsukawanai }));
      if (c.demoto) kids.push(el('div', { class: 'note', text: '出どころ: ' + c.demoto }));
    }
    return el('div', { class: 'hcard' + (c.sensei ? ' sensei' : '') }, kids);
  }
  function renderHcards() {
    const box = $('hcardList');
    box.replaceChildren(...(me.cards.length ? me.cards.map(c => cardView(c, true)) : [el('p', { class: 'note', text: 'まだありません。' })]));
    me.myCards.forEach(c => box.appendChild(el('div', { class: 'hcard mada' }, [el('span', { class: 'tag', text: '確かめ中' }), c.ichibun])));
  }
  function renderRenshuBox() {
    const box = $('renshuBox'), q = me.renshu.find(x => x.id === RQ);
    box.hidden = !q;
    if (!q) return;
    const n = q.now;
    box.replaceChildren(el('h2', { text: q.id + '　お客さんの質問' }), el('p', { class: 'big', text: '「' + q.q + '」' }));
    if (!n || (n.checked && box.dataset.again === q.id)) return box.appendChild(kotaeForm(q));
    box.appendChild(el('h3', { text: '自分の最初の答え' }));
    box.appendChild(el('p', { class: 'mine', text: n.kotae }));
    if (n.henji) box.appendChild(el('div', { class: 'toi' }, [el('p', { class: 'f', text: '社長の返事' + (n.kiku ? '（聞いたこと: ' + n.kiku + '）' : '') }), el('p', { text: n.henji })]));
    else if (n.kiku) box.appendChild(el('p', { class: 'msg', text: '「' + n.kiku + '」を社長に聞いています。返事が来るまで、ほかの問題に進もう。' }));
    if (n.waiting) { box.appendChild(el('p', { class: 'msg', text: 'この問題は、社長に聞いています（答え方がまだ決まっていません）。返事が来るまで、ほかの問題に進もう。' })); return; }
    if (n.noHint) box.appendChild(el('p', { class: 'note', text: '今回は、ヒントなしで考えてみよう。' }));
    if (n.hint) box.appendChild(hintView(n.hint));
    if (n.kotaekata) box.appendChild(el('div', { class: 'jirei' }, [el('p', { class: 'f', text: '社長の答え方（自分の答えとくらべてみよう。同じでなくてよい）' }), el('p', { text: n.kotaekata })]));
    if (n.checked) {
      box.appendChild(el('h3', { text: '直した答え' }), );
      box.appendChild(el('p', { class: 'mine', text: n.naoshi }));
      if (n.picked.length) box.appendChild(el('p', { class: 'note', text: '使ったカード・線: ' + n.picked.join('・') }));
      box.appendChild(el('p', { class: 'msg', text: '大人が確かめました。' + (n.hitokoto ? '　' + n.hitokoto : '') }));
      box.appendChild(hcardForm(q, n));
      box.appendChild(el('div', { class: 'row' }, [el('button', { type: 'button', text: 'この問題に、もう一度答える', on: { click: () => { box.dataset.again = q.id; renderRenshuBox(); } } })]));
      return;
    }
    box.appendChild(naoshiForm(q, n));
    if (!n.kiku || n.henji) box.appendChild(kikuForm(n));
  }
  // わからないところで止まって、社長に聞く
  function kikuForm(n) {
    const d = el('details', { class: 'kaidan' }, [el('summary', { text: 'わからない・決められない → 社長に聞く' })]);
    const input = el('input', { type: 'text', id: 'kikuInput', maxlength: 200, 'aria-label': '社長に聞きたいこと', placeholder: '例: 値引きしていいのか、わからない' });
    const msg = el('span', { class: 'note', role: 'status' });
    const form = el('form', {}, [el('label', { class: 'f', for: 'kikuInput', text: '何がわからない？（200文字まで）' }), input, el('div', { class: 'row' }, [el('button', { class: 'main', text: '社長に聞く' }), msg])]);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const r = await api('kiku', { id: n.id, kiku: input.value });
      msg.textContent = r.ok ? '聞きました。ほかの問題に進もう。' : msgOf(r);
      if (r.ok) reload();
    });
    d.appendChild(form);
    return d;
  }
  // ヒント（補助輪の段階で、出る量がちがう。段階4は「どのカード？」だけ）
  function hintView(h) {
    const wrap = el('div', { class: 'hint' }, [el('h3', { text: 'ヒント（答えではありません）' })]);
    if (h.only) { wrap.appendChild(el('p', { class: 'big', text: h.only })); return wrap; }
    if (h.sen) wrap.appendChild(el('div', { class: 'sen' }, [el('strong', { text: '答えない線: ' + h.sen.name }), h.sen.rei ? el('div', { class: 'note', text: h.sen.rei + '　→ 自分で答えず、' + h.sen.saki + 'へつなぐ' }) : el('div', { class: 'note', text: 'どうする？' })]));
    if (h.cards && h.cards.length) { wrap.appendChild(el('p', { class: 'f', text: '関わりそうな判断カード' })); h.cards.forEach(c => wrap.appendChild(cardView(c, h.stage === '1'))); }
    if (h.jirei) wrap.appendChild(el('div', { class: 'jirei' }, [el('p', { class: 'f', text: 'ほかの所では' }), h.jirei.text, el('div', { class: 'note', text: '出典: ' + h.jirei.src })]));
    if (h.toikaeshi) wrap.appendChild(el('div', { class: 'toi' }, [el('p', { class: 'f', text: '問い返し' + (h.me ? '（' + h.me + 'の目）' : '') }), el('p', { class: 'big', text: h.toikaeshi })]));
    return wrap;
  }
  function kotaeForm(q) {
    const ta = el('textarea', { id: 'kotaeInput', maxlength: 400, 'aria-label': '自分の答え', placeholder: 'お客さんに、なんて言う？' });
    const msg = el('p', { class: 'msg', role: 'status', hidden: true });
    const form = el('form', {}, [el('label', { class: 'f', for: 'kotaeInput', text: '自分なら、どう答える？（まず自分で。正解はありません）' }), ta,
      el('div', { class: 'row' }, [el('button', { class: 'main', text: 'おくる' })]), msg]);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (!ta.value.trim()) return ta.focus();
      form.querySelector('button').disabled = true;
      const r = await api('kotae', { q: q.id, kotae: ta.value });
      form.querySelector('button').disabled = false;
      if (!r.ok) { msg.hidden = false; msg.textContent = msgOf(r); return; }
      delete $('renshuBox').dataset.again;
      reload();
    });
    return form;
  }
  function naoshiForm(q, n) {
    const ta = el('textarea', { id: 'naoshiInput', maxlength: 400, 'aria-label': '直した答え', value: '' });
    ta.value = n.naoshi || n.kotae;
    const chips = me.cards.map(c => el('label', {}, [el('input', { type: 'checkbox', name: 'card', value: c.no, checked: n.picked.indexOf(c.no) !== -1 }), c.no, el('small', { text: c.ichibun.slice(0, 18) })]));
    const sen = el('div', { class: 'chips', role: 'group', 'aria-label': '答えない線に当たる？' },
      [el('label', {}, [el('input', { type: 'radio', name: 'sen', value: '', checked: !n.picked.some(x => x.indexOf('線:') === 0) }), '当たらない'])]
        .concat(['お金', '個人情報', '安全', '学校が決めること'].map(s => el('label', {}, [el('input', { type: 'radio', name: 'sen', value: s, checked: n.picked.indexOf('線:' + s) !== -1 }), s]))));
    const msg = el('p', { class: 'msg', role: 'status', hidden: true });
    const form = el('form', {}, [
      el('label', { class: 'f', for: 'naoshiInput', text: n.naoshi ? '直した答え（大人が確かめるまで、書き直せます）' : 'ヒントを見て、答えを直そう' }), ta,
      el('p', { class: 'f', text: '使ったカード（あれば）' }), chips.length ? el('div', { class: 'chips' }, chips) : el('p', { class: 'note', text: 'カードはまだありません。' }),
      el('p', { class: 'f', text: '答えない線に当たる？' }), sen,
      el('div', { class: 'row' }, [el('button', { class: 'main', text: n.naoshi ? '書き直しておくる' : '直しておくる' })]), msg]);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const fd = new FormData(form);
      const r = await api('naoshi', { id: n.id, naoshi: ta.value, cards: fd.getAll('card'), sen: fd.get('sen') || '' });
      msg.hidden = false; msg.textContent = r.ok ? '受け取りました。大人が確かめます。' : msgOf(r);
      if (r.ok) reload();
    });
    return form;
  }
  // 5. 次から使える決まりを、判断カードにする（大人が確かめてから、みんなのカードに入る）
  function hcardForm(q, n) {
    const d = el('details', { class: 'kaidan' }, [el('summary', { text: 'この練習から「次から使える決まり」をカードにする' })]);
    const f = (label, id, big) => [el('label', { class: 'f', for: id, text: label }), big ? el('textarea', { id, maxlength: 200, style: 'min-height:3.5em' }) : el('input', { type: 'text', id, maxlength: 200 })];
    const msg = el('span', { class: 'note', role: 'status' });
    const form = el('form', {}, [].concat(f('一文（次から使える決まりを、ひとことで）', 'hcIchibun'), f('なぜ', 'hcNaze', true), f('使う場面', 'hcBasho'), f('使わない場面（あれば）', 'hcTsukawanai'),
      [el('p', { class: 'note', text: '出どころ（' + q.id + '・きょうの日付・あなたの仮名）は、アプリがつけます。大人が確かめてから、みんなのカードに入ります。' }),
        el('div', { class: 'row' }, [el('button', { class: 'main', text: 'カードを出す' }), msg])]));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const v = id => $(id).value;
      const r = await api('hcard', { from: n.id, ichibun: v('hcIchibun'), naze: v('hcNaze'), basho: v('hcBasho'), tsukawanai: v('hcTsukawanai') });
      msg.textContent = r.ok ? '受け取りました。大人が確かめます。' : r.error === 'bad_text' ? '一文を書いてね（1つの欄は200文字まで）。' : msgOf(r);
      if (r.ok) { form.reset(); reload(); }
    });
    d.appendChild(form);
    return d;
  }

  function renderCard() {
    const box = $('cardBox'), c = me.card;
    box.replaceChildren(el('h2', { text: '続きカード' }));
    if (!c) { box.appendChild(el('p', { class: 'note', text: 'まだありません。下の「きょうの対話」をおくると、次の水曜に出ます。' })); return; }
    box.appendChild(el('p', { class: 'note', text: md(c.date) + ' のカード' }));
    box.appendChild(el('h3', { text: '先生からの入口の問い' }));
    box.appendChild(el('p', { class: 'big', text: c.toikaeshi }));
    box.appendChild(el('div', { class: 'row' }, [el('button', { type: 'button', class: 'main', text: 'この問いから対話を始める', on: { click: () => {
      if (L && L.kizuki && L.phase !== 'done' && !confirm('書きかけの対話があります。消して、この問いから始めますか？')) return;
      startKaidan(c.toikaeshi); $('kaidanBox').scrollIntoView({ behavior: 'smooth' });
    } } })]));
    if (c.shukudai.length) {
      box.appendChild(el('h3', { text: '宿題（どうだった？「まだ」でも大丈夫。できる分だけ）' }));
      const form = el('form', {});
      const ol = el('ol', { class: 'shukudai' });
      c.shukudai.forEach(s => {
        const chips = el('div', { class: 'chips', role: 'group', 'aria-label': '宿題' + s.n + 'のようす' },
          ['できた', 'まだ', 'やり方がわからない'].map(a => el('label', {}, [el('input', { type: 'radio', name: 'a' + s.n, value: a, checked: s.answer === a }), a])));
        ol.appendChild(el('li', { value: s.n }, [el('div', { text: s.text }), chips]));
      });
      form.appendChild(ol);
      form.appendChild(el('h3', { text: '次の一歩（この中から1つ、自分でえらぶ）' }));
      form.appendChild(el('div', { class: 'chips', role: 'group', 'aria-label': '次の一歩' },
        c.shukudai.map(s => el('label', {}, [el('input', { type: 'radio', name: 'next', value: s.n, checked: c.next === s.n }), '宿題' + s.n]))));
      const status = el('span', { class: 'note', role: 'status' });
      form.appendChild(el('div', { class: 'row' }, [el('button', { text: '宿題のようすをおくる' }), status]));
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const fd = new FormData(form);
        const r = await api('shukudai', { id: c.id, answers: [1, 2, 3].map(i => fd.get('a' + i) || ''), next: Number(fd.get('next')) || 0 });
        status.textContent = r.ok ? '受け取りました。' : msgOf(r);
        if (r.ok) { const m = await api('me'); if (m.ok) me = m; }
      });
      box.appendChild(form);
    }
    if (c.tsunagari) { box.appendChild(el('h3', { text: '班のつながり' })); box.appendChild(el('p', { text: c.tsunagari })); }
    if (c.jishu) { box.appendChild(el('h3', { text: '集まれない週の自習' })); box.appendChild(el('p', { text: c.jishu })); }
    if (C.SHOW_AI_NOTE) box.appendChild(el('p', { class: 'note', text: 'このカードは AI が下書きし、先生が確かめて直したものです。' }));
  }

  // ── きょうの対話（問いの階段） ──
  // L.phase: first → dan1 → pick2 → dan2 → pick3 → dan3 → pick4 → dan4 → dan5 → matome
  let L = null;
  // 同じ所の問いの中から、これまでの対話でまだ出ていない（出た回数がいちばん少ない）ものを順に出す
  function pickQ(list, who) {
    const used = {};
    me.entries.forEach(e => e.steps.forEach(s => { used[s.q] = (used[s.q] || 0) + 1; }));
    L.steps.forEach(s => { used[s.q] = (used[s.q] || 0) + 1; });
    const fill = x => (who ? x.q.replace('{who}', who) : x.q);
    const x = list.slice().sort((a, b) => (used[fill(a)] || 0) - (used[fill(b)] || 0))[0];
    return { q: fill(x), ex: x.ex };
  }
  const newToken = () => (Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 30);
  function startKaidan(entry, from) {
    L = { phase: 'first', kizuki: '', steps: [], tankyu: [], machi: [], tachiba: '', cur: null, entry: entry || '', from: entry ? (from || '先生からの入口の問い') : '', token: newToken() };
    draft.clear();
    $('talk').replaceChildren();
    $('writeMsg').hidden = true;
    ask({ dan: 0, me: '', q: entry || C.KAIDAN.first, from: L.from });
  }
  // 書きかけ（このタブに残っていたもの）のつづきから始める
  function resumeKaidan(d) {
    L = { phase: 'dan1', kizuki: d.kizuki, steps: Array.isArray(d.steps) ? d.steps : [], tankyu: d.tankyu || [], machi: d.machi || [], tachiba: d.tachiba || '', cur: null, entry: d.entry || '', from: d.entry ? (d.from || '先生からの入口の問い') : '', token: d.token || newToken() };
    $('talk').replaceChildren();
    $('writeMsg').hidden = true;
    bubble('q', L.entry || C.KAIDAN.first, L.from);
    bubble('a', L.kizuki);
    L.steps.forEach(s => { bubble('q', s.q, label(s)); bubble(s.a ? 'a' : 'a skip', s.a || '（とばした）'); });
    bubble('q', '書きかけのつづきからです。', '');
    if (L.steps.length) next(L.steps[L.steps.length - 1]);
    else { const x = pickQ(C.KAIDAN.dan1); ask({ dan: 1, me: '', q: x.q, ex: x.ex }); }
  }
  // 問いの上の小さな見出し（何段・どの目・探究の過程のどこか）
  function label(cur) {
    const d = C.DAN[cur.dan - 1];
    return d ? d.n + '段　' + d.name + (cur.me ? '（' + cur.me + '）' : '') + '　〔' + d.katei + '〕' : '';
  }
  function bubble(cls, text, small, ex) {
    const b = el('div', { class: cls }, [small ? el('small', { text: small }) : '', text, ex ? el('span', { class: 'ex', text: ex }) : '']);
    $('talk').appendChild(b);
    return b;
  }
  function bar(now) {
    $('danBar').replaceChildren(...C.DAN.map(d => el('li', { class: d.n === now ? 'now' : d.n < now ? 'done' : '', 'aria-current': d.n === now ? 'step' : false, text: d.n + ' ' + d.name })));
  }
  // 問いを1つ出して、答えの欄を出す
  function ask(cur) {
    L.cur = cur;
    bar(cur.dan || 1);
    bubble('q', cur.q, cur.from || label(cur), me.stage === '1' ? cur.ex : '');
    const ta = el('textarea', { id: 'answer', maxlength: 400, 'aria-label': 'こたえ', placeholder: 'ここに書く' });
    const row = el('div', { class: 'row' }, [el('button', { type: 'button', class: 'main', text: 'こたえる', on: { click: () => answer(ta.value.trim()) } })]);
    if (L.phase !== 'first') {
      row.appendChild(el('button', { type: 'button', text: 'わからない・とばす', on: { click: () => answer('') } }));
      row.appendChild(el('button', { type: 'button', text: 'ここまでにして、まとめる', on: { click: () => { const a = ta.value.trim(); if (a) { bubble('a', a); L.steps.push({ dan: cur.dan, me: cur.me, q: cur.q, a }); note(cur, a); draft.set(); } matome(); } } }));
    }
    $('talkInput').replaceChildren(ta, row);
    if (L.phase !== 'first' || L.entry) ta.focus();
  }
  function note(cur, a) {
    if (!a) return;
    if (cur.me === C.JIBUN) return; // 自分で作った問いは、目の色にはしない
    if (cur.dan === 2 && L.tankyu.indexOf(cur.me) === -1) L.tankyu.push(cur.me);
    if (cur.dan === 3) { if (L.tankyu.indexOf('立場を変える') === -1) L.tankyu.push('立場を変える'); L.tachiba = cur.me; }
    if (cur.dan === 4 && L.machi.indexOf(cur.me) === -1) L.machi.push(cur.me);
    if (cur.dan === 5 && L.tankyu.indexOf('見通す') === -1) L.tankyu.push('見通す');
  }
  function answer(a) {
    const cur = L.cur;
    if (L.phase === 'first') {
      if (!a) { $('answer').focus(); return; }
      L.kizuki = a; bubble('a', a);
      L.phase = 'dan1'; const x = pickQ(C.KAIDAN.dan1);
      draft.set();
      return ask({ dan: 1, me: '', q: x.q, ex: x.ex });
    }
    bubble(a ? 'a' : 'a skip', a || '（とばした）');
    L.steps.push({ dan: cur.dan, me: cur.me, q: cur.q, a });
    note(cur, a);
    draft.set();
    next(cur);
  }
  // 答えた段の次へ進む
  function next(cur) {
    if (cur.dan === 1) return pick(2, 'どの考え方で、もう一歩ふかめる？', C.TANKYU, name => { const x = pickQ(C.KAIDAN.tankyu[name]); ask({ dan: 2, me: name, q: x.q, ex: x.ex }); });
    if (cur.dan === 2) return pick(3, 'だれの立場で見てみる？', C.TACHIBA.map(n => ({ name: n })), name => { const x = pickQ(C.KAIDAN.tachiba, name); ask({ dan: 3, me: name, q: x.q, ex: x.ex }); });
    if (cur.dan === 3) return pick(4, 'まちの目を1つえらぼう。どの目で見る？', C.MACHI, name => { const x = pickQ(C.KAIDAN.machi[name]); ask({ dan: 4, me: name, q: x.q, ex: x.ex }); });
    // 補助輪の段階4（手放す）では、5段は反対役・読み手役の問いになる
    if (cur.dan === 4) { L.phase = 'dan5'; const x = pickQ(me.stage === '4' ? C.KAIDAN.hantai : C.KAIDAN.dan5); return ask({ dan: 5, me: '', q: x.q, ex: x.ex }); }
    matome();
  }
  // 目をえらぶ。補助輪の段階3・4では、2段と4段で「自分で問いをつくる」もえらべる（補助輪を外す）
  function pick(dan, label, list, then) {
    L.phase = 'pick' + dan;
    bar(dan);
    const chips = list.map(k =>
      el('button', { type: 'button', on: { click: () => { L.phase = 'dan' + dan; then(k.name); } } }, [k.name, k.hint ? el('small', { class: 'ex', text: k.hint }) : '']));
    if ((dan === 2 || dan === 4) && (me.stage === '3' || me.stage === '4')) {
      chips.push(el('button', { type: 'button', id: 'jibunBtn', on: { click: () => makeOwn(dan) } }, ['自分で問いをつくる', el('small', { class: 'ex', text: '目をえらばず、自分への問いを書く' })]));
    }
    $('talkInput').replaceChildren(el('p', { class: 'f', text: label }), el('div', { class: 'chips' }, chips));
    const first = $('talkInput').querySelector('button'); if (first) first.focus();
  }
  // 自分への問いを書いて、それに答える
  function makeOwn(dan) {
    const input = el('input', { type: 'text', id: 'ownQ', maxlength: 200, 'aria-label': '自分への問い', placeholder: '例: なぜ〜？ どうすれば〜？' });
    const go = () => { const q = input.value.trim(); if (!q) return input.focus(); L.phase = 'dan' + dan; ask({ dan, me: C.JIBUN, q }); };
    $('talkInput').replaceChildren(el('p', { class: 'f', text: C.KAIDAN.jibun }), input,
      el('div', { class: 'row' }, [el('button', { type: 'button', class: 'main', text: 'この問いで考える', on: { click: go } })]));
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    input.focus();
  }
  // まとめ: いまの考え・教科の目・困ったこと → おくる
  function matome() {
    L.phase = 'matome';
    bar(6);
    bubble('q', C.KAIDAN.matome, 'まとめ　〔まとめる・表す〕');
    if (me && me.toi && C.KAIDAN.toiKawari) bubble('q', C.KAIDAN.toiKawari.replace('{toi}', me.toi), '問いはどう変わった？');
    const form = el('form', {}, [
      el('label', { class: 'f', for: 'ima', text: 'いまの考え' }), el('textarea', { id: 'ima', maxlength: 400, required: true }),
      el('span', { class: 'f', id: 'kyokaLabel', text: 'どの教科の目で考えた？（いくつでも。わからなければ、えらばなくてよい）' }),
      el('div', { class: 'chips', role: 'group', 'aria-labelledby': 'kyokaLabel' }, C.KYOKA.map(k => el('label', {}, [el('input', { type: 'checkbox', name: 'kyoka', value: k.name }), k.name, el('small', { text: k.hint })]))),
      el('label', { class: 'f', for: 'komatta', text: '活動で困ったこと（あれば）' }), el('textarea', { id: 'komatta', maxlength: 400, style: 'min-height:3.5em', 'aria-describedby': 'komattaNote' }),
      el('p', { class: 'note', id: 'komattaNote', text: 'ここは、まちなかクラブの大人が読みます（AI には入れません）。友だち・家・体や心のつらいことは、担任の先生や保健室の先生に話してください。' }),
      el('label', { class: 'c' }, [el('input', { type: 'checkbox', id: 'jishu' }), ' 自習の回（集まれない週に書いた）']),
      el('div', { class: 'row' }, [el('button', { class: 'main', id: 'writeBtn', text: 'おくる' })]),
    ]);
    form.addEventListener('submit', send);
    $('talkInput').replaceChildren(form);
    $('ima').focus();
  }
  async function send(e) {
    e.preventDefault();
    const m = $('writeMsg'), ima = $('ima').value.trim();
    $('writeBtn').disabled = true;
    const r = await api('write', {
      kizuki: L.kizuki, ima, steps: L.steps, tankyu: L.tankyu, machi: L.machi, tachiba: L.tachiba,
      komatta: $('komatta').value, jishu: $('jishu').checked, token: L.token,
      kyoka: Array.from(e.target.querySelectorAll('input[name=kyoka]:checked')).map(x => x.value),
    });
    m.hidden = false; m.classList.toggle('err', !r.ok);
    if (!r.ok) { m.textContent = msgOf(r); $('writeBtn').disabled = false; return; }
    m.textContent = '受け取りました。次の水曜に、先生からの入口の問いが出ます。';
    L.phase = 'done'; draft.clear();
    // きょうの深まり（最初の気づき → いまの考え）
    $('talkInput').replaceChildren(
      el('h3', { text: 'きょうの深まり' }),
      el('div', { class: 'fukamari' }, [el('div', {}, [el('b', { text: '最初の気づき' }), L.kizuki]), el('span', { text: '→' }), el('div', {}, [el('b', { text: 'いまの考え' }), ima])]),
      el('p', { class: 'note', text: 'いまの考えから、「自分の問い」は変わった？ 変わったら、上の「いまの自分の問い」を書きかえよう。' }),
      el('div', { class: 'row' }, [
        el('button', { type: 'button', text: '自分の問いを書きかえる', on: { click: () => { $('toiEdit').click(); $('toiText').scrollIntoView({ behavior: 'smooth', block: 'center' }); } } }),
        el('button', { type: 'button', text: 'もう1つ対話する', on: { click: () => startKaidan() } })]));
    bar(6);
    reload();
  }

  function renderTsucho() {
    const ul = $('tsuchoList');
    ul.replaceChildren();
    if (!me.entries.length) { ul.appendChild(el('li', { class: 'note', text: 'まだありません。' })); return; }
    me.entries.forEach(e => {
      const btn = el('button', { type: 'button', 'aria-pressed': String(e.use), text: e.use ? '★ 提案に使う' : '☆ 提案に使う' });
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        const r = await api('mark', { id: e.id, use: !e.use });
        btn.disabled = false;
        if (r.ok) { e.use = !e.use; btn.setAttribute('aria-pressed', String(e.use)); btn.textContent = e.use ? '★ 提案に使う' : '☆ 提案に使う'; }
      });
      const tags = e.tankyu.concat(e.machi, e.kyoka).map(k => el('span', { class: 'tag', text: k }));
      if (e.jishu) tags.push(el('span', { class: 'tag', text: '自習の回' }));
      if (e.gemini) tags.push(el('span', { class: 'tag', text: 'Gemini と話して' }));
      if (e.naoshita) tags.push(el('span', { class: 'tag', text: '直した' }));
      const body = [el('div', { text: e.kizuki })];
      if (e.ima) body.push(el('div', {}, [el('strong', { text: '→ ' + e.ima })]));
      body.push(el('div', {}, tags));
      if (e.steps.length) {
        const dl = el('dl', {});
        e.steps.forEach(s => { dl.appendChild(el('dt', { text: s.dan + '段' + (s.me ? '（' + s.me + '）' : '') + '　' + s.q })); dl.appendChild(el('dd', { text: s.a || '（とばした）' })); });
        body.push(el('details', { class: 'kaidan' }, [el('summary', { text: '対話を見る（' + e.steps.length + '段）' }), dl]));
      }
      const t = el('div', { class: 't' }, body);
      const fix = el('button', { type: 'button', text: '直す', on: { click: () => naosuForm(e, t, fix) } });
      ul.appendChild(el('li', {}, [el('span', { class: 'd', text: md(e.date) }), t, el('div', { class: 'btns' }, [btn, fix])]));
    });
  }

  // 気づき貯金の1つを直す（2026-12-02）。直せるのは、気づき・いまの考え・各段の答え（問いは変えない）
  function naosuForm(e, box, fix) {
    fix.hidden = true;
    const ta = (v, label) => { const x = el('textarea', { maxlength: 400, 'aria-label': label }); x.value = v || ''; return x; };
    const kz = ta(e.kizuki, '最初の気づき'), im = ta(e.ima, 'いまの考え');
    const as = e.steps.map(s => ta(s.a, s.dan + '段の答え'));
    const msg = el('p', { class: 'msg', role: 'status', hidden: true });
    const kids = [el('label', { class: 'f', text: '最初の気づき' }), kz, el('label', { class: 'f', text: 'いまの考え' }), im];
    e.steps.forEach((s, i) => { kids.push(el('label', { class: 'f', text: s.dan + '段' + (s.me ? '（' + s.me + '）' : '') + '　' + s.q }), as[i]); });
    const save = el('button', { type: 'submit', class: 'main', text: '直したものをおくる' });
    const cancel = el('button', { type: 'button', text: 'やめる', on: { click: () => renderTsucho() } });
    kids.push(el('p', { class: 'note', text: '直す前の文は、先生が見られるように残ります（自分の画面には、直したあとの文が出ます）。' }), el('div', { class: 'row' }, [save, cancel]), msg);
    const form = el('form', { class: 'naosu' }, kids);
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      save.disabled = true;
      const r = await api('naosu', { id: e.id, kizuki: kz.value, ima: im.value, answers: as.map(x => x.value) });
      save.disabled = false;
      if (!r.ok) { msg.hidden = false; msg.className = 'msg err'; msg.textContent = msgOf(r); return; }
      reload();
    });
    box.replaceChildren(form);
    kz.focus();
  }

  // ── わたしのやること（2026-12-02）。次の予定・自分で決めた次の一歩・自分で足したやることを並べる ──
  async function yaruApi(more, msgEl) {
    const r = await api('yaru', more);
    if (!r.ok) { if (msgEl) msgEl.textContent = msgOf(r); return false; }
    await reload();
    return true;
  }
  function renderYaru() {
    const list = me.yaru || [];
    // 次の予定（道のり）と、自分で決めた次の一歩（いちばん新しい対話の5段）
    const next = $('yaruNext');
    next.replaceChildren();
    const yotei = C.ROADMAP.filter(r => r.d >= me.today).slice(0, 2);
    if (yotei.length) next.appendChild(el('p', { class: 'yotei' }, [el('span', { class: 'tag', text: '次の予定' })].concat(yotei.map((r, i) => (i ? '　' : '') + md(r.d) + ' ' + r.t))));
    const ippo = me.entries.map(e => (e.steps.filter(s => s.dan === 5 && s.a).pop() || {}).a).filter(Boolean)[0];
    if (ippo) {
      const have = list.some(y => y.text === ippo);
      next.appendChild(el('div', { class: 'ippo' }, [el('span', { class: 'tag', text: '自分で決めた次の一歩' }), el('span', { text: ippo }),
        have ? el('span', { class: 'note', text: '（やることに入っています）' })
          : el('button', { type: 'button', class: 'mini', text: 'やることに入れる', on: { click: ev => { ev.target.disabled = true; yaruApi({ op: 'add', text: ippo.slice(0, 120), moto: '次の一歩' }, $('yaruMsg')); } } })]));
    }
    if (me.card && me.card.shukudai.length) {
      next.appendChild(el('p', { class: 'note' }, ['続きカードの宿題が ' + me.card.shukudai.length + ' つあります（下の「続きカード」で、できたかを答えます）。']));
    }
    const item = y => {
      const li = el('li', { class: y.done ? 'done' : '' });
      const draw = () => {
        const cb = el('input', { type: 'checkbox', checked: y.done, 'aria-label': y.text + ' ができた', on: { change: ev => { ev.target.disabled = true; yaruApi({ op: 'done', id: y.id, done: ev.target.checked }); } } });
        const fix = el('button', { type: 'button', class: 'mini', text: '直す', on: { click: () => edit() } });
        const del = el('button', { type: 'button', class: 'mini warn', text: '消す', on: { click: () => { if (confirm('「' + y.text + '」を消しますか？')) yaruApi({ op: 'del', id: y.id }); } } });
        li.replaceChildren(el('label', { class: 'c' }, [cb, el('span', { text: y.text })]), el('div', { class: 'btns' }, y.done ? [del] : [fix, del]));
      };
      const edit = () => {
        const inp = el('input', { type: 'text', maxlength: 120, 'aria-label': 'やることを直す' }); inp.value = y.text;
        const m = el('span', { class: 'note', role: 'status' });
        const f = el('form', {}, [inp, el('div', { class: 'row' }, [el('button', { class: 'main', text: 'これにする' }), el('button', { type: 'button', text: 'やめる', on: { click: () => draw() } }), m])]);
        f.addEventListener('submit', ev => { ev.preventDefault(); yaruApi({ op: 'edit', id: y.id, text: inp.value }, m); });
        li.replaceChildren(f); inp.focus();
      };
      draw();
      return li;
    };
    const mada = list.filter(y => !y.done), dekita = list.filter(y => y.done);
    $('yaruList').replaceChildren(...(mada.length ? mada.map(item) : [el('li', { class: 'note', text: 'まだありません。下で足してみよう。' })]));
    $('yaruDoneBox').hidden = !dekita.length;
    $('yaruDoneSum').textContent = 'できたこと（' + dekita.length + '）';
    $('yaruDone').replaceChildren(...dekita.slice().reverse().map(item));
  }
  $('yaruForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('yaruMsg').textContent = '';
    const b = e.target.querySelector('button'); b.disabled = true;
    const okk = await yaruApi({ op: 'add', text: $('yaruInput').value }, $('yaruMsg'));
    b.disabled = false;
    if (okk) { $('yaruInput').value = ''; $('yaruMsg').textContent = '足しました。'; }
  });

  // 視点マップ（考え方・まちの目・教科の目）。色がつくだけで、数は出さない
  function renderMap() {
    $('mapDetail').replaceChildren();
    const hints = {};
    C.TANKYU.concat(C.MACHI, C.KYOKA).forEach(k => { hints[k.name] = k.hint; });
    [['mapTankyu', me.tankyuMap, 'tankyu'], ['mapMachi', me.machiMap, 'machi'], ['mapKyoka', me.map, 'kyoka']].forEach(([id, map, key]) => {
      $(id).replaceChildren(...map.map(m => {
        const b = el('button', { type: 'button', class: m.on ? 'on' : '', text: m.name, 'aria-label': m.name + (m.on ? '（色がついている）' : '（まだ）') });
        b.addEventListener('click', () => {
          const list = me.entries.filter(e => e[key].indexOf(m.name) !== -1);
          $('mapDetail').replaceChildren(el('h3', { text: '「' + m.name + '」の目で考えたこと' }),
            list.length ? el('ul', {}, list.map(e => el('li', { text: md(e.date) + '　' + e.kizuki + (e.ima ? ' → ' + e.ima : '') })))
              : el('p', { class: 'note', text: 'まだありません。' + (hints[m.name] ? '「' + hints[m.name] + '」の見方です。' : '') }));
        });
        return b;
      }));
    });
  }

  function renderMichi() {
    const ul = $('michiList');
    ul.replaceChildren();
    const now = C.ROADMAP.filter(r => r.d >= me.today)[0];
    C.ROADMAP.forEach(r => ul.appendChild(el('li', { class: r === now ? 'now' : r.d < me.today ? 'done' : '' },
      [el('span', { class: 'd', text: md(r.d) }), r.t + (r === now ? '　← いまここ' : '')])));
  }

  $('jibunqForm').addEventListener('submit', async e => {
    e.preventDefault();
    const r = await api('jibunq', { q: $('jibunqInput').value });
    $('jibunqMsg').textContent = r.ok ? '足しました。一覧のいちばん下にあります。' : msgOf(r);
    if (r.ok) { $('jibunqInput').value = ''; RQ = r.id; reload(); }
  });
  $('kansouForm').addEventListener('submit', async e => {
    e.preventDefault();
    const w = document.querySelector('input[name="kansouWakari"]:checked');
    const body = { gamen: $('kansouGamen').value, wakari: w ? w.value : '', yokatta: $('kansouYokatta').value, komatta: $('kansouKomatta').value, hoshii: $('kansouHoshii').value };
    const m = $('kansouMsg');
    m.hidden = false;
    if (!body.wakari && !(body.yokatta + body.komatta + body.hoshii).trim()) { m.className = 'msg err'; m.textContent = 'わかりやすさをえらぶか、どれか1つ書いてください。'; return; }
    const btn = e.target.querySelector('button'); btn.disabled = true;
    const r = await api('kansou', body);
    btn.disabled = false;
    m.className = r.ok ? 'msg ok' : 'msg err';
    m.textContent = r.ok ? 'おくりました。ありがとう！' : msgOf(r);
    if (r.ok) { ['kansouYokatta', 'kansouKomatta', 'kansouHoshii'].forEach(id => { $(id).value = ''; }); if (w) w.checked = false; }
  });
  $('toiEdit').addEventListener('click', () => { $('toiForm').hidden = false; $('toiEdit').hidden = true; $('toiInput').value = me.toi || ''; $('toiInput').focus(); });
  $('toiCancel').addEventListener('click', () => { $('toiForm').hidden = true; $('toiEdit').hidden = false; });
  $('toiForm').addEventListener('submit', async e => {
    e.preventDefault();
    const r = await api('toi', { toi: $('toiInput').value });
    if (r.ok) { me.toi = $('toiInput').value.trim(); $('toiText').textContent = me.toi; $('toiForm').hidden = true; $('toiEdit').hidden = false; }
  });


  // ── お金の計画（売上・仕入れ。2026-12-02）。紙のワークシートと同じ流れを、その場で計算する ──
  // 裏側には送らない。このタブの中（sessionStorage）にだけ置き、「とじる」で消す。点数や、ほかの人との比べは出さない
  const OKEY = 'machi_okane';
  const SC = [['sukuname', '少なめ'], ['futsu', 'ふつう'], ['oome', '多め']];
  const okaneNew = () => ({
    ryo: '', nedan: '', riyu: '',
    zai: [{ n: 'コーンスープの素', p: '', k: '' }, { n: '牛乳', p: '', k: '' }, { n: '紙コップ', p: '', k: '' }, { n: 'スプーン', p: '', k: '' }],
    sc: { sukuname: { h: '', t: '' }, futsu: { h: '', t: '' }, oome: { h: '', t: '' } },
    dogu: [{ n: 'なべ', m: '借りる', p: '' }, { n: 'カセットコンロ', m: '借りる', p: '' }, { n: '保温ポット', m: '借りる', p: '' }],
    kakunin: '',
  });
  let O = null;
  const okaneStore = {
    get() { try { const d = JSON.parse(sessionStorage.getItem(OKEY) || 'null'); return d && me && d.no === me.no && d.O ? d.O : null; } catch (e) { return null; } },
    set() { try { if (O && me) sessionStorage.setItem(OKEY, JSON.stringify({ no: me.no, O })); } catch (e) {} },
    clear() { try { sessionStorage.removeItem(OKEY); } catch (e) {} },
  };
  const num = v => { const s = String(v == null ? '' : v).trim(); if (s === '') return NaN; const n = Number(s); return Number.isFinite(n) && n >= 0 ? n : NaN; };
  const isNum = n => Number.isFinite(n);
  const yen = n => isNum(n) ? (Math.round(n * 10) / 10).toLocaleString('ja-JP') + '円' : '—';
  const hai = n => isNum(n) ? n.toLocaleString('ja-JP') + '杯' : '—';

  function okaneCalc() {
    const nedan = num(O.nedan);
    const zai = O.zai.map(z => { const p = num(z.p), k = num(z.k); return { p, k, one: isNum(p) && isNum(k) && k > 0 ? p / k : NaN }; });
    const cup = zai.some(z => isNum(z.one)) ? zai.reduce((a, z) => a + (isNum(z.one) ? z.one : 0), 0) : NaN;
    const sc = {};
    SC.forEach(([k]) => {
      const h = num(O.sc[k].h), t = num(O.sc[k].t);
      const cups = isNum(h) && isNum(t) ? Math.round(h * t) : NaN;
      sc[k] = { cups, uri: isNum(cups) && isNum(nedan) ? cups * nedan : NaN };
    });
    const N = sc.futsu.cups;
    const kau = zai.map(z => isNum(N) && isNum(z.k) && z.k > 0 && isNum(z.p) ? Math.ceil(N / z.k) : NaN);
    const kin = kau.map((c, i) => isNum(c) ? c * zai[i].p : NaN);
    const zaiTotal = kin.some(isNum) ? kin.reduce((a, x) => a + (isNum(x) ? x : 0), 0) : NaN;
    const doguTotal = O.dogu.reduce((a, d) => a + (d.m === '買う' && isNum(num(d.p)) ? num(d.p) : 0), 0);
    const kakaru = (isNum(zaiTotal) ? zaiTotal : 0) + doguTotal;
    const moto = isNum(nedan) && nedan > 0 && kakaru > 0 ? Math.ceil(kakaru / nedan) : NaN;
    return { nedan, zai, cup, sc, N, kau, kin, zaiTotal, doguTotal, kakaru, moto };
  }

  function numInput(val, set, attrs) {
    return el('input', Object.assign({ type: 'number', inputmode: 'numeric', min: 0, step: 'any', value: val, on: { input: e => { set(e.target.value); okaneSave(); } } }, attrs || {}));
  }
  function txtInput(val, set, attrs) {
    return el('input', Object.assign({ type: 'text', maxlength: 40, value: val, on: { input: e => { set(e.target.value); okaneSave(); } } }, attrs || {}));
  }
  const out = id => el('output', { id, class: 'calc', text: '—' });
  function okaneSave() { okaneStore.set(); okaneUpdate(); }

  function sec(title, sub, kids, hints, toi) {
    const s = el('section', { class: 'card okane' }, [el('h2', { text: title })]);
    if (sub) s.appendChild(el('p', { class: 'note', text: sub }));
    kids.forEach(k => s.appendChild(k));
    const tq = toi && C.OKANE_TOI && C.OKANE_TOI[toi];
    if (tq) s.appendChild(el('div', { class: 'kangae' }, [el('p', { class: 'kh', text: '考えてみよう（数学・社会の目）' }), el('p', { text: tq }), el('p', { class: 'note', text: '答えは送りません。話し合ったり、下の「この計画から対話を始める」で書いたりしよう。' })]));
    if (hints && hints.length) s.appendChild(el('details', { class: 'kaidan' }, [el('summary', { text: 'ヒント・れい' }), el('ul', {}, hints.map(h => el('li', { text: h })))]));
    return s;
  }
  function tbl(head, rows) {
    return el('div', { class: 'tblwrap' }, [el('table', { class: 'okane' }, [
      el('thead', {}, [el('tr', {}, head.map(h => el('th', { text: h })))]),
      el('tbody', {}, rows.map(r => el('tr', { class: r.cls || '' }, r.cells.map(c => el(r.th ? 'th' : 'td', {}, [typeof c === 'string' ? document.createTextNode(c) : c]))))),
    ])]);
  }

  function renderOkane() {
    O = okaneStore.get() || okaneNew();
    const box = $('okaneBox');
    box.replaceChildren();

    // ① 何を、いくらで
    box.appendChild(sec('① 何を、いくらで売る？', 'まず、お客さんにわたす1杯を決めよう', [
      el('label', { class: 'f', for: 'okRyo', text: '1杯の量（mL）' }), numInput(O.ryo, v => { O.ryo = v; }, { id: 'okRyo', placeholder: '例: 150' }),
      el('label', { class: 'f', for: 'okNedan', text: '1杯の値段（円）' }), numInput(O.nedan, v => { O.nedan = v; }, { id: 'okNedan', placeholder: '例: 200' }),
      el('label', { class: 'f', for: 'okRiyu', text: 'この値段にした理由' }), txtInput(O.riyu, v => { O.riyu = v; }, { id: 'okRiyu', maxlength: 120 }),
    ], ['紙コップの小さめは150mL、ふつうは200mLくらい（コップの横に書いてある）', '値段は「材料のお金」だけでなく「お客さんが出してもいいと思う値段」も考える', 'まちで、あたたかい飲みものがいくらで売られているか見てみよう'], 'nedan'));

    // ② 1杯の材料費
    const zaiRows = O.zai.map((z, i) => ({ cells: [
      txtInput(z.n, v => { z.n = v; }, { 'aria-label': '材料' + (i + 1) + 'の名前' }),
      numInput(z.p, v => { z.p = v; }, { 'aria-label': '材料' + (i + 1) + 'の買う値段（円）' }),
      numInput(z.k, v => { z.k = v; }, { 'aria-label': '材料' + (i + 1) + 'は何杯分' }),
      out('okOne' + i),
      el('button', { type: 'button', class: 'mini', 'aria-label': '材料' + (i + 1) + 'をけす', text: '×', on: { click: () => { O.zai.splice(i, 1); okaneStore.set(); renderOkane(); } } }),
    ] }));
    zaiRows.push({ cls: 'sum', cells: ['', '', '1杯あたり 合計', out('okCup'), ''] });
    box.appendChild(sec('② 1杯をつくるのに、いくらかかる？', '材料を1つずつ書こう。「1杯あたり」は自動で出ます', [
      tbl(['材料', '買う値段（円）', '何杯分？', '1杯あたり', ''], zaiRows),
      el('div', { class: 'row' }, [el('button', { type: 'button', text: '＋ 材料を足す', disabled: O.zai.length >= 10, on: { click: () => { O.zai.push({ n: '', p: '', k: '' }); okaneStore.set(); renderOkane(); } } })]),
      el('p', { class: 'kekka' }, ['1杯売ると、のこるお金：', out('okNokori1')]),
    ], ['1杯あたり ＝ 買う値段 ÷ 何杯分になるか', '例（かりの数字）：スープの素 1袋600円で10杯分なら 600÷10＝60円', '紙コップやスプーンも材料に入れる', '素から作る？ 粉や缶を使う？ 牛乳でのばす？で材料が変わる'], 'zai'));

    // ③ 何杯売れそう
    box.appendChild(sec('③ 何杯売れそう？', '「少なめ・ふつう・多め」の3つで考えよう', [
      tbl(['', '1時間に何杯？', '売る時間（2日分）', '売れる杯数', '売上'], SC.map(([k, name]) => ({ cells: [
        name,
        numInput(O.sc[k].h, v => { O.sc[k].h = v; }, { 'aria-label': name + 'のとき1時間に何杯' }),
        numInput(O.sc[k].t, v => { O.sc[k].t = v; }, { 'aria-label': name + 'のとき売る時間' }),
        out('okCups' + k), out('okUri' + k),
      ] }))),
    ], ['ワークシート⑤（まちを数字で見る）の観察の数字を使える', '例（かりの数字）：1時間に通る人100人 × 買う人10人に1人 ＝ 1時間に10杯', '何時から何時まで売る？ 2日間ある', '寒い日・雨の日はどうなる？'], 'uri'));

    // ④ 仕入れ
    const kauRows = O.zai.map((z, i) => ({ cells: [el('span', { id: 'okKauN' + i, text: z.n || '（名前なし）' }), out('okKau' + i), out('okKin' + i)] }));
    kauRows.push({ cls: 'sum', cells: ['材料のお金 合計', '', out('okZai')] });
    const doguRows = O.dogu.map((d, i) => ({ cells: [
      txtInput(d.n, v => { d.n = v; }, { 'aria-label': '道具' + (i + 1) + 'の名前' }),
      el('select', { 'aria-label': '道具' + (i + 1) + 'は借りる・買う', on: { change: e => { d.m = e.target.value; okaneSave(); } } },
        ['借りる', '買う'].map(m => el('option', { text: m, selected: d.m === m }))),
      numInput(d.p, v => { d.p = v; }, { 'aria-label': '道具' + (i + 1) + 'の金額（円）' }),
      el('button', { type: 'button', class: 'mini', 'aria-label': '道具' + (i + 1) + 'をけす', text: '×', on: { click: () => { O.dogu.splice(i, 1); okaneStore.set(); renderOkane(); } } }),
    ] }));
    doguRows.push({ cls: 'sum', cells: ['道具のお金 合計（買うものだけ）', '', out('okDogu'), ''] });
    box.appendChild(sec('④ 材料を、どれだけ買う？（仕入れ）', '③の「ふつう」の杯数を作る分を買うとして、自動で計算します', [
      el('p', { class: 'kekka' }, ['ふつうの杯数：', out('okN')]),
      tbl(['材料', '買う数', '金額'], kauRows),
      el('h3', { text: '1回だけ買う・借りる道具' }),
      tbl(['道具', '借りる？買う？', '金額（円）', ''], doguRows),
      el('div', { class: 'row' }, [el('button', { type: 'button', text: '＋ 道具を足す', disabled: O.dogu.length >= 8, on: { click: () => { O.dogu.push({ n: '', m: '借りる', p: '' }); okaneStore.set(); renderOkane(); } } })]),
    ], ['買う数 ＝ 杯数 ÷ 1つで何杯分（袋や箱で買うので切り上げ）', '売れのこったらどうする？ 買いすぎないのも大事', '借りられるなら、道具のお金はかからない'], 'shiire'));

    // ⑤ のこるお金
    box.appendChild(sec('⑤ お金は、のこる？', '材料は「ふつう」の分を買っているので、どの場合も同じだけかかります', [
      tbl(['', '売上', 'かかったお金', 'のこるお金'], SC.map(([k, name]) => ({ cells: [name, out('okR' + k), out('okK' + k), out('okL' + k)] }))),
      el('p', { class: 'kekka' }, ['何杯売れたら、かかったお金がもどる？：', out('okMoto')]),
      el('p', { class: 'note', id: 'okAka', hidden: true, text: 'のこるお金がマイナス（赤字）の場合があります。値段・量・買う数・売る時間のどれを変えたらいいか考えてみよう。' }),
    ], null, 'nokori'));

    // A: 計算から対話へ。「きょう」の問いの階段を、この計画の数字を入れた問いから始める（答えは今までどおり送られ、気づき貯金・視点マップに入る）
    box.appendChild(sec('この計画から対話を始める', '計算してわかったことを、「きょう」の問いの階段で深めよう。書いたものは気づき貯金にのこり、先生も読みます', [
      el('p', { class: 'big', id: 'okEntry' }),
      el('div', { class: 'row' }, [el('button', { type: 'button', class: 'main', text: 'この問いから対話を始める', on: { click: () => {
        if (L && L.kizuki && L.phase !== 'done' && !confirm('書きかけの対話があります。消して、この問いから始めますか？')) return;
        startKaidan(okaneEntry(), 'お金の計画から');
        showTab('kyou'); $('kaidanBox').scrollIntoView();
      } } })]),
    ]));

    // ⑥ 確かめること
    const ta = el('textarea', { id: 'okKakunin', maxlength: 400, on: { input: e => { O.kakunin = e.target.value; okaneStore.set(); } } });
    ta.value = O.kakunin;
    box.appendChild(sec('⑥ 大人に確かめること・気になること', 'わからないことは、ここに書いておけばOK', [ta],
      ['食べものを売るときのきまり（作る場所・手あらい・保健所など）', 'あたたかいまま出すには？（火・電気が使える場所か）', '材料のお金は、はじめにだれが出す？', 'おつりの用意は？', '→ 先生・まち会社の人に聞いてみよう']));

    // まとめ
    const sum = el('textarea', { id: 'okSum', readonly: true, 'aria-label': 'まとめの文' });
    const msg = el('span', { class: 'note', role: 'status' });
    box.appendChild(sec('まとめ', '企画書（Google ドキュメント）に貼るときに使います', [
      el('div', { class: 'row' }, [el('button', { type: 'button', class: 'main', text: 'まとめをコピー', on: { click: async () => {
        sum.value = okaneText();
        try { await navigator.clipboard.writeText(sum.value); msg.textContent = 'コピーしました。企画書に貼りつけよう。'; }
        catch (e) { sum.select(); msg.textContent = 'コピーできませんでした。下の文を選んで、Ctrl+C でコピーしてね。'; }
      } } }), msg]),
      sum,
      el('div', { class: 'row' }, [el('button', { type: 'button', class: 'warn', text: 'ぜんぶ消して、はじめから', on: { click: () => { if (!confirm('書いた数字をぜんぶ消します。いいですか？')) return; okaneStore.clear(); renderOkane(); } } })]),
    ]));
    okaneUpdate();
  }

  function setOut(id, text, bad) { const o = $(id); if (o) { o.textContent = text; o.classList.toggle('aka', !!bad); } }
  function okaneUpdate() {
    if (!O || !$('okCup')) return;
    const r = okaneCalc();
    r.zai.forEach((z, i) => setOut('okOne' + i, yen(z.one)));
    setOut('okCup', yen(r.cup));
    const n1 = isNum(r.nedan) && isNum(r.cup) ? r.nedan - r.cup : NaN;
    setOut('okNokori1', yen(n1), n1 < 0);
    SC.forEach(([k]) => { setOut('okCups' + k, hai(r.sc[k].cups)); setOut('okUri' + k, yen(r.sc[k].uri)); });
    setOut('okN', hai(r.N));
    O.zai.forEach((z, i) => { const s = $('okKauN' + i); if (s) s.textContent = z.n || '（名前なし）'; setOut('okKau' + i, isNum(r.kau[i]) ? r.kau[i] + 'こ' : '—'); setOut('okKin' + i, yen(r.kin[i])); });
    setOut('okZai', yen(r.zaiTotal)); setOut('okDogu', yen(r.doguTotal));
    let aka = false;
    SC.forEach(([k]) => {
      const u = r.sc[k].uri, L = isNum(u) ? u - r.kakaru : NaN;
      if (L < 0) aka = true;
      setOut('okR' + k, yen(u)); setOut('okK' + k, r.kakaru > 0 ? yen(r.kakaru) : '—'); setOut('okL' + k, isNum(L) ? (L < 0 ? '赤字 ' : '') + yen(L) : '—', L < 0);
    });
    setOut('okMoto', hai(r.moto));
    $('okAka').hidden = !aka;
    $('okEntry').textContent = okaneEntry();
  }

  function okaneEntry() {
    const r = okaneCalc();
    const L1 = k => isNum(r.sc[k].uri) ? (r.sc[k].uri - r.kakaru < 0 ? yen(r.kakaru - r.sc[k].uri) + 'の赤字' : yen(r.sc[k].uri - r.kakaru) + 'のこり') : '（まだ計算していない）';
    return C.OKANE_ENTRY.replace('{ふつう}', L1('futsu')).replace('{少なめ}', L1('sukuname')).replace('{もと}', isNum(r.moto) ? hai(r.moto) : '（まだ計算していない杯数）');
  }

  function okaneText() {
    const r = okaneCalc(), L = [];
    L.push('【お金の計画（コーンポタージュ）】');
    L.push('1杯の量: ' + (O.ryo || '—') + 'mL　値段: ' + yen(r.nedan) + (O.riyu ? '（理由: ' + O.riyu + '）' : ''));
    L.push('1杯の材料費: ' + yen(r.cup) + '（' + O.zai.map((z, i) => (z.n || '名前なし') + ' ' + yen(r.zai[i].one)).join('・') + '）');
    SC.forEach(([k, name]) => L.push(name + ': ' + hai(r.sc[k].cups) + '　売上 ' + yen(r.sc[k].uri) + '　のこるお金 ' + (isNum(r.sc[k].uri) ? yen(r.sc[k].uri - r.kakaru) : '—')));
    L.push('仕入れ（ふつうの分）: ' + O.zai.map((z, i) => (z.n || '名前なし') + ' ' + (isNum(r.kau[i]) ? r.kau[i] + 'こ' : '—')).join('・') + '　材料のお金 ' + yen(r.zaiTotal));
    L.push('道具: ' + (O.dogu.map(d => (d.n || '名前なし') + '（' + d.m + (d.m === '買う' ? ' ' + yen(num(d.p)) : '') + '）').join('・') || 'なし'));
    L.push('かかったお金がもどる杯数: ' + hai(r.moto));
    if (O.kakunin.trim()) L.push('大人に確かめること: ' + O.kakunin.trim());
    return L.join('\n');
  }

  // ── 計画書（2026-12-09）。紙の「事業計画・収支計画（たたき台）」3枚と同じ。班で1つ（だれが書いても同じ計画書に入る） ──
  // 書いたら少しおいて自動で保存する（変えた欄だけ送る）。ほかの人が書いた分は「みんなの書いたものを読みこむ」で出る
  const KC = C.KEIKAKU, KM = window.MACHI_KEIKAKU, KK_EMPTY = '（空）';
  let KD = {}, KDirty = {}, KMine = null, KTimer = null, KSaving = false;
  const kget = k => { const v = Object.prototype.hasOwnProperty.call(KDirty, k) ? KDirty[k] : KD[k]; if (v === KK_EMPTY) return ''; return v != null && v !== '' ? v : (KC.DEF[k] || ''); };
  function kset(k, v) {
    v = String(v);
    // 大人のたたき台がある欄を空にしたときは「空」と送る（送らないと、たたき台が戻ってしまう）
    KDirty[k] = v.trim() === '' && KC.DEF[k] ? KK_EMPTY : v;
    kUpdate(); kSchedule();
  }
  function kSchedule() { clearTimeout(KTimer); KTimer = setTimeout(kSave, 3000); kStatus('書いています…'); }
  function kStatus(t, err) { const s = $('kkStatus'); if (s) { s.textContent = t; s.classList.toggle('err', !!err); } }
  async function kSave() {
    clearTimeout(KTimer);
    const keys = Object.keys(KDirty);
    if (KSaving || (!keys.length && KMine === null)) return true;
    KSaving = true;
    const sent = Object.assign({}, KDirty), body = { data: sent };
    if (KMine !== null) body.mine = KMine;
    const mineSent = KMine;
    const r = await api('keikaku', body);
    KSaving = false;
    if (!r.ok) { kStatus('保存できませんでした。' + msgOf(r), true); return false; }
    Object.keys(sent).forEach(k => { if (KDirty[k] === sent[k]) delete KDirty[k]; });
    if (KMine === mineSent) KMine = null;
    KD = r.keikaku.data || {};
    kStatus('保存しました（' + (r.keikaku.date || '').slice(11) + '）');
    if (Object.keys(KDirty).length || KMine !== null) kSchedule();
    return true;
  }
  async function kReload() {
    if (!(await kSave())) return;
    const r = await api('me');
    if (r.ok) { me = r; renderKeikaku(); kStatus('みんなの書いたものを読みこみました'); }
  }
  function kIn(k, attrs) {
    const i = el('input', Object.assign({ type: 'text', maxlength: 400, on: { input: e => kset(k, e.target.value) } }, attrs || {}));
    i.value = kget(k); return i;
  }
  function kNum(k, label) { return kIn(k, { inputmode: 'numeric', class: 'n', 'aria-label': label, maxlength: 12 }); }
  function kArea(k, label, rows) {
    const t = el('textarea', { maxlength: 400, rows: rows || 2, 'aria-label': label, on: { input: e => kset(k, e.target.value) } });
    t.value = kget(k); return t;
  }
  function kField(k, label, area) {
    return el('div', { class: 'kkf' }, [el('label', { class: 'f', text: label }), area ? kArea(k, label) : kIn(k, { 'aria-label': label })]);
  }
  function kCheck(k, label) {
    const c = el('input', { type: 'checkbox', on: { change: e => kset(k, e.target.checked ? 'はい' : '') } });
    c.checked = !!kget(k);
    return el('label', { class: 'c' }, [c, ' ' + label]);
  }
  function kSel(k, opts, label) {
    const cur = kget(k);
    return el('select', { 'aria-label': label, on: { change: e => kset(k, e.target.value) } }, opts.map(o => el('option', { value: o[0], text: o[1], selected: cur === o[0] })));
  }
  function kTitle(t) { return el('h2', { class: 'kkpage', text: t }); }

  function renderKeikaku() {
    KD = (me.keikaku && me.keikaku.data) || {};
    const box = $('keikakuBox');
    if (!box) return;
    const mineVal = KMine !== null ? KMine : ((me.keikaku && me.keikaku.mine) || '');
    box.replaceChildren();
    const Y = KM.yen;
    box.appendChild(el('section', { class: 'card' }, [
      el('h2', { text: 'さくら祭り 事業計画・収支計画' }),
      el('p', { class: 'shiki', text: '売上目標 ' + Y(KC.MOKUHYO) + '（12/9 にみんなで決めた）' }),
      el('p', { text: '12/16 にみんなで仕上げて、12/23 に校長先生・教頭先生・担任の先生にプチプレゼンします。紙の計画書と同じ中身です。' }),
      el('p', { class: 'note', text: '最初から入っている文は大人のたたき台です。まちがっていたら直してよい。班で1つの計画書なので、だれが書いても同じものに入ります（書くと少しおいて自動で保存）。「一人ひと言」だけは自分だけのものです。' }),
      el('div', { class: 'row' }, [el('button', { type: 'button', text: 'みんなの書いたものを読みこむ', on: { click: kReload } }), el('span', { class: 'note', id: 'kkStatus', role: 'status', text: me.keikaku && me.keikaku.date ? '最後に保存: ' + me.keikaku.date + (me.keikaku.by ? '（' + me.keikaku.by + ' さん）' : '') : 'まだだれも書いていません' })]),
    ]));

    // ── 1枚目 ──
    box.appendChild(kTitle('1枚目　事業計画'));
    box.appendChild(sec('① お店のあらまし', '', [
      kField('mise_namae', 'お店の名前'), kField('jikan', '売る時間（例: 1日目 13時〜18時）'), kField('basho', 'どこで'), kField('issho', 'いっしょにやる人'), kField('ninzu', 'お店をやる人（例: まちなかクラブ2人＋大人2人）'),
    ], ['黒板には「1〜6」「5時間」とある。1日5時間か、2日で5時間か、確かめよう', 'お店の名前は、お客さんがおぼえやすいものを']));
    box.appendChild(sec('② 何を売る？ なぜそれ？', '値段と数は2枚目のAに書きます', [1, 2, 3].map(i => el('div', { class: 'kkitem' }, [
      el('h3', { text: '売るもの' + i }), kField('hin' + i, '名前'), kField('donna' + i, 'どんなもの'), kField('riyu' + i, 'この品にした理由', true),
    ])), ['ジュースは「タンカン100%」？ 中身を決めよう', '理由には、お店の人への聞き取り・まちの観察で気づいたことを使える']));
    box.appendChild(sec('③ だれに、どう売る？', '', [
      kField('kyaku', 'いちばん買ってほしい人'), kField('monku', '売り文句（呼びこみの言葉）'), kField('kanban', '看板・ポップに書くこと'), kField('chigai', 'ほかのお店とちがうところ'),
    ], ['さくら祭りに来るのは、どんな人が多い？（家族・子ども・観光客・地元の人…）', '売り文句の例：「一番安い自信があります」', '寒い時期。あたたかいものは売れそう？ 冷たいジュースは？']));
    const kkRows = [];
    for (let r = 1; r <= KC.KAKARI_ROWS; r++) kkRows.push({ cells: [kIn('kt' + r, { 'aria-label': '時間' + r, class: 'n', placeholder: '13:00〜14:00' })].concat(KC.KAKARI.map((n, c) => kIn('k' + r + '_' + (c + 1), { 'aria-label': '時間' + r + 'の' + n, class: 'n' }))) });
    box.appendChild(sec('④ 係と担当表', 'だれが、いつ、何をする？（よびなで書く）', [tbl(['時間'].concat(KC.KAKARI), kkRows)],
      ['3品を同時に出すと、何人いる？', 'お金をあつかう人と、食べものをあつかう人は分ける（決まっていること）', '足りないところは、まち会社や大人にお願いする']));
    box.appendChild(sec('⑤ お店のつくり', 'お店の図は紙にかこう。ここには、テーブルの並べ方を文で書く', [kArea('zu', 'お店のつくり', 3)],
      ['道具と、借りる・買うは 2枚目のBに書く', '電気や火が使える場所か、大人が確かめる']));
    box.appendChild(sec('⑥ 安全ときまり', '', [el('p', { text: KC.KIMARI }), kField('shinpai', '気づいたこと・心配なこと', true)],
      ['食べものを売るきまり（保健所・作る場所・手あらい）は大人が確かめる', 'アレルギーの人のために、原材料の一覧をできるだけ置く']));

    // ── 2枚目 ──
    box.appendChild(kTitle('2枚目　収支計画'));
    const aRows = [1, 2, 3].map(i => ({ cells: [el('span', { id: 'kkHin' + i }), kNum('ne' + i, '値段' + i), kNum('ph' + i, '1時間に' + i), kNum('hr' + i, '時間' + i), out('kkKazu' + i), out('kkUri' + i)] }));
    aRows.push({ cls: 'sum', cells: ['合計', '', '', '', '', out('kkUriAll')] });
    box.appendChild(sec('A 売上の計画（12/9 の黒板から）', '値段・1時間に何こ・何時間を直すと、自動で計算します', [
      tbl(['売るもの', '値段（円）', '1時間に', '時間', '売る数', '売上'], aRows),
      el('p', { class: 'kekka' }, ['目標 ' + Y(KC.MOKUHYO) + ' との差：', out('kkSa')]),
    ], ['売上 ＝ 値段 × 売れた数', '1時間に10こ売れる、は多い？少ない？（まちの観察：1時間に何人通った？）', '2日あるのに5時間で45,000円？ 2日分で考えるならどうなる？']));
    const hinOpts = () => [['', '—']].concat([1, 2, 3].map(i => [String(i), kget('hin' + i) || '売るもの' + i]));
    const zRows = [];
    for (let j = 1; j <= KC.ZAI_ROWS; j++) zRows.push({ cells: [kSel('zh' + j, hinOpts(), '材料' + j + 'はどの品'), kIn('zn' + j, { 'aria-label': '材料' + j + 'の名前', class: 'n' }), kNum('zp' + j, '材料' + j + 'の買う値段'), kNum('zk' + j, '材料' + j + 'は何こ分'), out('kkOne' + j), out('kkAll' + j)] });
    zRows.push({ cls: 'sum', cells: ['', '', '', '材料の合計', '', out('kkZai')] });
    const dRows = [];
    for (let j = 1; j <= KC.DOGU_ROWS; j++) dRows.push({ cells: [kIn('dn' + j, { 'aria-label': '道具' + j + 'の名前', class: 'n' }), kSel('dm' + j, [['', '—'], ['借りる', '借りる'], ['買う', '買う']], '道具' + j + 'は借りる・買う'), kNum('dp' + j, '道具' + j + 'の金額')] });
    dRows.push({ cls: 'sum', cells: ['道具・そのほかの合計', '', out('kkDogu')] });
    box.appendChild(sec('B かかるお金（みんなで調べる）', '材料は「1こあたり」を出すと、売る数の分を自動で計算します', [
      tbl(['どの品', '材料', '買う値段（円）', '何こ分', '1こあたり', '売る数の分'], zRows),
      el('h3', { text: '道具・そのほか' }),
      tbl(['道具・そのほか', '借りる・買う', '金額（円）'], dRows),
    ], ['1こあたり ＝ 買う値段 ÷ 何こ分になるか', '例（かりの数字）：スープの素 1袋600円で10杯分 → 60円', '値段はスーパー・お店・ネットで調べる。わからなければ空けておこう（計算に入りません）', '借りられるなら、道具のお金はかからない']));
    box.appendChild(sec('C お金はのこる？', '材料は先に買うので、半分しか売れなくてもかかるお金は同じ', [
      tbl(['', '目標どおり', '半分しか売れない'], [
        { cells: ['売上（A）', out('kkU1'), out('kkU2')] },
        { cells: ['かかるお金（B）', out('kkK1'), out('kkK2')] },
        { cls: 'sum', cells: ['のこるお金', out('kkL1'), out('kkL2')] },
      ]),
    ], ['何こ売れたら、かかったお金がもどる？', '赤字になりそうなら：値段・数・品・道具のどれを変える？']));
    box.appendChild(sec('D お金のこと（大人と決める）', '', [kField('dare', 'はじめに材料を買うお金は、だれが出す？'), kField('tsukai', 'のこったお金の使いみち'), kField('nokori', '売れのこったら、どうする？')]));
    box.appendChild(sec('E 12/23 プチプレゼン（3〜5分）', '校長先生・教頭先生・担任の先生に。話す人をよびなで書こう', [
      tbl(['順番', '話すこと', '話す人'], KC.PRESEN.map((t, i) => ({ cells: [String(i + 1), t, kIn('e' + (i + 1), { 'aria-label': (i + 1) + '番を話す人', class: 'n' })] }))),
    ], ['紙をそのまま見せて話してよい', '最後に「OK をいただけますか」と聞く', '聞かれそうなこと：安全は？ お金は？ 勉強との両立は？']));

    // ── 3枚目 ──
    box.appendChild(kTitle('3枚目　なぜ、お店を出すのか'));
    box.appendChild(sec('わたしたちは、何のためにお店を出す？', 'お金をかせぐことだけが目的ではありません', [
      el('label', { class: 'f', text: 'わたしたちは、（　）ために、さくら祭りで、商店街のお店の前にお店を出します。' }), kArea('nanotame', '何のために', 2),
    ]));
    box.appendChild(sec('① このお店で、わたしたちが学びたいこと', '（　）の中を、自分たちの言葉にかえよう', [
      kField('m1', 'お客さんの立場で考える', true), kField('m2', '数字で予想して、確かめる', true), kField('m3', 'まちの大人と話す', true), kField('m4', '自分たちで決めて、やりきる', true),
      el('h3', { text: 'つながる教科（大人の案。つながると思うものに印）' }),
      el('div', {}, KC.KYOKA.map((x, i) => el('div', {}, [kCheck('ky' + (i + 1), x[0] + '：' + x[1])]))),
    ], ['9月からの活動（まちを知る・数字で見る・お店の人に聞く）を思い出そう', '「できるようになりたいこと」でもよい']));
    box.appendChild(sec('② 商店街とのつながり', '使わせてもらうだけでなく、商店街に何を返せるか', [
      kField('sk_kizuki', '商店街で気づいたこと', true), kField('sk_shitai', 'さくら祭りの日に、商店街にしたいこと（例: お店の前をにぎやかにして、人を呼ぶ）', true), kField('sk_sewa', 'お世話になる人'), kField('sk_teian', '2月の小さな提案（今の予想）', true),
    ], ['10月からの観察・聞き取りで気づいたことを使う（気づき貯金）', '2月の提案は、今の予想でよい。お祭りのあとに直す']));
    box.appendChild(sec('③ 次の学年へのバトン', 'わたしたちの経験を、来年の1・2・3年生へ', [
      kField('b_nokosu', 'のこすもの', true), kField('b_tsutae', '来年の後輩に伝えたいこと', true), kField('b_wakatta', 'やってみてわかったこと（2月に書く）', true),
    ], ['今年はためし（パイロット）。来年度から総合的な学習の時間で、1〜3年の3年間に広げる計画がある', '「失敗したこと」も、立派なバトン']));
    const mineTa = el('textarea', { maxlength: 400, rows: 2, 'aria-label': '一人ひと言', on: { input: e => { KMine = e.target.value; kSchedule(); } } });
    mineTa.value = mineVal;
    box.appendChild(sec('④ わたしの「なぜ」（一人ひと言）', 'プレゼンの最初に、一人ずつ言う。ここは自分だけのもの（ほかの生徒には見えません。先生は読みます）', [mineTa],
      ['「自分は、（　）だから、このお店をやりたい」', '正直な言葉でよい']));
    box.appendChild(sec('⑤ OK をいただきたいこと', '最後に「OK をいただけますか」と聞く', KC.OK.map((t, i) => kCheck('ok' + (i + 1), t)).concat([kField('ok_hoka', 'ほかに')]),
      ['答えがその場で出なくてもよい。いつまでに返事をもらえるか聞く']));

    // まとめ
    const ta = el('textarea', { readonly: true, rows: 8, 'aria-label': 'まとめの文' });
    const msg = el('span', { class: 'note', role: 'status' });
    box.appendChild(sec('まとめ', 'ぜんぶを文にします。清書や企画書に使えます', [
      el('div', { class: 'row' }, [el('button', { type: 'button', class: 'main', text: 'まとめをコピー', on: { click: async () => {
        ta.value = KM.text(kget, KMine !== null ? KMine : mineVal);
        try { await navigator.clipboard.writeText(ta.value); msg.textContent = 'コピーしました。'; }
        catch (e) { ta.select(); msg.textContent = 'コピーできませんでした。下の文を選んで、Ctrl+C でコピーしてね。'; }
      } } }), msg]),
      ta,
    ]));
    kUpdate();
  }
  function kUpdate() {
    if (!$('kkUriAll')) return;
    const r = KM.calc(kget), Y = KM.yen, ok = Number.isFinite;
    r.items.forEach((x, i) => { const h = $('kkHin' + (i + 1)); if (h) h.textContent = x.name; setOut('kkKazu' + (i + 1), ok(x.kazu) ? x.kazu + 'こ' : '—'); setOut('kkUri' + (i + 1), Y(x.uri)); });
    setOut('kkUriAll', Y(r.uri));
    const sa = ok(r.uri) ? r.uri - KC.MOKUHYO : NaN;
    setOut('kkSa', ok(sa) ? (sa === 0 ? 'ぴったり' : (sa > 0 ? '+' : '') + Y(sa)) : '—', sa < 0);
    r.zai.forEach((z, j) => { setOut('kkOne' + (j + 1), Y(z.one)); setOut('kkAll' + (j + 1), Y(z.all)); });
    setOut('kkZai', Y(r.zaiTotal)); setOut('kkDogu', Y(r.doguTotal));
    setOut('kkU1', Y(r.uri)); setOut('kkU2', Y(r.han)); setOut('kkK1', Y(r.kakaru)); setOut('kkK2', Y(r.kakaru));
    setOut('kkL1', Y(r.nokori), r.nokori < 0); setOut('kkL2', Y(r.nokoriHan), r.nokoriHan < 0);
  }

  // 計画書の保存がまだのまま閉じようとしたら、ブラウザの確かめを出す
  window.addEventListener('beforeunload', e => { if (Object.keys(KDirty).length || KMine !== null) { kSave(); e.preventDefault(); e.returnValue = ''; } });
  // ── 売り場づくり作戦（2026-12-09）。売上の式「通る人 × 買う割合 × 1人あたり」で、目標・商品・POP・告知・段取りをつなぐ ──
  // お金の計画と同じく裏側には送らない（このタブの中だけ）。段取りは「やることに入れる」で、わたしのやること（裏側）にのこせる
  const SKEY = 'machi_sakusen';
  const KAKARI = [['shohin', '商品係'], ['pop', 'POP係'], ['kokuchi', '告知係']];
  const sakusenNew = () => ({
    kakari: [], nedan: '', kakaru: '', nokoshi: '',
    hito: '', wari: '', tanka: '', jikan: '',
    kouho: [0, 1, 2].map(() => ({ n: '', p: '', j: C.SAKUSEN_JOKEN.map(() => '') })),
    setN: '', setP: '', setW: '',
    pop: [{ dare: '', hito: '', naka: '' }, { dare: '', hito: '', naka: '' }], popChk: [], mise: '', tsuta: '',
    bun: '', houhou: C.SAKUSEN_HOUHOU.map(() => ({ h: '', m: '' })),
    dan: [{ t: '', dare: '', made: '' }, { t: '', dare: '', made: '' }, { t: '', dare: '', made: '' }],
    kakunin: '',
  });
  let SK = null;
  const sakusenStore = {
    get() { try { const d = JSON.parse(sessionStorage.getItem(SKEY) || 'null'); return d && me && d.no === me.no && d.SK ? d.SK : null; } catch (e) { return null; } },
    set() { try { if (SK && me) sessionStorage.setItem(SKEY, JSON.stringify({ no: me.no, SK })); } catch (e) {} },
    clear() { try { sessionStorage.removeItem(SKEY); } catch (e) {} },
  };
  const POP_CHK = ['3歩はなれても、ひとことが読める', '値段が見える', '色は3色まで', '「名護中まちなかクラブ」が入っている'];

  function sakusenCalc() {
    const nedan = num(SK.nedan), kakaru = num(SK.kakaru), nokoshi = num(SK.nokoshi);
    const mokuhyo = isNum(kakaru) || isNum(nokoshi) ? (isNum(kakaru) ? kakaru : 0) + (isNum(nokoshi) ? nokoshi : 0) : NaN;
    const mHai = isNum(mokuhyo) && isNum(nedan) && nedan > 0 ? Math.ceil(mokuhyo / nedan) : NaN;
    const hito = num(SK.hito), wari = num(SK.wari), jikan = num(SK.jikan);
    const tanka = isNum(num(SK.tanka)) ? num(SK.tanka) : nedan;
    const rate = isNum(wari) ? wari / 10 : NaN;
    const kyaku = isNum(hito) && isNum(rate) && isNum(jikan) ? Math.round(hito * rate * jikan) : NaN;
    const mikomi = isNum(kyaku) && isNum(tanka) ? kyaku * tanka : NaN;
    const ok = isNum(mikomi) && isNum(mokuhyo);
    const need = {
      hito: ok && rate > 0 && tanka > 0 && jikan > 0 ? Math.ceil(mokuhyo / (rate * tanka * jikan)) : NaN,
      wari: ok && hito > 0 && tanka > 0 && jikan > 0 ? Math.ceil(mokuhyo / (hito * tanka * jikan) * 100) / 10 : NaN,
      tanka: ok && hito > 0 && rate > 0 && jikan > 0 ? Math.ceil(mokuhyo / (hito * rate * jikan)) : NaN,
    };
    const setP = num(SK.setP), setW = num(SK.setW);
    const tanka2 = isNum(nedan) && isNum(setP) && isNum(setW) && setW <= 10 ? Math.round((nedan * (10 - setW) + setP * setW) / 10) : NaN;
    return { nedan, kakaru, mokuhyo, mHai, hito, wari, jikan, tanka, kyaku, mikomi, sa: ok ? mikomi - mokuhyo : NaN, need, tanka2 };
  }
  function skSave() { sakusenStore.set(); sakusenUpdate(); }
  // お金の計画の numInput・txtInput は okaneSave を呼ぶので、作戦用に別に作る
  function sNum(val, set, attrs) {
    return el('input', Object.assign({ type: 'number', inputmode: 'numeric', min: 0, step: 'any', value: val, on: { input: e => { set(e.target.value); skSave(); } } }, attrs || {}));
  }
  function sTxt(val, set, attrs) {
    return el('input', Object.assign({ type: 'text', maxlength: 40, value: val, on: { input: e => { set(e.target.value); skSave(); } } }, attrs || {}));
  }
  function sSel(val, opts, set, attrs) {
    return el('select', Object.assign({ on: { change: e => { set(e.target.value); skSave(); } } }, attrs || {}), opts.map(o => el('option', { value: o[0], text: o[1], selected: val === o[0] })));
  }
  const MARU = [['', '—'], ['○', '○'], ['△', '△'], ['×', '×']];
  function ssec(title, sub, kids, hints, toi) {
    const s = el('section', { class: 'card okane' }, [el('h2', { text: title })]);
    if (sub) s.appendChild(el('p', { class: 'note', text: sub }));
    kids.forEach(k => s.appendChild(k));
    const tq = toi && C.SAKUSEN_TOI && C.SAKUSEN_TOI[toi];
    if (tq) s.appendChild(el('div', { class: 'kangae' }, [el('p', { class: 'kh', text: '考えてみよう' }), el('p', { text: tq }), el('p', { class: 'note', text: '答えは送りません。話し合ったり、下の「この作戦から対話を始める」で書いたりしよう。' })]));
    if (hints && hints.length) s.appendChild(el('details', { class: 'kaidan' }, [el('summary', { text: 'ヒント・れい' }), el('ul', {}, hints.map(h => el('li', { text: h })))]));
    return s;
  }
  // 係の画面。自分の係（または係を決める前）はひらいて、ほかの係はとじておく（見ることはできる）
  function kakariBox(key, name, part, section) {
    const mine = SK.kakari.includes(key);
    const d = el('details', { class: 'kakari', open: !SK.kakari.length || mine }, [
      el('summary', {}, [name + '　' + part].concat(mine ? [el('span', { class: 'kakaritag', text: 'わたしの係' })] : [])),
      section,
    ]);
    return d;
  }

  function renderSakusen() {
    SK = sakusenStore.get() || sakusenNew();
    // 係は複数えらべる（2026-12-09 社長）。前の形（1つだけの文字）がのこっていたら配列にする
    if (!Array.isArray(SK.kakari)) SK.kakari = SK.kakari ? [SK.kakari] : [];
    // お金の計画が同じタブにあれば、値段・かかったお金を写す（空のときだけ）
    if (O) {
      const r = okaneCalc();
      if (SK.nedan === '' && isNum(r.nedan)) SK.nedan = String(r.nedan);
      if (SK.kakaru === '' && r.kakaru > 0) SK.kakaru = String(Math.round(r.kakaru));
    }
    const box = $('sakusenBox');
    box.replaceChildren();

    // 係をえらぶ
    box.appendChild(ssec('わたしの係', '係をえらぶと、自分の係の所がひらきます。いくつえらんでもOK（ほかの係も、おせば見られます）', [
      el('div', { class: 'chk', role: 'group', 'aria-label': 'わたしの係' }, KAKARI.map(([k, name]) => el('label', { class: 'c' }, [
        el('input', { type: 'checkbox', checked: SK.kakari.includes(k), on: { change: e => {
          SK.kakari = KAKARI.map(x => x[0]).filter(x => x === k ? e.target.checked : SK.kakari.includes(x));
          sakusenStore.set(); renderSakusen();
        } } }), el('span', { text: name })]))),
    ]));

    // ① 売上目標（みんなで）
    box.appendChild(ssec('① 売上の目標を決める（みんなで）', '先週の「お金」で出した数字を使います。同じタブで計算していれば、自動で入ります', [
      el('label', { class: 'f', for: 'skNedan', text: 'コーンポタージュ1杯の値段（円）' }), sNum(SK.nedan, v => { SK.nedan = v; }, { id: 'skNedan', placeholder: '例: 200' }),
      el('label', { class: 'f', for: 'skKakaru', text: 'かかるお金（材料・道具の合計。お金の計画の⑤）（円）' }), sNum(SK.kakaru, v => { SK.kakaru = v; }, { id: 'skKakaru', placeholder: '例: 12000' }),
      el('label', { class: 'f', for: 'skNokoshi', text: 'のこしたいお金（円）' }), sNum(SK.nokoshi, v => { SK.nokoshi = v; }, { id: 'skNokoshi', placeholder: '例: 5000' }),
      el('p', { class: 'kekka' }, ['売上の目標（かかるお金＋のこしたいお金）：', out('skMokuhyo')]),
      el('p', { class: 'kekka' }, ['コーンポタージュだけなら：', out('skMHai')]),
    ], ['かかるお金がわからないときは、「お金」のタブで計算してから来よう', 'のこったお金の使い道は、大人と決める（学校に寄付する、次の活動に使う など）', '例の数字は練習用のかりの数字です'], 'mokuhyo'));

    // ② 売上の式（みんなで）
    box.appendChild(ssec('② 売上の式に、自分たちの数字を入れる（みんなで）', '売上 ＝ 前を通る人 × 買う人の割合 × 1人あたりの金額 × 売る時間', [
      el('label', { class: 'f', for: 'skHito', text: '1時間に、お店の前を通る人（人）' }), sNum(SK.hito, v => { SK.hito = v; }, { id: 'skHito', placeholder: '例: 100（ワークシート⑤の観察の数）' }),
      el('label', { class: 'f', for: 'skWari', text: '10人のうち、何人が買う？（人）' }), sNum(SK.wari, v => { SK.wari = v; }, { id: 'skWari', placeholder: '例: 1', max: 10 }),
      el('label', { class: 'f', for: 'skTanka', text: '1人あたりの金額（円。空けておくと1杯の値段）' }), sNum(SK.tanka, v => { SK.tanka = v; }, { id: 'skTanka' }),
      el('label', { class: 'f', for: 'skJikan', text: '売る時間（2日分の合計、時間）' }), sNum(SK.jikan, v => { SK.jikan = v; }, { id: 'skJikan', placeholder: '例: 8' }),
      el('p', { class: 'kekka' }, ['買ってくれる人：', out('skKyaku')]),
      el('p', { class: 'kekka' }, ['見込みの売上：', out('skMikomi')]),
      el('p', { class: 'kekka' }, ['目標との差：', out('skSa')]),
      el('div', { id: 'skNeed' }),
    ], ['10人に1人は 10%、10人に2人は 20%', '「1人あたり」は、1人が平均でいくら使うか。2つ買う人や、ほかの商品も買う人がいると上がる', '寒い日・雨の日・人が多い時間は、数字が変わる'], 'shiki'));

    // ③ 商品係
    const j = C.SAKUSEN_JOKEN;
    const kouhoRows = SK.kouho.map((k, i) => ({ cells: [
      sTxt(k.n, v => { k.n = v; }, { 'aria-label': '候補' + (i + 1) + 'の名前' }),
      sNum(k.p, v => { k.p = v; }, { 'aria-label': '候補' + (i + 1) + 'の値段（円）' }),
    ].concat(j.map((jn, x) => sSel(k.j[x], MARU, v => { k.j[x] = v; }, { 'aria-label': '候補' + (i + 1) + '：' + jn }))).concat([out('skMaru' + i)]) }));
    box.appendChild(kakariBox('shohin', '③ 商品係', '1人あたりの金額をふやす', ssec('③ コーンポタージュの横に置く商品', '候補を3つ書いて、条件ごとに ○△× をつけよう', [
      tbl(['候補', '値段（円）'].concat(j).concat(['○の数']), kouhoRows),
      el('h3', { text: 'セットにすると？' }),
      el('label', { class: 'f', for: 'skSetN', text: 'セットの中身' }), sTxt(SK.setN, v => { SK.setN = v; }, { id: 'skSetN', placeholder: '例: コーンポタージュ＋クラッカー' }),
      el('label', { class: 'f', for: 'skSetP', text: 'セットの値段（円）' }), sNum(SK.setP, v => { SK.setP = v; }, { id: 'skSetP' }),
      el('label', { class: 'f', for: 'skSetW', text: '買う人10人のうち、何人がセットにしそう？（人）' }), sNum(SK.setW, v => { SK.setW = v; }, { id: 'skSetW', max: 10 }),
      el('p', { class: 'kekka' }, ['1人あたりの金額は：', out('skTanka2')]),
      el('div', { class: 'row' }, [el('button', { type: 'button', text: 'この金額を②の「1人あたり」に入れる', on: { click: () => {
        const r = sakusenCalc(); if (!isNum(r.tanka2)) return;
        SK.tanka = String(r.tanka2); sakusenStore.set(); $('skTanka').value = SK.tanka; sakusenUpdate();
      } } })]),
    ], ['食べものを売るときのきまりは、まだ確かめていない。候補は「大人に確かめること」にも書いておこう', '作る手間がふえると、コーンポタージュを出すのがおそくなるかも', '商店街のお店の商品を、おいてもらう形もある（お店の人に聞いてみよう）'], 'shohin')));

    // ④ POP係
    const popKids = SK.pop.map((p, i) => {
      const n = i ? 'B' : 'A';
      return el('div', {}, [
        el('h3', { text: n + '案' }),
        el('label', { class: 'f', for: 'skPd' + i, text: 'だれに？' }), sTxt(p.dare, v => { p.dare = v; }, { id: 'skPd' + i, maxlength: 20, placeholder: '例: 寒い中を歩いている人へ' }),
        el('label', { class: 'f', for: 'skPh' + i, text: 'ひとこと（15文字くらいまで）' }), sTxt(p.hito, v => { p.hito = v; }, { id: 'skPh' + i, maxlength: 20, placeholder: '例: 中学生の手づくり' }),
        el('label', { class: 'f', for: 'skPn' + i, text: '中身と値段' }), sTxt(p.naka, v => { p.naka = v; }, { id: 'skPn' + i, maxlength: 30, placeholder: '例: コーンポタージュ 200円' }),
        el('p', { class: 'note' }, ['見え方（まだ下書き）：']),
        el('div', { class: 'pop', 'aria-label': n + '案の見え方' }, [
          el('p', { class: 'dare', id: 'skPvD' + i }), el('p', { class: 'hito', id: 'skPvH' + i }), el('p', { class: 'naka', id: 'skPvN' + i }), el('p', { class: 'mei', text: '名護中まちなかクラブ' }),
        ]),
      ]);
    });
    const chk = el('div', { class: 'chk' }, POP_CHK.map((t, x) => el('label', { class: 'c' }, [
      el('input', { type: 'checkbox', checked: SK.popChk.includes(x), on: { change: e => { SK.popChk = SK.popChk.filter(y => y !== x); if (e.target.checked) SK.popChk.push(x); sakusenStore.set(); } } }), el('span', { text: t })])));
    box.appendChild(kakariBox('pop', '④ POP係', '買う人の割合をふやす', ssec('④ POP（お店の前の小さな看板）の下書き', '2案つくって、ほかの係の人に3秒だけ見せてみよう', popKids.concat([
      el('h3', { text: '3秒テスト' }),
      el('label', { class: 'f', for: 'skMise', text: '見せた人数（人）' }), sNum(SK.mise, v => { SK.mise = v; }, { id: 'skMise' }),
      el('label', { class: 'f', for: 'skTsuta', text: '何を売っているか・いくらか、言えた人数（人）' }), sNum(SK.tsuta, v => { SK.tsuta = v; }, { id: 'skTsuta' }),
      el('p', { class: 'kekka' }, ['伝わった割合：', out('skTsutaW')]),
      el('h3', { text: 'たしかめ' }), chk,
    ]), ['ひとことは「だれに」に向けて書く。「おいしい」より、その人がうれしいことを', '字は大きく、言葉は少なく。遠くからはひとことと値段しか見えない', '本物は12/16に紙に書く予定（道のり）'], 'pop')));

    // ⑤ 告知係
    const hRows = SK.houhou.map((h, i) => ({ cells: [
      C.SAKUSEN_HOUHOU[i],
      sTxt(h.m, v => { h.m = v; }, { 'aria-label': C.SAKUSEN_HOUHOU[i] + '：だれに届く', maxlength: 30 }),
      sSel(h.h, MARU, v => { h.h = v; }, { 'aria-label': C.SAKUSEN_HOUHOU[i] + '：やる？' }),
    ] }));
    const bun = el('textarea', { id: 'skBun', maxlength: 80, on: { input: e => { SK.bun = e.target.value; sakusenStore.set(); $('skBunN').textContent = SK.bun.length + ' / 80文字'; } } });
    bun.value = SK.bun;
    box.appendChild(kakariBox('kokuchi', '⑤ 告知係', '前を通る人・来る人をふやす', ssec('⑤ 告知（お知らせ）の作戦', '「いつ・どこで・何を」が入った、80文字までのお知らせ文を書こう', [
      el('label', { class: 'f', for: 'skBun', text: 'お知らせ文' }), bun, el('p', { class: 'moji', id: 'skBunN', text: SK.bun.length + ' / 80文字' }),
      el('h3', { text: 'どうやって届ける？' }),
      tbl(['届け方', 'だれに届く？', 'やる？'], hRows),
      el('p', { class: 'note', text: 'SNS（インスタ・TikTok など）では告知しません。告知は、出す前に大人が確かめます。' }),
    ], ['例: 1月30日・31日 名護さくら祭り。◯◯通りの△△前で、名護中生があたたかいコーンポタージュを売ります！', 'チラシを置かせてもらうお店には、だれが・いつお願いに行く？', '「いつ」は日にちだけでなく、何時から何時までも'], 'kokuchi')));

    // ⑥ 段取り（みんなで）
    const hi = C.ROADMAP.filter(r => r.d >= me.today && r.d <= '2027-01-30');
    const danRows = SK.dan.map((d, i) => ({ cells: [
      sTxt(d.t, v => { d.t = v; }, { 'aria-label': 'やること' + (i + 1), maxlength: 60 }),
      sTxt(d.dare, v => { d.dare = v; }, { 'aria-label': 'やること' + (i + 1) + '：だれ', maxlength: 20 }),
      sSel(d.made, [['', '—']].concat(hi.map(r => [r.d, md(r.d) + ' ' + r.t])), v => { d.made = v; }, { 'aria-label': 'やること' + (i + 1) + '：いつまで' }),
      el('button', { type: 'button', class: 'mini', text: 'やることに入れる', on: { click: ev => {
        if (!d.t.trim()) { alert('やることを書いてから入れてね。'); return; }
        ev.target.disabled = true;
        const t = (d.t.trim() + (d.made ? '（' + md(d.made) + 'まで' : '') + (d.dare.trim() ? (d.made ? '・' : '（') + d.dare.trim() : '') + (d.made || d.dare.trim() ? '）' : '')).slice(0, 120);
        yaruApi({ op: 'add', text: t, moto: 'じぶん' }, $('skDanMsg')).then(okk => { if (okk) $('skDanMsg').textContent = '「' + t + '」をわたしのやることに入れました。'; });
      } } }),
    ] }));
    box.appendChild(ssec('⑥ 本番までの段取り（みんなで）', '本番（1/30）から逆算して、だれが・いつまでに・何をやるか決めよう', [
      el('p', { class: 'note', text: '本番までの活動日：' + (hi.map(r => md(r.d)).join('・') || '—') }),
      tbl(['やること', 'だれ', 'いつまで', ''], danRows),
      el('div', { class: 'row' }, [el('button', { type: 'button', text: '＋ やることを足す', disabled: SK.dan.length >= 12, on: { click: () => { SK.dan.push({ t: '', dare: '', made: '' }); sakusenStore.set(); renderSakusen(); } } }),
        el('span', { class: 'note', id: 'skDanMsg', role: 'status' })]),
    ], ['材料の本当の値段をお店で調べる', 'POPを紙に書く・告知のチラシを作る', 'チラシを置かせてもらうお店にお願いに行く', 'リハーサル（おつり・手あらい）'], 'dandori'));

    // 計算から対話へ
    box.appendChild(ssec('この作戦から対話を始める', '作戦を考えてわかったことを、「きょう」の問いの階段で深めよう。書いたものは気づき貯金にのこり、先生も読みます', [
      el('p', { class: 'big', id: 'skEntry' }),
      el('div', { class: 'row' }, [el('button', { type: 'button', class: 'main', text: 'この問いから対話を始める', on: { click: () => {
        if (L && L.kizuki && L.phase !== 'done' && !confirm('書きかけの対話があります。消して、この問いから始めますか？')) return;
        startKaidan(sakusenEntry(), '作戦から');
        showTab('kyou'); $('kaidanBox').scrollIntoView();
      } } })]),
    ]));

    // 確かめること
    const ta = el('textarea', { id: 'skKakunin', maxlength: 400, on: { input: e => { SK.kakunin = e.target.value; sakusenStore.set(); } } });
    ta.value = SK.kakunin;
    box.appendChild(ssec('⑦ 大人に確かめること・気になること', 'わからないことは、ここに書いておけばOK', [ta],
      ['横に置く商品を売ってもいいか（食べもののきまり）', 'POPやチラシを、お店の前やお店の中に置いてもいいか', 'お知らせ文を、学校のお便りやサイトにのせてもらえるか', '→ 先生・まち会社の人に聞いてみよう']));

    // まとめ
    const sum = el('textarea', { id: 'skSum', readonly: true, 'aria-label': 'まとめの文' });
    const msg = el('span', { class: 'note', role: 'status' });
    box.appendChild(ssec('まとめ', '企画書（Google ドキュメント）に貼るときに使います', [
      el('div', { class: 'row' }, [el('button', { type: 'button', class: 'main', text: 'まとめをコピー', on: { click: async () => {
        sum.value = sakusenText();
        try { await navigator.clipboard.writeText(sum.value); msg.textContent = 'コピーしました。企画書に貼りつけよう。'; }
        catch (e) { sum.select(); msg.textContent = 'コピーできませんでした。下の文を選んで、Ctrl+C でコピーしてね。'; }
      } } }), msg]),
      sum,
      el('div', { class: 'row' }, [el('button', { type: 'button', class: 'warn', text: 'ぜんぶ消して、はじめから', on: { click: () => { if (!confirm('作戦に書いたものをぜんぶ消します。いいですか？')) return; sakusenStore.clear(); SK = null; renderSakusen(); } } })]),
    ]));
    sakusenUpdate();
  }

  function sakusenUpdate() {
    if (!SK || !$('skMokuhyo')) return;
    const r = sakusenCalc();
    setOut('skMokuhyo', yen(r.mokuhyo));
    setOut('skMHai', isNum(r.mHai) ? hai(r.mHai) + ' 売れば目標' : '—');
    setOut('skKyaku', isNum(r.kyaku) ? r.kyaku.toLocaleString('ja-JP') + '人' : '—');
    setOut('skMikomi', yen(r.mikomi));
    setOut('skSa', isNum(r.sa) ? (r.sa >= 0 ? '目標に届く（' + yen(r.sa) + ' 多い）' : yen(-r.sa) + ' 足りない') : '—', isNum(r.sa) && r.sa < 0);
    const nb = $('skNeed');
    nb.replaceChildren();
    if (isNum(r.sa) && r.sa < 0) {
      const li = (k, t) => el('li', {}, [t, el('span', { class: 'kakaritag', text: k })]);
      nb.appendChild(el('p', { class: 'kekka', text: 'ほかの数字はそのままで、1つだけ変えて目標に届かせるなら：' }));
      nb.appendChild(el('ul', { class: 'hitotsu' }, [
        li('告知係', '1時間に通る人を ' + (isNum(r.need.hito) ? r.need.hito.toLocaleString('ja-JP') + '人' : '—') + ' に'),
        li('POP係', '10人のうち ' + (isNum(r.need.wari) ? r.need.wari + '人（100人なら ' + Math.round(r.need.wari * 10) + '人）' : '—') + ' が買うように'),
        li('商品係', '1人あたりの金額を ' + yen(r.need.tanka) + ' に'),
      ]));
      nb.appendChild(el('p', { class: 'note', text: '1つだけで届かせるのはむずかしいことが多い。3つの係で少しずつふやすと、どうなるかな？' }));
    }
    SK.kouho.forEach((k, i) => setOut('skMaru' + i, k.n || k.j.some(Boolean) ? k.j.filter(x => x === '○').length + 'こ' : '—'));
    setOut('skTanka2', yen(r.tanka2));
    SK.pop.forEach((p, i) => { $('skPvD' + i).textContent = p.dare || '（だれに）'; $('skPvH' + i).textContent = p.hito || '（ひとこと）'; $('skPvN' + i).textContent = p.naka || '（中身と値段）'; });
    const mise = num(SK.mise), tsuta = num(SK.tsuta);
    setOut('skTsutaW', isNum(mise) && mise > 0 && isNum(tsuta) ? Math.round(Math.min(tsuta, mise) / mise * 100) + '%（' + mise + '人中 ' + Math.min(tsuta, mise) + '人）' : '—');
    $('skEntry').textContent = sakusenEntry();
  }

  function sakusenEntry() {
    const r = sakusenCalc();
    return C.SAKUSEN_ENTRY.replace('{目標}', isNum(r.mokuhyo) ? yen(r.mokuhyo) : '（まだ決めていない金額）').replace('{見込み}', isNum(r.mikomi) ? yen(r.mikomi) : '（まだ計算していない金額）');
  }

  function sakusenText() {
    const r = sakusenCalc(), L2 = [];
    const kk = KAKARI.filter(k => SK.kakari.includes(k[0])).map(k => k[1]);
    L2.push('【売り場づくり作戦】' + (kk.length ? '（わたしの係: ' + kk.join('・') + '）' : ''));
    L2.push('売上の目標: ' + yen(r.mokuhyo) + '（かかるお金 ' + yen(r.kakaru) + '＋のこしたいお金 ' + yen(num(SK.nokoshi)) + '）');
    L2.push('売上の式: 1時間に通る人 ' + (isNum(r.hito) ? r.hito + '人' : '—') + ' × 10人に' + (isNum(r.wari) ? r.wari + '人' : '—') + 'が買う × 1人あたり ' + yen(r.tanka) + ' × ' + (isNum(r.jikan) ? r.jikan + '時間' : '—') + ' ＝ 見込み ' + yen(r.mikomi));
    if (isNum(r.sa)) L2.push('目標との差: ' + (r.sa >= 0 ? yen(r.sa) + ' 多い' : yen(-r.sa) + ' 足りない'));
    const kh = SK.kouho.filter(k => k.n.trim());
    if (kh.length) L2.push('横に置く商品の候補: ' + kh.map(k => k.n + (isNum(num(k.p)) ? ' ' + yen(num(k.p)) : '') + '（○' + k.j.filter(x => x === '○').length + '）').join('・'));
    if (SK.setN.trim()) L2.push('セット: ' + SK.setN + ' ' + yen(num(SK.setP)) + '　1人あたり ' + yen(r.tanka2));
    SK.pop.forEach((p, i) => { if (p.hito || p.naka) L2.push('POP ' + (i ? 'B' : 'A') + '案: ' + [p.dare, p.hito, p.naka].filter(Boolean).join(' ／ ')); });
    if (isNum(num(SK.mise)) && num(SK.mise) > 0) L2.push('3秒テスト: ' + SK.mise + '人中 ' + (SK.tsuta || 0) + '人に伝わった');
    if (SK.bun.trim()) L2.push('お知らせ文: ' + SK.bun.trim());
    const hh = SK.houhou.map((h, i) => h.h === '○' ? C.SAKUSEN_HOUHOU[i] : '').filter(Boolean);
    if (hh.length) L2.push('届け方: ' + hh.join('・'));
    const dd = SK.dan.filter(d => d.t.trim());
    if (dd.length) { L2.push('段取り:'); dd.forEach(d => L2.push('・' + d.t.trim() + (d.dare.trim() ? '（' + d.dare.trim() + '）' : '') + (d.made ? ' ' + md(d.made) + 'まで' : ''))); }
    if (SK.kakunin.trim()) L2.push('大人に確かめること: ' + SK.kakunin.trim());
    return L2.join('\n');
  }

  // おぼえていれば、そのままひらく（「この端末でおぼえる」を出さない設定のときは、残っていた合言葉も消す）
  $('rememberBox').hidden = !C.REMEMBER;
  const saved = C.REMEMBER ? store.get() : (store.set(''), '');
  if (saved) { $('remember').checked = true; open(saved, true); }
})();
