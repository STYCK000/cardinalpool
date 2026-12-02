// Pre-paint theme initializer — loaded as an external script so strict CSP (script-src 'self') passes with zero violations.
(function () {
  try {
    var pref = localStorage.getItem('cardiride-theme');
    if (pref !== 'light' && pref !== 'dark' && pref !== 'system') pref = 'dark';
    var dark =
      pref === 'dark' ||
      (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var root = document.documentElement;
    root.classList.toggle('dark', dark);
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
    root.style.colorScheme = dark ? 'dark' : 'light';
    var meta = document.getElementById('theme-color');
    if (meta) meta.setAttribute('content', dark ? '#000000' : '#F2F2F7');
  } catch (e) {}
})();
