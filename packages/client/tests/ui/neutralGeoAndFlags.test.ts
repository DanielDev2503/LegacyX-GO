// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render } from '@testing-library/svelte';
import fs from 'node:fs';
import path from 'node:path';
import { detectUserRegion } from '../../src/ui/state/regionDetection';
import CountryFlagSvg from '../../src/ui/components/CountryFlagSvg.svelte';
import { VALID_ISO_COUNTRY_CODES } from '../../src/ui/components/isoCountryCodes';

describe('Neutral region detection & full ISO-3166-1 alpha-2 CountryFlagSvg', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('detectUserRegion', () => {
    it('detects Africa, Middle East, India, Southeast Asia, Eastern Europe, and Oceania accurately', () => {
      expect(detectUserRegion('Africa/Johannesburg')).toBe('AF - South');
      expect(detectUserRegion('Africa/Cairo')).toBe('AF - North');
      expect(detectUserRegion('Africa/Lagos')).toBe('AF - West');
      expect(detectUserRegion('Africa/Nairobi')).toBe('AF - East');
      expect(detectUserRegion('Asia/Dubai')).toBe('ME - Middle East');
      expect(detectUserRegion('Asia/Riyadh')).toBe('ME - Middle East');
      expect(detectUserRegion('Europe/Istanbul')).toBe('ME - Istanbul');
      expect(detectUserRegion('Asia/Kolkata')).toBe('AS - India');
      expect(detectUserRegion('Asia/Singapore')).toBe('AS - Singapore');
      expect(detectUserRegion('Asia/Bangkok')).toBe('AS - Southeast');
      expect(detectUserRegion('Asia/Jakarta')).toBe('AS - Southeast');
      expect(detectUserRegion('Asia/Seoul')).toBe('AS - Seoul');
      expect(detectUserRegion('Europe/Warsaw')).toBe('EU - East');
      expect(detectUserRegion('Europe/Kyiv')).toBe('EU - East');
      expect(detectUserRegion('Europe/Stockholm')).toBe('EU - North');
      expect(detectUserRegion('Australia/Sydney')).toBe('OC - Sydney');
      expect(detectUserRegion('Pacific/Auckland')).toBe('OC - Oceania');
      expect(detectUserRegion('America/Bogota')).toBe('SA - Bogotá');
    });

    it('never returns SA - Bogotá for non-Colombian timezones, empty timezones, or runtime errors', () => {
      const nonColombian = [
        '',
        'UTC',
        'Etc/UTC',
        'America/Panama',
        'America/Costa_Rica',
        'America/Unknown_City',
        'Atlantic/Bermuda',
        'Indian/Mauritius',
        'Invalid/Zone'
      ];
      for (const tz of nonColombian) {
        expect(detectUserRegion(tz)).not.toBe('SA - Bogotá');
      }
      expect(detectUserRegion('')).toBe('Global');
      expect(detectUserRegion('UTC')).toBe('Global');
      expect(detectUserRegion('Invalid/Zone')).toBe('Global');

      vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
        throw new Error('Intl unavailable');
      });
      expect(detectUserRegion()).toBe('Global');
    });
  });

  describe('CountryFlagSvg', () => {
    it('renders distinct static SVG flags for KR, AU, NL, PL, SE, TR, IN, ZA and other ISO codes', () => {
      const requiredCodes = ['KR', 'AU', 'NL', 'PL', 'SE', 'TR', 'IN', 'ZA', 'CO', 'US', 'JP'];
      const renderedSrcs = new Set<string>();

      for (const code of requiredCodes) {
        const { container, unmount } = render(CountryFlagSvg, { props: { code, size: 20 } });
        const img = container.querySelector('img.flag-img') as HTMLImageElement | null;
        const svg = container.querySelector('svg.flag-svg');
        expect(img).not.toBeNull();
        expect(svg).toBeNull();
        expect(img?.getAttribute('src')).toBe(`/flags/${code.toLowerCase()}.svg`);
        expect(img?.getAttribute('alt')).toBe(code);
        renderedSrcs.add(img!.getAttribute('src')!);
        unmount();
      }
      expect(renderedSrcs.size).toBe(requiredCodes.length);
    });

    it('renders the globe SVG only for UN or invalid country codes', () => {
      for (const invalid of ['UN', 'XX', 'ZZ', '']) {
        const { container, unmount } = render(CountryFlagSvg, {
          props: { code: invalid, size: 20 }
        });
        expect(container.querySelector('img.flag-img')).toBeNull();
        expect(container.querySelector('svg.flag-svg')).not.toBeNull();
        unmount();
      }
    });

    it('backs every VALID_ISO_COUNTRY_CODES entry with a non-empty static SVG file in public/flags', () => {
      expect(VALID_ISO_COUNTRY_CODES.size).toBeGreaterThanOrEqual(245);
      const flagsDir = path.resolve(import.meta.dirname, '../../public/flags');
      for (const code of VALID_ISO_COUNTRY_CODES) {
        const filePath = path.join(flagsDir, `${code.toLowerCase()}.svg`);
        expect(fs.existsSync(filePath)).toBe(true);
      }
    });
  });
});
