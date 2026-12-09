// 대현상사 가설분전반 견적 — 화면
(function () {
  var S = window.HoneState, API = window.HoneApi, RQ = window.HoneRequest;
  var app = document.getElementById('app'), sheetRoot = document.getElementById('sheet-root');
  var q = S.load();
  var options = null, result = null, calcState = 'idle', calcTimer = null, calcSeq = 0;
  var sheet = null; // {type, panel, group, poles}
  var form = { company: '', name: '', phone: '', site: '', due: '', memo: '', hp: '' }, files = [], sendState = '', sendError = '';
  var send = RQ.createSender(API.sendRequest);
  try { Object.assign(form, JSON.parse(localStorage.getItem('hone-customer') || '{}'), { hp: '' }); } catch (e) {}

  var GROUPS = [
    { id: 'mccb', label: 'MCCB', groups: ['mccb'], poles: true },
    { id: 'elb', label: 'ELB', groups: ['elb'], poles: true },
    { id: 'tb', label: '단자대', groups: ['tb', 'io_tb'] },
    { id: 'misc', label: '콘센트', groups: ['outlet'] },
    { id: 'etc', label: '기타', groups: ['timer', 'etc'] }
  ];
  var CO = { name: '대현상사', slogan: 'Make Your Light', ceo: '정재현', bizNo: '210-01-60131',
    addr: '경기도 파주시 방촌로348번길 21-11 (맥금동)', tel: '031-945-0962', telLabel: '031-945-0962~3', fax: '031-945-1877', email: 'dh7619@naver.com' };
  var BUSY = '<span class="calc-dot" aria-hidden="true"></span>계산 중…';
  var NOTICE = '표준 단가(차단기는 KS 일반 차단기) 기준 예상 금액입니다. 최종 금액은 확인 후 확정됩니다. (부가세 별도)';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function won(n) { return n == null ? '' : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원'; }
  function route() { return (location.hash || '#/').slice(1).split('/').filter(Boolean); }
  function go(h) { location.hash = h; }
  function boxLabel(spec) { return spec ? spec.replace(/\*200$|\*250$|\*130/, '').replace(/\*/g, '×') : '-'; }
  function itemLabel(i) { return i.name + ' ' + i.spec; }
  function parseAF(i) { var m = /^(MCCB|ELB)$/i.test(i.name.trim()) && /^(\d)P\s+(\d+)/.exec(i.spec); return m ? Number(m[2]) * 10 + Number(m[1]) : -1; }
  function persist() { S.save(q); }

  function changed() { persist(); scheduleCalc(); render(); }
  function scheduleCalc() {
    clearTimeout(calcTimer);
    if (!q.panels.length) { result = null; calcState = 'idle'; return; }
    calcState = 'busy';
    calcTimer = setTimeout(function () {
      var seq = ++calcSeq;
      API.quote(S.toRequest(q).panels).then(function (r) {
        if (seq !== calcSeq) return;
        if (r && r.ok) {
          // 단자대 용량이 메인과 다르면 자동으로 맞추고 다시 계산
          var fixed = false;
          (r.panels || []).forEach(function (pr, i) {
            if (pr.tbFix && q.panels[i]) { S.replaceItem(q, i, pr.tbFix.from, pr.tbFix.to); fixed = true; }
          });
          // 표시램프: 함·메인·전압에 맞춰 1개 자동으로 넣고 다시 계산
          if (!fixed) (r.panels || []).forEach(function (pr, i) {
            if (q.panels[i] && pr.box && S.applyLamp(q, i, pr.box)) fixed = true;
          });
          if (fixed) { persist(); scheduleCalc(); render(); return; }
          result = r; calcState = 'idle';
        }
        else { calcState = r && r.error === 'network' ? 'network' : 'error'; if (r && r.error !== 'network') calcError = r.error; }
        render();
      });
    }, 350);
  }
  var calcError = '';
  var quickPrices = {}, toast = '', toastTimer = null;
  var SIZE_IDS = ['p3', 'p2', 'p1']; // 소·중·대
  function presetsBy(test) { return options && options.presets ? options.presets.filter(test) : []; }
  function sizePresets() { return SIZE_IDS.map(function (id) { return presetsBy(function (p) { return p.id === id; })[0]; }).filter(Boolean); }
  function quickPresets() { return sizePresets().concat(presetsBy(function (p) { return /^t\d/.test(p.id); })); }
  function presetInfo(pr) {
    var box = pr.items.filter(function (i) { return /BOX/i.test(i.name); })[0], main = null, best = -1;
    pr.items.forEach(function (i) { var v = parseAF(i); if (v > best) { best = v; main = i; } });
    return { box: box ? boxLabel(box.spec) : '', main: main ? main.spec.replace(/\s*\(.*\)$/, '') : '' };
  }
  function presetPanel(pr) {
    var box = pr.items.filter(function (i) { return /BOX/i.test(i.name); })[0];
    return { name: pr.id, qty: 1, boxChoice: box ? box.spec : 'auto', presetId: pr.id,
      items: pr.items.filter(function (i) { return !/BOX/i.test(i.name); }).map(function (i) { return { name: i.name, spec: i.spec, qty: i.qty }; }) };
  }
  function loadQuickPrices() {
    var list = quickPresets().slice(0, 18);
    if (!list.length) return;
    API.quote(list.map(presetPanel)).then(function (r) {
      if (r && r.ok) { (r.panels || []).forEach(function (pr, k) { quickPrices[list[k].id] = pr.unitAmount; }); render(); }
    });
  }
  function showToast(msg) { toast = msg; clearTimeout(toastTimer); toastTimer = setTimeout(function () { toast = ''; render(); }, 2200); }
  function panelResult(i) { return result && result.panels && result.panels[i] && calcState !== 'busy' ? result.panels[i] : null; }

  function stepper(act, idx, value, min, extra) {
    return '<span class="stepper" role="group" aria-label="수량">' +
      '<button type="button" data-act="' + act + '" data-i="' + idx + '" data-d="-1" ' + (extra || '') + (value <= min ? ' disabled' : '') + ' aria-label="빼기">−</button>' +
      '<output class="num" aria-live="polite">' + value + '</output>' +
      '<button type="button" data-act="' + act + '" data-i="' + idx + '" data-d="1" ' + (extra || '') + ' aria-label="더하기">+</button></span>';
  }

  // ---------- 화면들 ----------
  // ---------- 지난 견적 기록 (이 휴대폰에만 저장) ----------
  var HKEY = 'dh-history';
  function loadHistory() { try { var h = JSON.parse(localStorage.getItem(HKEY) || '[]'); return Array.isArray(h) ? h : []; } catch (e) { return []; } }
  function saveHistory(entry) { var h = loadHistory(); h.unshift(entry); try { localStorage.setItem(HKEY, JSON.stringify(h.slice(0, 30))); } catch (e) {} }
  function fmtDate(t) { var d = new Date(t); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; }
  var histFilter = 'all', sizeQty = 1;

  function homeView() {
    var last = loadHistory()[0];
    var sizes = sizePresets();
    return '<section class="home">' +
      '<div class="brand"><img src="mark.png" alt="" width="44" height="44"><span style="flex:1"><span class="name">' + CO.name + '</span><span class="slogan">' + CO.slogan + '</span></span>' +
      '<button class="cart-pill" data-go="#/quote">내 견적' + (q.panels.length ? '<span class="cnt">' + q.panels.length + '</span>' : '') + '</button></div>' +
      '<h1>무엇을 할까요?</h1>' +
      '<button class="build-btn" data-act="add-panel"><span class="ico" aria-hidden="true">＋</span><span class="txt"><strong>직접 구성하기</strong><span>차단기를 골라 만들기</span></span></button>' +
      '<button class="hist-btn" data-go="#/ask/1"><span class="ico" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/><path d="M10 9.5a2.2 2.2 0 1 1 3 2c-.7.3-1 .8-1 1.5"/><path d="M12 16h.01"/></svg></span>' +
        '<span class="txt"><strong>질문으로 정하기</strong><span>헷갈리면 3가지만 답하기</span></span></button>' +
      '<button class="hist-btn" data-go="#/history"><span class="ico" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg></span>' +
        '<span class="txt"><strong>지난 견적 다시</strong><span>' + (last ? '최근: ' + fmtDate(last.at) + ' ' + esc(last.site || '') : '보낸 견적이 여기에 모여요') + '</span></span></button>' +
      (sizes.length ? '<div><p class="group-title" style="margin-top:0">크기로 바로 고르기</p><div class="size-grid">' + sizes.map(function (pr) {
        var info = presetInfo(pr), price = quickPrices[pr.id];
        return '<button class="size-tile" data-go="#/size/' + esc(pr.id) + '" aria-label="' + esc(pr.label) + '"><span class="l">' + esc(String(pr.label).replace(/^가설분전반\s*/, '')) + '</span>' +
          '<span class="b">' + esc(info.box) + '</span><span class="p num">' + (price ? man(price) : '&nbsp;') + '</span></button>';
      }).join('') + '</div></div>' : '') +
      '<button class="row-link" data-go="#/more"><span>자주 나가는 구성 10가지</span><span aria-hidden="true">›</span></button>' +
      '<a class="call-btn" href="tel:' + CO.tel + '"><span aria-hidden="true">☎︎</span>전화로 주문 ' + CO.telLabel + '</a>' +
      '<button class="text-link" data-act="photo">사진·도면으로 견적 요청 ›</button>' +
      '<p class="footnote">' + CO.name + ' · ' + CO.addr + ' · ' + CO.email + '</p>' +
      '</section>';
  }
  function man(n) { var v = n / 10000; return (Math.round(v * 10) / 10).toString() + '만원'; }

  function sizeView(id) {
    var pr = quickPresets().filter(function (x) { return x.id === id; })[0];
    if (!pr) { return nav('#/', '처음', '') + '<p class="status">' + BUSY + '</p>'; }
    var info = presetInfo(pr), price = quickPrices[pr.id];
    return nav('#/', '처음', '') +
      '<div class="size-card"><span class="t">' + esc(pr.label) + '</span><span class="s">' + esc(info.box) + ' 함 · 메인 ' + esc(info.main) + '</span>' +
      '<span class="amt num">' + (price ? won(price) : price === null ? '견적 문의' : BUSY) + '</span><span class="s">1면 · 부가세 별도</span></div>' +
      '<h1 class="title-1" style="margin-top:20px">몇 면 필요하세요?</h1>' +
      '<div class="xl-stepper" role="group" aria-label="면 수">' +
        '<button data-act="size-qty" data-d="-1" aria-label="빼기"' + (sizeQty <= 1 ? ' disabled' : '') + '>−</button>' +
        '<output class="num">' + sizeQty + '<small> 면</small></output>' +
        '<button class="plus" data-act="size-qty" data-d="1" aria-label="더하기">+</button></div>' +
      '<div class="sum-line"><span>합계</span><span class="num">' + (price ? won(price * sizeQty) : '-') + '</span></div>' +
      '<div class="bottom-bar"><div class="inner"><div class="btn-col">' +
        '<button class="btn primary xl" data-act="size-add" data-id="' + esc(pr.id) + '">내 견적에 담기</button>' +
        '<button class="btn" data-act="size-edit" data-id="' + esc(pr.id) + '">들어가는 차단기 보기·고치기</button></div></div></div>';
  }

  // ---------- 질문형 견적 ----------
  var ask = { phase: '3', main: 100, lights: 6, power: 2, outlets: 4, timers: 0 }, askPrice = undefined, askKey = '';
  function askPanel() {
    var three = ask.phase === '3', m = ask.main, items = [];
    var mainSpec = three ? { 50: '4P 50/50A', 100: '4P 100/100A', 225: '4P 225/150A' }[m] : { 50: '2P 50/50A', 100: '2P 100/100A', 225: '2P 225/225A' }[m];
    items.push({ name: 'MCCB', spec: mainSpec, qty: 1 });
    if (ask.lights) items.push({ name: 'ELB', spec: '2P 30/20A (2.5kA)', qty: ask.lights });
    if (ask.power) items.push({ name: 'ELB', spec: three ? '4P 50/50A' : '2P 50/50A', qty: ask.power });
    if (ask.outlets) items.push({ name: '방우 콘센트', spec: '220V,2구접지', qty: ask.outlets });
    if (ask.timers) items.push({ name: '타이머/MG내장형', spec: '20A용', qty: ask.timers });
    var tb = three ? { 50: '4P 60A', 100: '4P 100A', 225: '4P 150A' }[m] : (m === 50 ? '2P 60A' : null);
    if (tb) items.push({ name: 'T/B', spec: tb, qty: 1 });
    // 함: 지난 3년 견적에서 메인·회로 수가 비슷할 때 많이 쓴 크기
    var n = ask.lights + ask.power * 2 + ask.timers * 2 + Math.ceil(ask.outlets / 2), box;
    if (m === 50) box = (!three && n <= 3) ? '300*300*130 (자립)' : (n <= 5 ? '450*450*200' : '650*600*200');
    else if (m === 100) box = n <= 8 ? '650*600*200' : '750*800*200';
    else box = n <= 10 ? '750*800*200' : '750*950*200';
    return { name: '질문 견적 · ' + (three ? '3상' : '단상') + ' ' + m + 'A', qty: 1, boxChoice: box, items: items };
  }
  function askRefresh() {
    var pnl = askPanel(), key = JSON.stringify(pnl);
    if (key === askKey) return;
    askKey = key; askPrice = undefined;
    API.quote([pnl]).then(function (r) { if (askKey !== key) return; var pr = r && r.ok && r.panels && r.panels[0]; askPrice = pr ? pr.unitAmount : null; render(); });
  }
  function askHead(step, back, title, help) {
    return nav(back, '뒤로', '') + '<div class="ask-bar" aria-label="' + step + '단계 중 ' + step + '">' + [1, 2, 3].map(function (k) { return '<span' + (k <= step ? ' class="on"' : '') + '></span>'; }).join('') + '<b>' + step + ' / 3</b></div>' +
      '<p class="ask-q">질문 ' + step + '</p><h1 class="title-1">' + title + '</h1><p class="secondary" style="margin:4px 0 16px">' + help + '</p>';
  }
  function askOpt(key, val, title, sub, badge) {
    var on = String(ask[key]) === String(val);
    return '<button class="ask-opt" data-act="ask-set" data-k="' + key + '" data-v="' + val + '" aria-pressed="' + on + '"><span class="dot"></span><span class="txt"><strong>' + title +
      (badge ? '<em>' + badge + '</em>' : '') + '</strong><span>' + sub + '</span></span></button>';
  }
  function askStep(key, title, sub) {
    return '<div class="ask-row"><span class="txt"><strong>' + title + '</strong><span>' + sub + '</span></span><div class="ask-step" role="group" aria-label="' + title + ' 개수">' +
      '<button data-act="ask-cnt" data-k="' + key + '" data-d="-1" aria-label="빼기"' + (ask[key] <= 0 ? ' disabled' : '') + '>−</button><output class="num">' + ask[key] + '</output>' +
      '<button class="plus" data-act="ask-cnt" data-k="' + key + '" data-d="1" aria-label="더하기">+</button></div></div>';
  }
  function askView(step) {
    if (step === '1') return askHead(1, '#/', '전기는 어떻게<br>들어오나요?', '현장 수전 방식을 골라 주세요.') +
      '<div class="ask-list">' + askOpt('phase', '3', '3상 4선', '380V · 220V 같이 씀 · 공사 현장 대부분', '많이 씀') + askOpt('phase', '1', '단상 220V', '작은 현장 · 사무실 · 컨테이너') + '</div>' +
      '<div class="bottom-bar"><div class="inner"><button class="btn primary xl" style="width:100%" data-go="#/ask/2">다음</button></div></div>';
    if (step === '2') return askHead(2, '#/ask/1', '메인 차단기는<br>몇 A인가요?', '현장 계약 용량에 맞춰 골라 주세요.') +
      '<div class="ask-list">' + askOpt('main', 50, '50A', '층간 분전반 · 작은 현장') + askOpt('main', 100, '100A', '일반 가설분전반', '많이 씀') + askOpt('main', 225, '225A', '각 동 메인 · 큰 현장') + '</div>' +
      '<a class="text-link" style="display:block;text-align:center;margin-top:8px" href="tel:' + CO.tel + '">잘 모르겠으면 전화로 물어보기 ›</a>' +
      '<div class="bottom-bar"><div class="inner"><button class="btn primary xl" style="width:100%" data-go="#/ask/3">다음</button></div></div>';
    if (step === '3') return askHead(3, '#/ask/2', '몇 개씩<br>필요하세요?', '모르면 그대로 두세요. 많이 쓰는 개수로 채워 뒀어요.') +
      '<div class="ask-rows">' + askStep('lights', '조명·공구 회로', '2P 30A 누전차단기') + (ask.phase === '3' ? askStep('power', '동력 회로', '용접기·호이스트 · 4P 50A') : askStep('power', '큰 기계 회로', '2P 50A')) +
      askStep('outlets', '방우 콘센트', '2구 · 비 맞아도 되는 것') + askStep('timers', '타이머', '조명 자동 켜고 끄기') + '</div>' +
      '<div class="bottom-bar"><div class="inner"><button class="btn primary xl" style="width:100%" data-go="#/ask/result">금액 보기</button></div></div>';
    askRefresh();
    var pnl = askPanel();
    return nav('#/ask/3', '답 고치기', '') + '<div class="page-head"><h1 class="title-1">이렇게 추천해요</h1></div>' +
      '<div class="size-card"><span class="t">' + boxLabel(pnl.boxChoice) + ' 함 · 메인 ' + (ask.phase === '3' ? '4P ' : '2P ') + ask.main + 'A</span>' +
      '<span class="amt num">' + (askPrice ? won(askPrice) : askPrice === null ? '견적 문의' : BUSY) + '</span><span class="s">1면 예상 금액 · 부가세 별도</span></div>' +
      '<p class="group-title">들어가는 것</p><div class="list">' + pnl.items.map(function (it) {
        return '<div class="row"><span class="grow"><span class="label">' + esc(it.name) + '</span><span class="sub" style="display:block">' + esc(it.spec) + '</span></span><span class="headline num">' + it.qty + '</span></div>'; }).join('') +
      '<div class="row secondary">표시램프는 담을 때 자동으로 맞춰 넣어요</div></div>' +
      '<p class="footnote" style="margin-top:10px">함 크기는 지난 3년 견적에서 비슷한 구성에 가장 많이 쓴 크기예요.</p>' +
      '<div class="bottom-bar"><div class="inner"><div class="btn-col"><button class="btn primary xl" data-act="ask-add">내 견적에 담기</button>' +
      '<button class="btn" data-act="ask-edit">차단기 직접 고치기</button></div></div></div>';
  }

  function moreView() {
    var more = presetsBy(function (p) { return /^t\d/.test(p.id); });
    return nav('#/', '처음', '') + '<div class="page-head"><h1 class="title-1">자주 나가는 구성</h1><p class="secondary">최근 3년 많이 나간 순이에요. 누르면 내 견적에 담겨요.</p></div>' +
      '<div class="quick-grid">' + more.map(function (pr) { return quickCard(pr, false); }).join('') + '</div>' +
      '<div class="bottom-bar"><div class="inner"><div class="btn-row"><button class="btn primary" data-go="#/quote">내 견적 보기' + (q.panels.length ? ' (' + q.panels.length + ')' : '') + '</button></div></div></div>';
  }

  function historyView() {
    var all = loadHistory();
    var list = all.filter(function (h) { return histFilter === 'all' || (histFilter === 'order' ? h.kind === 'order' : h.kind !== 'order'); });
    var html = nav('#/', '처음', '') + '<div class="page-head"><h1 class="title-1">지난 견적</h1><p class="secondary">이 휴대폰에서 보낸 견적이에요.</p></div>' +
      '<div class="segmented" role="group" aria-label="보기" style="margin-bottom:16px">' + [['all', '전체'], ['order', '주문'], ['quote', '견적만']].map(function (f) {
        return '<button data-act="hist-filter" data-v="' + f[0] + '" aria-pressed="' + (histFilter === f[0]) + '">' + f[1] + '</button>'; }).join('') + '</div>';
    if (!list.length) html += '<div class="empty"><p class="headline" style="margin:0;color:var(--ink)">아직 보낸 견적이 없어요</p><p style="margin:4px 0 0">견적이나 주문을 보내면 여기에 모여서, 다음에 그대로 다시 담을 수 있어요.</p></div>';
    list.forEach(function (h) {
      var k = all.indexOf(h);
      var sum = (h.panels || []).map(function (p) { return p.name + ' ' + p.qty + '면'; }).join(' · ');
      html += '<div class="hist-card"><div class="top"><span class="d">' + fmtDate(h.at) + '</span><span class="st' + (h.kind === 'order' ? ' ok' : '') + '">' + (h.kind === 'order' ? '주문' : '견적') + '</span></div>' +
        '<span class="site">' + esc(h.site || '현장 이름 없음') + '</span><span class="sum">' + esc(sum) + '</span>' +
        '<div class="bot"><span class="amt num">' + (h.total ? won(h.total) : '') + '</span><button class="btn primary" data-act="hist-add" data-i="' + k + '">다시 담기</button></div></div>';
    });
    if (list.length) html += '<p class="footnote" style="margin-top:12px">다시 담으면 지금 단가로 새로 계산돼요. 지난 금액과 다를 수 있어요.</p>';
    return html;
  }

  function nav(backHash, backLabel, right) {
    return '<div class="nav"><button class="back" data-go="' + backHash + '">‹ ' + esc(backLabel) + '</button><span class="spacer"></span>' + (right || '') + '</div>';
  }

  function calcStatus() {
    if (calcState === 'network') return '<p class="status alert-text">연결이 원활하지 않아요. <button class="link-btn" data-act="recalc">다시 계산</button></p>';
    if (calcState === 'error') return '<p class="status alert-text">' + esc(calcError || '계산하지 못했어요.') + '</p>';
    return '';
  }

  function quickCard(pr, big) {
    var info = presetInfo(pr), price = quickPrices[pr.id];
    var parts = String(pr.label).split(' · ');
    if (!big && parts.length > 1) { info.box = parts[0].replace(/^소형\s*/, ''); info.main = parts[1].replace(/^메인\s*/, ''); }
    var title = big ? String(pr.label).replace(/^가설분전반\s*/, '') : '메인 ' + info.main;
    return '<button class="quick-card' + (big ? ' big' : '') + '" data-act="quick" data-id="' + esc(pr.id) + '" aria-label="' + esc(pr.label) + ' 판넬 추가">' +
      '<span class="q-main">' + esc(title) + '</span>' +
      '<span class="q-box">' + (big ? esc(info.box) + '<br>메인 ' + esc(info.main) : esc(info.box) + ' 함') + '</span>' +
      '<span class="q-price num">' + (price ? '약 ' + won(price) : price === null ? '견적 문의' : '&nbsp;') + '</span><span class="q-plus" aria-hidden="true">+</span></button>';
  }
  function quickView(title) {
    var sizes = sizePresets(), more = presetsBy(function (p) { return /^t\d/.test(p.id); });
    if (!sizes.length && !more.length) return '';
    var html = '';
    if (sizes.length) html += '<p class="group-title" style="margin-top:8px">' + (title || '가설분전반 · 누르면 바로 견적') + '</p><div class="quick-grid three">' +
      sizes.map(function (pr) { return quickCard(pr, true); }).join('') + '</div>';
    if (more.length) html += '<p class="group-title">다른 구성 · 최근 3년 많이 나간 순</p><div class="quick-grid">' +
      more.map(function (pr) { return quickCard(pr, false); }).join('') + '</div>';
    return html;
  }

  function quoteView() {
    var html = nav('#/', '처음', '') + '<div class="page-head"><h1 class="title-1">내 견적</h1></div>' + calcStatus();
    if (!q.panels.length) html += '<div class="empty"><p class="headline" style="margin:0;color:var(--ink)">아직 담은 판넬이 없어요</p><p style="margin:4px 0 0">처음 화면에서 직접 구성하거나 크기를 골라 주세요.</p></div>';
    q.panels.forEach(function (p, i) {
      var r = panelResult(i);
      var amount = !r ? (calcState === 'busy' ? BUSY : '') : r.unitAmount == null ? '<span class="badge alert">견적 문의</span>' : won(r.unitAmount * p.qty);
      html += '<div class="pcard"><button class="pc-main" data-go="#/panel/' + i + '"><span class="top"><span class="nm">' + esc(p.name) + '</span><span class="amount num">' + amount + '</span></span>' +
        '<span class="meta">' + (r && r.box ? esc(boxLabel(r.box)) + ' 함' + (r.beck ? ' (베크판)' : '') : '함 자동 추천') + (r && r.unitAmount != null ? ' · 1면 ' + won(r.unitAmount) : '') + '</span></button>' +
        '<div class="pc-bot"><button class="link-btn" data-go="#/panel/' + i + '">고치기 ›</button>' +
        '<button class="del-btn" data-act="del-panel" data-i="' + i + '" aria-label="' + esc(p.name) + ' 빼기">빼기</button>' + stepper('panel-qty', i, p.qty, 1) + '</div></div>';
    });
    if (q.panels.length < S.MAX_PANELS) html += '<button class="add-btn" data-go="#/">+ 판넬 더 넣기</button>';
    var total = result && calcState === 'idle' ? result.total : null;
    html += '<div class="bottom-bar"><div class="inner"><div class="sum"><span class="headline">총 금액</span>' +
      '<span class="total num">' + (calcState === 'busy' ? BUSY : total != null ? won(total) : '-') + '</span></div>' +
      '<p class="note">' + NOTICE + (result && result.hasInquiry ? ' 견적 문의 판넬은 총액에서 빠져 있어요.' : '') + '</p>' +
      '<div class="btn-row"><button class="btn" data-go="#/print"' + (q.panels.length ? '' : ' disabled') + '>견적서 받기</button>' +
      '<button class="btn primary" data-go="#/request/order"' + (q.panels.length ? '' : ' disabled') + '>주문하기</button></div></div></div>';
    return html;
  }

  function panelView(i) {
    var p = q.panels[i];
    if (!p) { go('#/quote'); return ''; }
    var r = panelResult(i);
    var items = p.items.slice().sort(function (a, b) { return parseAF(b) - parseAF(a); });
    var mainKey = items[0] && parseAF(items[0]) > 0 ? itemLabel(items[0]) : null;
    var html = nav('#/quote', '내 견적', '<button class="danger-btn" data-act="del-panel" data-i="' + i + '">삭제</button>') +
      '<div class="page-head"><input class="input title-2" style="font-weight:700" aria-label="판넬 이름" data-act="panel-name" data-i="' + i + '" value="' + esc(p.name) + '"></div>' +
      '<div class="list"><div class="row"><span class="grow label">면 수량</span>' + stepper('panel-qty', i, p.qty, 1) + '</div>' +
      (S.mainPoles(p.items) === 3 ? '<div class="row"><span class="grow label">전압 <span class="sub">메인 3P</span></span>' +
        '<span class="segmented" role="group" aria-label="전압" style="margin:0;flex:none;width:160px">' + ['380', '440'].map(function (v) {
          return '<button data-act="volt" data-i="' + i + '" data-v="' + v + '" aria-pressed="' + ((p.volt || '380') === v) + '">' + v + 'V</button>'; }).join('') +
        '</span></div>' : '') + '</div>';
    if (options && options.presets) {
      html += '<p class="group-title">자주 쓰는 구성으로 시작</p><div class="chips">' + options.presets.map(function (pr) {
        return '<button class="chip" data-act="preset" data-i="' + i + '" data-id="' + esc(pr.id) + '" aria-pressed="' + (p.presetId === pr.id) + '">' + esc(pr.label) + '</button>';
      }).join('') + '</div>';
    }
    html += '<p class="group-title">들어갈 품목</p><div class="list">';
    if (!items.length) html += '<div class="row secondary">차단기부터 넣어 주세요. 가장 큰 차단기가 메인이 됩니다.</div>';
    items.forEach(function (it) {
      var k = p.items.indexOf(it);
      html += '<div class="row"><span class="grow"><span class="label">' + esc(it.name) + '</span>' + (itemLabel(it) === mainKey ? '<span class="main-tag">메인</span>' : '') +
        '<span class="sub" style="display:block">' + esc(it.spec) + '</span></span>' +
        (S.isLamp(it) ? '<span class="badge">자동 1개</span>' : stepper('item-qty', i, it.qty, 0, 'data-k="' + k + '"')) + '</div>';
    });
    html += '</div><button class="add-btn" style="margin-top:12px" data-act="open-add" data-i="' + i + '">+ 품목 추가</button>' +
      '<p class="caption" style="margin:8px 4px 0">차단기는 KS 일반 차단기 기준이에요. LS 등 브랜드 지정은 <a href="tel:' + CO.tel + '">전화</a>나 <a href="mailto:' + CO.email + '">이메일</a>로 견적 받아요.</p>';
    if (r && r.suggest && r.suggest.length) {
      html += '<div class="notice-box">' + r.suggest.map(function (s) { return esc(itemLabel(s)); }).join(', ') +
        '이(가) 빠져 있어요. 보통 같이 들어갑니다.<br><button class="btn primary" style="width:auto;padding:0 18px" data-act="add-suggest" data-i="' + i + '">같이 넣기</button></div>';
    }
    html += '<p class="group-title">함(외함)</p>';
    if (calcState === 'busy') html += '<div class="list"><div class="row secondary">' + BUSY + '</div></div>';
    else if (r) {
      var auto = p.boxChoice === 'auto' || p.boxChoice === 'beck' || p.boxChoice === 'up';
      html += '<div class="list"><div class="row"><span class="grow"><span class="label">' + (r.box ? esc(boxLabel(r.box)) : '큰 함 — 견적 문의') + '</span>' +
        '<span class="sub" style="display:block">' + (p.boxChoice === 'up' ? '한 치수 크게' : auto ? '자동 추천' : '직접 고름') + ' · 필요 길이 ' + r.needMm + 'mm</span></span>' +
        '<button class="link-btn" data-act="open-box" data-i="' + i + '">바꾸기</button></div></div>';
      if (r.options && r.options.baseBox) {
        var upPick = p.boxChoice === 'up';
        html += '<p class="caption" style="margin:12px 4px 6px">같은 구성이라도 한 치수 큰 함을 쓰시는 분이 많아요. 골라 주세요.</p>' +
          '<button class="option" data-act="box-choice" data-i="' + i + '" data-v="auto" aria-pressed="' + !upPick + '"><span class="dot"></span><span class="grow"><span class="label">추천 함</span><span class="sub" style="display:block">' + esc(boxLabel(r.options.baseBox)) + ' · 딱 맞게</span></span><span class="headline num" style="white-space:nowrap">' + won(r.options.baseAmount) + '</span></button>' +
          '<button class="option" data-act="box-choice" data-i="' + i + '" data-v="up" aria-pressed="' + upPick + '"><span class="dot"></span><span class="grow"><span class="label">한 치수 큰 함</span><span class="sub" style="display:block">' + esc(boxLabel(r.options.upBox)) + ' · 배선 여유</span></span><span class="headline num" style="white-space:nowrap">' + won(r.options.upAmount) + '</span></button>';
      } else if (r.options) {
        var up = p.boxChoice === 'up';
        html += '<button class="option" data-act="box-choice" data-i="' + i + '" data-v="beck" aria-pressed="' + !up + '"><span class="dot"></span><span class="grow"><span class="label">작은 함 ' + esc(boxLabel(r.options.beckBox)) + ' + 베크판</span><span class="sub" style="display:block">더 저렴 · 메인을 위로 올려 달아요</span></span><span class="headline num">' + won(r.options.beckAmount) + '</span></button>' +
          '<button class="option" data-act="box-choice" data-i="' + i + '" data-v="up" aria-pressed="' + up + '"><span class="dot"></span><span class="grow"><span class="label">한 단계 큰 함 ' + esc(boxLabel(r.options.upBox)) + '</span><span class="sub" style="display:block">여유 있게 · 배선 공간 넉넉</span></span><span class="headline num">' + won(r.options.upAmount) + '</span></button>';
      }
      (r.flags || []).forEach(function (f) { html += '<p class="caption alert-text" style="margin:8px 4px 0">' + esc(f) + '</p>'; });
    } else html += calcStatus();
    var amount = r ? (r.unitAmount == null ? '견적 문의' : won(r.unitAmount)) : '-';
    html += '<div class="bottom-bar"><div class="inner"><div class="sum"><span class="headline">1면 예상 금액</span><span class="total num">' + (calcState === 'busy' ? BUSY : amount) + '</span></div>' +
      '<p class="note">' + NOTICE + '</p><div class="btn-row"><button class="btn primary" data-go="#/quote">완료</button></div></div></div>';
    return html;
  }

  function printView() {
    var d = new Date(), date = d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.';
    var html = '<div class="no-print">' + nav('#/quote', '내 견적', '<button class="btn primary" style="flex:none;min-height:44px" data-act="print">PDF 저장·인쇄</button>') + '</div>' +
      '<article class="doc"><header class="doc-head"><div class="doc-head-row"><div><h1 class="title-1">예상 견적서</h1><p class="secondary" style="margin:4px 0 0">' + date + ' · 가설분전반</p></div>' +
      '<div class="doc-brand"><img src="mark.png" alt="" width="40" height="40"><span><span class="headline" style="display:block">' + CO.name + '</span><span class="caption">' + CO.slogan + '</span></span></div></div>' +
      '<p class="doc-supplier"><strong>공급자</strong> ' + CO.name + ' (대표 ' + CO.ceo + ') · 사업자등록번호 ' + CO.bizNo + '<br>' + CO.addr + '<br>전화 ' + CO.telLabel + ' · 팩스 ' + CO.fax + ' · ' + CO.email + '</p></header>';
    html += '<table class="doc-table"><thead><tr><th>판넬</th><th>함</th><th class="r">면</th><th class="r">1면 금액</th><th class="r">합계</th></tr></thead><tbody>';
    q.panels.forEach(function (p, i) {
      var r = panelResult(i) || {};
      html += '<tr><td>' + esc(p.name) + '</td><td>' + esc(boxLabel(r.box)) + (r.beck ? ' 베크판' : '') + '</td><td class="r">' + p.qty + '</td><td class="r num">' +
        (r.unitAmount == null ? '문의' : won(r.unitAmount)) + '</td><td class="r num">' + (r.unitAmount == null ? '-' : won(r.unitAmount * p.qty)) + '</td></tr>';
    });
    html += '</tbody><tfoot><tr><td colspan="4">총 예상 금액 (부가세 별도)</td><td class="r num">' + (result ? won(result.total) : '-') + '</td></tr></tfoot></table>';
    q.panels.forEach(function (p, i) {
      var r = panelResult(i) || {};
      html += '<section class="doc-panel"><h2 class="title-2">' + esc(p.name) + ' <span class="secondary" style="font-size:15px">' + p.qty + '면 · 함 ' + esc(boxLabel(r.box)) + '</span></h2>' +
        '<table class="doc-table"><thead><tr><th>품명</th><th>규격</th><th class="r">수량</th></tr></thead><tbody>' +
        p.items.map(function (it) { return '<tr><td>' + esc(it.name) + '</td><td>' + esc(it.spec) + '</td><td class="r">' + it.qty + '</td></tr>'; }).join('') +
        '</tbody></table></section>';
    });
    html += '<p class="caption" style="margin-top:24px">' + NOTICE + ' 견적 유효기간 15일.</p>' +
      '<p class="caption">' + CO.name + ' · 수배전반 · 분전반 · 가설 조명 · 전기자재 · 문의 ' + CO.telLabel + '</p></article>';
    return html;
  }

  function requestView(kind) {
    var photo = kind === 'photo';
    var html = nav(photo ? '#/' : '#/quote', photo ? '처음' : '내 견적', '') +
      '<div class="page-head"><h1 class="title-1">' + (photo ? '사진·도면 견적 요청' : '견적 요청·주문') + '</h1>' +
      '<p class="secondary">' + (photo ? '도면이나 현장 사진을 보내 주시면 확인 후 연락드려요.' : (result ? '총 예상 금액 ' + won(result.total) + ' (부가세 별도)' : '')) + '</p></div>';
    if (!photo) {
      html += '<div class="segmented" role="group" aria-label="요청 종류" style="margin-bottom:16px">' +
        '<button data-act="kind" data-v="quote" aria-pressed="' + (kind === 'quote') + '">견적서 받기</button>' +
        '<button data-act="kind" data-v="order" aria-pressed="' + (kind === 'order') + '">바로 주문</button></div>';
    }
    function field(id, label, type, ph, required) {
      return '<div class="field"><label for="f-' + id + '">' + label + (required ? '' : ' <span class="secondary" style="font-weight:400">(선택)</span>') + '</label>' +
        (type === 'textarea' ? '<textarea class="input" id="f-' + id + '" data-f="' + id + '" placeholder="' + ph + '">' + esc(form[id]) + '</textarea>'
          : '<input class="input" id="f-' + id + '" data-f="' + id + '" type="' + type + '" placeholder="' + ph + '" value="' + esc(form[id]) + '"' + (type === 'tel' ? ' inputmode="tel" autocomplete="tel"' : '') + '>') + '</div>';
    }
    html += field('company', '회사 이름', 'text', '예: 대한전기', true) + field('name', '담당자', 'text', '예: 김반장', true) +
      field('phone', '연락처', 'tel', '010-0000-0000', true) + field('site', '현장 이름', 'text', '예: 파주 ○○ 신축', false) +
      field('due', '납품 희망일', 'text', '예: 12월 20일', false) + field('memo', '요청 사항', 'textarea', photo ? '판넬 개수, 함 재질 등 알고 계신 내용을 적어 주세요' : '추가로 필요한 것이 있으면 적어 주세요', false) +
      '<div class="hp" aria-hidden="true"><input tabindex="-1" autocomplete="off" data-f="hp" value=""></div>';
    if (photo) {
      html += '<div class="field"><label for="f-files">사진·도면 (최대 5장)</label><input id="f-files" type="file" accept="image/*,application/pdf" multiple data-act="files">' +
        '<div class="thumbs">' + files.map(function (f) { return f.preview ? '<img src="' + f.preview + '" alt="' + esc(f.name) + '">' : '<span class="caption">' + esc(f.name) + '</span>'; }).join('') + '</div></div>';
    }
    if (sendError) html += '<p class="status alert-text" role="alert">' + esc(sendError) + '</p>';
    html += '<div class="bottom-bar"><div class="inner"><p class="note">보내 주시면 영업일 기준 당일 연락드려요. 급하시면 ' + CO.telLabel + '</p><div class="btn-row">' +
      '<button class="btn primary" data-act="send" data-v="' + kind + '"' + (sendState === 'busy' ? ' disabled' : '') + '>' +
      (sendState === 'busy' ? '보내는 중…' : kind === 'order' ? '주문 보내기' : '요청 보내기') + '</button></div></div></div>';
    return html;
  }

  function doneView(id) {
    return '<section class="done"><div class="check" aria-hidden="true">✓</div><h1 class="title-1">잘 받았어요</h1>' +
      '<p class="secondary">접수번호 ' + esc(id || '') + '<br>확인 후 연락드릴게요.</p>' +
      '<div class="choice" style="margin-top:32px"><button class="big-btn" data-go="#/"><strong>처음으로</strong></button></div></section>';
  }

  // ---------- 시트 ----------
  function lsNote() {
    return '<div class="notice-box ls-note">차단기 단가는 <strong>KS 일반 차단기</strong> 기준이에요.<br>LS 등 브랜드 지정은 전화나 이메일로 따로 견적을 받아요.<br>' +
      '<a href="tel:' + CO.tel + '">☎︎ ' + CO.telLabel + '</a> · <a href="mailto:' + CO.email + '?subject=' + encodeURIComponent('[브랜드 차단기 견적 문의]') + '">✉︎ ' + CO.email + '</a></div>';
  }

  function sheetView() {
    if (!sheet) return '';
    var p = q.panels[sheet.panel];
    var body = '';
    if (sheet.type === 'add') {
      var g = GROUPS.filter(function (x) { return x.id === sheet.group; })[0];
      body += '<div class="segmented" role="group" aria-label="품목 종류">' + GROUPS.map(function (x) {
        return '<button data-act="sheet-group" data-v="' + x.id + '" aria-pressed="' + (x.id === g.id) + '">' + x.label + '</button>'; }).join('') + '</div>';
      if (g.poles) body += '<div class="segmented" role="group" aria-label="극수">' + ['2P', '3P', '4P'].map(function (v) {
        return '<button data-act="sheet-poles" data-v="' + v + '" aria-pressed="' + (sheet.poles === v) + '">' + v + '</button>'; }).join('') + '</div>';
      var list = (options ? options.items : []).filter(function (it) {
        return g.groups.indexOf(it.group) >= 0 && (!g.poles || it.spec.indexOf(sheet.poles + ' ') === 0);
      }).sort(function (a, b) {
        var na = (a.spec.match(/\d+/g) || []).map(Number), nb = (b.spec.match(/\d+/g) || []).map(Number);
        for (var k = 0; k < Math.max(na.length, nb.length); k++) { if ((na[k] || 0) !== (nb[k] || 0)) return (na[k] || 0) - (nb[k] || 0); }
        return a.name < b.name ? -1 : 1;
      });
      body += '<div class="list">' + list.map(function (it) {
        var have = p.items.filter(function (x) { return x.name === it.name && x.spec === it.spec; })[0];
        return '<button class="row row-btn" data-act="sheet-add" data-name="' + esc(it.name) + '" data-spec="' + esc(it.spec) + '"><span class="grow"><span class="label">' + esc(it.spec || it.name) + '</span>' +
          (it.spec ? '<span class="sub" style="display:block">' + esc(it.name) + '</span>' : '') + '</span>' + (have ? '<span class="badge num">' + have.qty + '개</span>' : '<span class="secondary">+ 추가</span>') + '</button>';
      }).join('') + '</div>';
      if (g.poles) body += lsNote();
      return wrapSheet('품목 추가', body);
    }
    if (sheet.type === 'box') {
      body += '<div class="list"><button class="row row-btn" data-act="pick-box" data-v="auto"><span class="grow label">자동 추천</span>' + (/^(auto|beck|up)$/.test(p.boxChoice) ? '<span class="badge">선택됨</span>' : '') + '</button>' +
        (options ? options.boxes : []).map(function (b) {
          return '<button class="row row-btn" data-act="pick-box" data-v="' + esc(b.spec) + '"><span class="grow"><span class="label">' + esc(b.spec.replace(/\*/g, '×')) + '</span><span class="sub" style="display:block">' + esc(b.name) + '</span></span>' +
            (p.boxChoice === b.spec ? '<span class="badge">선택됨</span>' : '') + '</button>';
        }).join('') + '</div>';
      return wrapSheet('함 고르기', body);
    }
    return '';
  }
  function wrapSheet(title, body) {
    return '<div class="sheet-backdrop" data-act="close-sheet"><div class="sheet" role="dialog" aria-modal="true" aria-label="' + title + '">' +
      '<div class="sheet-head"><span class="title-2">' + title + '</span><button class="link-btn" data-act="close-sheet">완료</button></div>' +
      '<div class="sheet-body">' + body + '</div></div></div>';
  }

  // ---------- 그리기 ----------
  function render() {
    var r = route(), html;
    if (r[0] === 'quote') html = quoteView();
    else if (r[0] === 'panel') html = panelView(Number(r[1]));
    else if (r[0] === 'print') html = printView();
    else if (r[0] === 'request') html = requestView(r[1] || 'quote');
    else if (r[0] === 'done') html = doneView(r[1]);
    else if (r[0] === 'size') html = sizeView(r[1]);
    else if (r[0] === 'more') html = moreView();
    else if (r[0] === 'ask') html = askView(r[1] || '1');
    else if (r[0] === 'history') html = historyView();
    else html = homeView();
    var active = document.activeElement, keep = active && active.dataset && (active.dataset.f || (active.dataset.act === 'panel-name' && 'panel-name'));
    var sel = active && active.selectionStart;
    app.innerHTML = html;
    sheetRoot.innerHTML = sheetView() + (toast ? '<div class="toast" role="status">' + esc(toast) + '</div>' : '');
    if (keep) {
      var el = app.querySelector(keep === 'panel-name' ? '[data-act="panel-name"]' : '[data-f="' + keep + '"]');
      if (el) { el.focus(); try { el.setSelectionRange(sel, sel); } catch (e) {} }
    }
  }

  // ---------- 동작 ----------
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-go],[data-act]');
    if (!t) return;
    if (t.dataset.go) { go(t.dataset.go); return; }
    var a = t.dataset.act, i = Number(t.dataset.i);
    if (a === 'close-sheet') { if (e.target === t || t.tagName === 'BUTTON') { sheet = null; render(); } return; }
    if (a === 'start') { scheduleCalc(); go('#/quote'); }
    else if (a === 'size-qty') { sizeQty = Math.max(1, Math.min(99, sizeQty + Number(t.dataset.d))); render(); }
    else if (a === 'size-add' || a === 'size-edit') {
      var sp = quickPresets().filter(function (x) { return x.id === t.dataset.id; })[0];
      var sn = sp ? S.addPanel(q, { name: sp.label, qty: sizeQty }) : -1;
      if (sn >= 0) { S.applyPreset(q, sn, sp); sizeQty = 1; changed(); go(a === 'size-edit' ? '#/panel/' + sn : '#/quote'); }
      else if (sp) showToast('판넬은 ' + S.MAX_PANELS + '개까지 넣을 수 있어요');
    }
    else if (a === 'ask-set') { ask[t.dataset.k] = t.dataset.k === 'main' ? Number(t.dataset.v) : t.dataset.v; render(); }
    else if (a === 'ask-cnt') { ask[t.dataset.k] = Math.max(0, Math.min(30, ask[t.dataset.k] + Number(t.dataset.d))); render(); }
    else if (a === 'ask-add' || a === 'ask-edit') {
      var ap = askPanel(), an = S.addPanel(q, { name: ap.name, qty: 1 });
      if (an >= 0) { q.panels[an].items = ap.items; q.panels[an].boxChoice = ap.boxChoice; if (ask.phase === '3') q.panels[an].volt = '380'; changed(); go(a === 'ask-edit' ? '#/panel/' + an : '#/quote'); }
      else showToast('판넬은 ' + S.MAX_PANELS + '개까지 넣을 수 있어요');
    }
    else if (a === 'hist-filter') { histFilter = t.dataset.v; render(); }
    else if (a === 'hist-add') {
      var he = loadHistory()[i], added = 0;
      (he && he.panels || []).forEach(function (hp) {
        if (q.panels.length >= S.MAX_PANELS) return;
        var hn = S.addPanel(q, { name: hp.name, qty: hp.qty });
        q.panels[hn].items = (hp.items || []).map(function (it) { return { name: it.name, spec: it.spec, qty: it.qty }; });
        q.panels[hn].boxChoice = hp.boxChoice || 'auto'; if (hp.volt) q.panels[hn].volt = hp.volt;
        if (hp.presetId) { q.panels[hn].presetId = hp.presetId; }
        added++;
      });
      if (added) { showToast('지난 견적을 담았어요'); changed(); go('#/quote'); }
    }
    else if (a === 'quick') {
      var qp = quickPresets().filter(function (x) { return x.id === t.dataset.id; })[0];
      var qn = qp ? S.addPanel(q, { name: String(qp.label).replace(/^소형\s*/, ''), qty: 1 }) : -1;
      if (qn >= 0) { S.applyPreset(q, qn, qp); showToast('추가했어요 · 판넬을 누르면 고칠 수 있어요'); changed(); }
      else if (qp) showToast('판넬은 ' + S.MAX_PANELS + '개까지 넣을 수 있어요');
    }
    else if (a === 'photo') { files = []; sendError = ''; go('#/request/photo'); }
    else if (a === 'add-panel') { var n = S.addPanel(q, { name: '판넬 ' + (q.panels.length + 1), qty: 1 }); if (n >= 0) { persist(); go('#/panel/' + n); } }
    else if (a === 'del-panel') { if (confirmDelete()) { S.removePanel(q, i); showToast('내 견적에서 뺐어요'); changed(); go('#/quote'); } }
    else if (a === 'panel-qty') { S.setPanelQty(q, i, q.panels[i].qty + Number(t.dataset.d)); changed(); }
    else if (a === 'item-qty') { var it = q.panels[i].items[Number(t.dataset.k)]; S.setItemQty(q, i, it, it.qty + Number(t.dataset.d)); changed(); }
    else if (a === 'preset') { var pr = options.presets.filter(function (x) { return x.id === t.dataset.id; })[0]; S.applyPreset(q, i, pr); changed(); }
    else if (a === 'open-add') { sheet = { type: 'add', panel: i, group: 'mccb', poles: '4P' }; render(); }
    else if (a === 'open-box') { sheet = { type: 'box', panel: i }; render(); }
    else if (a === 'sheet-group') { sheet.group = t.dataset.v; render(); }
    else if (a === 'sheet-poles') { sheet.poles = t.dataset.v; render(); }
    else if (a === 'sheet-add') {
      var p = q.panels[sheet.panel], key = { name: t.dataset.name, spec: t.dataset.spec };
      var have = p.items.filter(function (x) { return x.name === key.name && x.spec === key.spec; })[0];
      S.setItemQty(q, sheet.panel, key, (have ? have.qty : 0) + 1); changed();
    }
    else if (a === 'pick-box') { S.setBoxChoice(q, sheet.panel, t.dataset.v); sheet = null; changed(); }
    else if (a === 'volt') { S.setVolt(q, i, t.dataset.v); changed(); }
    else if (a === 'box-choice') { S.setBoxChoice(q, i, t.dataset.v); changed(); }
    else if (a === 'add-suggest') { var r = panelResult(i); if (r) { S.addSuggested(q, i, r.suggest); changed(); } }
    else if (a === 'recalc') { scheduleCalc(); render(); }
    else if (a === 'print') { window.print(); }
    else if (a === 'kind') { go('#/request/' + t.dataset.v); }
    else if (a === 'send') { submit(t.dataset.v); }
  });

  function confirmDelete() { return window.confirm ? window.confirm('이 판넬을 내 견적에서 뺄까요?') : true; }

  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.dataset.f) { form[t.dataset.f] = t.value; return; }
    if (t.dataset.act === 'panel-name') { S.setPanelName(q, Number(t.dataset.i), t.value); persist(); }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.dataset.act === 'panel-name') render();
    if (t.dataset.act === 'files') {
      var list = Array.prototype.slice.call(t.files || []);
      sendError = RQ.checkFiles(list.map(function (f) { return { size: Math.min(f.size, 1.6e6) }; })) || '';
      if (sendError) { render(); return; }
      Promise.all(list.map(RQ.shrinkImage)).then(function (out) {
        files = out; sendError = RQ.checkFiles(out) || ''; render();
      });
    }
  });

  function submit(kind) {
    var err = RQ.validateCustomer(form);
    if (err) { sendError = err; render(); return; }
    if (kind === 'photo' && !files.length && !form.memo.trim()) { sendError = '사진이나 요청 사항을 넣어 주세요.'; render(); return; }
    sendError = ''; sendState = 'busy'; render();
    var payload = RQ.buildRequest(kind, { company: form.company, name: form.name, phone: form.phone, site: form.site, due: form.due, memo: form.memo },
      kind === 'photo' ? null : S.toRequest(q), files.map(function (f) { return { name: f.name, mime: f.mime, b64: f.b64 }; }), form.hp);
    send(payload).then(function (r) {
      if (r === null) return;
      sendState = '';
      if (r && r.ok) {
        try { localStorage.setItem('hone-customer', JSON.stringify({ company: form.company, name: form.name, phone: form.phone })); } catch (e) {}
        if (kind !== 'photo') saveHistory({ id: r.id || '', at: Date.now(), kind: kind, site: form.site || form.company, total: result ? result.total : null,
          panels: q.panels.map(function (pp) { return JSON.parse(JSON.stringify(pp)); }) });
        files = []; go('#/done/' + (r.id || ''));
      } else { sendError = r && r.error === 'network' ? '연결이 원활하지 않아요. 잠시 후 다시 눌러 주세요. 입력하신 내용은 그대로 있어요.' : (r && r.error) || '보내지 못했어요.'; render(); }
    });
  }

  // 품목 없이 비어 있는 판넬은 그 판넬 화면을 벗어나면 지운다 (직접 구성하기 눌렀다가 그냥 나간 경우)
  function dropEmptyPanels(keep) {
    var before = q.panels.length;
    q.panels = q.panels.filter(function (p, k) { return k === keep || p.items.length > 0; });
    if (q.panels.length !== before) { persist(); scheduleCalc(); }
  }
  dropEmptyPanels(route()[0] === 'panel' ? Number(route()[1]) : -1);
  window.addEventListener('hashchange', function () {
    sheet = null; sendError = ''; if (route()[0] !== 'size') sizeQty = 1;
    var r = route(); dropEmptyPanels(r[0] === 'panel' ? Number(r[1]) : -1);
    render(); window.scrollTo(0, 0);
  });
  API.getOptions().then(function (o) { if (o && o.ok) { options = o; render(); loadQuickPrices(); } });
  scheduleCalc();
  render();
})();
