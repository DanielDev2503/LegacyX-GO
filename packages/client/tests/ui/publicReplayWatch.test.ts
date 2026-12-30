// @vitest-environment happy-dom
import { fireEvent, render, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compressReplayGzip, type LxrReplayFile } from '../../src/recorder/replayCodec.js';
import { matchRecorder } from '../../src/recorder/MatchRecorder.svelte.js';
import { userProfile } from '../../src/ui/state/userProfile.svelte.js';
import PublicReplayPage from '../../src/ui/screens/PublicReplayPage.svelte';
import LobbyReplaysView from '../../src/ui/components/LobbyReplaysView.svelte';

function buildMinimalReplay(): LxrReplayFile {
  return {
    magic: 'LXR1',
    version: 1,
    createdAt: new Date().toISOString(),
    roomName: 'Final Nocturna 3v3',
    stadiumId: 'mediano',
    durationSeconds: 45,
    redScore: 3,
    blueScore: 1,
    redKit: { tag: 'RED', primaryColor: '#ef4444' },
    blueKit: { tag: 'BLU', primaryColor: '#3b82f6' },
    players: [
      { id: 1, nickname: 'Capitan', team: 'red', avatar: '10' },
      { id: 2, nickname: 'Rival', team: 'blue', avatar: '9' }
    ],
    goals: [],
    frames: [
      {
        t: 0,
        snapshot: {
          tick: 1,
          phase: 1,
          redScore: 3,
          blueScore: 1,
          matchTimer: 120,
          soundMask: 0,
          discs: [
            { id: 0, x: 0, y: 0, vx: 0, vy: 0, radius: 10 },
            { id: 1, x: -100, y: 0, vx: 0, vy: 0, radius: 15 }
          ]
        } as any
      }
    ]
  };
}

describe('Public /replay/:id watch page & replay share actions', () => {
  beforeEach(() => {
    userProfile.isAuthenticated = false;
    userProfile.isGuest = true;
    userProfile.userReplays = [];
    matchRecorder.lastReplayData = null;
    matchRecorder.activeCloudReplayId = null;
    matchRecorder.pendingPlayerOpen = false;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('loads and renders a public replay in PublicReplayPage without authentication', async () => {
    const gz = await compressReplayGzip(buildMinimalReplay());
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/replays/public/rep-public-01')) {
        return new Response(
          JSON.stringify({
            success: true,
            replay: {
              id: 'rep-public-01',
              name: 'Final Nocturna 3v3',
              stadiumId: 'mediano',
              durationSeconds: 45,
              redScore: 3,
              blueScore: 1,
              redAcronym: 'RED',
              blueAcronym: 'BLU',
              createdAt: '2026-12-29T10:00:00.000Z',
              downloadUrl: 'https://storage.test/signed/rep-public-01.lxr.gz',
              expiresInSeconds: 300
            }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('signed/rep-public-01.lxr.gz')) {
        return new Response(gz as unknown as BodyInit, { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(PublicReplayPage, { props: { replayId: 'rep-public-01' } });

    await waitFor(() => {
      expect(container.querySelector('canvas')).not.toBeNull();
    });
    expect(container.textContent).toContain('Final Nocturna 3v3');
    expect(container.textContent).toContain('Jugar LegacyX-GO');
  });

  it('shows a clean unavailable state when a replay is private or missing (404)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ success: false }), { status: 404 }))
    );

    const { getByTestId, container } = render(PublicReplayPage, {
      props: { replayId: 'rep-private-99' }
    });

    await waitFor(() => {
      expect(getByTestId('public-replay-error')).toBeInTheDocument();
    });
    expect(container.textContent).toMatch(/repetici[oó]n no disponible/i);
    expect(container.querySelector('canvas')).toBeNull();
  });

  it('allows authenticated owners in LobbyReplaysView to enable sharing and copy /replay/:id', async () => {
    userProfile.isAuthenticated = true;
    userProfile.isGuest = false;
    userProfile.userReplays = [
      {
        id: 'rep-owner-77',
        user_id: 'u1',
        name: 'Golazo 4-2',
        storage_path: 'u1/rep-owner-77.lxr.gz',
        stadium_id: 'grande',
        duration_seconds: 90,
        red_score: 4,
        blue_score: 2,
        red_acronym: 'RED',
        blue_acronym: 'BLU',
        file_size_bytes: 2048,
        is_public: false,
        created_at: '2026-12-29T10:00:00.000Z'
      }
    ];

    vi.spyOn(userProfile, 'fetchUserReplays').mockResolvedValue(userProfile.userReplays);
    const shareSpy = vi.spyOn(userProfile, 'setReplayPublicSharing').mockResolvedValue({
      ok: true,
      isPublic: true,
      shareUrl: 'https://www.legacyxgo.com/replay/rep-owner-77'
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText }
    });

    const { getByTestId } = render(LobbyReplaysView);
    const copyBtn = getByTestId('btn-share-replay-rep-owner-77');
    await fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(shareSpy).toHaveBeenCalledWith('rep-owner-77', true);
    });
    expect(writeText).toHaveBeenCalledWith('https://www.legacyxgo.com/replay/rep-owner-77');
  });
});
