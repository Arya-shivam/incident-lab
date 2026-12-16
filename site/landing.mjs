import { broken, fixed } from './trace-data.mjs';

// Only hide content for entrances once this script is running.
document.documentElement.classList.add('js');

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const wait = ms => new Promise(resolve => setTimeout(resolve, calm ? 0 : ms));
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const span = (value, from, to) => clamp((value - from) / (to - from));
const number = value => Math.round(value).toLocaleString('en-US');

function whenSeen(element, run, rootMargin = '0px 0px -12% 0px') {
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    run();
  }, { rootMargin });
  observer.observe(element);
}
function count(element, to, ms) {
  if (calm) { element.textContent = number(to); return Promise.resolve(); }
  const start = performance.now();
  return new Promise(resolve => requestAnimationFrame(function tick(now) {
    const at = clamp((now - start) / ms);
    element.textContent = number(to * (1 - (1 - at) ** 3));
    if (at < 1) requestAnimationFrame(tick); else resolve();
  }));
}

/* Entrances */
for (const line of $$('.hero h1 .line')) {
  line.innerHTML = line.textContent.split(' ').map(word => `<span class="word-in"><span>${word}</span></span>`).join(' ');
}
$$('.word-in > span').forEach((word, i) => word.style.setProperty('--i', i));
for (const group of $$('.faq, .builds, .foot-grid, .bench-top')) {
  $$('[data-enter]', group).forEach((item, i) => item.style.setProperty('--i', i));
}
$$('.board li').forEach((item, i) => item.style.setProperty('--i', i));
for (const item of $$('[data-enter], .board, .fork')) whenSeen(item, () => item.classList.add('in'));

/* Nav: hides on the way down, returns on the way up, and takes its tone from what is under it. */
const nav = $('.nav');
{
  const button = $('.nav-menu');
  const panel = $('.nav-panel');
  const toggle = open => {
    button.setAttribute('aria-expanded', String(open));
    panel.classList.toggle('open', open);
    panel.inert = !open;
  };
  button.hidden = false;
  button.addEventListener('click', () => toggle(button.getAttribute('aria-expanded') !== 'true'));
  panel.addEventListener('click', () => toggle(false));
  addEventListener('keydown', event => {
    if (event.key !== 'Escape' || panel.inert) return;
    toggle(false);
    button.focus();
  });
  document.addEventListener('pointerdown', event => { if (!nav.contains(event.target)) toggle(false); });
  nav.addEventListener('focusin', () => nav.classList.remove('tucked'));
}

/* Scroll: one loop drives the tilting frames, the drifting cards, the flood and the nav. */
{
  const tilts = [[$('.work-scene'), $('.work-frame'), .82, .3], [$('.bench-stage'), $('.window'), .95, .45]];
  const arts = $$('.art');
  const scene = $('.scene');
  const stage = $('.scene-stage');
  const [night, day, dusk, lead, key] = ['.scene-night', '.day', '.dusk', '.scene-lead', '.scene-key'].map(name => $(name));
  const dark = $$('[data-dark]');
  if (!calm) scene.classList.add('live');
  let last = scrollY, flood = -1, frame = 0;

  function update() {
    frame = 0;
    const height = innerHeight;
    if (!calm) {
      for (const [box, target, from, to] of tilts) {
        target.style.setProperty('--tilt', (1 - span(-box.getBoundingClientRect().top, -height * from, -height * to)).toFixed(4));
      }
      for (const art of arts) {
        const box = art.getBoundingClientRect();
        if (box.bottom > 0 && box.top < height) art.style.setProperty('--drift', clamp((box.top + box.height / 2 - height / 2) / height, -1, 1).toFixed(4));
      }
      const box = scene.getBoundingClientRect();
      // Starts while the section is still arriving, so the light is on the horizon when it pins.
      const goal = span(-box.top, -height * .35, box.height - height);
      if (goal !== flood) paintFlood(goal);
      flood = goal;
    }
    // While it is pinned the flood sets its own tone; everywhere else a dark section does.
    const inScene = scene.getBoundingClientRect();
    const overScene = inScene.top <= 43 && inScene.bottom >= 43;
    const light = overScene ? !calm && flood < .42 : !dark.some(item => {
      const box = item.getBoundingClientRect();
      return box.top <= 43 && box.bottom - (item.classList.contains('hero-top') ? box.height * .22 : 0) >= 43;
    });
    nav.classList.toggle('on-light', light);
    const open = $('.nav-menu').getAttribute('aria-expanded') === 'true';
    if (Math.abs(scrollY - last) > 6) {
      nav.classList.toggle('tucked', scrollY > last && scrollY > 320 && !open);
      last = scrollY;
    }
  }
  function paintFlood(p) {
    const rise = span(p, .04, .5), fall = span(p, .58, .9);
    day.style.transform = `translateY(${(1 - rise) * 20}%) scale(${.4 + rise * .97})`;
    day.style.opacity = p < .55 ? 1 : 0;
    night.style.opacity = p < .55 ? 0 : 1;
    dusk.style.opacity = p < .55 ? 0 : 1 - span(fall, .75, 1);
    dusk.style.transform = `translateY(${fall * 52}%) scale(${1.55 - fall * .75})`;
    const shown = span(p, .16, .36), gone = span(p, .56, .68);
    key.style.opacity = shown;
    key.style.filter = shown < 1 ? `blur(${(1 - shown) * 14}px)` : '';
    key.style.transform = `translateY(${(-.42 * span(p, .62, .86)).toFixed(3)}em) scale(${.94 + shown * .06})`;
    lead.style.opacity = 1 - gone;
    lead.style.filter = gone > 0 && gone < 1 ? `blur(${gone * 12}px)` : '';
    lead.style.transform = `translateY(${-gone * 27}px) scale(${1 - gone * .05})`;
    stage.dataset.tone = p < .42 ? 'light' : 'dark';
  }
  const request = () => { frame ||= requestAnimationFrame(update); };
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', request);
  update();
}

/* Tabs: one sliding chip, arrow keys, and a wipe between the hero's screens. */
for (const group of $$('[data-tabs]')) {
  const tabs = $$('[aria-controls]', group);
  const list = tabs[0].parentElement;
  const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));
  const wipes = group.classList.contains('work');
  const slide = document.createElement('span');
  slide.className = 'chip-slide';
  slide.innerHTML = '<i></i>';
  let current = -1;

  function place() {
    const tab = tabs[current];
    const right = list.clientWidth - tab.offsetLeft - tab.offsetWidth;
    slide.firstChild.style.clipPath = `inset(${tab.offsetTop}px ${right}px ${list.clientHeight - tab.offsetTop - tab.offsetHeight}px ${tab.offsetLeft}px round 10px)`;
  }
  function select(index, focus) {
    if (focus) tabs[index].focus();
    if (index === current) return;
    const turn = index > current ? 'next' : 'back';
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      const panel = panels[i];
      if (!wipes) { panel.hidden = i !== index; return; }
      panel.inert = i !== index;
      if (current < 0) { if (i === index) panel.dataset.state = 'on'; return; }
      delete panel.dataset.state;
      delete panel.dataset.turn;
      if (i === index || i === current) {
        panel.dataset.state = i === index ? 'on' : 'off';
        panel.dataset.turn = turn;
      }
    });
    const first = current < 0;
    current = index;
    place();
    if (wipes && !first) panels[index].dispatchEvent(new Event('opened'));
  }

  list.prepend(slide);
  list.hidden = false;
  list.setAttribute('role', 'tablist');
  group.setAttribute('data-enhanced', '');
  tabs.forEach((tab, i) => {
    tab.setAttribute('role', 'tab');
    tab.addEventListener('click', () => select(i));
    panels[i].setAttribute('role', 'tabpanel');
    panels[i].setAttribute('aria-labelledby', tab.id);
  });
  list.addEventListener('keydown', event => {
    const at = tabs.indexOf(document.activeElement);
    const next = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select((next + tabs.length) % tabs.length, true);
  });
  select(0);
  new ResizeObserver(place).observe(list);
}
$$('.shot-keys').forEach(keys => { keys.hidden = false; });

/* Copy buttons */
for (const button of $$('[data-copy]')) {
  const status = $('[role=status]', button);
  let timer;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
      button.classList.add('copied');
      status.textContent = 'Copied';
    } catch {
      getSelection().selectAllChildren($('code', button));
      status.textContent = 'Couldn’t copy. The command is selected.';
    }
    clearTimeout(timer);
    timer = setTimeout(() => { button.classList.remove('copied'); status.textContent = ''; }, 1800);
  });
}

/* Price bug: the same read and write paths as labs/stale-price-cache/starter. */
{
  const shot = $('#shot-price');
  const log = $('.price-log');
  const packet = $('.packet');
  const node = Object.fromEntries($$('[data-node]', shot).map(group => [group.dataset.node, group]));
  const money = cents => '$' + (cents / 100).toFixed(2);
  const paths = { cache: [[150, 125], [270, 125], [396, 52]], db: [[150, 125], [270, 125], [396, 198]] };
  let db = 2150, cache = 1999, shown = 1999, turn = 0, touched = false;

  function paint() {
    const put = (name, value, empty) => {
      $('.val', node[name]).textContent = value === null ? empty : money(value);
      node[name].classList.toggle('empty', value === null);
    };
    put('db', db);
    put('cache', cache, 'empty');
    put('shopper', shown, 'no price yet');
    node.cache.classList.toggle('stale', cache !== null && cache !== db);
    node.shopper.classList.toggle('stale', shown !== null && shown !== db);
    $('.map').setAttribute('aria-label', `The shopper sees ${shown === null ? 'no price yet' : money(shown)}. Redis holds ${cache === null ? 'nothing' : money(cache)}. PostgreSQL holds ${money(db)}.`);
  }
  async function travel(to, back) {
    if (calm) return;
    const points = back ? [...paths[to]].reverse() : paths[to];
    await packet.animate(points.map(([x, y]) => ({ transform: `translate(${x}px, ${y}px)`, opacity: 1 })), { duration: 420, easing: 'ease-in-out' }).finished;
  }
  async function send(kind) {
    const mine = ++turn;
    const stale = () => mine !== turn;
    if (kind === 'reset') {
      db = 1999; cache = null; shown = null;
      log.replaceChildren();
      return paint();
    }
    const place = kind === 'get' && cache !== null ? 'cache' : 'db';
    await travel(place);
    if (stale()) return;
    if (kind === 'patch') db = 2150;
    const price = place === 'cache' ? cache : db;
    if (kind === 'get') cache = price;
    paint();
    await travel(place, true);
    if (stale()) return;
    if (kind === 'get') shown = price;
    paint();
    const line = document.createElement('li');
    if (price !== db) line.className = 'bad';
    for (const text of [`${kind.toUpperCase()} /products/sku-one`, '200', money(price)]) {
      line.append(Object.assign(document.createElement('span'), { textContent: text }));
    }
    log.append(line);
    while (log.children.length > 3) log.firstChild.remove();
  }
  $('.shot-keys', shot).addEventListener('click', event => {
    const kind = event.target.closest('[data-req]')?.dataset.req;
    if (!kind) return;
    touched = true;
    send(kind);
  });
  paint();
  if (!calm) {
    send('reset');
    whenSeen($('.map'), async () => {
      await wait(500);
      for (const kind of ['get', 'patch', 'get']) {
        if (touched) return;
        await send(kind);
        await wait(500);
      }
    }, '0px 0px -30% 0px');
  }
}

/* Search race: the delays and documents of labs/stale-search-results/starter, at a third of the speed. */
{
  const shot = $('#shot-search');
  const query = $('[data-query]', shot);
  const status = $('[data-search-status]', shot);
  const results = $('[data-results]', shot);
  const all = [['Node HTTP service handbook', 'Backend'], ['Incident notebook', 'Operations'], ['Network debugging checklist', 'Operations'], ['Postgres query planning', 'Database'], ['Redis cache invalidation', 'Caching']];
  let turn = 0;
  function show(items, total, text) {
    results.innerHTML = items.map(([title, kind], i) => `<li style="--i:${i}">${title}<span>${kind}</span></li>`).join('');
    status.innerHTML = total === null ? text : `${total} ${total === 1 ? 'result' : 'results'} for “${text}”`;
  }
  async function race() {
    const mine = ++turn;
    const grow = (name, ms) => calm || $(`[data-lane=${name}]`, shot).animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: ms, fill: 'backwards' });
    query.textContent = 'n';
    show([], null, 'Searching “n”…');
    grow('slow', 1950);
    if (!calm) $('[data-lane=fast]', shot).animate([{ opacity: 0 }, { opacity: 0 }], { duration: 300 });
    await wait(300);
    if (mine !== turn) return;
    query.textContent = 'node';
    show([], null, 'Searching “node”…');
    grow('fast', 240);
    await wait(240);
    if (mine !== turn) return;
    show(all.slice(0, 1), 1, 'node');
    await wait(1410);
    if (mine !== turn) return;
    show(all, 8, 'n');
    status.innerHTML = `<b class="hot">${status.innerHTML}</b>`;
  }
  $('[data-race]', shot).addEventListener('click', race);
  shot.addEventListener('opened', race);
}

/* Cluster: what you see first in labs/kubernetes-service-routing. */
{
  const shot = $('#shot-cluster');
  const log = $('.cluster-log', shot);
  const wires = $$('.wire b', shot);
  const hop = name => $(`[data-hop=${name}]`, shot);
  let turn = 0;
  async function ask(name) {
    const mine = ++turn;
    const pod = name === 'pod';
    $$('.hop', shot).forEach(item => item.classList.remove('pass', 'fail'));
    log.innerHTML = `<p>GET http://${pod ? '$POD_IP:3000/' : 'practice:8080/'}</p><p>Waiting…</p>`;
    const hops = pod ? wires : wires.slice(0, 1);
    for (const dot of hops) {
      if (!calm) await dot.animate([{ left: 0, opacity: 1 }, { left: 'calc(100% - 11px)', opacity: 1 }], { duration: 380, easing: 'ease-in-out' }).finished;
      if (mine !== turn) return;
    }
    if (!pod) await wait(1100);
    if (mine !== turn) return;
    hop(name).classList.add(pod ? 'pass' : 'fail');
    log.lastChild.className = pod ? 'good' : 'hot';
    log.lastChild.textContent = pod ? '200 {"service":"practice"}' : 'No answer after 3 seconds';
  }
  shot.addEventListener('click', event => {
    const name = event.target.closest('[data-ask]')?.dataset.ask;
    if (name) ask(name);
  });
  shot.addEventListener('opened', () => ask('service'));
}

/* Slow query: 480 × 250 pixels, one for each of the lab's 120,000 rows. Customer 42 owns every thousandth. */
{
  const shot = $('#shot-query');
  const canvas = $('.rows', shot);
  const context = canvas.getContext('2d');
  const [read, returned] = [$('[data-read]', shot), $('[data-returned]', shot)];
  const total = 120000;
  const mine = Array.from({ length: 120 }, (_, i) => i * 1000 + 41);
  const layer = (low, high, mark) => {
    const copy = Object.assign(document.createElement('canvas'), { width: 480, height: 250 });
    const pen = copy.getContext('2d');
    const image = pen.createImageData(480, 250);
    for (let row = 0; row < total; row++) {
      const grain = Math.abs(Math.sin(row * 12.9898) * 43758.5453) % 1;
      for (let c = 0; c < 3; c++) image.data[row * 4 + c] = low[c] + (high[c] - low[c]) * grain ** 2;
      image.data[row * 4 + 3] = 255;
    }
    pen.putImageData(image, 0, 0);
    pen.fillStyle = mark;
    for (const row of mine) pen.fillRect(row % 480 - 1, Math.floor(row / 480) - 1, 3, 3);
    return copy;
  };
  const unread = layer([30, 14, 7], [74, 34, 16], '#9a6a50');
  const done = layer([122, 35, 6], [255, 91, 20], '#fff6ef');
  let frame = 0;
  function draw(rows) {
    const line = Math.floor(rows / 480);
    context.drawImage(unread, 0, 0);
    if (line) context.drawImage(done, 0, 0, 480, line, 0, 0, 480, line);
    if (rows < total) { context.fillStyle = '#ffe2cc'; context.fillRect(0, line, 480, 2); }
  }
  function scan() {
    cancelAnimationFrame(frame);
    if (calm) return;
    const start = performance.now();
    returned.textContent = '0';
    frame = requestAnimationFrame(function tick(now) {
      const at = clamp((now - start) / 2200);
      draw(total * at);
      read.textContent = number(total * at);
      if (at < 1) frame = requestAnimationFrame(tick);
      else returned.textContent = '20';
    });
  }
  draw(total);
  $('[data-scan]', shot).addEventListener('click', scan);
  shot.addEventListener('opened', scan);
}

/* Feature cards and the workbench act out their story once, when they arrive. */
for (const story of $$('[data-story]')) {
  const typed = $('[data-type]', story);
  const command = typed?.textContent;
  const steps = $$('[data-step]', story);
  const counts = $$('[data-count]', story);
  $$('.bars i', story).forEach((bar, i) => bar.style.setProperty('--i', i));
  if (!calm) { if (typed) typed.textContent = ''; counts.forEach(item => { item.dataset.count = item.textContent; item.textContent = '0'; }); }
  whenSeen(story, async () => {
    story.classList.add('seen');
    if (calm) { steps.forEach(step => step.classList.add('show', 'on')); return; }
    counts.forEach(item => count(item, +item.dataset.count, 1100));
    await wait(500);
    for (const letter of command ?? '') { typed.textContent += letter; await wait(34); }
    if (story.classList.contains('peach')) {
      for (const step of steps) { step.classList.add('show'); await wait(110); }
      await wait(500);
    } else if ($('.swap', story)) await wait(900);
    for (const step of steps) { step.classList.add('show', 'on'); await wait(420); }
  }, '0px 0px -30% 0px');
}

/* Incident: every request in the recorded run, drawn on its own row. */
for (const screen of $$('[data-trace]')) {
  const rows = { broken, fixed }[screen.dataset.trace];
  const svg = $('.trace-plot', screen);
  const status = $('.trace-read', screen);
  const summary = status.innerHTML;
  const x = ms => ms / 1200 * 636 + 2;
  const sends = row => (row.length - 1) / 2;
  svg.innerHTML = [0, 300, 600, 900, 1200].map(ms => `<line class="grid-line" x1="${x(ms)}" x2="${x(ms)}" y1="0" y2="384"/>`).join('')
    + '<g class="trace-rows">' + rows.map((row, i) => {
      const y = (i + .5) * 6.4;
      const bars = Array.from({ length: sends(row) }, (_, s) => {
        const won = row[0] && s === sends(row) - 1;
        return `<line class="send${won ? '' : ' lost'}" x1="${x(row[1 + s * 2]) + (s ? 1.5 : 0)}" x2="${x(row[2 + s * 2])}" y1="${y}" y2="${y}"/>`;
      }).join('');
      const end = x(row.at(-1));
      return `<g class="trace-row">${bars}${row[0] ? `<circle class="end" cx="${end}" cy="${y}" r="2.6"/>` : `<rect class="end lost" x="${end - 2.5}" y="${y - 2.5}" width="5" height="5"/>`}</g>`;
    }).join('') + '</g><line class="playhead" y1="0" y2="384"/><rect class="hit" width="640" height="384"/>';
  const groups = $$('.trace-row', svg);

  // Plays at half speed, so the two runs take visibly different time to finish.
  function play() {
    const end = Math.max(...rows.map(row => row.at(-1)));
    const timing = { duration: end * 2, easing: 'linear' };
    $('.trace-rows', svg).animate([{ clipPath: 'inset(0 640px 0 0)' }, { clipPath: `inset(0 ${636 - x(end)}px 0 0)` }], timing);
    $('.playhead', svg).animate([{ opacity: 1, transform: 'translateX(2px)' }, { opacity: 1, transform: `translateX(${x(end)}px)` }], timing);
  }
  svg.addEventListener('pointerenter', () => status.setAttribute('aria-live', 'off'));
  svg.addEventListener('pointermove', event => {
    const box = svg.getBoundingClientRect();
    const i = clamp(Math.floor((event.clientY - box.top) / box.height * rows.length), 0, rows.length - 1);
    const row = rows[i];
    svg.classList.add('picking');
    groups.forEach((group, n) => group.classList.toggle('on', n === i));
    status.innerHTML = `<b class="${row[0] ? '' : 'hot'}">Checkout ${i + 1} ${row[0] ? 'confirmed' : 'gave up'}</b> <span>${row.at(-1) - row[1]} ms, sent ${sends(row) === 1 ? 'once' : sends(row) + ' times'}</span>`;
  });
  svg.addEventListener('pointerleave', () => {
    svg.classList.remove('picking');
    status.innerHTML = summary;
    status.removeAttribute('aria-live');
  });
  if (calm) continue;
  const button = $('.play', screen);
  button.hidden = false;
  button.addEventListener('click', play);
  whenSeen(svg, play, '0px 0px -25% 0px');
}

/* Footer wordmark: letters rise in turn, then lift towards the pointer. */
{
  const word = $('.word');
  word.innerHTML = [...word.textContent].map((letter, i) => `<span aria-hidden="true" style="--i:${i}">${letter}</span>`).join('');
  whenSeen(word, async () => {
    word.classList.add('in');
    await wait(1000);
    word.classList.add('ready');
  }, '0px');
  if (!calm) {
    const letters = [...word.children];
    word.addEventListener('pointermove', event => letters.forEach(letter => {
      const box = letter.getBoundingClientRect();
      letter.style.setProperty('--lift', clamp(1 - Math.abs(event.clientX - box.left - box.width / 2) / (box.height * .8)).toFixed(3));
    }));
    word.addEventListener('pointerleave', () => letters.forEach(letter => letter.style.setProperty('--lift', 0)));
  }
}
