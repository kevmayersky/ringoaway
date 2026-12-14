export interface HearingCheckinFields {
    weekOf: string;
    loudness: number;
    newSound: boolean;
}
export declare const LOUDER_POINTS = 15;
export declare const STOP_RULE_WEEKS = 8;
export declare const REMATCH_DAYS = 30;
/** The Monday of the week a YYYY-MM-DD date falls in. */
export declare function weekOf(localDate: string): string;
/** A check-in for this week or last week (the person may answer a day late), loudness a whole number 0–100. */
export declare function parseCheckin(body: unknown, now: Date): {
    ok: true;
    fields: HearingCheckinFields;
} | {
    ok: false;
    error: string;
};
export type SafetyAdvice = {
    kind: 'new-sound';
} | {
    kind: 'louder';
    points: number;
} | null;
/** What the stop rule says now, from check-ins in any order. Null when nothing calls for stopping. */
export declare function safetyAdvice(checkins: HearingCheckinFields[]): SafetyAdvice;
/** Days since the last match when a new one is due, else null. A missing date is not "due": it is unknown. */
export declare function rematchDueDays(lastMatchedAt: string | Date | null | undefined, now: Date): number | null;
