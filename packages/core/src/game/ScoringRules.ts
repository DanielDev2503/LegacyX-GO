export const SHOT_ON_GOAL_COOLDOWN_TICKS = 240; // 4.0 segundos a 60 Hz
export const COMPLETED_PASS_COOLDOWN_TICKS = 180; // 3.0 segundos a 60 Hz
export const MIN_PASS_DISTANCE_PX = 140; // 140 px
export const SAVE_COOLDOWN_TICKS = 360; // 6.0 segundos a 60 Hz
export const MIN_SHOT_SPEED_PX_SEC = 220;
export const MIN_PASS_SPEED_PX_SEC = 90;
export const SHOT_STALE_TICKS = 120;
export const MIN_SAVE_SHOT_FLIGHT_PX = 50;
export const MIN_SAVE_BALL_SPEED_PX_SEC = 120;
export const ASSIST_WINDOW_TICKS = 420;

export function isBallOnGoalCorridor(
  ballX: number,
  ballY: number,
  vx: number,
  vy: number,
  defendingTeam: 'red' | 'blue',
  halfWidth: number,
  goalHalfHeight: number
): boolean {
  const dir = defendingTeam === 'blue' ? 1 : -1;
  if (vx * dir <= 0 || ballX * dir >= halfWidth) return false;
  const t = (halfWidth * dir - ballX) / vx;
  const yPred = ballY + vy * t;
  return Math.abs(yPred) <= goalHalfHeight;
}
