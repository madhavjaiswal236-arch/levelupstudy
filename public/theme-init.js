(function () {
  try {
    var theme = localStorage.getItem('theme');
    document.documentElement.classList.toggle(
      'dark',
      theme === 'dark' ||
        (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches),
    );
  } catch (e) {}
})();
