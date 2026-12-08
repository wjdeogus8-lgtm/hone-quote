// 견적 요청·주문·사진 접수 도우미 (화면과 분리). 브라우저 전역 HoneRequest, Node module.exports.
(function (root) {
  var MAX_FILES = 5, MAX_BYTES = 8 * 1024 * 1024;

  function digits(s) { return String(s || '').replace(/\D/g, ''); }

  function validateCustomer(c) {
    if (!c || !String(c.company || '').trim()) return '회사 이름을 넣어 주세요.';
    if (!String(c.name || '').trim()) return '담당자 이름을 넣어 주세요.';
    var d = digits(c.phone);
    if (d.length < 9 || d.length > 11) return '연락처를 확인해 주세요. (예: 010-1234-5678)';
    return null;
  }

  function buildRequest(kind, customer, quoteReq, files, hp) {
    return { kind: kind, customer: customer, panels: (quoteReq && quoteReq.panels) || [], files: files || [], hp: hp || '' };
  }

  function createSender(sendFn) {
    var busy = false;
    return function (payload) {
      if (busy) return Promise.resolve(null);
      busy = true;
      return Promise.resolve(sendFn(payload)).finally(function () { busy = false; });
    };
  }

  function checkFiles(files) {
    if (files.length > MAX_FILES) return '사진은 5장까지 보낼 수 있어요.';
    var total = files.reduce(function (s, f) { return s + (f.size || 0); }, 0);
    if (total > MAX_BYTES) return '사진 용량이 8MB를 넘어요. 몇 장 빼 주세요.';
    return null;
  }

  // 브라우저 전용: 사진을 긴 변 1600px JPEG로 줄여 {name, mime, b64, size}
  function shrinkImage(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\//.test(file.type)) {
        var fr = new FileReader();
        fr.onload = function () { var b = String(fr.result).split(',')[1]; resolve({ name: file.name, mime: file.type, b64: b, size: file.size }); };
        fr.onerror = reject; fr.readAsDataURL(file); return;
      }
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var s = Math.min(1, 1600 / Math.max(img.width, img.height));
        var c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        var data = c.toDataURL('image/jpeg', 0.82), b64 = data.split(',')[1];
        resolve({ name: file.name.replace(/\.\w+$/, '') + '.jpg', mime: 'image/jpeg', b64: b64, size: Math.round(b64.length * 0.75), preview: data });
      };
      img.onerror = reject; img.src = url;
    });
  }

  var api = { validateCustomer: validateCustomer, buildRequest: buildRequest, createSender: createSender, checkFiles: checkFiles, shrinkImage: shrinkImage };
  if (typeof module !== 'undefined') module.exports = api; else root.HoneRequest = api;
})(typeof window !== 'undefined' ? window : globalThis);
