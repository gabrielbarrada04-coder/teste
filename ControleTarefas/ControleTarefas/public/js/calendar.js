import {
  IMPORTANCE_META,
  WEEKDAYS_LONG,
  WEEKDAYS_SHORT,
  escapeHtml,
  formatFriendlyDate,
  formatFullDate,
  formatMonthYear,
  formatShortDate,
  getMonthGrid,
  getRelativeDayLabel,
  getWeekDates,
  parseDateKey,
  sortTasksForDay,
  todayKey,
} from './utils.js';

function groupTasksByDate(tasks) {
  const map = new Map();
  for (const task of tasks) {
    const key = task.data || todayKey();
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(task);
  }
  return map;
}

function renderTaskCard(task, { showDate = false, showMoveToday = false } = {}) {
  const imp = IMPORTANCE_META[task.importancia] || IMPORTANCE_META.media;
  const doneClass = task.concluida ? ' is-done' : '';
  const hasVoice = Boolean(task.transcricao);
  const detailsCount = Array.isArray(task.detalhes) ? task.detalhes.length : 0;

  return `
    <article class="task-card imp-${escapeHtml(task.importancia || 'media')}${doneClass}" data-task-id="${escapeHtml(task.id)}">
      <button
        type="button"
        class="task-check"
        data-action="toggle-done"
        data-task-id="${escapeHtml(task.id)}"
        aria-label="${task.concluida ? 'Marcar como pendente' : 'Marcar como concluída'}"
        aria-pressed="${task.concluida ? 'true' : 'false'}"
      >
        <span class="check-circle">${task.concluida ? '✓' : ''}</span>
      </button>

      <div class="task-body" data-action="open-task" data-task-id="${escapeHtml(task.id)}" role="button" tabindex="0">
        <div class="task-top-row">
          <span class="imp-badge imp-${escapeHtml(task.importancia || 'media')}">${escapeHtml(imp.label)}</span>
          ${task.horario ? `<span class="meta-chip time-chip">🕒 ${escapeHtml(task.horario)}</span>` : ''}
          ${task.categoria ? `<span class="meta-chip cat-chip">${escapeHtml(task.categoria)}</span>` : ''}
          ${hasVoice ? `<span class="meta-chip voice-chip" title="Gravado por áudio">🎙️ Áudio</span>` : ''}
          ${showDate ? `<span class="meta-chip date-chip">📅 ${escapeHtml(formatFriendlyDate(task.data))}</span>` : ''}
        </div>

        <h3 class="task-title">${escapeHtml(task.titulo)}</h3>

        ${task.descricao ? `<p class="task-desc">${escapeHtml(task.descricao)}</p>` : ''}

        ${
          detailsCount > 0
            ? `<ul class="task-details-preview">
                ${task.detalhes
                  .slice(0, 2)
                  .map((d) => `<li>${escapeHtml(d)}</li>`)
                  .join('')}
                ${detailsCount > 2 ? `<li class="more-items">+ ${detailsCount - 2} detalhe(s) — toque para ver</li>` : ''}
              </ul>`
            : ''
        }

        ${
          showMoveToday
            ? `<div class="overdue-actions">
                <button type="button" class="btn-inline" data-action="move-today" data-task-id="${escapeHtml(task.id)}">
                  Trazer para hoje
                </button>
              </div>`
            : ''
        }
      </div>
    </article>
  `;
}

export function renderPeriodTitle(view, selectedDate) {
  if (view === 'day') {
    const rel = getRelativeDayLabel(selectedDate);
    const short = formatFriendlyDate(selectedDate);
    return rel ? `${rel} · ${short}` : formatFullDate(selectedDate);
  }
  if (view === 'week') {
    const days = getWeekDates(selectedDate);
    return `${formatFriendlyDate(days[0])} a ${formatFriendlyDate(days[6])}`;
  }
  if (view === 'month') {
    return formatMonthYear(selectedDate);
  }
  return 'Buscar nas anotações';
}

export function renderDayView(tasks, selectedDate) {
  const today = todayKey();
  const dayTasks = sortTasksForDay(tasks.filter((t) => t.data === selectedDate));
  const pendingCount = dayTasks.filter((t) => !t.concluida).length;
  const doneCount = dayTasks.filter((t) => t.concluida).length;
  const rel = getRelativeDayLabel(selectedDate);

  const overdueTasks =
    selectedDate === today
      ? sortTasksForDay(tasks.filter((t) => !t.concluida && t.data < today))
      : [];

  let overdueHtml = '';
  if (overdueTasks.length > 0) {
    overdueHtml = `
      <section class="overdue-section">
        <div class="section-heading">
          <h2>Pendentes de dias anteriores <span class="count-pill warn">${overdueTasks.length}</span></h2>
        </div>
        <div class="task-list">
          ${overdueTasks.map((t) => renderTaskCard(t, { showDate: true, showMoveToday: true })).join('')}
        </div>
      </section>
    `;
  }

  const summaryText =
    dayTasks.length === 0
      ? 'Nenhuma tarefa ou anotação neste dia'
      : `${pendingCount} pendente${pendingCount === 1 ? '' : 's'} · ${doneCount} concluída${doneCount === 1 ? '' : 's'}`;

  return `
    <div class="day-view">
      <div class="day-hero">
        <div>
          ${rel ? `<span class="day-rel-badge">${escapeHtml(rel)}</span>` : ''}
          <h2 class="day-full-title">${escapeHtml(formatFullDate(selectedDate))}</h2>
          <p class="day-summary">${escapeHtml(summaryText)}</p>
        </div>
        <button type="button" class="btn-soft" data-action="quick-add-date" data-date="${escapeHtml(selectedDate)}">
          + Anotar neste dia
        </button>
      </div>

      ${overdueHtml}

      <section class="day-tasks-section">
        ${
          dayTasks.length > 0
            ? `<div class="task-list">
                ${dayTasks.map((t) => renderTaskCard(t)).join('')}
              </div>`
            : `<div class="empty-card">
                <div class="empty-icon">🗓️</div>
                <h3>Dia livre por aqui</h3>
                <p>Toque no botão verde <strong>Gravar Áudio</strong> abaixo para contar uma tarefa, ou adicione uma anotação por escrito.</p>
              </div>`
        }
      </section>
    </div>
  `;
}

export function renderWeekView(tasks, selectedDate) {
  const today = todayKey();
  const weekDays = getWeekDates(selectedDate);
  const byDate = groupTasksByDate(tasks);

  const cardsHtml = weekDays
    .map((dateKey) => {
      const d = parseDateKey(dateKey);
      const dayItems = sortTasksForDay(byDate.get(dateKey) || []);
      const isToday = dateKey === today;
      const isSelected = dateKey === selectedDate;
      const pending = dayItems.filter((t) => !t.concluida).length;

      return `
        <section class="week-day-card${isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}">
          <header class="week-day-header" data-action="jump-day" data-date="${escapeHtml(dateKey)}" role="button" tabindex="0">
            <div class="week-day-title">
              <span class="week-dow">${escapeHtml(WEEKDAYS_LONG[d.getDay()])}</span>
              <span class="week-date">${escapeHtml(formatFriendlyDate(dateKey))}${isToday ? ' · Hoje' : ''}</span>
            </div>
            <div class="week-day-actions">
              ${
                dayItems.length > 0
                  ? `<span class="count-pill">${pending > 0 ? `${pending} pend.` : `${dayItems.length} ok`}</span>`
                  : `<span class="week-empty-tag">Livre</span>`
              }
              <button
                type="button"
                class="btn-icon-mini"
                data-action="quick-add-date"
                data-date="${escapeHtml(dateKey)}"
                title="Adicionar tarefa neste dia"
                aria-label="Adicionar tarefa em ${escapeHtml(formatShortDate(dateKey))}"
              >+</button>
            </div>
          </header>

          ${
            dayItems.length > 0
              ? `<div class="week-items">
                  ${dayItems
                    .map(
                      (t) => `
                      <button type="button" class="week-item imp-${escapeHtml(t.importancia || 'media')}${t.concluida ? ' is-done' : ''}" data-action="open-task" data-task-id="${escapeHtml(t.id)}">
                        <span class="week-dot"></span>
                        <span class="week-item-text">
                          ${t.horario ? `<strong>${escapeHtml(t.horario)}</strong> ` : ''}${escapeHtml(t.titulo)}
                        </span>
                        ${t.concluida ? `<span class="week-done-mark">✓</span>` : ''}
                      </button>
                    `
                    )
                    .join('')}
                </div>`
              : ''
          }
        </section>
      `;
    })
    .join('');

  return `
    <div class="week-view">
      <div class="week-grid">${cardsHtml}</div>
    </div>
  `;
}

export function renderMonthView(tasks, selectedDate) {
  const today = todayKey();
  const cells = getMonthGrid(selectedDate);
  const byDate = groupTasksByDate(tasks);
  const selectedTasks = sortTasksForDay(byDate.get(selectedDate) || []);
  const rel = getRelativeDayLabel(selectedDate);

  const weekdayHeaders = WEEKDAYS_SHORT.map((w) => `<div class="cal-dow">${w}</div>`).join('');

  const gridCells = cells
    .map((cell) => {
      const items = byDate.get(cell.dateKey) || [];
      const isToday = cell.dateKey === today;
      const isSelected = cell.dateKey === selectedDate;

      // Ordena pontos por importância (alta primeiro)
      const sortedDots = [...items].sort((a, b) => {
        const wA = IMPORTANCE_META[a.importancia]?.weight || 2;
        const wB = IMPORTANCE_META[b.importancia]?.weight || 2;
        return wB - wA;
      });

      const dotsHtml = sortedDots
        .slice(0, 3)
        .map(
          (t) =>
            `<span class="cal-dot imp-${escapeHtml(t.importancia || 'media')}${t.concluida ? ' is-done' : ''}"></span>`
        )
        .join('');

      const extraCount = items.length > 3 ? `<span class="cal-more">+${items.length - 3}</span>` : '';

      return `
        <button
          type="button"
          class="cal-cell${cell.inCurrentMonth ? '' : ' is-outside'}${isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}"
          data-action="select-month-day"
          data-date="${escapeHtml(cell.dateKey)}"
          aria-label="${escapeHtml(formatFullDate(cell.dateKey))}, ${items.length} tarefa(s)"
        >
          <span class="cal-day-num">${cell.dayNumber}</span>
          <span class="cal-dots">${dotsHtml}${extraCount}</span>
        </button>
      `;
    })
    .join('');

  return `
    <div class="month-view">
      <div class="cal-card">
        <div class="cal-weekdays">${weekdayHeaders}</div>
        <div class="cal-grid">${gridCells}</div>
        <div class="cal-legend">
          <span><i class="cal-dot imp-alta"></i> Alta</span>
          <span><i class="cal-dot imp-media"></i> Média</span>
          <span><i class="cal-dot imp-baixa"></i> Baixa</span>
        </div>
      </div>

      <section class="month-selected-panel">
        <div class="day-hero compact">
          <div>
            ${rel ? `<span class="day-rel-badge">${escapeHtml(rel)}</span>` : ''}
            <h3 class="day-full-title">${escapeHtml(formatFullDate(selectedDate))}</h3>
          </div>
          <div class="month-panel-btns">
            <button type="button" class="btn-soft" data-action="quick-add-date" data-date="${escapeHtml(selectedDate)}">
              + Anotar
            </button>
            <button type="button" class="btn-ghost" data-action="jump-day" data-date="${escapeHtml(selectedDate)}">
              Abrir dia
            </button>
          </div>
        </div>

        ${
          selectedTasks.length > 0
            ? `<div class="task-list">
                ${selectedTasks.map((t) => renderTaskCard(t)).join('')}
              </div>`
            : `<p class="month-empty-msg">Nenhuma anotação registrada nesta data. Toque em <strong>+ Anotar</strong> ou grave um áudio.</p>`
        }
      </section>
    </div>
  `;
}

export function renderSearchView(tasks, filters) {
  const query = (filters.query || '').trim().toLowerCase();
  const impFilter = filters.importance || 'todas';
  const statusFilter = filters.status || 'todas';

  const filtered = tasks.filter((t) => {
    if (impFilter !== 'todas' && t.importancia !== impFilter) return false;
    if (statusFilter === 'pendentes' && t.concluida) return false;
    if (statusFilter === 'concluidas' && !t.concluida) return false;

    if (!query) return true;
    const haystack = [
      t.titulo,
      t.descricao,
      t.categoria,
      t.transcricao,
      formatShortDate(t.data),
      ...(Array.isArray(t.detalhes) ? t.detalhes : []),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  });

  // Mais recentes / futuras primeiro para facilitar revisitar
  const sorted = [...filtered].sort((a, b) => {
    if (a.data !== b.data) return b.data.localeCompare(a.data);
    return (b.criadoEm || 0) - (a.criadoEm || 0);
  });

  // Agrupa por data
  const groups = [];
  const seen = new Map();
  for (const task of sorted) {
    if (!seen.has(task.data)) {
      const g = { dateKey: task.data, items: [] };
      seen.set(task.data, g);
      groups.push(g);
    }
    seen.get(task.data).items.push(task);
  }

  const impChip = (val, label) =>
    `<button type="button" class="filter-chip${impFilter === val ? ' active' : ''}" data-action="filter-imp" data-value="${val}">${label}</button>`;
  const stChip = (val, label) =>
    `<button type="button" class="filter-chip${statusFilter === val ? ' active' : ''}" data-action="filter-status" data-value="${val}">${label}</button>`;

  return `
    <div class="search-view">
      <div class="search-box-card">
        <label class="search-input-wrap" for="search-input">
          <span class="search-icon">🔍</span>
          <input
            id="search-input"
            type="search"
            class="search-input"
            placeholder="Buscar por assunto, detalhe ou palavra falada no áudio..."
            value="${escapeHtml(filters.query || '')}"
            autocomplete="off"
          />
          ${
            filters.query
              ? `<button type="button" class="btn-clear-search" data-action="clear-search" aria-label="Limpar busca">✕</button>`
              : ''
          }
        </label>

        <div class="filter-row">
          <span class="filter-label">Importância:</span>
          ${impChip('todas', 'Todas')}
          ${impChip('alta', 'Alta')}
          ${impChip('media', 'Média')}
          ${impChip('baixa', 'Baixa')}
        </div>

        <div class="filter-row">
          <span class="filter-label">Situação:</span>
          ${stChip('todas', 'Todas')}
          ${stChip('pendentes', 'Pendentes')}
          ${stChip('concluidas', 'Concluídas')}
        </div>
      </div>

      <p class="search-count">${sorted.length} ${sorted.length === 1 ? 'anotação encontrada' : 'anotações encontradas'}</p>

      ${
        groups.length > 0
          ? groups
              .map(
                (g) => `
              <section class="search-date-group">
                <header class="search-date-header">
                  <button type="button" class="search-date-link" data-action="jump-day" data-date="${escapeHtml(g.dateKey)}">
                    📅 ${escapeHtml(formatFullDate(g.dateKey))}
                  </button>
                </header>
                <div class="task-list">
                  ${g.items.map((t) => renderTaskCard(t)).join('')}
                </div>
              </section>
            `
              )
              .join('')
          : `<div class="empty-card">
              <div class="empty-icon">🔎</div>
              <h3>Nada encontrado</h3>
              <p>Tente outra palavra ou limpe os filtros acima para ver todo o seu histórico.</p>
            </div>`
      }
    </div>
  `;
}
