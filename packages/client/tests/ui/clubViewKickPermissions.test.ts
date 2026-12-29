// @vitest-environment happy-dom
import { fireEvent, render, within } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ClubView from '../../src/ui/components/ClubView.svelte';
import { clubStore } from '../../src/ui/state/ClubStore.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import { DEFAULT_SETTINGS } from '../../src/ui/state/gameUI.svelte.js';

const MOCK_MEMBERS = [
  {
    userId: 'u-pres',
    username: 'PresidenteClub',
    role: 'president' as const,
    avatarUrl: null,
    avatarPresetId: 'preset_cyber_01',
    equippedFrameId: 'frame_default',
    level: 20,
    prestige: 1
  },
  {
    userId: 'u-cap1',
    username: 'CapitanUno',
    role: 'captain' as const,
    avatarUrl: null,
    avatarPresetId: 'preset_cyber_02',
    equippedFrameId: 'frame_default',
    level: 15,
    prestige: 0
  },
  {
    userId: 'u-cap2',
    username: 'CapitanDos',
    role: 'captain' as const,
    avatarUrl: null,
    avatarPresetId: 'preset_cyber_03',
    equippedFrameId: 'frame_default',
    level: 14,
    prestige: 0
  },
  {
    userId: 'u-mem',
    username: 'MiembroBase',
    role: 'member' as const,
    avatarUrl: null,
    avatarPresetId: 'preset_cyber_04',
    equippedFrameId: 'frame_default',
    level: 8,
    prestige: 0
  }
];

describe('ClubView roster Expulsar permission rules (Rendered DOM)', () => {
  beforeEach(() => {
    vi.spyOn(clubStore, 'loadClubState').mockResolvedValue(undefined);
    userProfile.isAuthenticated = true;
    userProfile.isGuest = false;
    userProfile.isVerified = true;
    clubStore.myClub = {
      id: 'club-1',
      name: 'Cyber FC',
      tag: 'CYB',
      description: 'Test club',
      memberCount: MOCK_MEMBERS.length,
      kit: { ...DEFAULT_SETTINGS.localKit },
      crest: {
        shape: 'shield',
        primaryColor: '#00f0ff',
        secondaryColor: '#0f172a',
        icon: 'bolt'
      }
    } as any;
    clubStore.members = [...MOCK_MEMBERS] as any;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clubStore.myClub = null;
    clubStore.members = [];
    clubStore.myRole = null;
  });

  async function canKickInRenderedRow(container: HTMLElement, username: string): Promise<boolean> {
    const items = Array.from(container.querySelectorAll<HTMLElement>('.club-member-item'));
    const row = items.find((el) => el.textContent?.includes(username));
    expect(row, `Row for ${username} should exist`).toBeDefined();
    const manageBtn = within(row!).queryByRole('button', { name: 'Gestionar miembro' });
    if (!manageBtn) return false;
    await fireEvent.click(manageBtn);
    return within(row!).queryByRole('button', { name: /Expulsar/i }) !== null;
  }

  it('allows president to kick captains and members, but never self/president', async () => {
    userProfile.id = 'u-pres';
    clubStore.myRole = 'president';

    const { container } = render(ClubView);
    expect(await canKickInRenderedRow(container, 'PresidenteClub')).toBe(false);
    expect(await canKickInRenderedRow(container, 'CapitanUno')).toBe(true);
    expect(await canKickInRenderedRow(container, 'CapitanDos')).toBe(true);
    expect(await canKickInRenderedRow(container, 'MiembroBase')).toBe(true);
  });

  it('allows captain to kick regular members only, never peer captains or president', async () => {
    userProfile.id = 'u-cap1';
    clubStore.myRole = 'captain';

    const { container } = render(ClubView);
    expect(await canKickInRenderedRow(container, 'PresidenteClub')).toBe(false);
    expect(await canKickInRenderedRow(container, 'CapitanUno')).toBe(false);
    expect(await canKickInRenderedRow(container, 'CapitanDos')).toBe(false);
    expect(await canKickInRenderedRow(container, 'MiembroBase')).toBe(true);
  });

  it('prevents regular members from kicking anyone', async () => {
    userProfile.id = 'u-mem';
    clubStore.myRole = 'member';

    const { container } = render(ClubView);
    expect(await canKickInRenderedRow(container, 'PresidenteClub')).toBe(false);
    expect(await canKickInRenderedRow(container, 'CapitanUno')).toBe(false);
    expect(await canKickInRenderedRow(container, 'CapitanDos')).toBe(false);
    expect(await canKickInRenderedRow(container, 'MiembroBase')).toBe(false);
  });
});
