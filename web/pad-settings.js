let editingPadLayout = false;
(() => {
  const settings = document.querySelector('.pad-settings');
  const slider = document.getElementById('pad-transparency');
  const percent = document.getElementById('pad-percent');
  const pad = document.querySelector('.pad');
  const storageKey = 'bs2.padTransparency';
  const menu = document.getElementById('menu-items');
  const menuToggle = document.getElementById('menu-toggle');
  const tools = document.getElementById('layout-tools');
  const edit = document.getElementById('edit-layout');
  const dpad = pad.querySelector('.directions');
  const selector = '.directions, .actions button';
  const controls = [...pad.querySelectorAll(selector)];
  const layoutKey = 'bs2.padLayout.v1';
  const positions = {};
  let drag = null;

  function closePanels() {
    for (const panel of menu.querySelectorAll('details[open]')) panel.open = false;
  }
  function hideMenu(hidden) {
    if (hidden) closePanels();
    menu.hidden = hidden;
    menuToggle.textContent = hidden ? 'Show menu' : 'Hide menu';
    menuToggle.setAttribute('aria-expanded', String(!hidden));
  }
  menuToggle.addEventListener('click', event => {
    hideMenu(!menu.hidden);
    try { localStorage.setItem('bs2.menuHidden', String(menu.hidden)); } catch {}
    if (document.body.classList.contains('playing') && event.detail > 0) {
      document.getElementById('screen').focus({preventScroll: true});
    }
  });

  // Store fractions of the distance a control can travel inside the game screen.
  function place(control, x, y) {
    x = Math.max(0, Math.min(1, x));
    y = Math.max(0, Math.min(1, y));
    positions[control.dataset.key || 'dpad'] = [x, y];
    control.style.setProperty('--pad-x', x);
    control.style.setProperty('--pad-y', y);
    control.classList.add('placed');
  }
  function moveTo(control, left, top) {
    const area = pad.getBoundingClientRect();
    place(control,
      (left - area.left) / Math.max(1, area.width - control.offsetWidth),
      (top - area.top) / Math.max(1, area.height - control.offsetHeight));
  }
  try {
    hideMenu(localStorage.getItem('bs2.menuHidden') === 'true');
    const saved = JSON.parse(localStorage.getItem(layoutKey));
    for (const control of controls) {
      const xy = saved?.[control.dataset.key || 'dpad'];
      if (Array.isArray(xy) && xy.length === 2 && xy.every(Number.isFinite)) place(control, ...xy);
    }
  } catch { /* Defaults remain usable without storage. */ }

  function endDrag(event) {
    if (!drag || (event && event.pointerId !== drag.id)) return;
    const {control, id} = drag;
    drag = null;
    control.classList.remove('moving');
    if (pad.hasPointerCapture(id)) pad.releasePointerCapture(id);
  }
  // Keep the browser from treating a drag as a swipe and consuming the next tap.
  function preventTouchGesture(event) { event.preventDefault(); }
  function setEditing(enabled) {
    endDrag();
    editingPadLayout = enabled;
    document.body.classList.toggle('editing-pad', enabled);
    tools.hidden = !enabled;
    dpad.tabIndex = enabled ? 0 : -1;
    for (const button of dpad.querySelectorAll('button')) button.tabIndex = enabled ? -1 : 0;
    const playing = document.body.classList.contains('playing');
    if (enabled) {
      pad.addEventListener('touchstart', preventTouchGesture, {passive: false});
      closePanels();
      if (playing) { pauseTick(); releaseControls(); }
      dpad.focus({preventScroll: true});
    } else {
      pad.removeEventListener('touchstart', preventTouchGesture);
      try { localStorage.setItem(layoutKey, JSON.stringify(positions)); } catch {}
      if (playing) {
        releaseControls();
        document.getElementById('screen').focus({preventScroll: true});
        scheduleTick();
      } else {
        settings.open = true;
        edit.focus({preventScroll: true});
      }
    }
  }
  edit.addEventListener('click', () => setEditing(true));
  document.getElementById('layout-done').addEventListener('click', () => setEditing(false));
  document.getElementById('layout-reset').addEventListener('click', () => {
    endDrag();
    for (const control of controls) {
      delete positions[control.dataset.key || 'dpad'];
      control.classList.remove('placed');
      control.style.removeProperty('--pad-x');
      control.style.removeProperty('--pad-y');
    }
  });
  pad.addEventListener('pointerdown', event => {
    if (!editingPadLayout) return;
    // Intercept the press before the game's D-pad or action handler receives it.
    event.stopPropagation();
    const control = event.target.closest(selector);
    if (!control || drag || event.button !== 0) return;
    event.preventDefault();
    const rect = control.getBoundingClientRect();
    drag = {control, id: event.pointerId, dx: event.clientX - rect.left, dy: event.clientY - rect.top};
    pad.setPointerCapture(event.pointerId);
    control.classList.add('moving');
    control.focus({preventScroll: true});
  }, true);
  pad.addEventListener('pointermove', event => {
    if (drag?.id === event.pointerId) moveTo(drag.control, event.clientX - drag.dx, event.clientY - drag.dy);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(name, endDrag);
  window.addEventListener('blur', () => endDrag());
  const arrows = {ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8]};
  pad.addEventListener('keydown', event => {
    if (!editingPadLayout) return;
    const control = event.target.closest(selector), delta = arrows[event.key];
    if (!control || !delta) return;
    event.preventDefault();
    const rect = control.getBoundingClientRect();
    moveTo(control, rect.left + delta[0], rect.top + delta[1]);
  });
  document.addEventListener('keydown', event => {
    if (editingPadLayout && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setEditing(false);
    }
  });

  function update(save) {
    const value = Number(slider.value);
    pad.style.opacity = String(1 - value / 100);
    percent.textContent = value + '%';
    if (save) {
      try { localStorage.setItem(storageKey, slider.value); } catch { /* Session only. */ }
    }
  }

  try {
    const saved = localStorage.getItem(storageKey);
    if (saved !== null && /^(?:100|[1-9]?[0-9])$/.test(saved)) slider.value = saved;
  } catch { /* Use the default. */ }
  update(false);
  settings.addEventListener('toggle', () => {
    document.body.classList.toggle('preview-pad', settings.open);
    if (!editingPadLayout && !settings.open && document.body.classList.contains('playing') && settings.contains(document.activeElement)) {
      document.getElementById('screen').focus({preventScroll: true});
    }
  });
  slider.addEventListener('input', () => update(true));
  slider.addEventListener('change', () => update(true));
  for (const [id, step] of [['pad-clearer', -10], ['pad-fainter', 10]]) {
    document.getElementById(id).onclick = () => {
      slider.value = String(Math.min(100, Math.max(0, Number(slider.value) + step)));
      update(true);
    };
  }
})();
