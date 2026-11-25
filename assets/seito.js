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
        sessionStorage.setItem(DKEY, JSON.stringify({ no: me.no, L: { kizuki: L.kizuki, steps: L.steps, tankyu: L.tankyu, machi: L.machi, tachiba: L.tachiba, entry: L.entry, token: L.token } }));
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
  $('logout').addEventListener('click', () => {
    if (L && L.kizuki && L.phase !== 'done' && !confirm('書きかけの対話があります。とじると消えます。とじますか？')) return;
    store.set(''); draft.clear(); code = ''; me = null; L = null;
    $('app').hidden = true; $('login').hidden = false; $('who').hidden = true; $('logout').hidden = true; showTab('kyou');
    $('code').focus();
  });
  async function reload() { const r = await api('me'); if (r.ok) { me = r; render(); } }

  // ── タブ ──
  const TABS = ['kyou', 'kotae', 'tsucho', 'map', 'michi'];
  function showTab(name) {
    document.querySelectorAll('nav.bar button').forEach(x => x.setAttribute('aria-selected', String(x.dataset.tab === name)));
    TABS.forEach(t => { $('tab-' + t).hidden = t !== name; });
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
    renderTsucho(); renderMap(); renderMichi(); renderRenshu();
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
  function startKaidan(entry) {
    L = { phase: 'first', kizuki: '', steps: [], tankyu: [], machi: [], tachiba: '', cur: null, entry: entry || '', token: newToken() };
    draft.clear();
    $('talk').replaceChildren();
    $('writeMsg').hidden = true;
    ask({ dan: 0, me: '', q: entry || C.KAIDAN.first, from: entry ? '先生からの入口の問い' : '' });
  }
  // 書きかけ（このタブに残っていたもの）のつづきから始める
  function resumeKaidan(d) {
    L = { phase: 'dan1', kizuki: d.kizuki, steps: Array.isArray(d.steps) ? d.steps : [], tankyu: d.tankyu || [], machi: d.machi || [], tachiba: d.tachiba || '', cur: null, entry: d.entry || '', token: d.token || newToken() };
    $('talk').replaceChildren();
    $('writeMsg').hidden = true;
    bubble('q', L.entry || C.KAIDAN.first, L.entry ? '先生からの入口の問い' : '');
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
      const body = [el('div', { text: e.kizuki })];
      if (e.ima) body.push(el('div', {}, [el('strong', { text: '→ ' + e.ima })]));
      body.push(el('div', {}, tags));
      if (e.steps.length) {
        const dl = el('dl', {});
        e.steps.forEach(s => { dl.appendChild(el('dt', { text: s.dan + '段' + (s.me ? '（' + s.me + '）' : '') + '　' + s.q })); dl.appendChild(el('dd', { text: s.a || '（とばした）' })); });
        body.push(el('details', { class: 'kaidan' }, [el('summary', { text: '対話を見る（' + e.steps.length + '段）' }), dl]));
      }
      ul.appendChild(el('li', {}, [el('span', { class: 'd', text: md(e.date) }), el('div', { class: 't' }, body), btn]));
    });
  }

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


  // おぼえていれば、そのままひらく（「この端末でおぼえる」を出さない設定のときは、残っていた合言葉も消す）
  $('rememberBox').hidden = !C.REMEMBER;
  const saved = C.REMEMBER ? store.get() : (store.set(''), '');
  if (saved) { $('remember').checked = true; open(saved, true); }
})();
