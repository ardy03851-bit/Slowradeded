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

import('./main.js')
  .then(() => splash?.classList.add('done'))
  .catch(fail);
