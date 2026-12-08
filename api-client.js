// 서버(앱스 스크립트) 호출. 실패해도 예외 대신 {ok:false, error}를 돌려준다.
(function (root) {
  function base() { return (root.HONE_CONFIG && root.HONE_CONFIG.API_URL) || ''; }
  function call(method, query, body) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 15000);
    var opt = { method: method, redirect: 'follow', signal: ctrl ? ctrl.signal : undefined };
    if (body) { opt.body = JSON.stringify(body); opt.headers = { 'Content-Type': 'text/plain;charset=utf-8' }; }
    return fetch(base() + (query || ''), opt)
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, error: 'network' }; })
      .finally(function () { clearTimeout(timer); });
  }
  root.HoneApi = {
    getOptions: function () { return call('GET', '?action=options'); },
    quote: function (panels) { return call('POST', '', { action: 'quote', panels: panels }); },
    sendRequest: function (payload) { return call('POST', '', Object.assign({ action: 'request' }, payload)); }
  };
})(window);
