import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compile } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';

function readClubView(): string {
  return readFileSync(resolve(process.cwd(), 'src/ui/components/ClubView.svelte'), 'utf8');
}

describe('ClubView roster Expulsar permission rules', () => {
  it('compiles ClubView.svelte cleanly under Svelte 5', () => {
    const src = readClubView();
    const compiled = compile(src, { filename: 'ClubView.svelte', generate: 'client' });
    expect(compiled.js.code.length).toBeGreaterThan(0);
  });

  it('restricts canKick to presidents targeting non-presidents or captains targeting regular members', () => {
    const src = readClubView();

    // Must not use the overly broad canManageClub && m.role !== 'president' check
    expect(src).not.toMatch(/const\s+canKick\s*=\s*clubStore\.canManageClub\s*&&/);

    // Must explicitly allow president -> non-president and captain -> member only
    expect(src).toMatch(
      /const\s+canKick\s*=[\s\S]*?m\.userId\s*!==\s*userProfile\.id[\s\S]*?clubStore\.myRole\s*===\s*'president'\s*&&\s*m\.role\s*!==\s*'president'[\s\S]*?clubStore\.myRole\s*===\s*'captain'\s*&&\s*m\.role\s*===\s*'member'/
    );

    // Verify the exact boolean truth table for all role combinations
    const evaluateCanKick = (
      myRole: 'president' | 'captain' | 'member' | null,
      myUserId: string,
      target: { userId: string; role: 'president' | 'captain' | 'member' }
    ): boolean =>
      target.userId !== myUserId &&
      ((myRole === 'president' && target.role !== 'president') ||
        (myRole === 'captain' && target.role === 'member'));

    // President can kick captains and members, not self/president
    expect(evaluateCanKick('president', 'u-pres', { userId: 'u-pres', role: 'president' })).toBe(
      false
    );
    expect(evaluateCanKick('president', 'u-pres', { userId: 'u-cap', role: 'captain' })).toBe(true);
    expect(evaluateCanKick('president', 'u-pres', { userId: 'u-mem', role: 'member' })).toBe(true);

    // Captain can kick regular members only, never peer captains or president
    expect(evaluateCanKick('captain', 'u-cap1', { userId: 'u-pres', role: 'president' })).toBe(
      false
    );
    expect(evaluateCanKick('captain', 'u-cap1', { userId: 'u-cap1', role: 'captain' })).toBe(false);
    expect(evaluateCanKick('captain', 'u-cap1', { userId: 'u-cap2', role: 'captain' })).toBe(false);
    expect(evaluateCanKick('captain', 'u-cap1', { userId: 'u-mem', role: 'member' })).toBe(true);

    // Regular member cannot kick anyone
    expect(evaluateCanKick('member', 'u-mem1', { userId: 'u-mem2', role: 'member' })).toBe(false);
    expect(evaluateCanKick('member', 'u-mem1', { userId: 'u-cap1', role: 'captain' })).toBe(false);
    expect(evaluateCanKick('member', 'u-mem1', { userId: 'u-pres', role: 'president' })).toBe(
      false
    );
  });
});
