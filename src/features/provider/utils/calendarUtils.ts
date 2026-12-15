export interface CalendarCell {
  iso: string;
  day: number;
  inMonth: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatIsoYmd(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

/**
 * Builds a Monday-first 6-week (42-cell) calendar grid for a given year & 0-based month.
 */
export function buildCalendarMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstDay = new Date(year, monthIndex, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const prevMonthLastDay = new Date(year, monthIndex, 0).getDate();
  const prevMonthYear = monthIndex === 0 ? year - 1 : year;
  const prevMonthIdx = monthIndex === 0 ? 11 : monthIndex - 1;
  const nextMonthYear = monthIndex === 11 ? year + 1 : year;
  const nextMonthIdx = monthIndex === 11 ? 0 : monthIndex + 1;

  const cells: CalendarCell[] = [];

  for (let i = startOffset - 1; i >= 0; i -= 1) {
    const day = prevMonthLastDay - i;
    cells.push({
      iso: formatIsoYmd(prevMonthYear, prevMonthIdx, day),
      day,
      inMonth: false,
    });
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({
      iso: formatIsoYmd(year, monthIndex, day),
      day,
      inMonth: true,
    });
  }

  let nextDay = 1;
  while (cells.length < 42) {
    cells.push({
      iso: formatIsoYmd(nextMonthYear, nextMonthIdx, nextDay),
      day: nextDay,
      inMonth: false,
    });
    nextDay += 1;
  }

  return cells;
}

export function clampDateIso(iso: string, maxIso: string): string {
  return iso > maxIso ? maxIso : iso;
}

export function sortRevenueBookingsNewestFirst<
  T extends { completedAt?: string | null; id?: string },
>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const timeA = a.completedAt ? Date.parse(a.completedAt) : Number.NaN;
    const timeB = b.completedAt ? Date.parse(b.completedAt) : Number.NaN;
    const safeA = Number.isFinite(timeA) ? timeA : 0;
    const safeB = Number.isFinite(timeB) ? timeB : 0;
    if (safeB !== safeA) return safeB - safeA;
    return (b.id ?? '').localeCompare(a.id ?? '');
  });
}
