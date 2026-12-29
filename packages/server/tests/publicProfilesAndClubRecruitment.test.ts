import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHttpServer, isKnownServerRoute } from '../src/index.js';
import type { PublicAndRecruitmentService } from '../src/social/PublicAndRecruitmentService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function httpRequest(
  port: number,
  method: 'GET' | 'POST',
  urlPath: string,
  body?: Record<string, unknown>,
  headers: Record<string, string> = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : undefined;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method,
        headers: {
          ...(payload
            ? {
                'Content-Type': 'application/json',
                'Content-Length': String(Buffer.byteLength(payload))
              }
            : {}),
          ...headers
        }
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8')
          });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe('Public profile, club, and invite pages + club recruitment APIs', () => {
  let tmpDir: string;
  let server: http.Server;
  let port: number;

  const mockPublicService = {
    async getPublicPlayerProfile(username: string) {
      if (username.toLowerCase() === 'kael_10') {
        return {
          found: true as const,
          id: 'user-kael',
          username: 'Kael_10',
          displayName: 'Kael_10',
          avatarUrl: null,
          avatarPresetId: 'preset_cyber_01',
          equippedFrameId: 'frame_default',
          equippedTagId: null,
          level: 42,
          prestige: 1,
          elo: 1640,
          matchesPlayed: 84,
          wins: 61,
          losses: 15,
          draws: 8,
          goals: 120,
          assists: 54,
          saves: 12,
          mvpCount: 28,
          club: {
            id: 'club-lxg',
            name: 'LegacyX Elite',
            acronym: 'LXG',
            crestId: 'crest_cyber',
            primaryColor: '#00e5ff',
            secondaryColor: '#0f172a',
            accentColor: '#ee9800',
            clubElo: 1480,
            role: 'president'
          },
          createdAt: '2026-12-01T00:00:00Z'
        };
      }
      return null;
    },
    async getPublicClubProfile(acronym: string) {
      if (acronym.toUpperCase() === 'LXG') {
        return {
          found: true as const,
          id: 'club-lxg',
          name: 'LegacyX Elite <script>alert("xss")</script>',
          acronym: 'LXG',
          crestId: 'crest_cyber',
          primaryColor: '#00e5ff',
          secondaryColor: '#0a0e17',
          accentColor: '#ee9800',
          description: 'Club competitivo "4v4" <img src=x onerror=alert(1)>',
          clubElo: 1480,
          matchesPlayed: 84,
          wins: 61,
          recruitmentMode: 'open' as const,
          memberCount: 14,
          roster: [
            {
              userId: 'user-kael',
              username: 'Kael_10',
              role: 'president',
              avatarUrl: null,
              avatarPresetId: 'preset_cyber_01',
              equippedFrameId: 'frame_default',
              level: 42,
              prestige: 1,
              elo: 1640,
              joinedAt: '2026-12-01T00:00:00Z'
            }
          ]
        };
      }
      return null;
    },
    async getPublicInvitePreview(code: string) {
      if (code.toUpperCase() === 'LXG-AB12CD34') {
        return {
          found: true as const,
          code: 'LXG-AB12CD34',
          valid: true,
          invalidReason: null,
          usesRemaining: 20,
          maxUses: 25,
          expiresAt: '2027-01-10T00:00:00Z',
          inviterUsername: 'Kael_10',
          club: {
            id: 'club-lxg',
            name: 'LegacyX Elite',
            acronym: 'LXG',
            crestId: 'crest_cyber',
            primaryColor: '#00e5ff',
            secondaryColor: '#0a0e17',
            accentColor: '#ee9800',
            description: 'Club competitivo sudamericano 4v4',
            clubElo: 1480,
            matchesPlayed: 84,
            wins: 61,
            recruitmentMode: 'open' as const,
            memberCount: 14
          }
        };
      }
      return null;
    },
    async updateClubRecruitmentMode(_token: string, mode: string) {
      return { success: true, recruitmentMode: mode };
    },
    async joinOpenClub(_token: string, clubId: string) {
      return { success: true, clubId, acronym: 'LXG' };
    },
    async submitClubJoinRequest(_token: string, _clubId: string, _message: string) {
      return { success: true, requestId: 'req-1' };
    },
    async listClubJoinRequests(_token: string) {
      return { success: true, requests: [], myPendingClubIds: ['club-lxg'] };
    },
    async reviewClubJoinRequest(_token: string, _requestId: string, approve: boolean) {
      return { success: true, status: approve ? 'approved' : 'rejected' };
    },
    async listClubInviteCodes(_token: string) {
      return { success: true, inviteCodes: [] };
    },
    async createClubInviteCode(_token: string, maxUses: number) {
      return {
        success: true,
        inviteCode: {
          id: 'ic-1',
          clubId: 'club-lxg',
          code: 'LXG-AB12CD34',
          maxUses,
          usesCount: 0,
          expiresAt: null,
          revokedAt: null,
          createdAt: '2026-12-29T00:00:00Z'
        }
      };
    },
    async revokeClubInviteCode(_token: string, _codeId: string) {
      return { success: true };
    },
    async redeemClubInviteCode(_token: string, _code: string) {
      return { success: true, clubId: 'club-lxg', acronym: 'LXG', clubName: 'LegacyX Elite' };
    },
    async recordPlayerReferral(_token: string) {
      return { success: true, referrerId: 'user-kael', clubId: 'club-lxg' };
    }
  } as unknown as PublicAndRecruitmentService;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'legacyx-pub-test-'));
    const html = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <title>Default Title</title>
    <meta name="description" content="Default desc" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="https://www.legacyxgo.com/" />
    <!-- hreflang-start --><!-- hreflang-end -->
    <meta property="og:type" content="website" />
    <meta property="og:title" content="Default OG" />
    <meta property="og:description" content="Default OG desc" />
    <meta property="og:url" content="https://www.legacyxgo.com/" />
    <meta property="og:image" content="https://www.legacyxgo.com/og-legacyxgo.png" />
    <meta property="og:locale" content="es_ES" />
    <meta name="twitter:title" content="Default TW" />
    <meta name="twitter:description" content="Default TW desc" />
    <meta name="twitter:image" content="https://www.legacyxgo.com/og-legacyxgo.png" />
    <script type="application/ld+json" id="ld-json-primary">{}</script>
  </head>
  <body><div id="app"></div></body>
</html>`;
    fs.writeFileSync(path.join(tmpDir, 'index.html'), html, 'utf8');

    server = createHttpServer(tmpDir, { publicService: mockPublicService });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('recognizes /u/:username, /club/:acronym, and /invite/:code in isKnownServerRoute', () => {
    expect(isKnownServerRoute('/u/Kael_10')).toBe(true);
    expect(isKnownServerRoute('/club/LXG')).toBe(true);
    expect(isKnownServerRoute('/invite/LXG-AB12CD34')).toBe(true);
    expect(isKnownServerRoute('/u/')).toBe(false);
    expect(isKnownServerRoute('/club/')).toBe(false);
    expect(isKnownServerRoute('/invite/ab')).toBe(false);
  });

  it('serves HTTP 200 with escaped Open Graph and Twitter meta tags for /u/:username, /club/:acronym, and /invite/:code', async () => {
    const profileRes = await httpRequest(port, 'GET', '/u/Kael_10');
    expect(profileRes.status).toBe(200);
    expect(profileRes.body).toContain('property="og:type" content="profile"');
    expect(profileRes.body).toContain('Kael_10 (1640 ELO');
    expect(profileRes.body).toContain('name="twitter:title"');

    const clubRes = await httpRequest(port, 'GET', '/club/LXG');
    expect(clubRes.status).toBe(200);
    expect(clubRes.body).toContain('property="og:title"');
    expect(clubRes.body).toContain('[LXG] LegacyX Elite');
    // Ensure raw script/img tags are escaped in HTML and JSON-LD
    expect(clubRes.body).not.toContain('<script>alert("xss")</script>');
    expect(clubRes.body).not.toContain('<img src=x');
    expect(clubRes.body).toContain('&lt;script&gt;');

    const inviteRes = await httpRequest(port, 'GET', '/invite/LXG-AB12CD34');
    expect(inviteRes.status).toBe(200);
    expect(inviteRes.body).toContain('Invitación a [LXG] LegacyX Elite');
    expect(inviteRes.body).toContain('Kael_10 te invitó');
  });

  it('exposes strictly public gameplay fields on /api/public/* endpoints', async () => {
    const playerRes = await httpRequest(port, 'GET', '/api/public/players/Kael_10');
    expect(playerRes.status).toBe(200);
    const playerJson = JSON.parse(playerRes.body);
    expect(playerJson.success).toBe(true);
    expect(playerJson.player.username).toBe('Kael_10');
    expect(playerJson.player.elo).toBe(1640);
    expect(playerJson.player.email).toBeUndefined();

    const clubRes = await httpRequest(port, 'GET', '/api/public/clubs/LXG');
    expect(clubRes.status).toBe(200);
    const clubJson = JSON.parse(clubRes.body);
    expect(clubJson.club.acronym).toBe('LXG');
    expect(clubJson.club.recruitmentMode).toBe('open');
    expect(clubJson.club.roster).toHaveLength(1);

    const inviteRes = await httpRequest(port, 'GET', '/api/public/invites/LXG-AB12CD34');
    expect(inviteRes.status).toBe(200);
    const inviteJson = JSON.parse(inviteRes.body);
    expect(inviteJson.invite.valid).toBe(true);
    expect(inviteJson.invite.club.acronym).toBe('LXG');

    const missingRes = await httpRequest(port, 'GET', '/api/public/players/does_not_exist');
    expect(missingRes.status).toBe(404);
  });

  it('handles club recruitment, join requests, invite codes, and referral claim APIs', async () => {
    const authHdr = { Authorization: 'Bearer fake-token' };

    const modeRes = await httpRequest(
      port,
      'POST',
      '/api/clubs/recruitment-mode',
      { mode: 'approval' },
      authHdr
    );
    expect(modeRes.status).toBe(200);
    expect(JSON.parse(modeRes.body).recruitmentMode).toBe('approval');

    const joinRes = await httpRequest(
      port,
      'POST',
      '/api/clubs/join',
      { clubId: 'club-lxg' },
      authHdr
    );
    expect(joinRes.status).toBe(200);
    expect(JSON.parse(joinRes.body).acronym).toBe('LXG');

    const reqRes = await httpRequest(
      port,
      'POST',
      '/api/clubs/requests',
      { clubId: 'club-lxg', message: 'GK' },
      authHdr
    );
    expect(reqRes.status).toBe(200);

    const reviewRes = await httpRequest(
      port,
      'POST',
      '/api/clubs/requests/review',
      { requestId: 'req-1', approve: true },
      authHdr
    );
    expect(reviewRes.status).toBe(200);
    expect(JSON.parse(reviewRes.body).status).toBe('approved');

    const createCodeRes = await httpRequest(
      port,
      'POST',
      '/api/clubs/invite-codes',
      { maxUses: 10, expiresInHours: 48 },
      authHdr
    );
    expect(createCodeRes.status).toBe(200);
    expect(JSON.parse(createCodeRes.body).inviteCode.code).toBe('LXG-AB12CD34');

    const redeemRes = await httpRequest(
      port,
      'POST',
      '/api/clubs/invite-codes/redeem',
      { code: 'LXG-AB12CD34' },
      authHdr
    );
    expect(redeemRes.status).toBe(200);

    const revokeRes = await httpRequest(
      port,
      'POST',
      '/api/clubs/invite-codes/revoke',
      { codeId: 'ic-1' },
      authHdr
    );
    expect(revokeRes.status).toBe(200);

    const refRes = await httpRequest(
      port,
      'POST',
      '/api/referrals/claim',
      { referrerUsername: 'Kael_10', sourceType: 'profile' },
      authHdr
    );
    expect(refRes.status).toBe(200);
  });

  it('includes recruitment_mode, join requests, invite codes, referrals, and RPCs in SQL migration', () => {
    const migrationPath = path.resolve(
      __dirname,
      '../../../supabase/migrations/20261231120000_public_profiles_club_recruitment_and_invites.sql'
    );
    const sql = fs.readFileSync(migrationPath, 'utf8');
    expect(sql).toContain('recruitment_mode');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.club_join_requests');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.club_invite_codes');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.player_referrals');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.get_public_player_profile');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.get_public_club_profile');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.get_public_invite_preview');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.redeem_club_invite_code');
  });
});
