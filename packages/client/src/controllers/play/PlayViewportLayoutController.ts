import { gameUI } from '../../ui/state/gameUI.svelte.js';
import type { PlaySessionContext } from './playSessionContext.js';

export interface PlayViewportLayoutController {
  syncChatBounds: () => void;
  syncMobileExclusionZones: () => void;
  destroy: () => void;
}

function updateExclusionRect(
  selector: string,
  out: { x: number; y: number; width: number; height: number; occludesDisc?: boolean },
  cLeft: number,
  cTop: number
): void {
  const el = document.querySelector(selector);
  if (!el) {
    out.width = 0;
    out.height = 0;
    return;
  }
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) {
    out.width = 0;
    out.height = 0;
    return;
  }
  out.x = Math.round(r.left - cLeft);
  out.y = Math.round(r.top - cTop);
  out.width = Math.round(r.width);
  out.height = Math.round(r.height);
}

export function createPlayViewportLayoutController(
  ctx: PlaySessionContext
): PlayViewportLayoutController {
  const mobileExclusionJoystick = { x: 0, y: 0, width: 0, height: 0, occludesDisc: false };
  const mobileExclusionKick = { x: 0, y: 0, width: 0, height: 0, occludesDisc: false };
  const mobileExclusionDash = { x: 0, y: 0, width: 0, height: 0, occludesDisc: false };
  const mobileExclusionTurbo = { x: 0, y: 0, width: 0, height: 0, occludesDisc: false };
  const mobileExclusionChat = { x: 0, y: 0, width: 0, height: 0, occludesDisc: false };
  const mobileExclusionList = [
    mobileExclusionJoystick,
    mobileExclusionKick,
    mobileExclusionDash,
    mobileExclusionTurbo,
    mobileExclusionChat
  ];

  function syncMobileExclusionZones(): void {
    if (!gameUI.isMobileLayout || typeof document === 'undefined') {
      for (let i = 0; i < mobileExclusionList.length; i++) {
        mobileExclusionList[i]!.width = 0;
        mobileExclusionList[i]!.height = 0;
      }
      ctx.renderer.mobileExclusionZones = [];
      return;
    }
    const canvasRect = ctx.canvasEl.getBoundingClientRect();
    const cLeft = canvasRect.left || 0;
    const cTop = canvasRect.top || 0;
    updateExclusionRect('.joystick-base', mobileExclusionJoystick, cLeft, cTop);
    updateExclusionRect('.node-kick-cluster', mobileExclusionKick, cLeft, cTop);
    updateExclusionRect('.node-dash', mobileExclusionDash, cLeft, cTop);
    updateExclusionRect('.node-turbo', mobileExclusionTurbo, cLeft, cTop);
    updateExclusionRect(
      '.hud-chat-container.mobile-chat-expanded',
      mobileExclusionChat,
      cLeft,
      cTop
    );
    ctx.renderer.mobileExclusionZones = mobileExclusionList;
  }

  function syncChatBounds(): void {
    if (typeof document !== 'undefined') {
      const chatEl = document.querySelector('.hud-chat-container');
      if (chatEl) {
        const rect = chatEl.getBoundingClientRect();
        if (rect.width > 0) ctx.measuredChatWidth = Math.round(rect.width);
        if (rect.height > 0) ctx.measuredChatHeight = Math.round(rect.height);
        if (chatEl !== ctx.observedChatEl && typeof ResizeObserver !== 'undefined') {
          ctx.chatResizeObserver?.disconnect();
          ctx.observedChatEl = chatEl;
          ctx.chatResizeObserver = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry) return;
            const { width, height } = entry.contentRect;
            if (width > 0) ctx.measuredChatWidth = Math.round(width);
            if (height > 0) ctx.measuredChatHeight = Math.round(height);
            ctx.renderer.setChatBounds(
              ctx.measuredChatWidth,
              Math.max(ctx.measuredChatHeight, gameUI.chatHeight)
            );
          });
          ctx.chatResizeObserver.observe(chatEl);
        }
      }
    }
    ctx.renderer.setChatBounds(
      ctx.measuredChatWidth,
      Math.max(ctx.measuredChatHeight, gameUI.chatHeight)
    );
    syncMobileExclusionZones();
  }

  const handleResize = () => {
    if (ctx.canvasEl) {
      ctx.renderer.resize(window.innerWidth, window.innerHeight);
    }
    syncChatBounds();
  };

  window.addEventListener('resize', handleResize);
  handleResize();

  return {
    syncChatBounds,
    syncMobileExclusionZones,
    destroy: () => {
      ctx.chatResizeObserver?.disconnect();
      ctx.chatResizeObserver = null;
      window.removeEventListener('resize', handleResize);
    }
  };
}
