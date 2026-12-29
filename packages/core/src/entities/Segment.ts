import { Vec2 } from '../math/Vec2.js';
import { COLLISION_GROUP_ALL, COLLISION_GROUP_WALL } from './Disc.js';

export interface SegmentOptions {
  id: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  bounciness?: number;
  cGroup?: number;
  cMask?: number;
  color?: string;
  visible?: boolean;
}

export class Segment {
  public id: number;
  public p0: Vec2;
  public p1: Vec2;
  public minX: number = 0;
  public maxX: number = 0;
  public minY: number = 0;
  public maxY: number = 0;
  public bounciness: number;
  public cGroup: number;
  public cMask: number;
  public color: string;
  public visible: boolean;

  constructor(options: SegmentOptions) {
    this.id = options.id;
    this.p0 = new Vec2(options.x0, options.y0);
    this.p1 = new Vec2(options.x1, options.y1);
    this.updateBounds();
    this.bounciness = options.bounciness ?? 0.5;
    this.cGroup = options.cGroup ?? COLLISION_GROUP_WALL;
    this.cMask = options.cMask ?? COLLISION_GROUP_ALL;
    this.color = options.color ?? '#64748b';
    this.visible = options.visible ?? true;
  }

  public updateBounds(): void {
    const x0 = this.p0.x;
    const x1 = this.p1.x;
    const y0 = this.p0.y;
    const y1 = this.p1.y;
    this.minX = x0 < x1 ? x0 : x1;
    this.maxX = x0 > x1 ? x0 : x1;
    this.minY = y0 < y1 ? y0 : y1;
    this.maxY = y0 > y1 ? y0 : y1;
  }
}
