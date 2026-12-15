// Entry point: load the app lazily so a missing CDN or WebGL problem shows a friendly message.
const splash = document.getElementById('splash');

function fail(err) {
  console.error(err);
  if (!splash) return;
  splash.classList.add('error');
  splash.querySelector('.splash-title').textContent = 'Could not start the 3D Modeling Bench';
  splash.querySelector('.splash-msg').textContent =
    'This app needs WebGL and an internet connection to load its 3D libraries. ' +
    `Details: ${err?.message || err}`;
}

const msg = document.getElementById('splashMsg');
const bar = document.getElementById('splashBar');
const step = (text, pct) => { if (msg) msg.textContent = text; if (bar) bar.style.width = pct + '%'; };
step('Loading 3D libraries…', 25);

import('./main.js')
  .then(() => { step('Ready', 100); setTimeout(() => splash?.classList.add('done'), 120); })
  .catch(fail);
