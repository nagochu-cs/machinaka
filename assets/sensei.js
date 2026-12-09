// 先生（社長）の画面。生徒の文・AI の下書きは textContent と入力欄の value でだけ出す
(function () {
  const C = window.MACHI_CONFIG;
  const $ = id => document.getElementById(id);
  const ERR = {
    bad_passcode: '合言葉がちがいます。', too_many: 'まちがいが続いたので、1時間ほど開けません。', not_ready: '準備中です（GAS の URL か、先生用の合言葉がまだです）。',
    bad_json: '貼った文が JSON として読めません。Claude の返事の { から } までを貼ってください。', bad_card: '番号が A〜E でないか、問い返しが空のカードがあります。',
    bad_text: '入口の問いが空です。', not_found: '見つかりませんでした。開きなおしてください。',
    bad_faq: '入れられませんでした。確認済みにするには答え方が要ります。一覧にない線・カード・事例・教科は入りません。', busy: 'いま こみあっています。少し待って、もう一度おしてください。', net: 'つながりませんでした。少し待って、もう一度おしてください。', too_big: '貼った文が長すぎます。',
  };
  let pass = '', data = null;

  function el(tag, attrs, kids) {
    const e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(k => {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'value') e.value = attrs[k];
      else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    (kids || []).forEach(k => e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k));
    return e;
  }
  async function api(action, more) {
    if (!C.GAS_URL) return { ok: false, error: 'not_ready' };
    try {
      const r = await fetch(C.GAS_URL, { method: 'POST', body: JSON.stringify(Object.assign({ action, passcode: pass }, more)) });
      return await r.json();
    } catch (e) { return { ok: false, error: 'net' }; }
  }
  const msgOf = r => ERR[r.error] || 'うまくいきませんでした。もう一度ためしてください。';
  function say(text, err) { const m = $('topMsg'); m.textContent = text; m.hidden = false; m.classList.toggle('err', !!err); m.scrollIntoView({ block: 'nearest' }); }
  const md = s => (s ? Number(s.slice(5, 7)) + '/' + Number(s.slice(8, 10)) : '—');

  $('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    pass = $('pass').value.trim();
    $('loginMsg').hidden = true;
    if (await load()) { $('pass').value = ''; $('login').hidden = true; $('app').hidden = false; $('logout').hidden = false; }
    else pass = '';
  });
  $('logout').addEventListener('click', () => location.reload());

  async function load() {
    const r = await api('t_list');
    if (!r.ok) { const m = $('app').hidden ? $('loginMsg') : $('topMsg'); m.textContent = msgOf(r); m.hidden = false; return false; }
    data = r;
    render();
    return true;
  }

  function render() {
    // 一覧
    $('listBody').replaceChildren(...data.students.map(s => el('tr', {}, [
      el('th', { scope: 'row', text: s.no }),
      el('td', { text: s.kamei.status === '確認済み' ? s.kamei.name : s.kamei.name ? s.kamei.name + '（' + s.kamei.status + '）' : '—' }),
      el('td', { text: md(s.lastDate) + '（' + s.count + '件）' }),
      el('td', { text: s.toi || '—' }),
      el('td', { text: s.kyoka.join('・') || '—' }),
      el('td', { text: s.card ? s.card.shukudai.map(x => x.n + ':' + (x.answer || '答えなし')).join('　') + (s.card.next ? '　次の一歩:' + s.card.next : '') || '宿題なし' : '—' }),
      el('td', { class: 'alert' }, s.alerts.length ? s.alerts.map(a => el('div', { text: a })) : [el('span', { class: 'note', text: 'なし' })]),
    ])));
    // 確認待ち・出る予定
    $('pendingBox').replaceChildren(...(data.pending.length ? data.pending.map(c => cardEditor(c, true)) : [el('p', { class: 'note', text: '確認待ちはありません。' })]));
    $('scheduledBox').replaceChildren(...(data.scheduled.length ? data.scheduled.map(c => cardEditor(c, false)) : [el('p', { class: 'note', text: '出る予定のカードはありません。' })]));
    $('stage').value = data.stage;
    if (!$('importDate').value) $('importDate').value = data.nextWed;
    renderKameiT(); renderRenshuT(); renderKansouT(); renderNaoshiT(); renderKeikakuT();
  }

  // ── 計画書（2026-12-09） ──
  function renderKeikakuT() {
    const kk = data.keikaku || { data: {} }, D = window.MACHI_CONFIG.KEIKAKU.DEF;
    const get = k => { const v = kk.data[k]; if (v === '（空）') return ''; return v != null && v !== '' ? v : (D[k] || ''); };
    const hito = data.students.filter(s => s.hitokoto).map(s => (s.kamei.status === '確認済み' ? s.kamei.name : s.no) + ' のひと言: ' + s.hitokoto);
    $('kkTextT').value = (kk.date ? '最後に保存: ' + kk.date + (kk.by ? '（' + kk.by + '）' : '') : 'まだだれも書いていません') + '\n' + window.MACHI_KEIKAKU.text(get, null) + (hito.length ? '\n' + hito.join('\n') : '');
  }
  $('kkCopyT').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('kkTextT').value); $('kkMsgT').textContent = 'コピーしました'; }
    catch (e) { $('kkTextT').select(); $('kkMsgT').textContent = 'Ctrl+C でコピーしてください'; }
  });

  // ── アプリの感想 ──
  function renderKansouT() {
    const rows = data.kansou || [];
    $('kansouBoxT').replaceChildren(...(rows.length ? rows.map(k => el('div', { class: 'kansou' }, [
      el('p', {}, [el('strong', { text: k.no + (k.kamei ? '（' + k.kamei + '）' : '') + '　' + k.gamen + (k.wakari ? '・' + k.wakari : '') }), el('span', { class: 'note', text: '　' + k.date })]),
    ].concat([['よかったこと', k.yokatta], ['こまったこと', k.komatta], ['こうしてほしい', k.hoshii]].filter(x => x[1]).map(x => el('p', {}, [el('span', { class: 'note', text: x[0] + '：' }), x[1]])))))
      : [el('p', { class: 'note', text: 'まだ感想はありません。' })]));
  }

  // ── 生徒が直した記録（2026-12-02）。直す前といまを並べる ──
  function renderNaoshiT() {
    const rows = data.naoshi || [];
    const part = (label, v) => el('div', { class: 'naoshi-col' }, [el('p', { class: 'note', text: label }), el('p', { text: v.kizuki }),
      v.ima ? el('p', {}, [el('strong', { text: '→ ' + v.ima })]) : el('span', {}),
      ...v.steps.map(s => el('p', { class: 'note' }, [s.dan + '段 ' + s.q + '：', el('span', { text: s.a || '（とばした）' })]))]);
    $('naoshiBoxT').replaceChildren(...(rows.length ? rows.map(n => el('div', { class: 'kansou' }, [
      el('p', {}, [el('strong', { text: n.no + (n.kamei ? '（' + n.kamei + '）' : '') }), el('span', { class: 'note', text: '　書いた日 ' + n.written + '　直した日 ' + n.date })]),
      el('div', { class: 'naoshi-pair' }, [part('直す前', n.before), part('いま', n.now)]),
    ])) : [el('p', { class: 'note', text: 'まだ直した記録はありません。' })]));
  }

  // ── 仮名の確認 ──
  function renderKameiT() {
    const rows = data.students.filter(s => s.kamei.name);
    $('kameiBoxT').replaceChildren(...(rows.length ? rows.map(s => el('div', { class: 'row' }, [
      el('strong', { text: s.no + '：' + s.kamei.name }), el('span', { class: 'note', text: s.kamei.status }),
      btn('確認済みにする', 'main', () => post('t_kamei', { no: s.no, status: '確認済み' }, s.no + ' さんの仮名を確認済みにしました。')),
      btn('戻す', 'warn', () => post('t_kamei', { no: s.no, status: '戻す' }, s.no + ' さんに、仮名を決め直してもらいます。')),
    ])) : [el('p', { class: 'note', text: 'まだ仮名を出した生徒はいません。' })]));
  }
  function btn(label, cls, fn) {
    const b = el('button', { type: 'button', class: cls || '', text: label });
    b.addEventListener('click', async () => { b.disabled = true; await fn(); b.disabled = false; });
    return b;
  }
  async function post(action, body, okText) {
    const r = await api(action, body);
    if (!r.ok) { say(msgOf(r), true); return r; }
    say(okText); load();
    return r;
  }

  // ── 答える練習 ──
  const R = () => data.renshu;
  const okCards = () => R().cards.filter(c => c.status === '確認済み' && c.no);
  function srcOf(h) {
    return el('div', { class: 'src' }, [
      el('strong', { text: h.no + (h.kamei ? '（' + h.kamei + '）' : '') + '　' + h.q + '「' + h.qText + '」' }),
      el('p', { text: '最初の答え: ' + h.kotae }),
    ]);
  }
  function hintEditor(h) {
    const f = el('form', { class: 'two', style: 'border-top:1px solid var(--sen);padding-top:12px;margin-top:12px' });
    const id = k => k + '_' + h.id;
    const sel = (label, name, list, value) => el('div', {}, [el('label', { class: 'f', for: id(name), text: label }),
      el('select', { id: id(name), name }, [el('option', { value: '', text: '（なし）' })].concat(list.map(x => el('option', { value: x.v, text: x.t, selected: x.v === value }))))]);
    const right = el('div', {}, [
      el('p', { class: 'f', text: '関わる判断カード（0〜3枚）' }),
      okCards().length ? el('div', { class: 'chips' }, okCards().map(c => el('label', {}, [el('input', { type: 'checkbox', name: 'cards', value: c.no, checked: h.cards.indexOf(c.no) !== -1 }), c.no, el('small', { text: c.ichibun.slice(0, 20) })])))
        : el('p', { class: 'note', text: '確認済みのカードがまだありません。' }),
      sel('答えない線', 'sen', R().sen.map(s => ({ v: s.name, t: s.name })), h.sen),
      sel('事例（1つ）', 'jirei', R().jirei.map(j => ({ v: j.id, t: j.id + ' ' + j.text.slice(0, 30) + '…' })), h.jirei),
      el('label', { class: 'f', for: id('toikaeshi'), text: '問い返し（1つ。答えは言わない）' }), el('textarea', { id: id('toikaeshi'), name: 'toikaeshi', value: h.toikaeshi || '', maxlength: 200, style: 'min-height:4em' }),
      sel('問い返しの教科の目', 'me', R().kyoka.map(k => ({ v: k, t: k })), h.me),
    ]);
    const send = status => async () => {
      const fd = new FormData(f);
      await post('t_hint', { id: h.id, status, cards: fd.getAll('cards'), sen: fd.get('sen'), jirei: fd.get('jirei'), toikaeshi: fd.get('toikaeshi'), me: fd.get('me') },
        h.no + ' さんのヒントを' + (status === '確認済み' ? '確認済みにしました（生徒に出ます）。' : status === '出さない' ? '「出さない」にしました。' : '下書きのまま保存しました。'));
    };
    right.appendChild(el('div', { class: 'row' }, [btn('確認済みにする', 'main', send('確認済み')), btn('直して下書きのまま保存', '', send('下書き')), btn('今回は出さない', 'warn', send('出さない'))]));
    f.appendChild(srcOf(h)); f.appendChild(right);
    f.addEventListener('submit', e => e.preventDefault());
    return f;
  }
  function naoshiEditor(h) {
    const f = el('form', { class: 'two', style: 'border-top:1px solid var(--sen);padding-top:12px;margin-top:12px' });
    const left = srcOf(h);
    left.appendChild(el('p', {}, [el('strong', { text: '直した答え: ' }), h.naoshi]));
    left.appendChild(el('p', { class: 'note', text: '出したヒント: ' + (h.status === '確認済み' ? [h.cards.join('・'), h.sen && '線:' + h.sen, h.jirei, h.toikaeshi].filter(x => x).join('／') : 'なし（' + (h.status || '段階4') + '）') }));
    if (h.picked.length) left.appendChild(el('p', { class: 'note', text: '生徒がえらんだカード・線: ' + h.picked.join('・') }));
    const ta = el('textarea', { id: 'hitokoto_' + h.id, maxlength: 400, style: 'min-height:3.5em' });
    const right = el('div', {}, [el('label', { class: 'f', for: ta.id, text: '大人のひとこと（空でよい。点数・よい悪いは書かない）' }), ta,
      el('div', { class: 'row' }, [btn('確かめた', 'main', () => post('t_check', { id: h.id, hitokoto: ta.value }, h.no + ' さんの直しを確かめました。'))])]);
    f.appendChild(left); f.appendChild(right);
    return f;
  }
  function hcardEditor(c) {
    const f = el('form', { style: 'border-top:1px solid var(--sen);padding-top:12px;margin-top:12px' });
    const fld = (label, name, value) => { const i = name + '_' + c.id; return el('div', {}, [el('label', { class: 'f', for: i, text: label }), el('input', { type: 'text', id: i, name, value: value || '', maxlength: 200 })]); };
    f.appendChild(el('p', {}, [el('strong', { text: (c.no || '（番号は確認したときにつく）') + '　' }), el('span', { class: 'note', text: (c.by === '先生' ? '社長' : c.by + (c.kamei ? '（' + c.kamei + '）' : '')) + '・' + c.status })]));
    [['一文', 'ichibun', c.ichibun], ['なぜ', 'naze', c.naze], ['使う場面', 'basho', c.basho], ['使わない場面', 'tsukawanai', c.tsukawanai]].forEach(x => f.appendChild(fld(x[0], x[1], x[2])));
    if (c.by === '先生') f.appendChild(fld('出どころ', 'demoto', c.demoto)); else f.appendChild(el('p', { class: 'note', text: '出どころ: ' + c.demoto }));
    const send = status => () => { const fd = new FormData(f); const b = { id: c.id, status }; ['ichibun', 'naze', 'basho', 'tsukawanai', 'demoto'].forEach(k => { b[k] = fd.get(k) || ''; }); return post('t_hcard', b, 'カードを「' + status + '」にしました。'); };
    f.appendChild(el('div', { class: 'row' }, c.status === '確認済み' ? [btn('直して保存', 'main', send('確認済み')), btn('下書きに戻す', '', send('下書き'))]
      : [btn('確認済みにする', 'main', send('確認済み')), btn('下書きのまま保存', '', send('下書き')), btn('出さない', 'warn', send('出さない'))]));
    f.addEventListener('submit', e => e.preventDefault());
    return f;
  }
  // 社長に聞く: 生徒が止まっているものに返事をする（Claude と相談して書いてよい。名前は書かない）
  function kikuEditor(h) {
    const f = el('form', { class: 'two', style: 'border-top:1px solid var(--sen);padding-top:12px;margin-top:12px' });
    const left = srcOf(h);
    left.appendChild(el('p', {}, [el('strong', { text: '聞きたいこと: ' }), h.kiku]));
    const ta = el('textarea', { id: 'henji_' + h.id, maxlength: 400, style: 'min-height:4em' });
    f.appendChild(left);
    f.appendChild(el('div', {}, [el('label', { class: 'f', for: ta.id, text: '社長の返事（生徒の画面に出ます）' }), ta,
      el('div', { class: 'row' }, [btn('返事を出す', 'main', () => post('t_henji', { id: h.id, henji: ta.value }, h.no + ' さんに返事を出しました。'))])]));
    f.addEventListener('submit', e => e.preventDefault());
    return f;
  }
  // 答え方集の1件
  function faqEditor(q) {
    const f = el('form', { style: 'border-top:1px solid var(--sen);padding-top:12px;margin-top:12px' });
    const id = k => k + '_f' + q.id;
    const sel = (label, name, list, value) => el('div', {}, [el('label', { class: 'f', for: id(name), text: label }),
      el('select', { id: id(name), name }, [el('option', { value: '', text: '（なし）' })].concat(list.map(x => el('option', { value: x.v, text: x.t, selected: x.v === value }))))]);
    const txt = (label, name, value, big) => el('div', {}, [el('label', { class: 'f', for: id(name), text: label }),
      big ? el('textarea', { id: id(name), name, maxlength: 400, style: 'min-height:4em' }) : el('input', { type: 'text', id: id(name), name, value: value || '', maxlength: name === 'gakko' ? 200 : 400 })]);
    const who = q.by && q.by !== '先生' ? '生徒 ' + q.by + (q.kamei ? '（' + q.kamei + '）' : '') + ' が足した問題・' : '';
    f.appendChild(el('p', {}, [el('strong', { text: q.id + '「' + q.q + '」' }), el('span', { class: 'note', text: '　' + who + q.status + (q.dasu ? '・' + q.dasu : '') })]));
    const kk = txt('答え方（社長の言葉に直す。直したあとに生徒が見る）', 'kotaekata', '', true); kk.querySelector('textarea').value = q.kotaekata || '';
    f.appendChild(kk);
    f.appendChild(txt('似た聞かれ方（あれば。／で区切る）', 'niteru', q.niteru));
    f.appendChild(el('p', { class: 'f', text: '判断のもと' }));
    f.appendChild(el('div', { class: 'chips' }, R().moto.map(m => el('label', {}, [el('input', { type: 'checkbox', name: 'moto', value: m, checked: q.moto.indexOf(m) !== -1 }), m]))));
    f.appendChild(txt('学校に確かめること（あれば）', 'gakko', q.gakko));
    f.appendChild(el('p', { class: 'f', text: '関わる判断カード（0〜3枚）' }));
    f.appendChild(okCards().length ? el('div', { class: 'chips' }, okCards().map(c => el('label', {}, [el('input', { type: 'checkbox', name: 'cards', value: c.no, checked: q.cards.indexOf(c.no) !== -1 }), c.no, el('small', { text: c.ichibun.slice(0, 20) })]))) : el('p', { class: 'note', text: '確認済みのカードがまだありません。' }));
    f.appendChild(sel('答えない線', 'sen', R().sen.map(s => ({ v: s.name, t: s.name })), q.sen));
    f.appendChild(sel('事例（1つ）', 'jirei', R().jirei.map(j => ({ v: j.id, t: j.id + ' ' + j.text.slice(0, 30) + '…' })), q.jirei));
    const tk = txt('問い返し（1つ。答えは言わない）', 'toikaeshi', '', true); tk.querySelector('textarea').value = q.toikaeshi || '';
    f.appendChild(tk);
    f.appendChild(sel('問い返しの教科の目', 'me', R().kyoka.map(k => ({ v: k, t: k })), q.me));
    if (q.by && q.by !== '先生') f.appendChild(sel('だれに出す', 'dasu', [{ v: '本人だけ', t: '本人だけ' }, { v: 'みんな', t: 'みんな（全員の練習問題に入る）' }], q.dasu));
    const send = status => () => {
      const fd = new FormData(f), b = { id: q.id, status, cards: fd.getAll('cards'), moto: fd.getAll('moto') };
      ['kotaekata', 'niteru', 'gakko', 'sen', 'jirei', 'toikaeshi', 'me', 'dasu'].forEach(k => { b[k] = fd.get(k) || ''; });
      return post('t_faq', b, q.id + ' を「' + status + '」にしました。');
    };
    f.appendChild(el('div', { class: 'row' }, [btn('確認済みにする', 'main', send('確認済み')), btn('下書きのまま保存', '', send('下書き')), btn('学校に確かめ中', '', send('学校に確かめ中')), btn('出さない', 'warn', send('出さない'))]));
    f.addEventListener('submit', e => e.preventDefault());
    return f;
  }
  function renderRenshuT() {
    $('kikuBox').replaceChildren(...(R().kiku.length ? R().kiku.map(kikuEditor) : [el('p', { class: 'note', text: '聞きたいことはありません。' })]));
    $('fNotReady').textContent = '（12問のうち、まだ ' + R().notReady.length + ' 問）';
    // まだの問題（12問で答え方集に行がないもの）も、直せるように並べる
    const have = R().faq.map(q => q.id);
    const blank = R().list.filter(q => have.indexOf(q.id) === -1).map(q => ({ id: q.id, q: q.q, kata: q.kata, niteru: '', kotaekata: '', sen: '', cards: [], jirei: '', toikaeshi: '', me: '', moto: [], gakko: '', dasu: '', status: 'まだ', by: '' }));
    const forder = { '下書き': 0, '学校に確かめ中': 1, 'まだ': 2, '確認済み': 3, '出さない': 4 };
    $('faqBox').replaceChildren(...R().faq.concat(blank).sort((a, b) => forder[a.status] - forder[b.status] || (a.id < b.id ? -1 : 1)).map(faqEditor));
    $('rWaiting').textContent = '（材料待ち ' + R().waiting + ' 件）';
    $('hintBox').replaceChildren(...(R().hints.length ? R().hints.map(hintEditor) : [el('p', { class: 'note', text: '確認待ちのヒントはありません。' })]));
    $('naoshiBox').replaceChildren(...(R().naoshi.length ? R().naoshi.map(naoshiEditor) : [el('p', { class: 'note', text: '確かめ待ちの直しはありません。' })]));
    const order = { '下書き': 0, '確認済み': 1, '出さない': 2 };
    $('hcardBoxT').replaceChildren(...(R().cards.length ? R().cards.slice().sort((a, b) => order[a.status] - order[b.status]).map(hcardEditor) : [el('p', { class: 'note', text: 'まだカードはありません。社長の最初のカードを下から足してください。' })]));
  }
  // 社長のカードを足す（社長の言葉をそのまま書く欄）
  (function () {
    const f = $('hcardNew');
    [['一文（社長の言葉のまま）', 'ichibun', true], ['なぜ', 'naze'], ['使う場面', 'basho'], ['使わない場面', 'tsukawanai'], ['出どころ（空なら「社長（今日の日付）」）', 'demoto']].forEach(([label, name, req]) =>
      f.append(el('label', { class: 'f', for: 'new_' + name, text: label }), el('input', { type: 'text', id: 'new_' + name, name, maxlength: 200, required: !!req })));
    f.appendChild(el('div', { class: 'row' }, [el('button', { class: 'main', text: '確認済みで足す' })]));
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const fd = new FormData(f), b = { status: '確認済み' };
      ['ichibun', 'naze', 'basho', 'tsukawanai', 'demoto'].forEach(k => { b[k] = fd.get(k); });
      const r = await post('t_hcard', b, 'カードを足しました。');
      if (r.ok) f.reset();
    });
  })();
  // 新しい問題・似た聞かれ方を足す（F-NN）
  (function () {
    const f = $('faqNew');
    [['お客さんの質問（想定）', 'q', true], ['かたまり（お金・安全・個人情報・活動の説明・まちの案内など）', 'kata'], ['答え方（社長の言葉で）', 'kotaekata']].forEach(([label, name, req]) =>
      f.append(el('label', { class: 'f', for: 'fnew_' + name, text: label }), el('input', { type: 'text', id: 'fnew_' + name, name, maxlength: name === 'q' ? 120 : 400, required: !!req })));
    f.appendChild(el('div', { class: 'row' }, [el('button', { class: 'main', text: '下書きで足す' })]));
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const fd = new FormData(f);
      const r = await post('t_faq', { q: fd.get('q'), kata: fd.get('kata'), kotaekata: fd.get('kotaekata'), status: '下書き', dasu: 'みんな' }, '問題を足しました（下書き）。上で直して確認済みにすると、全員の練習問題に入ります。');
      if (r.ok) f.reset();
    });
  })();
  $('fExportBtn').addEventListener('click', async () => {
    const r = await api('t_fexport');
    if (!r.ok) return say(msgOf(r), true);
    $('fExportText').value = r.text; $('fExportText').hidden = false; $('fExportCopy').hidden = false;
  });
  $('fExportCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('fExportText').value); say('材料をコピーしました。'); } catch (e) { $('fExportText').select(); say('コピーできませんでした。欄の文をえらんでコピーしてください。', true); }
  });
  $('fImportForm').addEventListener('submit', async e => {
    e.preventDefault();
    const t = $('fImportText').value, i = t.indexOf('{'), j = t.lastIndexOf('}');
    const r = await api('t_fimport', { json: i >= 0 && j > i ? t.slice(i, j + 1) : t });
    if (!r.ok) return say(r.error === 'bad_faq' ? '入れられないものがありました（' + (r.at || '') + '）。知らない問題・確認済みの問題か、一覧にない線・カード・事例・教科です。どれも入れていません。' : msgOf(r), true);
    $('fImportText').value = '';
    say(r.count + '件を下書きとして入れました。「答え方を見て直す」で社長の言葉に直してください。');
    load();
  });
  $('rExportBtn').addEventListener('click', async () => {
    const r = await api('t_rexport');
    if (!r.ok) return say(msgOf(r), true);
    $('rExportText').value = r.text; $('rExportText').hidden = false; $('rExportCopy').hidden = false;
  });
  $('rExportCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('rExportText').value); say('材料をコピーしました。'); } catch (e) { $('rExportText').select(); say('コピーできませんでした。欄の文をえらんでコピーしてください。', true); }
  });
  $('rImportForm').addEventListener('submit', async e => {
    e.preventDefault();
    const t = $('rImportText').value, i = t.indexOf('{'), j = t.lastIndexOf('}');
    const r = await api('t_rimport', { json: i >= 0 && j > i ? t.slice(i, j + 1) : t });
    if (!r.ok) return say(r.error === 'bad_hint' ? '入れられないものがありました（' + (r.at || '') + '）。一覧にないカード・線・事例・教科か、問い返しが空・長すぎます。どれも入れていません。' : msgOf(r), true);
    $('rImportText').value = '';
    say(r.count + '件を下書きとして入れました。「確認待ちのヒント」で見て直してください。');
    load();
  });

  // 続きカードを直す欄。左にもとの生徒の文、右に下書き
  function cardEditor(c, pending) {
    const f = el('form', { class: 'two', style: 'border-top:1px solid var(--sen);padding-top:12px;margin-top:12px' });
    const src = el('div', { class: 'src' }, [el('strong', { text: c.no + ' さんが書いたもの' })]);
    if (c.source) {
      src.appendChild(el('p', { text: '今の問い: ' + (c.source.toi || '（まだ）') }));
      if (!c.source.entries.length) src.appendChild(el('p', { class: 'note', text: '前のカードのあとに書いたものはありません。' }));
      c.source.entries.forEach(e => src.appendChild(el('p', {}, [
        el('span', { class: 'note', text: md(e.date) + '（' + (e.kyoka.join('・') || '教科なし') + (e.jishu ? '・自習の回' : '') + (e.proxy ? '・代わりに入力' : '') + (e.gemini ? '・Gemini と話して' : '') + '）' }),
        el('br'), e.kizuki, e.ima ? el('div', {}, [el('strong', { text: '→ いまの考え: ' + e.ima })]) : '',
        e.tankyu.length || e.machi.length ? el('div', { class: 'note', text: '使った目: ' + e.tankyu.concat(e.machi).join('・') }) : '',
        e.steps.length ? el('dl', {}, [].concat(...e.steps.map(st => [el('dt', { text: st.dan + '段' + (st.me ? '（' + st.me + '）' : '') + '　' + st.q }), el('dd', { text: st.a || '（とばした）' })]))) : '',
        e.komatta ? el('div', { class: 'alert', text: '困ったこと: ' + e.komatta }) : '',
      ])));
    } else src.appendChild(el('p', { class: 'note', text: '確認済みです。出す日までは直せます。' }));
    const field = (label, name, value, big) => {
      const id = name + '_' + c.id;
      return el('div', {}, [el('label', { class: 'f', for: id, text: label }), big ? el('textarea', { id, name, value: value || '', maxlength: 400, style: 'min-height:4em' }) : el('input', { type: 'text', id, name, value: value || '', maxlength: 400 })]);
    };
    const right = el('div', {}, [
      field('次回の対話の入口の問い（1つ。答えは言わない）', 'toikaeshi', c.toikaeshi, true),
      field('宿題1', 'shukudai1', c.shukudai1), field('宿題2', 'shukudai2', c.shukudai2), field('宿題3', 'shukudai3', c.shukudai3),
      field('班のつながり（番号で。まちがいやすいので重点的に見る）', 'tsunagari', c.tsunagari),
      field('集まれない週の自習', 'jishu', c.jishu),
      field('先生メモ（生徒には出ない）', 'memo', c.memo),
      el('div', {}, [el('label', { class: 'f', for: 'release_' + c.id, text: '生徒に出す日' }), el('input', { type: 'date', id: 'release_' + c.id, name: 'release', value: c.date })]),
    ]);
    const buttons = el('div', { class: 'row' });
    const act = (label, status, cls) => {
      const b = el('button', { type: 'button', class: cls || '', text: label });
      b.addEventListener('click', async () => {
        const fd = new FormData(f);
        const body = { id: c.id, status };
        ['toikaeshi', 'shukudai1', 'shukudai2', 'shukudai3', 'tsunagari', 'jishu', 'memo', 'release'].forEach(k => { body[k] = fd.get(k); });
        b.disabled = true;
        const r = await api('t_card', body);
        b.disabled = false;
        if (!r.ok) return say(msgOf(r), true);
        say(c.no + ' さんのカードを' + (status === '確認済み' ? '確認済みにしました（' + md(body.release) + ' に出ます）。' : status === '出さない' ? '「今回は出さない」にしました。' : '下書きのまま保存しました。'));
        load();
      });
      buttons.appendChild(b);
    };
    if (pending) { act('確認済みにする', '確認済み', 'main'); act('直して下書きのまま保存', '下書き'); act('今回は出さない', '出さない', 'warn'); }
    else { act('直して保存', '確認済み', 'main'); act('下書きに戻す', '下書き'); }
    right.appendChild(buttons);
    f.appendChild(src); f.appendChild(right);
    f.addEventListener('submit', e => e.preventDefault());
    return f;
  }

  // Claude にわたす材料・下書きを入れる
  $('exportBtn').addEventListener('click', async () => {
    const r = await api('t_export');
    if (!r.ok) return say(msgOf(r), true);
    $('exportText').value = r.text; $('exportText').hidden = false; $('exportCopy').hidden = false;
  });
  $('exportCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('exportText').value); say('材料をコピーしました。'); } catch (e) { $('exportText').select(); say('コピーできませんでした。欄の文をえらんでコピーしてください。', true); }
  });
  $('importForm').addEventListener('submit', async e => {
    e.preventDefault();
    // 返事の前後に説明がついていても、{ から } までを取り出す
    const t = $('importText').value, i = t.indexOf('{'), j = t.lastIndexOf('}');
    const json = i >= 0 && j > i ? t.slice(i, j + 1) : t;
    // 確認待ちの下書きがある番号は、入れると書きかわる。直しかけを消さないよう、先に聞く
    let nos = [];
    try { nos = (JSON.parse(json).cards || []).map(c => String(c && c.no)); } catch (err) {}
    const over = data.pending.map(c => c.no).filter(n => nos.indexOf(n) !== -1);
    if (over.length && !confirm(over.join('・') + ' さんには確認待ちの下書きがあります。入れると、その下書き（直しかけもふくむ）が書きかわります。入れますか？')) return;
    const r = await api('t_import', { json, release: $('importDate').value });
    if (!r.ok) return say(msgOf(r), true);
    $('importText').value = '';
    say(r.count + '枚を下書きとして入れました。「確認待ち」で見て直してください。');
    load();
  });

  // 代わりに入力
  ['A', 'B', 'C', 'D', 'E'].forEach(n => $('proxyNo').appendChild(el('option', { value: n, text: n })));
  C.KYOKA.forEach(k => $('proxyKyoka').appendChild(el('label', {}, [el('input', { type: 'checkbox', value: k.name }), k.name])));
  $('proxyForm').addEventListener('submit', async e => {
    e.preventDefault();
    const no = $('proxyNo').value;
    const r = await api('t_write', { no, kizuki: $('proxyKizuki').value, komatta: $('proxyKomatta').value, jishu: $('proxyJishu').checked,
      kyoka: Array.from(document.querySelectorAll('#proxyKyoka input:checked')).map(x => x.value) });
    if (!r.ok) return say(msgOf(r), true);
    $('proxyForm').reset(); $('proxyNo').value = no;
    say(no + ' さんの分を入れました。');
    load();
  });

  // 設定
  [['stage', 'stage']].forEach(([id, key]) => $(id).addEventListener('change', async () => {
    const r = await api('t_setting', { key, value: $(id).value });
    say(r.ok ? '設定を変えました。' : msgOf(r), !r.ok);
  }));

  // 書き出し（CSV。Excel で開けるよう BOM つき）。「=」などで始まる文は、開いたときに式にならないよう頭に ' をつける
  const csvCell = v => { const s = String(v == null ? '' : v); return '"' + (/^[=+\-@＝＋－＠\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"'; };
  window.MACHI_CSV_CELL = csvCell; // テストから確かめるため
  $('csvBtn').addEventListener('click', async () => {
    const r = await api('t_all');
    if (!r.ok) return say(msgOf(r), true);
    Object.keys(r.sheets).forEach(name => {
      const csv = '﻿' + r.sheets[name].map(row => row.map(csvCell).join(',')).join('\r\n');
      const a = el('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: 'まちなかクラブ_' + name + '_' + data.today + '.csv' });
      document.body.appendChild(a); a.click(); a.remove();
    });
  });

  // 印刷（予備）。出る予定のカードがあればそれを、なければ今出ているカードを刷る
  $('printBtn').addEventListener('click', () => {
    const cards = data.scheduled.length ? data.scheduled : data.students.filter(s => s.card).map(s => s.card);
    if (!cards.length) return say('印刷するカードがありません。', true);
    $('print').replaceChildren(...cards.map(c => el('section', {}, [
      el('h2', { text: c.no + ' さんの続きカード（' + md(c.date) + '）' }),
      el('h3', { text: '先生からの入口の問い' }), el('p', { text: c.toikaeshi }),
      el('h3', { text: '宿題' }), el('ol', {}, c.shukudai.map(s => el('li', { text: s.text + '　（できた・まだ・やり方がわからない）' }))),
      c.tsunagari ? el('p', { text: '班のつながり: ' + c.tsunagari }) : '',
      c.jishu ? el('p', { text: '集まれない週の自習: ' + c.jishu }) : '',
      C.SHOW_AI_NOTE ? el('p', { text: 'このカードは AI が下書きし、先生が確かめて直したものです。' }) : '',
    ])));
    window.print();
  });
})();
