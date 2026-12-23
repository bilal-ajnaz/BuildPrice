// The sample job is the app's own (Analysis.sample), and the prices follow the app's rules
// (Analysis.swift and JobDocument.swift): markup goes on paint and materials only, unit prices are
// rounded to cents before multiplying, and paint is rounded up to whole gallons per surface.
const TAX = 8;
const COVERAGE = 350;
const JOB = [
  { id: 'move', name: 'Move furniture, mask and cover floors', kind: 'labour', qty: 1.5, unit: 'hr' },
  { id: 'fill', name: 'Fill and sand wall cracks', kind: 'labour', qty: 2, unit: 'hr' },
  { id: 'walls', name: 'Paint living room walls', kind: 'area', qty: 420, coats: 2, unit: 'sq ft' },
  { id: 'ceiling', name: 'Paint ceiling', kind: 'area', qty: 180, coats: 1, unit: 'sq ft' },
  { id: 'paintWalls', name: 'Paint for walls', kind: 'paint', qty: Math.ceil(840 / COVERAGE), unit: 'gal' },
  { id: 'paintCeiling', name: 'Paint for ceiling', kind: 'paint', qty: Math.ceil(180 / COVERAGE), unit: 'gal' },
  { id: 'sheets', name: 'Masking tape and drop sheets', kind: 'material', qty: 1, unit: 'set' },
];

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const cents = (value) => Math.round((value + 1e-9) * 100) / 100;
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const money = (value) => dollars.format(value);

const rates = { labour: 55, area: 1.25, paint: 48, markup: 20, sheets: null };
const state = { priced: false, checked: false, kind: 'Estimate' };

// ---- Pricing ----

function price() {
  const markup = 1 + rates.markup / 100;
  const unit = {
    labour: cents(rates.labour), area: cents(rates.area), paint: cents(rates.paint * markup),
    material: rates.sheets === null ? null : cents(rates.sheets * markup),
  };
  const lines = JOB.map((line) => {
    const each = unit[line.kind];
    return { ...line, each, amount: each === null ? null : cents(line.qty * (line.coats ?? 1) * each) };
  });
  const subtotal = cents(lines.reduce((sum, line) => sum + (line.amount ?? 0), 0));
  const tax = cents(subtotal * TAX / 100);
  return { lines, subtotal, tax, total: cents(subtotal + tax), open: lines.filter((line) => line.amount === null).length };
}

const quantity = (line) => `${line.qty} ${line.unit}${line.coats > 1 ? `, ${line.coats} coats` : ''}`;

// ---- The total runs to its new value, as it does in the app ----

const dock = $('[data-dock]');
const dockTotal = $('[data-dock-total]');
let shownTotal = 0;
let counting = 0;

function runTotal(target) {
  cancelAnimationFrame(counting);
  if (calm.matches) { shownTotal = target; dockTotal.textContent = money(target); pullDock(); return; }
  const from = shownTotal;
  const start = performance.now();
  const frame = (now) => {
    const x = Math.min(Math.max((now - start) / 500, 0), 1);
    shownTotal = from + (target - from) * (1 - (1 - x) ** 3);
    dockTotal.textContent = money(shownTotal);
    pullDock();
    if (x < 1) counting = requestAnimationFrame(frame);
  };
  counting = requestAnimationFrame(frame);
}

// A higher total pulls the marks along, and so does scrolling. 48px is one full set of marks.
const dockMarks = $('[data-pull]');
function pullDock() {
  if (calm.matches) return;
  dockMarks.style.transform = `translateX(${-((Math.sqrt(shownTotal) * 8 + scrollY * 0.18) % 48)}px)`;
}
let queued = false;
addEventListener('scroll', () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; pullDock(); });
}, { passive: true });

// ---- Drawing everything that depends on a price ----

const el = {
  rows: $('[data-rows]'), subtotal: $('[data-subtotal]'), tax: $('[data-tax]'), total: $('[data-total]'),
  draft: $('[data-draft]'), check: $('[data-check]'), print: $('[data-print]'), invoice: $('[data-invoice]'), help: $('[data-help]'),
  kind: $('[data-kind]'), date: $('[data-date]'), terms: $('[data-terms]'), sheet: $('[data-sheet]'), dockLabel: $('[data-dock-label]'),
};
const ESTIMATE_TERMS = el.terms.textContent;

function render() {
  const job = price();
  const longest = Math.max(...job.lines.map((line) => line.amount ?? 0), 0.01);

  for (const line of job.lines) {
    const row = $(`[data-line="${line.id}"]`);
    row.style.setProperty('--share', line.amount === null ? 0 : Math.max(line.amount / longest, 0.008));
    const amount = $('.line__amount', row);
    amount.textContent = line.amount === null ? '' : money(line.amount);
    if (line.id === 'sheets') {
      row.classList.toggle('line--open', line.amount === null);
      amount.hidden = line.amount === null;
    }
  }

  el.rows.replaceChildren(...job.lines.filter((line) => line.amount !== null).map((line) => {
    const row = document.createElement('tr');
    row.append(...[line.name, quantity(line), money(line.each), money(line.amount)].map((text) => {
      const cell = document.createElement('td');
      cell.textContent = text;
      return cell;
    }));
    return row;
  }));
  el.subtotal.textContent = money(job.subtotal);
  el.tax.textContent = money(job.tax);
  el.total.textContent = money(job.total);

  const isInvoice = state.kind === 'Invoice';
  el.kind.textContent = state.kind;
  el.sheet.setAttribute('aria-label', `Sample ${state.kind.toLowerCase()}`);
  el.date.textContent = isInvoice ? `Due ${longDate(14)}` : longDate(0);
  el.terms.textContent = isInvoice ? 'For estimate 1001.' : ESTIMATE_TERMS;
  el.draft.classList.toggle('is-off', state.checked);

  el.check.hidden = state.checked;
  el.check.disabled = job.open > 0;
  el.print.hidden = !state.checked;
  el.invoice.hidden = !state.checked || isInvoice;
  showHelp(job, isInvoice);

  el.dockLabel.textContent = !state.priced ? 'Sizes only, no prices yet'
    : job.open ? 'Total so far' : state.checked ? `${state.kind} checked` : 'Total, still a draft';
  runTotal(state.priced ? job.total : 0);
}

function showHelp(job, isInvoice) {
  let text = '';
  if (job.open) text = 'open';
  else if (state.checked) text = 'In the app, this is where you share it. Nothing is sent until you do.';
  else if (isInvoice) text = 'Same lines, same prices, due in 14 days. Check it like the estimate.';
  if (el.help.dataset.text === text) return;
  el.help.dataset.text = text;
  if (text !== 'open') { el.help.textContent = text; return; }
  const link = document.createElement('a');
  link.href = '#lines';
  link.textContent = 'Add a price';
  link.addEventListener('click', (event) => {
    event.preventDefault();
    const input = $('#r-sheets');
    input.focus({ preventScroll: true });
    input.scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
  });
  el.help.replaceChildren(link, ' to the drop sheets first. One line is still open.');
}

function longDate(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

// Any change to a checked estimate makes it a draft again, as in the app.
function changed() {
  state.checked = false;
  render();
}

// ---- The tapes you drag ----

const parse = (text) => {
  const value = Number.parseFloat(text.replace(/[^\d.]/g, ''));
  return Number.isFinite(value) ? value : 0;
};

for (const row of $$('[data-rate]')) {
  const key = row.dataset.rate;
  const step = Number(row.dataset.unit);
  const marks = Math.round(Number(row.dataset.max) / step);
  const spacing = Number(row.dataset.spacing);
  const input = $('input', row);
  const tape = $('.rate__tape', row);
  const tidy = (value) => (step < 1 && value % 1 ? value.toFixed(2) : String(cents(value)));

  const strip = document.createElement('div');
  strip.className = 'rate__strip';
  const scale = document.createElement('div');
  scale.className = 'rate__scale';
  scale.style.width = `${marks * spacing}px`;
  scale.style.setProperty('--s', `${spacing}px`);
  for (let mark = 0; mark <= marks; mark += 10) {
    const label = document.createElement('span');
    label.textContent = tidy(mark * step);
    label.style.left = `${mark * spacing}px`;
    scale.append(label);
  }
  strip.append(scale);
  tape.append(strip);

  // The field is as wide as its number, so the $ and % stay next to it.
  const fit = () => input.style.setProperty('--n', Math.max(input.value.length, 1));
  fit();

  // While the page moves the tape itself, its scroll events must not change the price.
  let following = true;
  let settle = 0;
  let held = false;
  const follow = (smooth) => {
    following = true;
    const left = Math.min(rates[key] / step, marks) * spacing;
    tape.scrollTo({ left, behavior: smooth && !calm.matches ? 'smooth' : 'instant' });
    clearTimeout(settle);
    // The tape must never rest on a different number than the price.
    settle = setTimeout(() => {
      if (Math.abs(tape.scrollLeft - left) > 1 && smooth) follow(false);
      else following = false;
    }, smooth ? 600 : 80);
  };
  // Line the tape up with the nearest mark, but only once nobody is holding it: a finger can pause halfway.
  const rest = () => {
    clearTimeout(settle);
    settle = setTimeout(() => { if (!drag && !held) follow(true); }, 140);
  };
  const set = (value, moveTape) => {
    rates[key] = Math.min(Math.max(cents(value), 0), 100000);
    if (document.activeElement !== input) input.value = tidy(rates[key]);
    fit();
    if (moveTape) follow(true);
    changed();
  };

  tape.addEventListener('scroll', () => {
    if (following) return;
    const mark = Math.min(Math.max(Math.round(tape.scrollLeft / spacing), 0), marks);
    if (cents(mark * step) !== rates[key]) set(mark * step, false);
    rest();
  }, { passive: true });
  tape.addEventListener('touchstart', () => { held = true; }, { passive: true });
  for (const type of ['touchend', 'touchcancel']) {
    tape.addEventListener(type, (event) => { held = event.touches.length > 0; rest(); }, { passive: true });
  }
  for (const type of ['pointerdown', 'touchstart', 'wheel']) {
    tape.addEventListener(type, () => { following = false; clearTimeout(settle); if (document.activeElement === input) input.blur(); }, { passive: true });
  }

  // Touch and trackpads scroll the tape by themselves. A mouse needs to be able to grab it.
  let drag = null;
  tape.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button) return;
    drag = { x: event.clientX, left: tape.scrollLeft };
    tape.setPointerCapture(event.pointerId);
    tape.classList.add('is-dragged');
  });
  tape.addEventListener('pointermove', (event) => { if (drag) tape.scrollLeft = drag.left - (event.clientX - drag.x); });
  const letGo = () => { if (!drag) return; drag = null; tape.classList.remove('is-dragged'); follow(true); };
  tape.addEventListener('pointerup', letGo);
  tape.addEventListener('pointercancel', letGo);

  input.addEventListener('input', () => set(parse(input.value), true));
  input.addEventListener('blur', () => { input.value = tidy(rates[key]); fit(); });
  input.addEventListener('focus', () => input.select());
  input.parentElement.addEventListener('click', () => input.focus());
  for (const button of $$('[data-by]', row)) {
    button.addEventListener('click', () => set(Math.round(rates[key] / step + Number(button.dataset.by)) * step, true));
  }
  new ResizeObserver(() => follow(false)).observe(tape);
}

// ---- The line without a price ----

const sheets = $('#r-sheets');
sheets.addEventListener('input', () => {
  rates.sheets = sheets.value.trim() === '' ? null : parse(sheets.value);
  changed();
});

// ---- Checking, printing, invoicing ----

$('#biz').addEventListener('input', (event) => {
  $('[data-biz]').textContent = event.target.value.trim() || event.target.placeholder;
});
el.check.addEventListener('click', () => { state.checked = true; render(); el.print.focus({ preventScroll: true }); });
el.invoice.addEventListener('click', () => { state.kind = 'Invoice'; state.checked = false; render(); el.check.focus({ preventScroll: true }); });
el.print.addEventListener('click', () => print());
const pageTitle = document.title;
addEventListener('beforeprint', () => { document.title = `${state.kind} 1001`; });
addEventListener('afterprint', () => { document.title = pageTitle; });

// ---- The room ----

for (const pull of $$('.pull')) {
  const feet = Number(pull.dataset.feet || 0);
  const count = feet || 8;
  for (let mark = 1; mark < count; mark += 1) {
    const number = document.createElement('span');
    number.className = 'n';
    number.textContent = feet ? mark : mark * 10;
    number.style.left = feet ? `calc(var(--u) * ${mark})` : `${mark * 12.5}%`;
    $('.blade', pull).append(number);
  }
}

const stage = $('[data-stage]');
stage.dataset.step = '0';
// On a phone the steps stack up like cards, so the newest one that has arrived is the one showing.
const arrived = new Set();
const steps = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) isIntersecting ? arrived.add(target.dataset.step) : arrived.delete(target.dataset.step);
  if (arrived.size) stage.dataset.step = Math.max(...arrived);
}, { rootMargin: '-55% 0px -45% 0px' });
$$('.step').forEach((step) => steps.observe(step));

// ---- What happens as sections arrive ----

// The tall top margin counts a section as reached even when a link jumps straight past it.
const once = (target, margin, action) => new IntersectionObserver((entries, observer) => {
  if (!entries.some((entry) => entry.isIntersecting)) return;
  observer.disconnect();
  action();
}, { rootMargin: margin }).observe(target);

once($('[data-rates]'), '99999px 0px -45% 0px', () => { state.priced = true; render(); });
once($('[data-lines]'), '99999px 0px -25% 0px', () => $('[data-lines]').classList.add('is-in'));
once($('[data-tags]'), '99999px 0px -25% 0px', () => $('[data-tags]').classList.add('is-in'));

// The bar stays away from the hero and from the close, which have their own actions.
// On a phone it also leaves the room alone: there is no total yet, and the words need the space.
const small = matchMedia('(max-width: 60rem)');
const room = $('#room');
const away = new Set();
const bar = new IntersectionObserver((entries) => {
  for (const entry of entries) entry.isIntersecting ? away.add(entry.target) : away.delete(entry.target);
  const isUp = ![...away].some((target) => target !== room || small.matches);
  dock.classList.toggle('is-up', isUp);
  dock.inert = !isUp;
}, { rootMargin: '-1px 0px -25% 0px' });
[$('[data-hero]'), room, $('[data-close]'), $('.foot')].forEach((target) => bar.observe(target));

// ---- Launch day ----

const store = document.documentElement.dataset.appStoreUrl;
if (store) {
  $('[data-store-status]').hidden = true;
  const button = $('[data-store]');
  button.hidden = false;
  button.href = store;
  $('[data-store-link]').href = store;
}

render();
