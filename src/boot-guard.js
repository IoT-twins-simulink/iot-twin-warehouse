/* 早期错误钩子：在任何场景模块加载前挂上，异常直接显示在载入页，避免静默白屏。
 * 单独成模块是为了让 index.html 不再需要内联脚本（配合 Tauri 严格 CSP）。 */
(function () {
  function show(msg, color) {
    var el = document.getElementById('loadingStep');
    if (el) {
      el.textContent = msg;
      el.style.color = color;
    }
    if (window.console) console.error(msg);
  }

  window.addEventListener('error', function (e) {
    show('脚本错误：' + (e.message || '未知') + ' @ ' +
      String(e.filename || '').split('/').pop() + ':' + (e.lineno || 0), '#ff9a3c');
  });

  window.addEventListener('unhandledrejection', function (e) {
    show('异步错误：' + (e.reason && e.reason.message ? e.reason.message : e.reason), '#ff9a3c');
  });
})();
