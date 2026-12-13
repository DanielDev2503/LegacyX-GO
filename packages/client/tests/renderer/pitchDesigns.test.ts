import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createStadium, type StadiumId } from '@legacyx/core';
import {
  VALID_PITCH_DESIGN_IDS,
  isPitchDesignId,
  normalizePitchDesignId,
  getPitchOuterBgColor,
  getPitchPostStyle,
  renderPitchDesignToCanvas,
  renderPitchAmbientOverlay,
  renderPitchPreviewCanvas,
  type PitchDesignId
} from '../../src/renderer/pitchDesigns';
import { StadiumRenderer } from '../../src/renderer/StadiumRenderer';
import { GameRenderer } from '../../src/renderer/GameRenderer';
import { PITCH_CATALOG, getPitchById } from '../../src/ui/config/cosmeticsCatalog';

function createStrictPitchCtx() {
  const shadowBlurWrites: unknown[] = [];
  const shadowColorWrites: unknown[] = [];
  let drawImageCalls = 0;

  const grad = { addColorStop: vi.fn() };

  const ctx: any = {
    fillStyle: '#000000',
    strokeStyle: '#ffffff',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    font: '12px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    get shadowBlur() {
      return 0;
    },
    set shadowBlur(val: unknown) {
      shadowBlurWrites.push(val);
    },
    get shadowColor() {
      return '';
    },
    set shadowColor(val: unknown) {
      shadowColorWrites.push(val);
    },
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    setTransform: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    quadraticCurveTo: vi.fn(),
    rect: vi.fn(),
    roundRect: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    clearRect: vi.fn(),
    fillText: vi.fn(),
    setLineDash: vi.fn(),
    drawImage: vi.fn(() => {
      drawImageCalls++;
    }),
    createLinearGradient: vi.fn(() => grad),
    createRadialGradient: vi.fn(() => grad),
    measureText: vi.fn(() => ({ width: 24 }))
  };

  return {
    ctx,
    shadowBlurWrites,
    shadowColorWrites,
    get drawImageCalls() {
      return drawImageCalls;
    }
  };
}

function createFakeCanvas(width = 800, height = 500, ctx?: any) {
  const recorded = ctx ?? createStrictPitchCtx().ctx;
  return {
    width,
    height,
    clientWidth: width,
    clientHeight: height,
    style: {},
    getContext: vi.fn(() => recorded)
  } as unknown as HTMLCanvasElement;
}

describe('Pitch Cosmetics & Proportional Renderer (pitchDesigns)', () => {
  let createdCanvases: any[];

  beforeEach(() => {
    createdCanvases = [];
    vi.stubGlobal('document', {
      createElement: vi.fn((tag: string) => {
        if (tag === 'canvas') {
          const c = createFakeCanvas(0, 0);
          createdCanvases.push(c);
          return c;
        }
        return {};
      })
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defines 8 total pitch designs (1 default + 7 custom) matching PITCH_CATALOG and prices', () => {
    expect(VALID_PITCH_DESIGN_IDS).toHaveLength(8);
    expect(PITCH_CATALOG).toHaveLength(8);

    for (const id of VALID_PITCH_DESIGN_IDS) {
      expect(isPitchDesignId(id)).toBe(true);
      const item = getPitchById(id);
      expect(item).toBeDefined();
      expect(item?.category).toBe('pitch');
    }

    expect(getPitchById('pitch_cyber_default')?.priceCoins).toBe(0);
    expect(getPitchById('pitch_cyber_default')?.unlockSource).toBe('free');
    expect(getPitchById('pitch_botanical_garden')?.priceCoins).toBe(0);
    expect(getPitchById('pitch_botanical_garden')?.unlockSource).toBe('free');

    const shopPitches = PITCH_CATALOG.filter((p) => p.unlockSource === 'shop');
    expect(shopPitches).toHaveLength(6);
    expect(shopPitches.map((p) => [p.id, p.priceCoins])).toEqual([
      ['pitch_urban_street', 280],
      ['pitch_world_stadium', 340],
      ['pitch_arctic_ice', 440],
      ['pitch_volcanic_magma', 480],
      ['pitch_imperial_gold', 640],
      ['pitch_cosmic_galaxy', 720]
    ]);
  });

  it('normalizes unknown or guest pitch IDs safely back to pitch_cyber_default', () => {
    expect(isPitchDesignId('pitch_botanical_garden')).toBe(true);
    expect(isPitchDesignId('pitch_unknown')).toBe(false);
    expect(normalizePitchDesignId(undefined)).toBe('pitch_cyber_default');
    expect(normalizePitchDesignId('invalid_id')).toBe('pitch_cyber_default');
    expect(normalizePitchDesignId('pitch_volcanic_magma')).toBe('pitch_volcanic_magma');
  });

  it('renders all 8 pitch designs proportionally across all 7 stadium sizes with ZERO shadowBlur/shadowColor', () => {
    const stadiumIds: StadiumId[] = [
      'individual',
      'AF 3v3',
      'small',
      'classic',
      'big',
      '7v7',
      '11v11'
    ];

    for (const stadiumId of stadiumIds) {
      const stadium = createStadium(stadiumId);
      const goalSize = stadium.goals?.[0]?.size ?? stadium.goalSize ?? stadium.goalHalfHeight * 2;
      const runOff = stadium.runOff || 45;
      const padX = Math.round(Math.max(runOff, stadium.goalDepth || 35) + 64);
      const padY = Math.round(runOff + 64);

      for (const design of VALID_PITCH_DESIGN_IDS) {
        const rec = createStrictPitchCtx();
        const params = {
          design,
          width: stadium.width ?? stadium.halfWidth * 2,
          height: stadium.height ?? stadium.halfHeight * 2,
          goalSize,
          goalDepth: stadium.goalDepth || 35,
          centerRadius: stadium.centerRadius,
          runOff,
          padX,
          padY,
          isDark: true,
          redTeamColor: '#FF0055',
          blueTeamColor: '#00E5FF'
        };

        expect(() => renderPitchDesignToCanvas(rec.ctx, params)).not.toThrow();
        expect(() => renderPitchAmbientOverlay(rec.ctx, params, 1.25)).not.toThrow();
        expect(rec.shadowBlurWrites).toEqual([]);
        expect(rec.shadowColorWrites).toEqual([]);
      }
    }
  });

  it('renders Shop/Settings preview canvas across all aspect modes without shadowBlur', () => {
    const modes: Array<'3v3' | '1v1' | '7v7' | '11v11'> = ['3v3', '1v1', '7v7', '11v11'];
    for (const design of VALID_PITCH_DESIGN_IDS) {
      for (const mode of modes) {
        const rec = createStrictPitchCtx();
        expect(() =>
          renderPitchPreviewCanvas(rec.ctx, 320, 200, design, 2.0, 'dark', mode)
        ).not.toThrow();
        expect(rec.shadowBlurWrites).toEqual([]);
        expect(rec.shadowColorWrites).toEqual([]);
      }
      expect(getPitchOuterBgColor(design, 'dark')).toMatch(/^#[0-9a-fA-F]{6}$/);
      const leftPost = getPitchPostStyle(design, true, '#FF0055', '#00E5FF');
      const rightPost = getPitchPostStyle(design, false, '#FF0055', '#00E5FF');
      expect(leftPost.coreStops).toHaveLength(4);
      expect(rightPost.coreStops).toHaveLength(4);
    }
  });

  it('StadiumRenderer uses padded offscreen cache for custom designs and reuses it across frames', () => {
    const stadium = createStadium('classic');
    const renderer = new StadiumRenderer(stadium);

    expect(renderer.pitchDesign).toBe('pitch_cyber_default');
    expect(renderer.cachedCanvas?.width).toBe(stadium.width);
    expect(renderer.cachedCanvas?.height).toBe(stadium.height);

    renderer.setPitchDesign('pitch_botanical_garden' as PitchDesignId);
    expect(renderer.pitchDesign).toBe('pitch_botanical_garden');
    expect(renderer.cachedCanvas).not.toBeNull();
    expect(renderer.cachedCanvas!.width).toBeGreaterThan(stadium.width);
    expect(renderer.cachedCanvas!.height).toBeGreaterThan(stadium.height);

    const cachedRef = renderer.cachedCanvas;
    const frameRec = createStrictPitchCtx();
    renderer.renderPitch(frameRec.ctx, stadium, 1 / 60);
    renderer.renderPitch(frameRec.ctx, stadium, 1 / 60);
    renderer.renderPosts(frameRec.ctx, stadium);

    expect(renderer.cachedCanvas).toBe(cachedRef);
    expect(frameRec.drawImageCalls).toBe(2);
    expect(frameRec.shadowBlurWrites).toEqual([]);
    expect(frameRec.shadowColorWrites).toEqual([]);
  });

  it('GameRenderer.setPitchDesign & setVfxCosmeticMode wire pitch design and ambient toggle', () => {
    const rec = createStrictPitchCtx();
    const canvas = createFakeCanvas(1280, 720, rec.ctx);
    const stadium = createStadium('AF 3v3');
    const gameRenderer = new GameRenderer(canvas, { stadium, theme: 'dark' });

    gameRenderer.setPitchDesign('pitch_cosmic_galaxy');
    expect(gameRenderer.stadiumRenderer.pitchDesign).toBe('pitch_cosmic_galaxy');
    expect(gameRenderer.stadiumRenderer.ambientEnabled).toBe(true);

    gameRenderer.setVfxCosmeticMode('basic');
    expect(gameRenderer.stadiumRenderer.ambientEnabled).toBe(false);

    gameRenderer.setVfxCosmeticMode('self_only');
    expect(gameRenderer.stadiumRenderer.ambientEnabled).toBe(true);
  });
});
