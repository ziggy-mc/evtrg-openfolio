import { describe, it, expect } from 'vitest';
import {
  DAY,
  initialRetention,
  meaningfulEdit,
  deliberateReturn,
  activateVacation,
  expired,
} from '../packages/shared/src/retention';
describe('retention boundaries', () => {
  const now = 1700000000000;
  const normal = initialRetention(now);
  const vacation = activateVacation(normal, now);
  it('normal expiry is exactly seven days, inclusive at the boundary', () => {
    expect(normal.expiresAt).toBe(now + 7 * DAY);
    expect(expired(normal, now + 7 * DAY - 1)).toBe(false);
    expect(expired(normal, now + 7 * DAY)).toBe(true);
  });
  it('only meaningful edits reset normal retention', () => {
    expect(deliberateReturn(normal, now + DAY)).toEqual(normal);
    expect(meaningfulEdit(normal, now + DAY).expiresAt).toBe(now + 8 * DAY);
  });
  it('extended protection ends exactly 21 days after server activation', () => {
    expect(vacation.expiresAt).toBe(now + 21 * DAY);
    expect(vacation.nextVacationAt).toBe(now + 35 * DAY);
  });
  it.each([0, 1, 7, 17, 18 - 1 / DAY])(
    'returns at day %s before final 72h do not extend',
    (day) => {
      expect(deliberateReturn(vacation, now + day * DAY)).toEqual(vacation);
    },
  );
  it.each([18, 19, 20, 21 - 1 / DAY])(
    'return at day %s adds a normal cycle after existing end',
    (day) => {
      const r = deliberateReturn(vacation, now + day * DAY);
      expect(r.expiresAt).toBe(now + 28 * DAY);
      expect(r.returned).toBe(true);
      expect(deliberateReturn(r, now + 20.5 * DAY)).toEqual(r);
    },
  );
  it('returns at exact expiry and afterwards do not revive a workspace', () => {
    expect(deliberateReturn(vacation, now + 21 * DAY)).toEqual(vacation);
    expect(deliberateReturn(vacation, now + 22 * DAY)).toEqual(vacation);
  });
  it.each([0, 7, 18, 20, 21 - 1 / DAY])(
    'edits during protection day %s do not restart it',
    (day) => {
      expect(meaningfulEdit(vacation, now + day * DAY)).toEqual(vacation);
    },
  );
  it('edits in the final window preserve the one-time scheduled extension', () => {
    const r = deliberateReturn(vacation, now + 19 * DAY);
    expect(meaningfulEdit(r, now + 20 * DAY)).toEqual(r);
  });
  it('normal edits resume at the exact end of protection', () => {
    expect(meaningfulEdit(vacation, now + 21 * DAY).expiresAt).toBe(now + 28 * DAY);
  });
  it.each([1, 20, 21, 28, 35 - 1 / DAY])(
    'cannot reactivate before cooldown ends at day %s',
    (day) => {
      expect(() => activateVacation(vacation, now + day * DAY)).toThrow('cooldown');
    },
  );
  it('can reactivate exactly at day 35 with a fresh fixed protection period', () => {
    expect(activateVacation(vacation, now + 35 * DAY).expiresAt).toBe(now + 56 * DAY);
  });
  it('uses configurable normal, extended, and cooldown periods', () => {
    expect(initialRetention(now, 9).expiresAt).toBe(now + 9 * DAY);
    const r = activateVacation(normal, now, 25, 10);
    expect(r.expiresAt).toBe(now + 25 * DAY);
    expect(r.nextVacationAt).toBe(now + 35 * DAY);
    expect(deliberateReturn(r, now + 22 * DAY, 9).expiresAt).toBe(now + 34 * DAY);
  });
});
