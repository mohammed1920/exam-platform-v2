/* Mizan central loading system — logo animation and promise-based readiness. */
(function () {
  'use strict';
  const INITIAL_MIN_MS = 1250;
  const SECTION_MIN_MS = 380;
  const FADE_MS = 260;
  let overlay = null;
  let activeTasks = 0;
  let initialActive = false;
  let initialStartedAt = 0;
  let hideTimer = null;

  function ensureOverlay() {
    if (overlay && overlay.isConnected) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'mizan-loading-overlay';
    overlay.className = 'mizan-loading-overlay';
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');
    overlay.setAttribute('aria-busy', 'true');
    overlay.innerHTML = `
      <div class="mizan-loading-panel">
        <svg class="mizan-loading-mark" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          <path pathLength="1" d="M50 18V84"/>
          <path pathLength="1" d="M34 86H66"/>
          <path pathLength="1" d="M20 30H80"/>
          <path pathLength="1" d="M20 30L8 58M20 30L32 58M8 58H32Q20 72 8 58"/>
          <path pathLength="1" d="M80 30L68 58M80 30L92 58M68 58H92Q80 72 68 58"/>
          <circle cx="50" cy="12" r="3"/>
        </svg>
        <span class="mizan-loading-name">ميزان</span>
        <p class="mizan-loading-message">جارٍ تجهيز المحتوى...</p>
      </div>`;
    document.body.appendChild(overlay);
    return overlay;
  }

  function show(kind, message) {
    const el = ensureOverlay();
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    el.classList.remove('is-hiding', 'is-initial', 'is-section');
    el.classList.add('is-visible', kind);
    el.querySelector('.mizan-loading-message').textContent = message || 'جارٍ تحميل المحتوى...';
    el.setAttribute('aria-label', message || 'جارٍ تحميل المحتوى');
    el.setAttribute('aria-busy', 'true');
    document.documentElement.classList.toggle('mizan-loading-locked', kind === 'is-initial');
  }

  function hide() {
    if (activeTasks > 0 || initialActive || !overlay) return;
    document.documentElement.classList.remove('mizan-loading-locked');
    overlay.setAttribute('aria-busy', 'false');
    overlay.classList.remove('is-initial', 'is-section');
    overlay.classList.add('is-hiding');
    hideTimer = setTimeout(() => {
      if (activeTasks === 0 && !initialActive && overlay) {
        overlay.classList.remove('is-visible', 'is-hiding');
        overlay.removeAttribute('aria-label');
      }
      hideTimer = null;
    }, FADE_MS);
  }

  function beginInitial() {
    if (initialActive) return async function () {};
    initialActive = true;
    initialStartedAt = performance.now();
    show('is-initial', 'جارٍ تجهيز منصة ميزان...');
    let finished = false;
    return async function finishInitial() {
      if (finished) return;
      finished = true;
      const remaining = INITIAL_MIN_MS - (performance.now() - initialStartedAt);
      if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
      initialActive = false;
      hide();
    };
  }

  function track(task, options) {
    const settings = options || {};
    const startedAt = performance.now();
    activeTasks += 1;
    show('is-section', settings.label || 'جارٍ تحميل المحتوى...');
    const execute = typeof task === 'function' ? task : () => task;
    return Promise.resolve().then(execute).finally(async () => {
      const remaining = SECTION_MIN_MS - (performance.now() - startedAt);
      if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
      activeTasks = Math.max(0, activeTasks - 1);
      hide();
    });
  }

  window.MizanLoading = Object.freeze({ beginInitial, track });
})();
