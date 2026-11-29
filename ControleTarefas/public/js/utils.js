export const WEEKDAYS_LONG = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

export const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export const MONTHS_LONG = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export const MONTHS_SHORT = [
  'jan', 'fev', 'mar', 'abr', 'mai', 'jun',
  'jul', 'ago', 'set', 'out', 'nov', 'dez',
];

export const IMPORTANCE_META = {
  alta: { label: 'Alta', fullLabel: 'Importância Alta', weight: 3 },
  media: { label: 'Média', fullLabel: 'Importância Média', weight: 2 },
  baixa: { label: 'Baixa', fullLabel: 'Importância Baixa', weight: 1 },
};

export const CATEGORIES = [
  'Pessoal',
  'Casa',
  'Saúde',
  'Contas',
  'Família',
  'Compras',
  'Trabalho',
  'Outro',
];

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function toDateKey(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayKey() {
  return toDateKey(new Date());
}

export function parseDateKey(dateKey) {
  const [y, m, d] = String(dateKey || todayKey()).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

export function addDays(dateKey, delta) {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + delta);
  return toDateKey(d);
}

export function addMonths(dateKey, delta) {
  const d = parseDateKey(dateKey);
  const originalDay = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + delta);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(originalDay, lastDay));
  return toDateKey(d);
}

export function formatFullDate(dateKey) {
  const d = parseDateKey(dateKey);
  const weekday = WEEKDAYS_LONG[d.getDay()];
  const month = MONTHS_LONG[d.getMonth()].toLowerCase();
  return `${weekday}, ${d.getDate()} de ${month} de ${d.getFullYear()}`;
}

export function formatFriendlyDate(dateKey) {
  const d = parseDateKey(dateKey);
  return `${d.getDate()} de ${MONTHS_SHORT[d.getMonth()]}`;
}

export function formatShortDate(dateKey) {
  const d = parseDateKey(dateKey);
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function formatMonthYear(dateKey) {
  const d = parseDateKey(dateKey);
  return `${MONTHS_LONG[d.getMonth()]} de ${d.getFullYear()}`;
}

export function getRelativeDayLabel(dateKey) {
  const today = todayKey();
  if (dateKey === today) return 'Hoje';
  if (dateKey === addDays(today, 1)) return 'Amanhã';
  if (dateKey === addDays(today, -1)) return 'Ontem';
  return '';
}

export function getCurrentTimeString() {
  const now = new Date();
  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
}

export function getWeekDates(anchorDateKey) {
  const d = parseDateKey(anchorDateKey);
  const startOffset = -d.getDay(); // Domingo como primeiro dia
  const startKey = addDays(anchorDateKey, startOffset);
  return Array.from({ length: 7 }, (_, i) => addDays(startKey, i));
}

export function getMonthGrid(anchorDateKey) {
  const d = parseDateKey(anchorDateKey);
  const year = d.getFullYear();
  const month = d.getMonth();

  const firstOfMonth = new Date(year, month, 1, 12, 0, 0);
  const startDow = firstOfMonth.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const totalCells = Math.ceil((startDow + daysInMonth) / 7) * 7;
  const firstCellDate = new Date(year, month, 1 - startDow, 12, 0, 0);

  const cells = [];
  for (let i = 0; i < totalCells; i++) {
    const cellDate = new Date(
      firstCellDate.getFullYear(),
      firstCellDate.getMonth(),
      firstCellDate.getDate() + i,
      12,
      0,
      0
    );
    cells.push({
      dateKey: toDateKey(cellDate),
      dayNumber: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === month,
    });
  }
  return cells;
}

export function sortTasksForDay(tasks) {
  return [...tasks].sort((a, b) => {
    if (Boolean(a.concluida) !== Boolean(b.concluida)) {
      return a.concluida ? 1 : -1;
    }
    const timeA = a.horario || '99:99';
    const timeB = b.horario || '99:99';
    if (timeA !== timeB) return timeA.localeCompare(timeB);

    const wA = IMPORTANCE_META[a.importancia]?.weight || 2;
    const wB = IMPORTANCE_META[b.importancia]?.weight || 2;
    if (wA !== wB) return wB - wA;

    return (b.criadoEm || 0) - (a.criadoEm || 0);
  });
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatDuration(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${pad2(m)}:${pad2(s)}`;
}

export function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `t_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler o áudio gravado.'));
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}
