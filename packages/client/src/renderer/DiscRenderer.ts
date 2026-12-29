import {
  DEFAULT_GAMEPLAY_CONFIG,
  type DiscSnapshot,
  type CompactDiscState,
  type PlayerPosition
} from '@legacyx/core';
import {
  drawBallDesign,
  isBallSkin,
  WORLD_CUP_BALL_SKINS,
  type BallSkin,
  type WorldCupBallSkin
} from './ballDesigns.js';

import {
  drawKitPatternShapes,
  normalizeKitPattern,
  type KitPatternId
} from '../ui/utils/kitPatterns.js';
import { safeStorageGetItem } from '../controllers/utils/safeStorage.js';

export interface ActivePitchEmote {
  emoji: string;
  expiresAt: number;
}

export const activePitchEmotes = new Map<number, ActivePitchEmote>();

export function triggerPitchEmote(
  playerId: number,
  emoji: string,
  durationMs: number = 2000
): void {
  activePitchEmotes.set(playerId, {
    emoji,
    expiresAt: (typeof performance !== 'undefined' ? performance.now() : Date.now()) + durationMs
  });
}

export function clearPitchEmotes(): void {
  activePitchEmotes.clear();
}

export interface PlayerVisualInfo {
  nickname?: string;
  number?: number | string;
  avatar?: string;
  avatarType?: 'emoji' | 'text' | 'letters';
  outlineColor?: string;
  hasOutline?: boolean;
  tertiaryColor?: string;
  kit?: any;
  position?: PlayerPosition;
  activeEmote?: { emoji: string; timer: number };
  turboSkinId?: string;
  magnusSkinId?: string;
  goalExplosionId?: string;
}

const TURBO_TRAIL_CAPACITY = 16;
const MAX_DISC_SPRITE_CACHE = 128;
const MAX_NICKNAME_SPRITE_CACHE = 128;
const DISC_SPRITE_PAD = 2;
const NICKNAME_FONT = '700 10px "Plus Jakarta Sans", "Space Grotesk", sans-serif';
const EMOJI_AVATAR_REGEX = /[\p{Emoji_Presentation}\p{Extended_Pictographic}]/u;

const POSITION_BADGE_COLORS: Record<PlayerPosition, { bg: string; border: string; text: string }> =
  {
    GK: { bg: 'rgba(20, 14, 4, 0.9)', border: '#f59e0b', text: '#fbbf24' },
    DFC: { bg: 'rgba(4, 18, 28, 0.9)', border: '#00e5ff', text: '#67e8f9' },
    MC: { bg: 'rgba(4, 22, 16, 0.9)', border: '#10b981', text: '#34d399' },
    ST: { bg: 'rgba(28, 8, 12, 0.9)', border: '#ff4757', text: '#ff6b81' }
  };

type SpriteCanvas = HTMLCanvasElement | OffscreenCanvas;

interface CachedDiscSprite {
  canvas: SpriteCanvas;
  logicalSize: number;
  halfSize: number;
}

interface CachedNicknameSprite {
  canvas: SpriteCanvas;
  logicalWidth: number;
  logicalHeight: number;
}

interface GhostSlot {
  x: number;
  y: number;
  alpha: number;
  active: boolean;
  color: string;
  radius: number;
}

interface TurboParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  active: boolean;
  size: number;
  color: string;
}

interface PlayerTurboBuffer {
  posX: Float32Array;
  posY: Float32Array;
  radius: number;
  team: number;
  head: number;
  count: number;
}

const PHI = (1 + Math.sqrt(5)) / 2;
const INV_NORM = 1 / Math.sqrt(1 + PHI * PHI);

export class DiscRenderer {
  public static readonly ICOSA_X = new Float32Array([
    -1 * INV_NORM,
    1 * INV_NORM,
    -1 * INV_NORM,
    1 * INV_NORM,
    0,
    0,
    0,
    0,
    -PHI * INV_NORM,
    PHI * INV_NORM,
    -PHI * INV_NORM,
    PHI * INV_NORM
  ]);
  public static readonly ICOSA_Y = new Float32Array([
    -PHI * INV_NORM,
    -PHI * INV_NORM,
    PHI * INV_NORM,
    PHI * INV_NORM,
    -1 * INV_NORM,
    1 * INV_NORM,
    -1 * INV_NORM,
    1 * INV_NORM,
    0,
    0,
    0,
    0
  ]);
  public static readonly ICOSA_Z = new Float32Array([
    0,
    0,
    0,
    0,
    -PHI * INV_NORM,
    -PHI * INV_NORM,
    PHI * INV_NORM,
    PHI * INV_NORM,
    -1 * INV_NORM,
    -1 * INV_NORM,
    1 * INV_NORM,
    1 * INV_NORM
  ]);

  public ballRadius: number = DEFAULT_GAMEPLAY_CONFIG.ballRadius;
  public playerRadius: number = DEFAULT_GAMEPLAY_CONFIG.playerRadius;
  public kickMargin: number = DEFAULT_GAMEPLAY_CONFIG.kickMargin;
  public ballSkin: BallSkin = 'classic';
  public ballMode: 'texture' | 'color' = 'texture';
  public ballCustomColor: string = '#ffffff';
  public theme: 'dark' | 'light' = 'dark';
  public redKit?: any;
  public blueKit?: any;
  public playerInfos: Map<number, PlayerVisualInfo> = new Map();
  public useCustomTurboVfx: boolean = false;
  public useCustomMagnusVfx: boolean = false;
  private ballRotMat: Float32Array = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  private ballRotFrames: number = 0;

  // Capacidad potencia de 2 (16) para máscara binaria (& 15) sin corrupción de anillo
  private static readonly POWER_TRAIL_CAPACITY = 16;
  private static readonly POWER_TRAIL_PALETTE = [
    '#FF5000',
    '#FF5B00',
    '#FF6600',
    '#FF7200',
    '#FF7E00',
    '#FF8A00',
    '#FF9600',
    '#FFA200',
    '#FFAE00',
    '#FFBA00',
    '#FFC600',
    '#FFD200',
    '#FFDC00',
    '#FFE420',
    '#FFEC40',
    '#FFF260'
  ] as const;
  private powerTrailX: Float32Array = new Float32Array(16);
  private powerTrailY: Float32Array = new Float32Array(16);
  private powerTrailHead: number = 0;
  private powerTrailCount: number = 0;

  private ghostMap: Map<number, GhostSlot[]> = new Map();
  private turboParticles: TurboParticle[] = [];
  private nextParticleIdx: number = 0;
  private ribbonMap: Map<number, PlayerTurboBuffer> = new Map();

  private static readonly BALL_TRAIL_CAPACITY = 16;
  private ballTrailX: Float32Array = new Float32Array(16);
  private ballTrailY: Float32Array = new Float32Array(16);
  private ballTrailSpin: Float32Array = new Float32Array(16);
  private ballTrailHead: number = 0;
  private ballTrailCount: number = 0;
  public ballTrailEnabled: boolean = true;
  public playerGlowEnabled: boolean = true;

  private scratchLeftX: Float32Array = new Float32Array(TURBO_TRAIL_CAPACITY);
  private scratchLeftY: Float32Array = new Float32Array(TURBO_TRAIL_CAPACITY);
  private scratchRightX: Float32Array = new Float32Array(TURBO_TRAIL_CAPACITY);
  private scratchRightY: Float32Array = new Float32Array(TURBO_TRAIL_CAPACITY);
  private scratchCoreLeftX: Float32Array = new Float32Array(TURBO_TRAIL_CAPACITY);
  private scratchCoreLeftY: Float32Array = new Float32Array(TURBO_TRAIL_CAPACITY);
  private scratchCoreRightX: Float32Array = new Float32Array(TURBO_TRAIL_CAPACITY);
  private scratchCoreRightY: Float32Array = new Float32Array(TURBO_TRAIL_CAPACITY);

  public isPaused: boolean = false;
  public stadiumBounds: {
    halfWidth: number;
    halfHeight: number;
    goalDepth: number;
    goalHalfHeight: number;
    runOff?: number;
  } | null = null;
  public dampingBall: number = 0.99;
  public dampingPlayer: number = 0.96;
  public showTypingIndicator: boolean = true;
  public showPlayerAvatars: boolean = true;
  public showPositionTags: boolean = true;
  public showPlayerNicknames: boolean = true;
  public replayEmotes = new Map<number, { emoji: string; progress: number }>();

  // Reusable per-frame scratch buffers to avoid GC allocations during render()
  private frameRenderDiscs: DiscSnapshot[] = [];
  private activeTurboIds = new Set<number>();
  private activePlayerIds = new Set<number>();
  private playerDiscSpriteCache: Map<string, CachedDiscSprite> = new Map();
  private nicknameSpriteCache: Map<string, CachedNicknameSprite> = new Map();

  private scratchDisc: DiscSnapshot = {
    id: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: 15,
    team: 0,
    avatar: '',
    kicking: false,
    stamina: 100,
    isDashing: false,
    isTurbo: false,
    isTyping: false
  };

  constructor() {
    const savedSkin = safeStorageGetItem('haxball_ball_skin');
    if (savedSkin && isBallSkin(savedSkin)) {
      this.ballSkin = savedSkin;
    }

    for (let i = 0; i < 120; i++) {
      this.turboParticles.push({
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        alpha: 0,
        active: false,
        size: 3.0,
        color: 'rgba(0, 229, 255, '
      });
    }
  }

  public setStadiumBounds(
    bounds: {
      halfWidth: number;
      halfHeight: number;
      goalDepth: number;
      goalHalfHeight: number;
      runOff?: number;
    } | null
  ): void {
    this.stadiumBounds = bounds;
  }

  public isBallControlledLocally(
    ball: DiscSnapshot,
    discs: DiscSnapshot[],
    localDiscId?: number | null
  ): boolean {
    if (localDiscId === null || localDiscId === undefined) return false;
    for (let i = 0; i < discs.length; i++) {
      const d = discs[i]!;
      if (d.id === localDiscId && d.team !== 0) {
        const dx = ball.x - d.x;
        const dy = ball.y - d.y;
        const touchDist =
          (ball.radius || this.ballRadius) + (d.radius || this.playerRadius) + this.kickMargin;
        if (dx * dx + dy * dy <= touchDist * touchDist && d.kicking) {
          return true;
        }
        break;
      }
    }
    return false;
  }

  public draw(
    ctx: CanvasRenderingContext2D,
    discs: DiscSnapshot[],
    localDiscId?: number | null
  ): void {
    this.render(ctx, discs, localDiscId);
  }

  /** Copia discos en buffer preasignado (renderizador 100% de solo lectura; la física/extrapolación viven en SharedSimSync). */
  private populateFrameRenderDiscs(discs: DiscSnapshot[]): void {
    for (let i = 0; i < discs.length; i++) {
      const renderD = discs[i]!;
      let slot = this.frameRenderDiscs[i];
      if (!slot) {
        slot = {
          id: 0,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          radius: 0,
          team: 0,
          avatar: '',
          kicking: false,
          stamina: 100,
          isDashing: false,
          isTurbo: false,
          isTyping: false
        };
        this.frameRenderDiscs[i] = slot;
      }
      slot.id = renderD.id;
      slot.x = renderD.x;
      slot.y = renderD.y;
      slot.vx = renderD.vx;
      slot.vy = renderD.vy;
      slot.radius = renderD.radius;
      slot.team = renderD.team;
      slot.avatar = renderD.avatar;
      slot.kicking = renderD.kicking;
      slot.stamina = renderD.stamina;
      slot.isDashing = renderD.isDashing;
      slot.isTurbo = renderD.isTurbo;
      slot.isTyping = renderD.isTyping;
      slot.spin = renderD.spin;
      slot.isSpinActive = renderD.isSpinActive;
      slot.curveFactor = renderD.curveFactor;
      slot.isPowerShot = renderD.isPowerShot;
      if ((renderD as any).isKicking !== undefined || 'isKicking' in slot) {
        (slot as any).isKicking = (renderD as any).isKicking;
      }
    }
    this.frameRenderDiscs.length = discs.length;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    discs: DiscSnapshot[],
    localDiscId?: number | null
  ): void {
    ctx.save();

    this.populateFrameRenderDiscs(discs);

    const renderCount = this.frameRenderDiscs.length;
    this.activeTurboIds.clear();
    this.activePlayerIds.clear();
    let ballDisc: DiscSnapshot | undefined;

    for (let i = 0; i < renderCount; i++) {
      const renderD = this.frameRenderDiscs[i]!;
      if (renderD.team === 0) {
        if (!ballDisc) ballDisc = renderD;
        continue;
      }
      this.activePlayerIds.add(renderD.id);
      if (renderD.isDashing) {
        this.recordDashGhost(renderD);
      }
      if (renderD.isTurbo && !this.useCustomTurboVfx) {
        this.activeTurboIds.add(renderD.id);
        this.recordRibbonPoint(renderD);
        this.emitTurboParticle(renderD);
      }
    }

    if (!this.useCustomTurboVfx) {
      for (const [id, buf] of this.ribbonMap.entries()) {
        if (!this.activeTurboIds.has(id) && buf.count > 0) {
          buf.count--;
        }
      }
    }

    if (ballDisc) {
      const bx = ballDisc.x;
      const by = ballDisc.y;
      if (!this.useCustomMagnusVfx) {
        const spinVal = ballDisc.spin ?? (ballDisc.curveFactor ? ballDisc.curveFactor / 10 : 0);
        const isSpinning = Math.abs(spinVal) > 0.001;
        if (isSpinning) {
          this.recordBallTrailPoint(bx, by, spinVal);
        } else {
          this.ballTrailCount = 0;
        }
      }

      if (ballDisc.isPowerShot) {
        this.recordPowerTrailPoint(bx, by);
      } else if (this.powerTrailCount > 0) {
        this.powerTrailCount--;
      }
    }

    if (!this.useCustomTurboVfx) {
      this.renderRibbonTrails(ctx);
      this.renderTurboParticles(ctx);
    }
    this.renderDashGhosts(ctx);
    if (ballDisc) {
      const ballRadius = ballDisc.radius || this.ballRadius;
      if (!this.useCustomMagnusVfx) {
        this.renderBallMagnusTrail(ctx, ballRadius);
      }
      this.renderBallPowerTrail(ctx, ballRadius);
    }

    for (let i = 0; i < renderCount; i++) {
      const renderD = this.frameRenderDiscs[i]!;
      if (renderD.team !== 0) {
        this.renderStaminaBar(ctx, renderD);
      }
    }

    for (let i = 0; i < renderCount; i++) {
      const renderD = this.frameRenderDiscs[i]!;
      if (renderD.team !== 0) {
        const info = this.playerInfos.get(renderD.id);
        this.renderPlayerDisc(
          ctx,
          renderD,
          renderD.id === localDiscId,
          false,
          info?.nickname,
          info
        );
      }
    }

    for (let i = 0; i < renderCount; i++) {
      const renderD = this.frameRenderDiscs[i]!;
      if (renderD.team === 0) {
        this.renderBallDisc(ctx, renderD);
      }
    }

    ctx.restore();
  }

  // Overloaded renderBall supporting both DiscSnapshot and GameRenderer's positional call
  public renderBall(
    ctx: CanvasRenderingContext2D,
    xOrDisc: number | DiscSnapshot,
    y: number = 0,
    vx: number = 0,
    vy: number = 0,
    flags: number = 0,
    spin: number = 0,
    _dt: number = 1 / 60
  ): void {
    if (typeof xOrDisc === 'object') {
      this.renderBallDisc(ctx, xOrDisc);
      return;
    }

    const s = this.scratchDisc;
    s.id = 0;
    s.team = 0;
    s.x = xOrDisc;
    s.y = y;
    s.vx = vx;
    s.vy = vy;
    s.radius = this.ballRadius;
    s.spin = spin;
    s.isSpinActive = Math.abs(spin) > 0.001;
    s.isPowerShot = (flags & (1 << 3)) !== 0;
    this.renderBallDisc(ctx, s);
  }

  // Overloaded renderPlayer supporting both CompactDiscState and DiscSnapshot
  public renderPlayer(
    ctx: CanvasRenderingContext2D,
    player: CompactDiscState | DiscSnapshot,
    isLocalPlayer: boolean = false,
    playerInfoOrRenderStamina?: PlayerVisualInfo | boolean
  ): void {
    const isSnap = 'avatar' in player;
    if (isSnap && typeof playerInfoOrRenderStamina !== 'object') {
      this.renderPlayerDisc(
        ctx,
        player as DiscSnapshot,
        isLocalPlayer,
        playerInfoOrRenderStamina ?? true
      );
      return;
    }

    const compact = player as CompactDiscState;
    const info =
      typeof playerInfoOrRenderStamina === 'object' ? playerInfoOrRenderStamina : undefined;
    const flags = compact.flags ?? 0;
    const s = this.scratchDisc;
    s.id = compact.id;
    s.team = (compact.team === 1 || compact.team === 2 ? compact.team : 0) as 0 | 1 | 2;
    s.x = compact.x;
    s.y = compact.y;
    s.vx = compact.vx;
    s.vy = compact.vy;
    s.radius = this.playerRadius;
    s.avatar = info?.avatar || String(info?.number ?? compact.id);
    s.kicking = (flags & (1 << 0)) !== 0;
    s.isDashing = (flags & (1 << 1)) !== 0;
    s.isTurbo = (flags & (1 << 4)) !== 0;
    s.isTyping = (flags & (1 << 5)) !== 0;
    s.stamina = compact.stamina ?? 100;

    if (s.isDashing) this.recordDashGhost(s);
    if (s.isTurbo && !this.useCustomTurboVfx) {
      this.recordRibbonPoint(s);
      this.emitTurboParticle(s);
    }

    this.renderStaminaBar(ctx, s);
    this.renderPlayerDisc(ctx, s, isLocalPlayer, false, info?.nickname, info);
  }

  private recordRibbonPoint(disc: DiscSnapshot): void {
    let buf = this.ribbonMap.get(disc.id);
    if (!buf) {
      buf = {
        posX: new Float32Array(TURBO_TRAIL_CAPACITY),
        posY: new Float32Array(TURBO_TRAIL_CAPACITY),
        radius: disc.radius,
        team: disc.team,
        head: 0,
        count: 0
      };
      this.ribbonMap.set(disc.id, buf);
    } else if (buf.count > 0) {
      const lastX = buf.posX[buf.head]!;
      const lastY = buf.posY[buf.head]!;
      if (Math.hypot(disc.x - lastX, disc.y - lastY) > 55) {
        buf.count = 0;
        buf.head = 0;
      }
    }

    buf.head = (buf.head + 1) & (TURBO_TRAIL_CAPACITY - 1);
    buf.posX[buf.head] = disc.x;
    buf.posY[buf.head] = disc.y;
    if (buf.count < TURBO_TRAIL_CAPACITY) {
      buf.count++;
    }
    buf.radius = disc.radius;
    buf.team = disc.team;
  }

  private renderRibbonTrails(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const buf of this.ribbonMap.values()) {
      const count = buf.count;
      if (count < 2) continue;

      const isRed = buf.team === 1;
      const stop0 = isRed ? 'rgba(255, 0, 85, 0.65)' : 'rgba(0, 229, 255, 0.65)';
      const stop1 = isRed ? 'rgba(255, 0, 85, 0.25)' : 'rgba(0, 229, 255, 0.25)';
      const stop2 = isRed ? 'rgba(255, 0, 85, 0)' : 'rgba(0, 229, 255, 0)';
      const fallbackFill = isRed ? 'rgba(255, 0, 85, 0.45)' : 'rgba(0, 229, 255, 0.45)';

      for (let i = 0; i < count; i++) {
        const curIdx = (buf.head - i + TURBO_TRAIL_CAPACITY) & (TURBO_TRAIL_CAPACITY - 1);
        const px = buf.posX[curIdx]!;
        const py = buf.posY[curIdx]!;

        const prevIdx =
          i > 0 ? (buf.head - (i - 1) + TURBO_TRAIL_CAPACITY) & (TURBO_TRAIL_CAPACITY - 1) : curIdx;
        const nextIdx =
          i < count - 1
            ? (buf.head - (i + 1) + TURBO_TRAIL_CAPACITY) & (TURBO_TRAIL_CAPACITY - 1)
            : curIdx;

        let dx = buf.posX[prevIdx]! - buf.posX[nextIdx]!;
        let dy = buf.posY[prevIdx]! - buf.posY[nextIdx]!;
        let len = Math.hypot(dx, dy);
        if (len < 0.001) {
          dx = 1;
          dy = 0;
          len = 1;
        }

        const nx = -dy / len;
        const ny = dx / len;

        const taper = Math.max(0, 1 - i / count);
        const halfWidth = buf.radius * taper;
        const coreHalfWidth = halfWidth * 0.42;

        this.scratchLeftX[i] = px + nx * halfWidth;
        this.scratchLeftY[i] = py + ny * halfWidth;
        this.scratchRightX[i] = px - nx * halfWidth;
        this.scratchRightY[i] = py - ny * halfWidth;

        this.scratchCoreLeftX[i] = px + nx * coreHalfWidth;
        this.scratchCoreLeftY[i] = py + ny * coreHalfWidth;
        this.scratchCoreRightX[i] = px - nx * coreHalfWidth;
        this.scratchCoreRightY[i] = py - ny * coreHalfWidth;
      }

      const headIdx = buf.head;
      const tailIdx = (buf.head - (count - 1) + TURBO_TRAIL_CAPACITY) & (TURBO_TRAIL_CAPACITY - 1);
      const headX = buf.posX[headIdx]!;
      const headY = buf.posY[headIdx]!;
      const tailX = buf.posX[tailIdx]!;
      const tailY = buf.posY[tailIdx]!;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(this.scratchLeftX[0]!, this.scratchLeftY[0]!);
      for (let i = 1; i < count; i++) {
        ctx.lineTo(this.scratchLeftX[i]!, this.scratchLeftY[i]!);
      }
      for (let i = count - 1; i >= 0; i--) {
        ctx.lineTo(this.scratchRightX[i]!, this.scratchRightY[i]!);
      }
      ctx.closePath();

      if (typeof ctx.createLinearGradient === 'function') {
        const grad = ctx.createLinearGradient(headX, headY, tailX, tailY);
        grad.addColorStop(0, stop0);
        grad.addColorStop(0.6, stop1);
        grad.addColorStop(1, stop2);
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = fallbackFill;
      }
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(this.scratchCoreLeftX[0]!, this.scratchCoreLeftY[0]!);
      for (let i = 1; i < count; i++) {
        ctx.lineTo(this.scratchCoreLeftX[i]!, this.scratchCoreLeftY[i]!);
      }
      for (let i = count - 1; i >= 0; i--) {
        ctx.lineTo(this.scratchCoreRightX[i]!, this.scratchCoreRightY[i]!);
      }
      ctx.closePath();

      if (typeof ctx.createLinearGradient === 'function') {
        const coreGrad = ctx.createLinearGradient(headX, headY, tailX, tailY);
        coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        coreGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.4)');
        coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = coreGrad;
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
      }
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  private recordDashGhost(disc: DiscSnapshot): void {
    let slots = this.ghostMap.get(disc.id);
    if (!slots) {
      slots = Array.from({ length: 7 }, () => ({
        x: 0,
        y: 0,
        alpha: 0,
        active: false,
        color: '',
        radius: disc.radius
      }));
      this.ghostMap.set(disc.id, slots);
    } else {
      let lastActive: { x: number; y: number } | null = null;
      for (let i = slots.length - 1; i >= 0; i--) {
        if (slots[i]!.active) {
          lastActive = slots[i]!;
          break;
        }
      }
      if (lastActive && Math.hypot(disc.x - lastActive.x, disc.y - lastActive.y) > 70) {
        for (let i = 0; i < slots.length; i++) {
          slots[i]!.active = false;
          slots[i]!.alpha = 0;
        }
      }
    }

    const newest = slots[slots.length - 1]!;
    if (newest.active && Math.hypot(disc.x - newest.x, disc.y - newest.y) < 1.2) {
      newest.alpha = 0.78;
      newest.radius = disc.radius;
      return;
    }

    const recycled = slots.shift()!;
    recycled.x = disc.x;
    recycled.y = disc.y;
    recycled.alpha = 0.78;
    recycled.active = true;
    recycled.color = disc.team === 1 ? '#FF0055' : '#00E5FF';
    recycled.radius = disc.radius;
    slots.push(recycled);
  }

  private renderDashGhosts(ctx: CanvasRenderingContext2D): void {
    for (const [playerId, slots] of this.ghostMap.entries()) {
      let activeCount = 0;
      for (let i = 0; i < slots.length; i++) {
        if (slots[i]!.active) activeCount++;
      }
      if (activeCount === 0) {
        if (!this.activePlayerIds.has(playerId)) {
          this.ghostMap.delete(playerId);
        }
        continue;
      }

      // 1. Aerodynamic Stella slipstream lines between consecutive traversed positions
      if (
        activeCount >= 2 &&
        typeof ctx.moveTo === 'function' &&
        typeof ctx.lineTo === 'function'
      ) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        let prevGhost: GhostSlot | null = null;
        for (let i = 0; i < slots.length; i++) {
          const curr = slots[i]!;
          if (!curr.active) continue;
          if (prevGhost) {
            const dx = curr.x - prevGhost.x;
            const dy = curr.y - prevGhost.y;
            const len = Math.hypot(dx, dy);
            if (len > 0.5) {
              const nx = -dy / len;
              const ny = dx / len;
              const wingOffset = curr.radius * 0.74;

              // Central white-hot core streak
              ctx.globalAlpha = Math.min(1, curr.alpha * 0.85);
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 2.4;
              ctx.beginPath();
              ctx.moveTo(prevGhost.x, prevGhost.y);
              ctx.lineTo(curr.x, curr.y);
              ctx.stroke();

              // Flanking aerodynamic slipstream lines
              ctx.globalAlpha = Math.min(1, curr.alpha * 0.68);
              ctx.strokeStyle = curr.color;
              ctx.lineWidth = 1.75;
              ctx.beginPath();
              ctx.moveTo(prevGhost.x + nx * wingOffset, prevGhost.y + ny * wingOffset);
              ctx.lineTo(curr.x + nx * wingOffset * 0.82, curr.y + ny * wingOffset * 0.82);
              ctx.moveTo(prevGhost.x - nx * wingOffset, prevGhost.y - ny * wingOffset);
              ctx.lineTo(curr.x - nx * wingOffset * 0.82, curr.y - ny * wingOffset * 0.82);
              ctx.stroke();
            }
          }
          prevGhost = curr;
        }
        ctx.restore();
      }

      // 2. Decreasing silhouette ghosts with smooth alpha fade
      let seenIdx = 0;
      let remainingActive = 0;
      for (let i = 0; i < slots.length; i++) {
        const ghost = slots[i]!;
        if (!ghost.active) continue;
        seenIdx++;
        const ratio = seenIdx / activeCount;
        const ghostRadius = ghost.radius * (0.48 + 0.48 * ratio);

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = ghost.alpha * (0.45 + 0.55 * ratio);
        ctx.fillStyle = ghost.color;
        ctx.beginPath();
        ctx.arc(ghost.x, ghost.y, ghostRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ghost.alpha *= 0.76;
        if (ghost.alpha < 0.025) {
          ghost.active = false;
        } else {
          remainingActive++;
        }
      }

      if (remainingActive === 0 && !this.activePlayerIds.has(playerId)) {
        this.ghostMap.delete(playerId);
      }
    }
  }

  private emitTurboParticle(disc: DiscSnapshot): void {
    const speed = Math.hypot(disc.vx, disc.vy);
    if (speed < 0.5) return;

    const baseAngle = Math.atan2(-disc.vy, -disc.vx);
    const spreadRad = (25 * Math.PI) / 180;
    const angle = baseAngle + (Math.random() - 0.5) * (2 * spreadRad);
    const pSpeed = speed * (0.65 + Math.random() * 0.45) + 60;

    const p = this.turboParticles[this.nextParticleIdx]!;
    this.nextParticleIdx = (this.nextParticleIdx + 1) % this.turboParticles.length;

    p.x = disc.x - (disc.vx / speed) * (disc.radius * 0.85) + (Math.random() - 0.5) * 8;
    p.y = disc.y - (disc.vy / speed) * (disc.radius * 0.85) + (Math.random() - 0.5) * 8;
    p.vx = Math.cos(angle) * pSpeed;
    p.vy = Math.sin(angle) * pSpeed;
    p.size = 2.5 + Math.random() * 2.0;
    p.alpha = 0.95;
    p.active = true;
    p.color = disc.team === 1 ? '#FF0055' : '#00E5FF';
  }

  private renderTurboParticles(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < this.turboParticles.length; i++) {
      const p = this.turboParticles[i]!;
      if (!p.active) continue;

      p.x += p.vx * (1 / 60);
      p.y += p.vy * (1 / 60);
      p.alpha *= 0.82;

      if (p.alpha < 0.02) {
        p.active = false;
        continue;
      }

      ctx.globalAlpha = p.alpha;
      ctx.strokeStyle = p.color;
      ctx.fillStyle = p.color;
      ctx.lineWidth = p.size;

      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.06, p.y - p.vy * 0.06);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderBallDisc(ctx: CanvasRenderingContext2D, disc: DiscSnapshot): void {
    const radius = disc.radius || this.ballRadius;
    const { x, y } = disc;
    const vx = disc.vx || 0;
    const vy = disc.vy || 0;
    const speed = Math.hypot(vx, vy);
    if (speed > 0.01) {
      const dt = 1 / 60;
      const r = Math.max(1, radius);
      const theta = Math.min(0.65, (speed * dt) / r);
      const kx = -vy / speed;
      const ky = vx / speed;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      const omc = 1 - c;

      const d00 = c + kx * kx * omc;
      const d01 = kx * ky * omc;
      const d02 = ky * s;
      const d10 = d01;
      const d11 = c + ky * ky * omc;
      const d12 = -kx * s;
      const d20 = -ky * s;
      const d21 = kx * s;
      const d22 = c;

      const m = this.ballRotMat;
      const a00 = m[0]!,
        a01 = m[1]!,
        a02 = m[2]!;
      const a10 = m[3]!,
        a11 = m[4]!,
        a12 = m[5]!;
      const a20 = m[6]!,
        a21 = m[7]!,
        a22 = m[8]!;

      m[0] = d00 * a00 + d01 * a10 + d02 * a20;
      m[1] = d00 * a01 + d01 * a11 + d02 * a21;
      m[2] = d00 * a02 + d01 * a12 + d02 * a22;
      m[3] = d10 * a00 + d11 * a10 + d12 * a20;
      m[4] = d10 * a01 + d11 * a11 + d12 * a21;
      m[5] = d10 * a02 + d11 * a12 + d12 * a22;
      m[6] = d20 * a00 + d21 * a10 + d22 * a20;
      m[7] = d20 * a01 + d21 * a11 + d22 * a21;
      m[8] = d20 * a02 + d21 * a12 + d22 * a22;

      this.ballRotFrames++;
      if (this.ballRotFrames >= 120) {
        this.ballRotFrames = 0;
        // Periodic Gram-Schmidt orthonormalization on columns to prevent float drift
        const l0 = Math.hypot(m[0]!, m[3]!, m[6]!) || 1;
        m[0] = m[0]! / l0;
        m[3] = m[3]! / l0;
        m[6] = m[6]! / l0;
        const dot01 = m[0]! * m[1]! + m[3]! * m[4]! + m[6]! * m[7]!;
        m[1] = m[1]! - dot01 * m[0]!;
        m[4] = m[4]! - dot01 * m[3]!;
        m[7] = m[7]! - dot01 * m[6]!;
        const l1 = Math.hypot(m[1]!, m[4]!, m[7]!) || 1;
        m[1] = m[1]! / l1;
        m[4] = m[4]! / l1;
        m[7] = m[7]! / l1;
        m[2] = m[3]! * m[7]! - m[6]! * m[4]!;
        m[5] = m[6]! * m[1]! - m[0]! * m[7]!;
        m[8] = m[0]! * m[4]! - m[3]! * m[1]!;
      }
    }

    drawBallDesign(ctx, {
      x,
      y,
      radius,
      skin: this.ballSkin,
      ballMode: this.ballMode,
      customColor: this.ballCustomColor,
      rotMatrix: this.ballRotMat,
      isPowerShot: disc.isPowerShot
    });
  }

  private getSpriteDpr(): number {
    if (
      typeof window !== 'undefined' &&
      typeof window.devicePixelRatio === 'number' &&
      Number.isFinite(window.devicePixelRatio) &&
      window.devicePixelRatio > 0
    ) {
      return Math.min(2, Math.max(1, window.devicePixelRatio));
    }
    return 1;
  }

  private createOffscreenCanvas(width: number, height: number): SpriteCanvas | null {
    const w = Math.max(1, Math.ceil(width));
    const h = Math.max(1, Math.ceil(height));
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const canvas = document.createElement('canvas');
      if (!canvas || typeof canvas.getContext !== 'function') return null;
      canvas.width = w;
      canvas.height = h;
      return canvas;
    }
    if (typeof OffscreenCanvas !== 'undefined') {
      return new OffscreenCanvas(w, h);
    }
    return null;
  }

  private drawPlayerDiscBodyAndAvatar(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    primaryColor: string,
    secondaryColor: string,
    tertiaryColor: string,
    pattern: KitPatternId,
    showAvatar: boolean,
    rawAv: string,
    avatarType: 'emoji' | 'text' | 'letters' | undefined,
    hasOutline: boolean
  ): void {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    if (typeof ctx.clip === 'function') {
      ctx.clip();
    }

    ctx.fillStyle = primaryColor;
    if (typeof ctx.fillRect === 'function') {
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    } else {
      ctx.fill();
    }

    drawKitPatternShapes(
      ctx,
      cx - radius,
      cy - radius,
      radius * 2,
      radius * 2,
      pattern,
      secondaryColor
    );
    ctx.restore();

    if (showAvatar && rawAv && typeof ctx.fillText === 'function') {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const isEmoji = avatarType === 'emoji' || EMOJI_AVATAR_REGEX.test(rawAv);

      if (isEmoji) {
        const glyphs = Array.from(rawAv);
        const emojiChar = glyphs[0] || rawAv;
        ctx.font = `${Math.round(radius * 1.05)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
        ctx.fillText(emojiChar, cx, cy);
      } else {
        const textAv = Array.from(rawAv).slice(0, 2).join('');
        ctx.font = `bold ${Math.round(radius * 0.85)}px "Space Grotesk", "Chivo", sans-serif`;

        if (hasOutline && typeof ctx.strokeText === 'function') {
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = 2.2;
          ctx.lineJoin = 'round';
          ctx.strokeText(textAv, cx, cy);
        }
        ctx.fillStyle = tertiaryColor || '#FFFFFF';
        ctx.fillText(textAv, cx, cy);
      }
      ctx.restore();
    }
  }

  private getOrCreatePlayerDiscSprite(
    radius: number,
    primaryColor: string,
    secondaryColor: string,
    tertiaryColor: string,
    pattern: KitPatternId,
    showAvatar: boolean,
    rawAv: string,
    avatarType: 'emoji' | 'text' | 'letters' | undefined,
    hasOutline: boolean
  ): CachedDiscSprite | null {
    const dpr = this.getSpriteDpr();
    const effectiveAv = showAvatar ? rawAv : '';
    const effectiveAvType = effectiveAv ? (avatarType ?? '') : '';
    const effectiveOutline = effectiveAv ? (hasOutline ? '1' : '0') : '0';
    const key = `${radius}\0${primaryColor}\0${secondaryColor}\0${tertiaryColor}\0${pattern}\0${showAvatar ? '1' : '0'}\0${effectiveAv}\0${effectiveAvType}\0${effectiveOutline}\0${dpr}`;

    const cached = this.playerDiscSpriteCache.get(key);
    if (cached) return cached;

    const logicalSize = radius * 2 + DISC_SPRITE_PAD * 2;
    const halfSize = logicalSize * 0.5;
    const canvas = this.createOffscreenCanvas(logicalSize * dpr, logicalSize * dpr);
    if (!canvas) return null;

    const offCtx = canvas.getContext('2d') as
      CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (
      !offCtx ||
      typeof offCtx.save !== 'function' ||
      typeof offCtx.beginPath !== 'function' ||
      typeof offCtx.arc !== 'function' ||
      typeof offCtx.fillRect !== 'function'
    ) {
      return null;
    }

    const drawCtx = offCtx as CanvasRenderingContext2D;
    if (dpr !== 1 && typeof drawCtx.scale === 'function') {
      drawCtx.scale(dpr, dpr);
    }

    this.drawPlayerDiscBodyAndAvatar(
      drawCtx,
      halfSize,
      halfSize,
      radius,
      primaryColor,
      secondaryColor,
      tertiaryColor,
      pattern,
      showAvatar,
      rawAv,
      avatarType,
      hasOutline
    );

    if (this.playerDiscSpriteCache.size >= MAX_DISC_SPRITE_CACHE) {
      const oldestKey = this.playerDiscSpriteCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.playerDiscSpriteCache.delete(oldestKey);
      }
    }

    const sprite: CachedDiscSprite = { canvas, logicalSize, halfSize };
    this.playerDiscSpriteCache.set(key, sprite);
    return sprite;
  }

  private renderPlayerDisc(
    ctx: CanvasRenderingContext2D,
    disc: DiscSnapshot,
    _isLocal: boolean,
    renderStamina: boolean = true,
    _nickname?: string,
    visualInfo?: PlayerVisualInfo
  ): void {
    const radius = disc.radius || this.playerRadius;
    const { x, y, team, avatar } = disc;
    const isRed = team === 1;
    const neonColor = isRed ? '#FF0055' : '#00E5FF';

    ctx.save();

    // 1. Cuerpo circular del disco + avatar (cacheado en sprite offscreen por configuración estática)
    const kit = (isRed ? this.redKit : this.blueKit) ?? visualInfo?.kit;
    const primaryColor = kit?.primaryColor || (isRed ? '#e74c3c' : '#00e5ff');
    const secondaryColor = kit?.secondaryColor || '#ffffff';
    const tertiaryColor = kit?.tertiaryColor || visualInfo?.tertiaryColor || '#ffffff';
    const pattern = normalizeKitPattern(kit?.pattern);

    const showAvatar = this.showPlayerAvatars !== false;
    const rawAv = showAvatar ? (visualInfo?.avatar || avatar || '').trim() : '';
    const avatarType = visualInfo?.avatarType;
    const hasOutline =
      visualInfo?.hasOutline ??
      (kit?.hasOutline !== undefined
        ? Boolean(kit.hasOutline)
        : visualInfo?.outlineColor !== 'none' &&
          visualInfo?.outlineColor !== 'transparent' &&
          visualInfo?.outlineColor !== '');

    const sprite =
      typeof ctx.drawImage === 'function'
        ? this.getOrCreatePlayerDiscSprite(
            radius,
            primaryColor,
            secondaryColor,
            tertiaryColor,
            pattern,
            showAvatar,
            rawAv,
            avatarType,
            hasOutline
          )
        : null;

    if (sprite) {
      ctx.drawImage(
        sprite.canvas,
        x - sprite.halfSize,
        y - sprite.halfSize,
        sprite.logicalSize,
        sprite.logicalSize
      );
    } else {
      this.drawPlayerDiscBodyAndAvatar(
        ctx,
        x,
        y,
        radius,
        primaryColor,
        secondaryColor,
        tertiaryColor,
        pattern,
        showAvatar,
        rawAv,
        avatarType,
        hasOutline
      );
    }

    // Borde fino perimetral hacia adentro: borde exterior = radio físico exacto (dinámico por patada)
    const isKicking = Boolean(disc.kicking || (disc as any).isKicking);
    const normalBorderColor = tertiaryColor || primaryColor || neonColor;
    const borderWidth = isKicking ? 2.5 : 2.0;
    ctx.save();
    ctx.strokeStyle = isKicking ? '#ffffff' : normalBorderColor;
    ctx.lineWidth = borderWidth;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, radius - borderWidth * 0.5), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 3. Única barra circular de estamina
    if (renderStamina) {
      this.renderStaminaBar(ctx, disc);
    }

    // 3b. Nombre del jugador debajo del disco y encima de la etiqueta de posición (GK / DFC / MC / ST)
    const hasNickBelow =
      this.showPlayerNicknames !== false && Boolean(visualInfo?.nickname?.trim());
    if (hasNickBelow && visualInfo?.nickname) {
      this.renderPlayerNickname(ctx, x, y, radius, visualInfo.nickname);
    }
    if (this.showPositionTags !== false && visualInfo?.position) {
      this.renderPositionBadge(ctx, x, y, radius, visualInfo.position, hasNickBelow ? 20 : 8);
    }

    // Indicadores flotantes discretos de chat / emote
    if (disc.isTyping && this.showTypingIndicator !== false) {
      this.renderTypingBubble(ctx, disc);
    }

    const pitchEmote = activePitchEmotes.get(disc.id);
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let renderedLiveEmote = false;
    if (pitchEmote) {
      if (pitchEmote.expiresAt > now) {
        const remaining = pitchEmote.expiresAt - now;
        const bounce = Math.sin((remaining / 200) * Math.PI) * 2;
        this.renderEmoteBubble(ctx, x, y, radius, pitchEmote.emoji, bounce, 1, 1);
        renderedLiveEmote = true;
      } else {
        activePitchEmotes.delete(disc.id);
      }
    }

    if (!renderedLiveEmote) {
      const replayEmote = this.replayEmotes.get(disc.id);
      if (replayEmote) {
        const p = Math.max(0, Math.min(1, replayEmote.progress));
        const alpha = p > 0.78 ? Math.max(0, (1 - p) / 0.22) : 1;
        if (alpha > 0.01) {
          let bounce = 0;
          let scale = 1;
          if (p < 0.18) {
            const t = p / 0.18;
            bounce = -Math.sin(t * Math.PI) * 4;
            scale = 0.65 + 0.35 * (1 - Math.pow(1 - t, 3)) + Math.sin(t * Math.PI) * 0.14;
          } else {
            bounce = Math.sin(p * Math.PI * 6) * 1.5;
          }
          this.renderEmoteBubble(ctx, x, y, radius, replayEmote.emoji, bounce, alpha, scale);
        }
      }
    }

    ctx.restore();
  }

  private getOrCreateNicknameSprite(clean: string): CachedNicknameSprite | null {
    const dpr = this.getSpriteDpr();
    const key = `${clean}\0${this.theme}\0${dpr}`;
    const cached = this.nicknameSpriteCache.get(key);
    if (cached) return cached;

    const canvas = this.createOffscreenCanvas(1, 1);
    if (!canvas) return null;

    const offCtx = canvas.getContext('2d') as
      CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!offCtx || typeof offCtx.fillText !== 'function') return null;

    const drawCtx = offCtx as CanvasRenderingContext2D;
    drawCtx.font = NICKNAME_FONT;
    const measuredWidth =
      typeof drawCtx.measureText === 'function' ? drawCtx.measureText(clean)?.width : NaN;
    const textWidth =
      typeof measuredWidth === 'number' && Number.isFinite(measuredWidth) && measuredWidth > 0
        ? Math.ceil(measuredWidth)
        : clean.length * 7;

    const rawLogicalWidth = Math.max(16, textWidth + 12);
    const logicalWidth = rawLogicalWidth + (rawLogicalWidth & 1);
    const logicalHeight = 18;
    canvas.width = Math.max(1, Math.ceil(logicalWidth * dpr));
    canvas.height = Math.max(1, Math.ceil(logicalHeight * dpr));

    if (dpr !== 1 && typeof drawCtx.scale === 'function') {
      drawCtx.scale(dpr, dpr);
    }

    drawCtx.font = NICKNAME_FONT;
    drawCtx.textAlign = 'center';
    drawCtx.textBaseline = 'middle';
    const cx = logicalWidth * 0.5;
    const cy = logicalHeight * 0.5;
    if (typeof drawCtx.strokeText === 'function') {
      drawCtx.strokeStyle = 'rgba(2, 6, 18, 0.9)';
      drawCtx.lineWidth = 2.6;
      drawCtx.lineJoin = 'round';
      drawCtx.strokeText(clean, cx, cy);
    }
    drawCtx.fillStyle = this.theme === 'light' ? '#0f172a' : '#f1f5f9';
    drawCtx.fillText(clean, cx, cy);

    if (this.nicknameSpriteCache.size >= MAX_NICKNAME_SPRITE_CACHE) {
      const oldestKey = this.nicknameSpriteCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.nicknameSpriteCache.delete(oldestKey);
      }
    }

    const sprite: CachedNicknameSprite = { canvas, logicalWidth, logicalHeight };
    this.nicknameSpriteCache.set(key, sprite);
    return sprite;
  }

  private renderPlayerNickname(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    nickname: string
  ): void {
    const clean = nickname.trim().slice(0, 14);
    if (!clean) return;
    const ny = y + radius + 11.5;

    if (typeof ctx.drawImage === 'function') {
      const sprite = this.getOrCreateNicknameSprite(clean);
      if (sprite) {
        ctx.drawImage(
          sprite.canvas,
          x - sprite.logicalWidth * 0.5,
          ny - sprite.logicalHeight * 0.5,
          sprite.logicalWidth,
          sprite.logicalHeight
        );
        return;
      }
    }

    if (typeof ctx.fillText !== 'function') return;
    ctx.save();
    ctx.font = NICKNAME_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (typeof ctx.strokeText === 'function') {
      ctx.strokeStyle = 'rgba(2, 6, 18, 0.9)';
      ctx.lineWidth = 2.6;
      ctx.lineJoin = 'round';
      ctx.strokeText(clean, x, ny);
    }
    ctx.fillStyle = this.theme === 'light' ? '#0f172a' : '#f1f5f9';
    ctx.fillText(clean, x, ny);
    ctx.restore();
  }

  private renderPositionBadge(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    position: PlayerPosition,
    topOffset: number = 8
  ): void {
    const palette = POSITION_BADGE_COLORS[position] ?? POSITION_BADGE_COLORS.MC;
    const pillW = 26;
    const pillH = 13;
    const px = x - pillW / 2;
    const py = y + radius + topOffset;
    const r = 3.5;

    ctx.save();
    ctx.fillStyle = palette.bg;
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.1;

    if (typeof ctx.beginPath === 'function' && typeof ctx.quadraticCurveTo === 'function') {
      ctx.beginPath();
      ctx.moveTo(px + r, py);
      ctx.lineTo(px + pillW - r, py);
      ctx.quadraticCurveTo(px + pillW, py, px + pillW, py + r);
      ctx.lineTo(px + pillW, py + pillH - r);
      ctx.quadraticCurveTo(px + pillW, py + pillH, px + pillW - r, py + pillH);
      ctx.lineTo(px + r, py + pillH);
      ctx.quadraticCurveTo(px, py + pillH, px, py + pillH - r);
      ctx.lineTo(px, py + r);
      ctx.quadraticCurveTo(px, py, px + r, py);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (typeof ctx.fillRect === 'function') {
      ctx.fillRect(px, py, pillW, pillH);
    }

    if (typeof ctx.fillText === 'function') {
      ctx.fillStyle = palette.text;
      ctx.font = '800 8.5px "Plus Jakarta Sans", "Space Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(position, x, py + pillH / 2 + 0.4);
    }
    ctx.restore();
  }

  private renderEmoteBubble(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    emoji: string,
    bounce: number,
    alpha: number,
    scale: number
  ): void {
    const bubbleW = 34;
    const bubbleH = 26;
    const bx = x - bubbleW / 2;
    const by = y - radius - 24 + bounce;

    ctx.save();
    if (alpha < 1) {
      ctx.globalAlpha = (ctx.globalAlpha ?? 1) * alpha;
    }
    if (scale !== 1 && typeof ctx.translate === 'function' && typeof ctx.scale === 'function') {
      const cx = x;
      const cy = by + bubbleH / 2;
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);
    }

    ctx.fillStyle = 'rgba(10, 16, 26, 0.95)';
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.5)';
    ctx.lineWidth = 1.0;

    const br = 5;
    ctx.beginPath();
    ctx.moveTo(bx + br, by);
    ctx.lineTo(bx + bubbleW - br, by);
    ctx.quadraticCurveTo(bx + bubbleW, by, bx + bubbleW, by + br);
    ctx.lineTo(bx + bubbleW, by + bubbleH - br);
    ctx.quadraticCurveTo(bx + bubbleW, by + bubbleH, bx + bubbleW - br, by + bubbleH);
    ctx.lineTo(x + 4, by + bubbleH);
    ctx.lineTo(x, by + bubbleH + 4);
    ctx.lineTo(x - 4, by + bubbleH);
    ctx.lineTo(bx + br, by + bubbleH);
    ctx.quadraticCurveTo(bx, by + bubbleH, bx, by + bubbleH - br);
    ctx.lineTo(bx, by + br);
    ctx.quadraticCurveTo(bx, by, bx + br, by);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.font = '18px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, x, by + bubbleH / 2);
    ctx.restore();
  }

  private renderStaminaBar(ctx: CanvasRenderingContext2D, disc: DiscSnapshot): void {
    const isDark = this.theme === 'dark';
    const { x, y, radius, stamina, team } = disc;
    const E = stamina !== undefined ? Math.max(0, Math.min(100, stamina)) : 100;
    const ringRadius = (radius || this.playerRadius) + 4.5;
    const lineWidth = 2.0;

    const isRed = team === 1;
    const barColor = isRed ? 'rgba(255, 0, 85, 0.7)' : 'rgba(0, 229, 255, 0.7)';

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = lineWidth;

    // Pista circular única y sutil
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.arc(x, y, ringRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Arco continuo único proporcional a la estamina actual
    const ratio = E / 100;
    if (ratio > 0.005) {
      const startAngle = -Math.PI / 2;
      const endAngle = startAngle + ratio * Math.PI * 2;
      ctx.strokeStyle = barColor;
      ctx.beginPath();
      ctx.arc(x, y, ringRadius, startAngle, endAngle);
      ctx.stroke();
    }

    ctx.restore();
  }

  public getBallRollAngles(): { x: number; y: number } {
    const m = this.ballRotMat;
    // Exact SO(3) logarithmic map recovering axis-angle roll deltas (handles simultaneous vx & vy)
    const cosT = Math.max(-1, Math.min(1, (m[0]! + m[4]! + m[8]! - 1) * 0.5));
    const theta = Math.acos(cosT);
    const sinc = theta < 1e-4 ? 1 - (theta * theta) / 6 : Math.sin(theta) / theta;
    const denom = 2 * sinc;
    return {
      x: -(m[2]! - m[6]!) / denom,
      y: -(m[5]! - m[7]!) / denom
    };
  }

  public setBallRollAngles(x: number, y: number): void {
    const yaw = -x;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(y);
    const sp = Math.sin(y);
    const m = this.ballRotMat;
    m[0] = cy;
    m[1] = 0;
    m[2] = sy;
    m[3] = sp * sy;
    m[4] = cp;
    m[5] = -sp * cy;
    m[6] = -cp * sy;
    m[7] = sp;
    m[8] = cp * cy;
    this.ballRotFrames = 0;
  }

  public resetBallTrails(): void {
    this.ballTrailCount = 0;
    this.powerTrailCount = 0;
    this.ballRotMat.set([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    this.ballRotFrames = 0;
  }

  private recordBallTrailPoint(x: number, y: number, spinIntensity: number): void {
    if (this.ballTrailCount === 0) {
      for (let i = 0; i < DiscRenderer.BALL_TRAIL_CAPACITY; i++) {
        this.ballTrailX[i] = x;
        this.ballTrailY[i] = y;
        this.ballTrailSpin[i] = spinIntensity;
      }
    }
    this.ballTrailHead = (this.ballTrailHead + 1) & (DiscRenderer.BALL_TRAIL_CAPACITY - 1);
    this.ballTrailX[this.ballTrailHead] = x;
    this.ballTrailY[this.ballTrailHead] = y;
    this.ballTrailSpin[this.ballTrailHead] = spinIntensity;
    if (this.ballTrailCount < DiscRenderer.BALL_TRAIL_CAPACITY) {
      this.ballTrailCount++;
    }
  }

  private renderBallMagnusTrail(ctx: CanvasRenderingContext2D, ballRadius: number): void {
    if (!this.ballTrailEnabled || this.ballTrailCount < 2) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = '#00E5FF';

    for (let i = 0; i < this.ballTrailCount; i++) {
      const idx =
        (this.ballTrailHead - i + DiscRenderer.BALL_TRAIL_CAPACITY) &
        (DiscRenderer.BALL_TRAIL_CAPACITY - 1);
      const px = this.ballTrailX[idx]!;
      const py = this.ballTrailY[idx]!;
      const spin = this.ballTrailSpin[idx]!;
      const spinMag = Math.min(1.5, Math.abs(spin));

      const taper = Math.max(0, 1 - i / this.ballTrailCount);
      const alpha = taper * Math.min(0.65, 0.15 + spinMag * 0.35);
      const r = ballRadius * (0.35 + 0.65 * taper);

      if (alpha <= 0.01) continue;

      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private recordPowerTrailPoint(x: number, y: number): void {
    if (this.powerTrailCount === 0) {
      for (let i = 0; i < DiscRenderer.POWER_TRAIL_CAPACITY; i++) {
        this.powerTrailX[i] = x;
        this.powerTrailY[i] = y;
      }
    }
    this.powerTrailHead = (this.powerTrailHead + 1) & (DiscRenderer.POWER_TRAIL_CAPACITY - 1);
    this.powerTrailX[this.powerTrailHead] = x;
    this.powerTrailY[this.powerTrailHead] = y;
    if (this.powerTrailCount < DiscRenderer.POWER_TRAIL_CAPACITY) {
      this.powerTrailCount++;
    }
  }

  private renderBallPowerTrail(ctx: CanvasRenderingContext2D, ballRadius: number): void {
    if (this.powerTrailCount < 2) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const currentHeadX = this.powerTrailX[this.powerTrailHead]!;
    const currentHeadY = this.powerTrailY[this.powerTrailHead]!;

    for (let i = 0; i < this.powerTrailCount; i++) {
      const idx =
        (this.powerTrailHead - i + DiscRenderer.POWER_TRAIL_CAPACITY) &
        (DiscRenderer.POWER_TRAIL_CAPACITY - 1);
      const px = this.powerTrailX[idx]!;
      const py = this.powerTrailY[idx]!;

      if (px === 0 && py === 0 && (currentHeadX !== 0 || currentHeadY !== 0)) {
        continue;
      }

      const taper = Math.max(0, 1 - i / this.powerTrailCount);
      const alpha = taper * 0.85;
      const r = ballRadius * (0.35 + 0.75 * taper);

      if (alpha <= 0.01) continue;

      const paletteIdx = Math.min(15, Math.max(0, Math.round(taper * 15)));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = DiscRenderer.POWER_TRAIL_PALETTE[paletteIdx]!;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();

      if (taper > 0.4) {
        ctx.globalAlpha = alpha * 0.9;
        ctx.fillStyle = '#FFFFDC';
        ctx.beginPath();
        ctx.arc(px, py, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private renderTypingBubble(ctx: CanvasRenderingContext2D, disc: DiscSnapshot): void {
    const { x, y, radius } = disc;
    const bx = x;
    const by = y - radius - 15;

    ctx.save();
    const left = bx - 11;
    const top = by - 8;
    const right = bx + 11;
    const bottom = by + 6;
    const r = 5;

    ctx.beginPath();
    ctx.moveTo(left + r, top);
    ctx.lineTo(right - r, top);
    ctx.arcTo(right, top, right, top + r, r);
    ctx.lineTo(right, bottom - r);
    ctx.arcTo(right, bottom, right - r, bottom, r);
    ctx.lineTo(bx + 3, bottom);
    ctx.lineTo(bx, bottom + 4);
    ctx.lineTo(bx - 3, bottom);
    ctx.lineTo(left + r, bottom);
    ctx.arcTo(left, bottom, left, bottom - r, r);
    ctx.lineTo(left, top + r);
    ctx.arcTo(left, top, left + r, top, r);
    ctx.closePath();

    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    ctx.strokeStyle = '#0284C7';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    const dotR = 1.25;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const t = now / 220;
    for (let d = -1; d <= 1; d++) {
      const bounce = Math.sin(t + d * 1.3) * 1.3;
      ctx.beginPath();
      ctx.arc(bx + d * 4.8, by - 0.5 + bounce, dotR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
