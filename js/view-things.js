// Pantalla COSAS SUELTAS: pendientes y cosas que no quiero olvidar.

import * as store from './store.js';
import { esc, icons, toast, showSheet, closeSheet } from './ui.js';
import { isMeta } from './view-meta.js';
import { todayKey, mondayOf, addDays, fromKey, MONTHS } from './dates.js';

// Lo que se está escribiendo se conserva aunque la pantalla se actualice
let draft = '';
// Semana elegida al anotar ('' = sin fecha); se recuerda mientras la app está abierta
let draftWeek = '';

const WEEKS_AHEAD = 8;

// "14 – 20 de diciembre" / "28 de diciembre – 3 de enero" (sin año: son semanas cercanas)
function formatWeekRange(monday) {
  const a = fromKey(monday);
  const b = fromKey(addDays(monday, 6));
  if (a.getMonth() === b.getMonth()) return `${a.getDate()} – ${b.getDate()} de ${MONTHS[b.getMonth()]}`;
  return `${a.getDate()} de ${MONTHS[a.getMonth()]} – ${b.getDate()} de ${MONTHS[b.getMonth()]}`;
}

// Nombre de una semana según el lunes con que empieza
function weekName(monday, thisMonday) {
  if (monday === thisMonday) return 'Esta semana';
  if (monday === addDays(thisMonday, 7)) return 'Próxima semana';
  return `Semana del ${formatWeekRange(monday)}`;
}

function weekChoices(thisMonday) {
  const out = [];
  for (let i = 0; i < WEEKS_AHEAD; i++) out.push(addDays(thisMonday, i * 7));
  return out;
}

function weekOptions(selected, thisMonday) {
  const opts = [`<option value="">Sin fecha</option>`];
  for (const m of weekChoices(thisMonday)) {
    const name = weekName(m, thisMonday);
    const label = name.startsWith('Semana del') ? name : `${name} · ${formatWeekRange(m)}`;
    opts.push(`<option value="${m}" ${m === selected ? 'selected' : ''}>${esc(label)}</option>`);
  }
  return opts.join('');
}

export function renderThings(root) {
  const items = store.list('things').filter((t) => !isMeta(t));
  const thisMonday = mondayOf(todayKey());
  if (draftWeek && draftWeek < thisMonday) draftWeek = '';
  const pending = items.filter((t) => !t.done).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const done = items.filter((t) => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const hadFocus = document.activeElement && document.activeElement.name === 'thing';

  root.innerHTML = `
    <section class="view view-things">
      <header class="view-head">
        <div class="view-title">
          <p class="eyebrow">Cosas sueltas</p>
          <h1>Lo que no quiero olvidar</h1>
        </div>
      </header>

      <form class="quick-add" autocomplete="off">
        <label class="visually-hidden" for="thing-input">Cosa suelta</label>
        <input id="thing-input" name="thing" type="text" maxlength="200" placeholder="¿Qué necesitas recordar?" enterkeyhint="done" value="${esc(draft)}">
        <label class="visually-hidden" for="thing-week">¿Para qué semana?</label>
        <select id="thing-week" name="week" class="week-select">${weekOptions(draftWeek, thisMonday)}</select>
        <button type="submit" class="btn btn-primary">Guardar</button>
      </form>

      ${items.length === 0
        ? `<div class="empty">
             <p class="empty-title">Todo en orden</p>
             <p class="muted">Anota aquí llamadas, compras o pendientes que aún no tienen día ni hora.</p>
           </div>`
        : ''}

      ${pendingGroups(pending, thisMonday)}
      ${done.length ? `<p class="list-label">Hechas</p><ul class="things is-done">${done.map(row).join('')}</ul>` : ''}
    </section>`;

  const section = root.querySelector('.view-things');
  const form = section.querySelector('.quick-add');
  const input = form.thing;
  if (hadFocus) input.focus();
  input.addEventListener('input', () => (draft = input.value));
  form.week.addEventListener('change', () => (draftWeek = form.week.value));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return input.focus();
    draft = '';
    const week = form.week.value;
    store.add('things', week ? { text, done: false, week } : { text, done: false });
    // render se dispara por el cambio en el almacén; se mantiene el foco para seguir anotando
    const again = document.getElementById('thing-input');
    if (again) again.focus();
  });

  section.addEventListener('click', (e) => {
    const li = e.target.closest('[data-thing]');
    if (!li) return;
    const id = li.dataset.thing;
    const t = store.get('things', id);
    if (!t) return;
    if (e.target.closest('[data-move]')) {
      openWeekPicker(t, thisMonday);
      return;
    }
    if (e.target.closest('[data-remove]')) {
      store.remove('things', id);
      toast('Eliminado', t.text, 2000);
      return;
    }
    if (e.target.closest('[data-check]')) {
      store.update('things', id, { done: !t.done, doneAt: t.done ? null : Date.now() });
    }
  });
}

// Pendientes agrupados por semana. Si nada tiene semana, una sola lista como siempre.
function pendingGroups(pending, thisMonday) {
  if (!pending.some((t) => t.week)) return `<ul class="things">${pending.map((t) => row(t)).join('')}</ul>`;
  const groups = new Map();
  const past = [];
  const noDate = [];
  for (const t of pending) {
    if (!t.week) noDate.push(t);
    else if (t.week < thisMonday) past.push(t);
    else {
      if (!groups.has(t.week)) groups.set(t.week, []);
      groups.get(t.week).push(t);
    }
  }
  let html = '';
  const block = (title, sub, list, cls = '') => `
    <p class="list-label week-label ${cls}">${esc(title)}${sub ? ` <span>${esc(sub)}</span>` : ''}</p>
    <ul class="things">${list.map((t) => row(t, thisMonday)).join('')}</ul>`;
  if (past.length) html += block('De semanas anteriores', '', past, 'is-late');
  for (const m of [...groups.keys()].sort()) {
    const name = weekName(m, thisMonday);
    html += block(name, name.startsWith('Semana del') ? '' : formatWeekRange(m), groups.get(m));
  }
  if (noDate.length) html += block('Sin fecha', '', noDate);
  return `<div class="thing-groups">${html}</div>`;
}

function openWeekPicker(t, thisMonday) {
  const current = t.week && t.week >= thisMonday ? t.week : '';
  const choice = (value, title, sub) => `
    <button type="button" class="week-choice ${value === current ? 'is-selected' : ''}" data-week="${value}">
      <strong>${esc(title)}</strong>${sub ? `<span>${esc(sub)}</span>` : ''}
    </button>`;
  const list = weekChoices(thisMonday).map((m) => {
    const name = weekName(m, thisMonday);
    return name.startsWith('Semana del') ? choice(m, formatWeekRange(m), '') : choice(m, name, formatWeekRange(m));
  });
  showSheet({
    title: '¿Para qué semana?',
    content: `<p class="muted sheet-note">${esc(t.text)}</p><div class="week-choices">${choice('', 'Sin fecha', '')}${list.join('')}</div>`,
    onReady(el) {
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-week]');
        if (!b) return;
        store.update('things', t.id, { week: b.dataset.week || null });
        closeSheet();
      });
    },
  });
}

function row(t, thisMonday) {
  const moveLabel = t.week && thisMonday && t.week >= thisMonday ? 'Cambiar semana' : 'Poner en una semana';
  return `
    <li class="thing ${t.done ? 'is-done' : ''}" data-thing="${t.id}">
      <button type="button" class="check ${t.done ? 'is-checked' : ''}" data-check role="checkbox" aria-checked="${!!t.done}"
              aria-label="${t.done ? 'Marcar como pendiente' : 'Marcar como hecho'}: ${esc(t.text)}">${icons.check}</button>
      <span class="thing-text" data-check>${esc(t.text)}</span>
      ${t.done ? '' : `<button type="button" class="icon-btn subtle" data-move aria-label="${moveLabel}: ${esc(t.text)}" title="${moveLabel}">${icons.week}</button>`}
      <button type="button" class="icon-btn subtle" data-remove aria-label="Eliminar: ${esc(t.text)}">${icons.close}</button>
    </li>`;
}
