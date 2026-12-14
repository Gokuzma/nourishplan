// The appearance chosen in The Fine Print, put on before the first paint (light unless chosen).
// A file of its own, not written into the page, so the site's content-security-policy can allow scripts from this site only.
try {
  var choice = localStorage.getItem('theme-choice');
  var dark = choice === 'dark' || (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
} catch (e) {
  document.documentElement.classList.remove('dark');
}

// The tab icon follows the computer's light or dark setting, as the browser's tab bar does (not the app's own
// choice above): dark green on a light bar, light sage on a dark one. The light one's address matches index.html.
try {
  var darkBar = window.matchMedia('(prefers-color-scheme: dark)');
  var showTabIcon = function () {
    var icon = document.querySelector('link[rel="icon"][type="image/png"]');
    if (icon) icon.href = darkBar.matches ? '/favicon-dark.png?v=1' : '/favicon.png?v=5';
  };
  showTabIcon();
  darkBar.addEventListener('change', showTabIcon);
} catch (e) {
  // leave the icon index.html names
}
