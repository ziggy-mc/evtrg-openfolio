export const DAY = 86400000;
export type Retention = {
  expiresAt: number;
  vacationStart?: number;
  vacationEnd?: number;
  nextVacationAt?: number;
  returned?: boolean;
};
export function initialRetention(now: number, normalDays = 7): Retention {
  return { expiresAt: now + normalDays * DAY };
}
export function meaningfulEdit(r: Retention, now: number, normalDays = 7): Retention {
  if (r.vacationEnd && now < r.vacationEnd) return r;
  return { ...r, expiresAt: now + normalDays * DAY };
}
export function deliberateReturn(r: Retention, now: number, normalDays = 7): Retention {
  if (r.vacationEnd && now >= r.vacationEnd - 3 * DAY && now < r.vacationEnd && !r.returned) {
    return { ...r, returned: true, expiresAt: r.vacationEnd + normalDays * DAY };
  }
  return r;
}
export function activateVacation(
  r: Retention,
  now: number,
  vacationDays = 21,
  cooldownDays = 14,
): Retention {
  if (r.nextVacationAt && now < r.nextVacationAt)
    throw new Error('Extended Retention is in cooldown');
  return {
    ...r,
    vacationStart: now,
    vacationEnd: now + vacationDays * DAY,
    nextVacationAt: now + (vacationDays + cooldownDays) * DAY,
    expiresAt: now + vacationDays * DAY,
    returned: false,
  };
}
export function expired(r: Retention, now: number) {
  return now >= r.expiresAt;
}
