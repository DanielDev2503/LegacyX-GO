import { describe, it, expect, vi, afterEach } from 'vitest';
import { AuthService, calculateEloDelta } from '../src/auth/AuthService.js';

describe('AuthService.reportRankedMatch: Server-Authoritative ELO & Participant Roster Validation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('computes ELO deltas exclusively from database player_rankings and ignores client-forged participant elo', async () => {
    const svc = new AuthService();
    const token = svc.issueMatchToken({
      roomId: 'RANK99',
      hostUserId: 'host-uuid-1',
      stadiumId: 'mediano',
      participantUserIds: ['u-red', 'u-blue']
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/rest/v1/player_rankings')) {
        return new Response(
          JSON.stringify([
            { player_id: 'u-red', elo: 1600 },
            { player_id: 'u-blue', elo: 1200 }
          ]),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ success: true, status: 'COMPLETED' }), { status: 200 });
    });

    // Client attempts to manipulate ELO deltas by reporting bogus elo values (1 vs 9999)
    const res = await svc.reportRankedMatch({
      matchToken: token,
      hostUserId: 'host-uuid-1',
      stadiumId: 'mediano',
      durationSeconds: 180,
      redScore: 2,
      blueScore: 1,
      winner: 'red',
      status: 'COMPLETED',
      participants: [
        { userId: 'u-red', team: 'red', elo: 1, goals: 2, assists: 0, saves: 1, isMvp: true },
        { userId: 'u-blue', team: 'blue', elo: 9999, goals: 1, assists: 0, saves: 0, isMvp: false }
      ]
    });

    expect(res.success).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    const [rankingsUrl] = fetchSpy.mock.calls[0]!;
    expect(String(rankingsUrl)).toContain('/rest/v1/player_rankings');
    expect(String(rankingsUrl)).toContain('u-red');
    expect(String(rankingsUrl)).toContain('u-blue');

    const [rpcUrl, rpcInit] = fetchSpy.mock.calls[1]!;
    expect(String(rpcUrl)).toContain('/rest/v1/rpc/report_ranked_match');
    const rpcBody = JSON.parse(String(rpcInit?.body));

    const expectedRedDelta = calculateEloDelta(1600, 1200, 'win');
    const expectedBlueDelta = calculateEloDelta(1200, 1600, 'loss');
    // Verify the deltas match DB ELOs (1600 vs 1200 -> +3 / -3), NOT forged (1 vs 9999 -> +32 / -32)
    expect(expectedRedDelta).not.toBe(calculateEloDelta(1, 9999, 'win'));

    const redUpdate = rpcBody.p_player_updates.find((u: any) => u.player_id === 'u-red');
    const blueUpdate = rpcBody.p_player_updates.find((u: any) => u.player_id === 'u-blue');
    expect(redUpdate.elo_delta).toBe(expectedRedDelta);
    expect(blueUpdate.elo_delta).toBe(expectedBlueDelta);
  });

  it('rejects participants whose userId is not in the verified matchToken roster or server-recorded room members', async () => {
    const svc = new AuthService();
    const token = svc.issueMatchToken({
      roomId: 'RANK99',
      hostUserId: 'host-uuid-1',
      stadiumId: 'mediano',
      participantUserIds: ['u-red', 'u-blue']
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const res = await svc.reportRankedMatch({
      matchToken: token,
      hostUserId: 'host-uuid-1',
      stadiumId: 'mediano',
      durationSeconds: 180,
      redScore: 2,
      blueScore: 0,
      winner: 'red',
      status: 'COMPLETED',
      allowedParticipantUserIds: ['host-uuid-1', 'u-red', 'u-blue'],
      participants: [
        { userId: 'u-red', team: 'red', goals: 2, assists: 0, saves: 0, isMvp: true },
        {
          userId: 'CANARY_FORGED_PEER_UID',
          team: 'blue',
          goals: 0,
          assists: 0,
          saves: 0,
          isMvp: false
        }
      ]
    });

    expect(res.success).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('allows verified room members from allowedParticipantUserIds who joined after match token issuance', async () => {
    const svc = new AuthService();
    const token = svc.issueMatchToken({
      roomId: 'RANK99',
      hostUserId: 'host-uuid-1',
      stadiumId: 'mediano',
      participantUserIds: ['u-red']
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/rest/v1/player_rankings')) {
        return new Response(JSON.stringify([{ player_id: 'u-red', elo: 1100 }]), { status: 200 });
      }
      return new Response(JSON.stringify({ success: true, status: 'COMPLETED' }), { status: 200 });
    });

    // u-late-joiner has no row in player_rankings yet -> defaults to 1000
    const res = await svc.reportRankedMatch({
      matchToken: token,
      hostUserId: 'host-uuid-1',
      stadiumId: 'mediano',
      durationSeconds: 180,
      redScore: 1,
      blueScore: 1,
      winner: 'draw',
      status: 'COMPLETED',
      allowedParticipantUserIds: ['host-uuid-1', 'u-red', 'u-late-joiner'],
      participants: [
        { userId: 'u-red', team: 'red', elo: 5000, goals: 1, assists: 0, saves: 0, isMvp: false },
        {
          userId: 'u-late-joiner',
          team: 'blue',
          elo: 100,
          goals: 1,
          assists: 0,
          saves: 0,
          isMvp: false
        }
      ]
    });

    expect(res.success).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const [, rpcInit] = fetchSpy.mock.calls[1]!;
    const rpcBody = JSON.parse(String(rpcInit?.body));
    const lateUpdate = rpcBody.p_player_updates.find((u: any) => u.player_id === 'u-late-joiner');
    expect(lateUpdate.elo_delta).toBe(calculateEloDelta(1000, 1100, 'draw'));
  });
});
