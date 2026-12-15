// Tiny toast for the Studio window, matching the bench's glass pill.
let wrap = null;
let timer = 0;

export function toast(message, ms = 2400) {
  if (!wrap) {
    wrap = document.getElementById('studioToast');
    if (!wrap) return;
  }
  wrap.textContent = message;
  wrap.classList.add('show');
  clearTimeout(timer);
  timer = setTimeout(() => wrap.classList.remove('show'), ms);
}

export function initToast() {
  wrap = document.getElementById('studioToast');
}
