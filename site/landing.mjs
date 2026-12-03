import { animate as play } from './assets/motion-mini.mjs';

const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const playing = new Map();
function accent(element, frames, duration, delay = 0) {
  if (!motion.matches) return;
  playing.get(element)?.cancel();
  const clip = play(element, frames, { duration, delay, ease: [.2, .75, .2, 1] });
  playing.set(element, clip);
  clip.finished.then(() => {
    if (playing.get(element) !== clip) return;
    playing.delete(element);
    // Mini commits its final keyframe inline. Return ownership to the stylesheet.
    for (const key of Object.keys(frames)) element.style.removeProperty(key);
  }, () => {});
}
motion.addEventListener('change', () => {
  if (!motion.matches) {
    for (const clip of playing.values()) clip.cancel();
    playing.clear();
  }
});

for (const group of document.querySelectorAll('[data-tabs]')) {
  const list = group.querySelector('.tablist');
  const tabs = [...list.querySelectorAll('button')];
  const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));
  let active = -1;

  function select(index, { focus = false, animate = true } = {}) {
    if (index !== active) {
      for (const [i, tab] of tabs.entries()) {
        const selected = i === index;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
        panels[i].hidden = !selected;
      }
      const stage = tabs[index].dataset.stage;
      if (stage) group.dataset.stage = stage;
      if (stage && animate) {
        const direction = index > active ? 1 : -1;
        accent(panels[index].querySelector('.case-copy'), { transform: [`translateX(${direction * 12}px)`, 'none'], opacity: [.7, 1] }, .23);
        accent(panels[index].querySelector('.case-art'), { transform: [`translateX(${direction * 20}px) scale(.98)`, 'none'], opacity: [.65, 1] }, .34, .035);
      }
      active = index;
    }
    if (focus) tabs[active].focus({ preventScroll: true });
  }

  list.setAttribute('role', 'tablist');
  for (const [i, tab] of tabs.entries()) {
    tab.setAttribute('role', 'tab');
    tab.addEventListener('click', () => select(i));
    panels[i].setAttribute('role', 'tabpanel');
    panels[i].setAttribute('aria-labelledby', tab.id);
    panels[i].tabIndex = 0;
  }

  list.addEventListener('keydown', event => {
    let next;
    switch (event.key) {
      case 'ArrowLeft': next = (active - 1 + tabs.length) % tabs.length; break;
      case 'ArrowRight': next = (active + 1) % tabs.length; break;
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    select(next, { focus: true });
  });

  for (const button of group.querySelectorAll('[data-go]')) {
    const target = tabs.findIndex(tab => tab.id === button.dataset.go);
    button.addEventListener('click', () => select(target, { focus: true }));
    button.hidden = false;
  }
  select(0, { animate: false });
  group.setAttribute('data-enhanced', '');
  list.hidden = false;

  const trace = tabs.findIndex(tab => tab.dataset.stage === 'trace');
  if (trace !== -1) {
    function openLayer(hash, focus = false) {
      const layer = document.getElementById(hash.slice(1));
      if (!layer?.matches('details[name=request-layer]')) return;
      select(trace, { animate: focus });
      layer.open = true;
      if (focus) layer.querySelector('summary').focus({ preventScroll: true });
      layer.scrollIntoView({ block: 'nearest' });
    }

    for (const link of document.querySelectorAll('[data-trace]')) {
      link.addEventListener('click', event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (location.hash !== link.hash) history.pushState(null, '', link.hash);
        openLayer(link.hash, true);
      });
    }
    window.addEventListener('hashchange', () => openLayer(location.hash));
    openLayer(location.hash);
  }
}

if (navigator.clipboard?.writeText) {
  for (const panel of document.querySelectorAll('[data-command]')) {
    const copy = panel.querySelector('.copy');
    const command = panel.querySelector('code');
    const status = panel.querySelector('[role=status]');
    copy.hidden = false;
    copy.addEventListener('click', async () => {
      status.textContent = '';
      try {
        await navigator.clipboard.writeText(command.textContent);
        status.textContent = 'Command copied.';
      } catch {
        status.textContent = 'Couldn’t copy. Select the command to copy it manually.';
      }
    });
  }
}

if ('IntersectionObserver' in window && matchMedia('(prefers-reduced-motion: no-preference)').matches) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('arrive');
      observer.unobserve(entry.target);
    }
  }, { threshold: .14 });
  for (const section of document.querySelectorAll('#backend-bug, #incident, #workbench, #setup')) {
    [...section.querySelectorAll('[data-reveal]')].forEach((element, index) => {
      element.style.setProperty('--delay', `${index % 3 * 65}ms`);
      observer.observe(element);
    });
  }
}
