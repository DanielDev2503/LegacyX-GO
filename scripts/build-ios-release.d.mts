export const ROOT_DIR: string;
export const CLIENT_DIR: string;
export const IOS_APP_DIR: string;
export const IOS_OUT_DIR: string;

export interface IosReleaseConfig {
  teamId: string;
  bundleId: string;
  exportMethod: string;
  signingStyle: 'automatic' | 'manual';
  provisioningProfile: string;
  admobIosAppId: string;
  signalingUrl: string;
  apiKeyId: string;
  apiIssuerId: string;
}

export interface ValidateIosReleaseConfigOptions {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  syncOnly?: boolean;
  dryRun?: boolean;
  upload?: boolean;
}

export interface ValidateIosReleaseConfigResult {
  ok: boolean;
  errors: string[];
  config: IosReleaseConfig;
}

export function loadEnvDefaults(envFilePath: string): Record<string, string>;

export function validateIosReleaseConfig(
  options?: ValidateIosReleaseConfigOptions
): ValidateIosReleaseConfigResult;

export function buildExportOptionsPlist(options: {
  teamId: string;
  bundleId?: string;
  exportMethod?: string;
  signingStyle?: 'automatic' | 'manual';
  provisioningProfile?: string;
}): string;

export function resolveXcodeArchiveArgs(options: {
  iosAppDir?: string;
  archivePath?: string;
  teamId: string;
  signingStyle?: 'automatic' | 'manual';
  provisioningProfile?: string;
  admobIosAppId?: string;
  existsSync?: (p: string) => boolean;
}): string[];
