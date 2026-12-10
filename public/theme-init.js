// The appearance chosen in The Fine Print, put on before the first paint (light unless chosen).
// A file of its own, not written into the page, so the site's content-security-policy can allow scripts from this site only.
try {
  var choice = localStorage.getItem('theme-choice');
  var dark = choice === 'dark' || (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
} catch (e) {
  document.documentElement.classList.remove('dark');
}
