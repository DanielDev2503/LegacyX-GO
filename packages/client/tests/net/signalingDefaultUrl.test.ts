import { afterEach, describe, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { isNativeOrEmbeddedOrigin } from '../../src/net/apiBase';
import { getDefaultSignalingUrl } from '../../src/net/SignalingClient';

function stubWindowLocation(urlStr: string): void {
  const parsed = new URL(urlStr);
  vi.stubGlobal('window', {
    location: {
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: parsed.port,
      host: parsed.host,
      origin: parsed.origin
    }
  });
}

describe('getDefaultSignalingUrl and isNativeOrEmbeddedOrigin', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('returns wss://www.legacyxgo.com on Capacitor Android (https://localhost) when VITE_SIGNALING_URL is unset', () => {
    vi.stubEnv('VITE_SIGNALING_URL', '');
    vi.stubEnv('VITE_API_URL', '');
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
    stubWindowLocation('https://localhost/play');

    expect(isNativeOrEmbeddedOrigin()).toBe(true);
    expect(getDefaultSignalingUrl()).toBe('wss://www.legacyxgo.com');
  });

  it('returns wss://www.legacyxgo.com on Capacitor iOS (capacitor://localhost) when VITE_SIGNALING_URL is unset', () => {
    vi.stubEnv('VITE_SIGNALING_URL', '');
    vi.stubEnv('VITE_API_URL', '');
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
    stubWindowLocation('capacitor://localhost/play');

    expect(isNativeOrEmbeddedOrigin()).toBe(true);
    expect(getDefaultSignalingUrl()).toBe('wss://www.legacyxgo.com');
  });

  it('converts HTTP VITE_API_URL to ws:// on native Capacitor origins', () => {
    vi.stubEnv('VITE_SIGNALING_URL', '');
    vi.stubEnv('VITE_API_URL', 'http://staging.legacyxgo.com:8080/api');
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    stubWindowLocation('https://localhost/play');

    expect(isNativeOrEmbeddedOrigin()).toBe(true);
    expect(getDefaultSignalingUrl()).toBe('ws://staging.legacyxgo.com:8080');
  });

  it('honors explicit VITE_SIGNALING_URL over native origin fallback', () => {
    vi.stubEnv('VITE_SIGNALING_URL', 'wss://edge.legacyxgo.com');
    stubWindowLocation('capacitor://localhost/play');

    expect(getDefaultSignalingUrl()).toBe('wss://edge.legacyxgo.com');
  });

  it('preserves ws://localhost:8080 on Vite dev server port 5173', () => {
    vi.stubEnv('VITE_SIGNALING_URL', '');
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
    stubWindowLocation('http://localhost:5173/play');

    expect(isNativeOrEmbeddedOrigin()).toBe(false);
    expect(getDefaultSignalingUrl()).toBe('ws://localhost:8080');
  });

  it('preserves same-host WebSockets on standard web origins', () => {
    vi.stubEnv('VITE_SIGNALING_URL', '');
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);

    stubWindowLocation('https://www.legacyxgo.com/play');
    expect(isNativeOrEmbeddedOrigin()).toBe(false);
    expect(getDefaultSignalingUrl()).toBe('wss://www.legacyxgo.com');

    stubWindowLocation('http://staging.example.com:8080/play');
    expect(isNativeOrEmbeddedOrigin()).toBe(false);
    expect(getDefaultSignalingUrl()).toBe('ws://staging.example.com:8080');
  });
});
