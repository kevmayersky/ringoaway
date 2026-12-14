/**
 * Progress on the tinnitus page: the weekly loudness check-in, the safety rule the trials used, and the monthly
 * re-match reminder. Pure, so the server, the page and the tests share one definition.
 *
 * - LOUDNESS (0–100, "how loud has it been this week") is the measure that moved in both placebo-controlled trials
 *   (Okamoto et al. 2010; Stein et al. 2016), so it is the one worth tracking.
 * - THE STOP RULE comes from Stein et al. 2016: participants whose tinnitus got clearly louder, or who started to hear
 *   an additional tone, after at least 8 weeks of listening were advised to stop. Here a new sound is flagged at once;
 *   "clearly louder" is the average of the last two check-ins at least 15 points above the first two, 8 weeks apart.
 * - RE-MATCH: pitch matches vary (a person's ten matches spread ~1,340 Hz in Stein 2016) and tinnitus can drift, so the
 *   page asks for a new match after 30 days.
 */
const DATE = /^\d{4}-\d{2}-\d{2}$/;
function isLocalDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}

export interface HearingCheckinFields { weekOf: string; loudness: number; newSound: boolean }

export const LOUDER_POINTS = 15;
export const STOP_RULE_WEEKS = 8;
export const REMATCH_DAYS = 30;

/** The Monday of the week a YYYY-MM-DD date falls in. */
export function weekOf(localDate: string): string {
  const d = new Date(`${localDate}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

/** A check-in for this week or last week (the person may answer a day late), loudness a whole number 0–100. */
export function parseCheckin(body: unknown, now: Date): { ok: true; fields: HearingCheckinFields } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'A check-in is required' };
  const b = body as Record<string, unknown>;
  if (!isLocalDate(b.weekOf) || weekOf(b.weekOf) !== b.weekOf) return { ok: false, error: 'weekOf must be a Monday, YYYY-MM-DD' };
  const age = dayDiff(now.toISOString().slice(0, 10), b.weekOf);
  if (age < -1 || age > 14) return { ok: false, error: 'weekOf must be this week or last week' };
  if (typeof b.loudness !== 'number' || !Number.isInteger(b.loudness) || b.loudness < 0 || b.loudness > 100) {
    return { ok: false, error: 'loudness must be a whole number from 0 to 100' };
  }
  if (typeof b.newSound !== 'boolean') return { ok: false, error: 'newSound must be true or false' };
  return { ok: true, fields: { weekOf: b.weekOf, loudness: b.loudness, newSound: b.newSound } };
}

export type SafetyAdvice = { kind: 'new-sound' } | { kind: 'louder'; points: number } | null;

/** What the stop rule says now, from check-ins in any order. Null when nothing calls for stopping. */
export function safetyAdvice(checkins: HearingCheckinFields[]): SafetyAdvice {
  const sorted = [...checkins].sort((a, b) => a.weekOf.localeCompare(b.weekOf));
  const latest = sorted[sorted.length - 1];
  if (!latest) return null;
  if (latest.newSound) return { kind: 'new-sound' };
  if (sorted.length < 4) return null;
  if (dayDiff(latest.weekOf, sorted[0].weekOf) < STOP_RULE_WEEKS * 7) return null;
  const mean = (xs: HearingCheckinFields[]) => xs.reduce((s, c) => s + c.loudness, 0) / xs.length;
  const points = mean(sorted.slice(-2)) - mean(sorted.slice(0, 2));
  return points >= LOUDER_POINTS ? { kind: 'louder', points: Math.round(points) } : null;
}

/** Days since the last match when a new one is due, else null. A missing date is not "due": it is unknown. */
export function rematchDueDays(lastMatchedAt: string | Date | null | undefined, now: Date): number | null {
  if (!lastMatchedAt) return null;
  const at = new Date(lastMatchedAt).getTime();
  if (!Number.isFinite(at)) return null;
  const days = Math.floor((now.getTime() - at) / 86_400_000);
  return days >= REMATCH_DAYS ? days : null;
}
