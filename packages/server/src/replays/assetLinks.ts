import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';

export const DYNAMIC_REPLAY_ROUTE_RE = /^\/replay\/([A-Za-z0-9_-]{3,64})$/;

const DEFAULT_ANDROID_PACKAGE_NAME = 'com.legacyx.go';
const DEFAULT_IOS_BUNDLE_ID = 'com.legacyx.go';
const APPLE_TEAM_ID_RE = /^[A-Z0-9]{10}$/;
const REVERSE_DNS_ID_RE = /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
const DEFAULT_ANDROID_SHA256_FINGERPRINTS: readonly string[] = [
  'C8:0B:75:BD:76:A5:A2:1D:54:37:87:42:33:79:1E:CB:27:BA:47:E6:03:64:13:BF:32:D4:81:93:E4:FC:F4:41',
  '5C:8B:0D:41:3D:C1:74:9E:5E:3B:7D:DE:0B:BD:F7:47:C1:E3:14:54:19:2A:1D:AE:DB:85:05:87:A8:56:6F:DF'
];

export interface AndroidAssetLinkStatement {
  relation: string[];
  target: {
    namespace: string;
    package_name: string;
    sha256_cert_fingerprints: string[];
  };
}

export interface AppleAppSiteAssociationComponent {
  '/': string;
  comment?: string;
}

export interface AppleAppSiteAssociationDetail {
  appIDs: string[];
  components: AppleAppSiteAssociationComponent[];
}

export interface AppleAppSiteAssociationPayload {
  applinks: {
    apps: string[];
    details: AppleAppSiteAssociationDetail[];
  };
  webcredentials: {
    apps: string[];
  };
}

function normalizeReverseDnsId(raw: string | undefined, fallback: string): string {
  const candidate = (raw || '').trim();
  return REVERSE_DNS_ID_RE.test(candidate) ? candidate : fallback;
}

export function buildAndroidAssetLinksPayload(
  env: NodeJS.ProcessEnv = process.env
): AndroidAssetLinkStatement[] {
  const packageName = normalizeReverseDnsId(
    env.ANDROID_APP_PACKAGE_NAME,
    DEFAULT_ANDROID_PACKAGE_NAME
  );
  const configuredFingerprints = (env.ANDROID_ASSETLINKS_SHA256_FINGERPRINTS || '')
    .split(',')
    .map((fp) => fp.trim().toUpperCase())
    .filter((fp) => /^[0-9A-F:]+$/.test(fp));
  const fingerprints =
    configuredFingerprints.length > 0
      ? configuredFingerprints
      : [...DEFAULT_ANDROID_SHA256_FINGERPRINTS];
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: packageName,
        sha256_cert_fingerprints: fingerprints
      }
    }
  ];
}

export function buildAppleAppSiteAssociationPayload(
  env: NodeJS.ProcessEnv = process.env
): AppleAppSiteAssociationPayload {
  const rawTeamId = (env.APPLE_TEAM_ID || '').trim().toUpperCase();
  const teamId = APPLE_TEAM_ID_RE.test(rawTeamId) ? rawTeamId : '';
  const bundleId = normalizeReverseDnsId(
    env.IOS_BUNDLE_ID || env.APPLE_APP_BUNDLE_ID,
    DEFAULT_IOS_BUNDLE_ID
  );
  const appIds = teamId ? [`${teamId}.${bundleId}`] : [];

  return {
    applinks: {
      apps: [],
      details:
        appIds.length > 0
          ? [
              {
                appIDs: appIds,
                components: [
                  { '/': '/room/*', comment: 'Open LegacyX-GO room invite links in app' },
                  { '/': '/play', comment: 'Open LegacyX-GO play shell in app' },
                  { '/': '/play/*', comment: 'Open LegacyX-GO play routes in app' },
                  { '/': '/replay/*', comment: 'Open LegacyX-GO shared replays in app' }
                ]
              }
            ]
          : []
    },
    webcredentials: {
      apps: appIds
    }
  };
}

export async function resolveAndroidAssetLinksBuffer(
  normalizedDistPath: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<Buffer> {
  const hasEnvFingerprints = Boolean((env.ANDROID_ASSETLINKS_SHA256_FINGERPRINTS || '').trim());
  if (!hasEnvFingerprints) {
    const staticAssetLinksPath = path.join(normalizedDistPath, '.well-known', 'assetlinks.json');
    try {
      const st = await fs.promises.stat(staticAssetLinksPath);
      if (st.isFile()) {
        return await fs.promises.readFile(staticAssetLinksPath);
      }
    } catch {
      // Fall back to built-in Digital Asset Links JSON
    }
  }
  return Buffer.from(JSON.stringify(buildAndroidAssetLinksPayload(env), null, 2), 'utf8');
}

async function resolveAppleAppSiteAssociationBuffer(
  normalizedDistPath: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<Buffer> {
  const hasEnvTeamId = Boolean((env.APPLE_TEAM_ID || '').trim());
  if (!hasEnvTeamId) {
    const staticAasaPath = path.join(
      normalizedDistPath,
      '.well-known',
      'apple-app-site-association'
    );
    try {
      const st = await fs.promises.stat(staticAasaPath);
      if (st.isFile()) {
        return await fs.promises.readFile(staticAasaPath);
      }
    } catch {
      // Fall back to generated Apple App Site Association JSON
    }
  }
  return Buffer.from(JSON.stringify(buildAppleAppSiteAssociationPayload(env), null, 2), 'utf8');
}

export async function tryHandleAssetLinksRequest(
  pathname: string,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  normalizedDistPath: string,
  applySecurityHeaders: (req: http.IncomingMessage, headers: Record<string, string>) => void,
  sendCompressed: (
    req: http.IncomingMessage,
    res: http.ServerResponse,
    status: number,
    headers: Record<string, string>,
    data: Buffer,
    ext: string
  ) => Promise<void>
): Promise<boolean> {
  const isAndroidAssetLinks = pathname === '/.well-known/assetlinks.json';
  const isAppleAssociation = pathname === '/.well-known/apple-app-site-association';
  if (
    (!isAndroidAssetLinks && !isAppleAssociation) ||
    (req.method !== 'GET' && req.method !== 'HEAD')
  ) {
    return false;
  }
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'public, max-age=3600'
  };
  applySecurityHeaders(req, headers);
  const payloadBuf = isAndroidAssetLinks
    ? await resolveAndroidAssetLinksBuffer(normalizedDistPath)
    : await resolveAppleAppSiteAssociationBuffer(normalizedDistPath);
  if (req.method === 'HEAD') {
    headers['Content-Length'] = String(payloadBuf.byteLength);
    res.writeHead(200, headers);
    res.end();
    return true;
  }
  await sendCompressed(req, res, 200, headers, payloadBuf, '.json');
  return true;
}
