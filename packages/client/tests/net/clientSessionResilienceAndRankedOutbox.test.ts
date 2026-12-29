import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SignalingClient } from '../../src/net/SignalingClient';
import { GameApp } from '../../src/net/GameApp';
import { NetworkHost } from '../../src/net/NetworkHost';
import { NetworkClient } from '../../src/net/NetworkClient';
import { gameUI } from '../../src/ui/state/gameUI.svelte';
import { userProfile } from '../../src/ui/state/userProfile.svelte';

class MockWebSocket {
  public static readonly CONNECTING = 0;
  public static readonly OPEN = 1;
  public static readonly CLOSING = 2;
  public static readonly CLOSED = 3;
  public static instances: MockWebSocket[] = [];

  public readyState = MockWebSocket.CONNECTING;
  public sentMessages: Array<Record<string, any>> = [];
  public onopen: (() => void) | null = null;
  public onmessage: ((ev: { data: string }) => void) | null = null;
  public onclose: ((ev?: { code?: number; reason?: string }) => void) | null = null;
  public onerror: ((ev?: any) => void) | null = null;

  constructor(public readonly url: string) {
    MockWebSocket.instances.push(this);
  }

  public send(raw: string): void {
    this.sentMessages.push(JSON.parse(raw));
  }

  public close(code = 1000, reason = ''): void {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.({ code, reason });
  }

  public simulateOpen(): void {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  public simulateMessage(payload: Record<string, unknown>): void {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }

  public simulateClose(code = 1006, reason = ''): void {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.({ code, reason });
  }

  public simulateError(): void {
    this.onerror?.(new Event('error'));
  }
}

describe('Client Session Resilience & Ranked Report Outbox', () => {
  const originalWebSocket = globalThis.WebSocket;
  const originalWindow = (globalThis as any).window;
  const originalDocument = (globalThis as any).document;

  beforeEach(() => {
    MockWebSocket.instances = [];
    (globalThis as any).WebSocket = MockWebSocket;
    gameUI.lobbyError = null;
    gameUI.isPracticeMode = false;
    gameUI.roomType = 'casual';
    userProfile.jwt = 'jwt-test-ranked';
    userProfile.id = 'user-host-1';
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    (globalThis as any).WebSocket = originalWebSocket;
    (globalThis as any).window = originalWindow;
    (globalThis as any).document = originalDocument;
  });

  it('Req 1 & 2: does not leave room on mobile pagehide/beforeunload, and reconnects to reclaim on pageshow and visibilitychange', async () => {
    const windowListeners = new Map<string, Set<() => void>>();
    const documentListeners = new Map<string, Set<() => void>>();
    const mockWindow = {
      addEventListener: vi.fn((ev: string, cb: () => void) => {
        if (!windowListeners.has(ev)) windowListeners.set(ev, new Set());
        windowListeners.get(ev)!.add(cb);
      }),
      removeEventListener: vi.fn((ev: string, cb: () => void) => {
        windowListeners.get(ev)?.delete(cb);
      })
    };
    const mockDocument = {
      visibilityState: 'hidden',
      addEventListener: vi.fn((ev: string, cb: () => void) => {
        if (!documentListeners.has(ev)) documentListeners.set(ev, new Set());
        documentListeners.get(ev)!.add(cb);
      }),
      removeEventListener: vi.fn((ev: string, cb: () => void) => {
        documentListeners.get(ev)?.delete(cb);
      })
    };
    (globalThis as any).window = mockWindow;
    (globalThis as any).document = mockDocument;

    const sig = new SignalingClient('ws://localhost:8080', false);
    const app = new GameApp(sig);
    const leaveSpy = vi.spyOn(app, 'leaveCurrentRoom');

    const connectP = sig.ensureConnected();
    const ws1 = MockWebSocket.instances[0]!;
    ws1.simulateOpen();
    await connectP;

    const createP = app.createRoom({ name: 'Mobile Match', stadium: 'mediano', maxPlayers: 6 });
    await Promise.resolve();
    ws1.simulateMessage({ type: 'ROOM_CREATED', roomId: 'ROOM-MOB1', reclaimToken: 'reclaim-xyz' });
    const created = await createP;
    expect(created).toBe(true);
    expect(app.currentRoomId).toBe('ROOM-MOB1');

    // No beforeunload / pagehide teardown listener should have been registered
    expect(windowListeners.has('beforeunload')).toBe(false);
    expect(windowListeners.has('pagehide')).toBe(false);
    expect(windowListeners.has('pageshow')).toBe(true);
    expect(documentListeners.has('visibilitychange')).toBe(true);

    // Simulate signaling drop while mobile browser is backgrounded
    ws1.sentMessages = [];
    ws1.simulateClose(1006, 'mobile background');
    expect(leaveSpy).not.toHaveBeenCalled();
    expect(ws1.sentMessages.some((m) => m.type === 'leave_room')).toBe(false);
    expect(app.currentRoomId).toBe('ROOM-MOB1');

    // Returning to tab via pageshow triggers immediate reconnect and RECLAIM_ROOM
    for (const cb of windowListeners.get('pageshow') ?? []) cb();
    expect(MockWebSocket.instances.length).toBe(2);
    const ws2 = MockWebSocket.instances[1]!;
    ws2.simulateOpen();

    const reclaimMsg = ws2.sentMessages.find((m) => m.type === 'RECLAIM_ROOM');
    expect(reclaimMsg).toBeDefined();
    expect(reclaimMsg?.roomId).toBe('ROOM-MOB1');
    expect(reclaimMsg?.reclaimToken).toBe('reclaim-xyz');

    // Drop again and verify visibilitychange -> visible also reconnects
    ws2.simulateClose(1006, 'mobile background 2');
    mockDocument.visibilityState = 'hidden';
    for (const cb of documentListeners.get('visibilitychange') ?? []) cb();
    expect(MockWebSocket.instances.length).toBe(2);

    mockDocument.visibilityState = 'visible';
    for (const cb of documentListeners.get('visibilitychange') ?? []) cb();
    expect(MockWebSocket.instances.length).toBe(3);

    app.teardownNetworkSession();
    sig.disconnect();
  });

  it('Req 3: SignalingClient.connect() and ensureConnected() reject on onclose, onerror, and synchronous throw while scheduling auto-reconnect in sync catch', async () => {
    vi.useFakeTimers();

    // 1. onclose before open -> rejects
    const sigClose = new SignalingClient('ws://localhost:8080', false);
    const pClose = sigClose.ensureConnected();
    const wsClose = MockWebSocket.instances[0]!;
    wsClose.simulateClose(1006, 'network down');
    await expect(pClose).rejects.toThrow(/Signaling WebSocket closed/);
    sigClose.disconnect();

    // 2. onerror before open -> rejects
    const sigErr = new SignalingClient('ws://localhost:8080', false);
    const pErr = sigErr.connect();
    const wsErr = MockWebSocket.instances[1]!;
    wsErr.simulateError();
    await expect(pErr).rejects.toThrow(/Signaling WebSocket connection error/);
    sigErr.disconnect();

    // 3. Synchronous WebSocket constructor throw -> rejects AND schedules auto-reconnect
    let throwCount = 0;
    const FlakyWebSocket = function (this: any, url: string) {
      throwCount++;
      if (throwCount <= 2) {
        throw new Error('Sync WebSocket init failure');
      }
      return new MockWebSocket(url);
    } as any;
    FlakyWebSocket.CONNECTING = 0;
    FlakyWebSocket.OPEN = 1;
    FlakyWebSocket.CLOSING = 2;
    FlakyWebSocket.CLOSED = 3;
    (globalThis as any).WebSocket = FlakyWebSocket;

    const sigSync = new SignalingClient('ws://localhost:8080', false);
    const pSync = sigSync.connect();
    await expect(pSync).rejects.toThrow(/Sync WebSocket init failure/);

    // Auto-reconnect timer must have been scheduled from the synchronous catch block
    const instancesBeforeRetry = MockWebSocket.instances.length;
    await vi.advanceTimersByTimeAsync(1500);
    expect(MockWebSocket.instances.length).toBe(instancesBeforeRetry + 1);
    const recoveredWs = MockWebSocket.instances[MockWebSocket.instances.length - 1]!;
    recoveredWs.simulateOpen();
    expect(sigSync.isOpen()).toBe(true);

    sigSync.disconnect();
  });

  it('Req 4: GameApp.createRoom() returns false with lobbyError when signaling is offline or times out, never creating an unbacked R- room', async () => {
    vi.useFakeTimers();

    // Case A: signaling fails to connect
    const sigOffline = new SignalingClient('ws://localhost:8080', false);
    const appOffline = new GameApp(sigOffline);
    const createOfflinePromise = appOffline.createRoom({ name: 'Ghost Test', stadium: 'mediano' });
    await Promise.resolve();
    MockWebSocket.instances[0]!.simulateClose(1006, 'offline');

    const okOffline = await createOfflinePromise;
    expect(okOffline).toBe(false);
    expect(appOffline.currentRoomId).toBeNull();
    expect(appOffline.networkHost).toBeNull();
    expect(gameUI.lobbyError).toBeTruthy();

    // Case B: signaling is open, but room_created times out after 4000ms
    const sigTimeout = new SignalingClient('ws://localhost:8080', false);
    const appTimeout = new GameApp(sigTimeout);
    const p = sigTimeout.ensureConnected();
    const wsOpen = MockWebSocket.instances[MockWebSocket.instances.length - 1]!;
    wsOpen.simulateOpen();
    await p;

    const createTimeoutPromise = appTimeout.createRoom({
      name: 'Timeout Room',
      stadium: 'mediano'
    });
    await vi.advanceTimersByTimeAsync(4100);
    const okTimeout = await createTimeoutPromise;
    expect(okTimeout).toBe(false);
    expect(appTimeout.currentRoomId).toBeNull();
    expect(appTimeout.networkHost).toBeNull();
    expect(gameUI.lobbyError).toBeTruthy();

    // Explicit practice mode remains available
    appTimeout.setupPracticeMode();
    expect(gameUI.isPracticeMode).toBe(true);

    appTimeout.teardownNetworkSession();
    sigOffline.disconnect();
    sigTimeout.disconnect();
  });

  it('Req 5: NetworkHost keeps guest active on PEER_LEFT while WebRTC channels are open, and disconnects on unhealthy link or explicit CLIENT_LEAVE', async () => {
    const sig = new SignalingClient('ws://localhost:8080', false);
    const connectP = sig.ensureConnected();
    const ws = MockWebSocket.instances[0]!;
    ws.simulateOpen();
    await connectP;

    const host = new NetworkHost(sig, 'HostMain');
    const channelsOpen = true;
    const mockPeer: any = {
      peerId: 'guest-peer-1',
      linkState: 'connected',
      areChannelsOpen: vi.fn(() => channelsOpen),
      sendReliable: vi.fn(),
      sendUnreliable: vi.fn(),
      close: vi.fn()
    };

    (host as any).peers.set('guest-peer-1', mockPeer);
    (host as any).peerToPlayerId.set('guest-peer-1', 2);
    (host as any).players.set(2, {
      id: 2,
      peerId: 'guest-peer-1',
      nickname: 'GuestHealthy',
      name: 'GuestHealthy',
      team: 'red',
      isAdmin: false,
      isHost: false
    });

    // Transient PEER_LEFT while WebRTC is connected & channels open -> guest stays active
    ws.simulateMessage({ type: 'PEER_LEFT', peerId: 'guest-peer-1' });
    expect(host.getPlayers().some((p) => p.peerId === 'guest-peer-1')).toBe(true);
    expect(mockPeer.close).not.toHaveBeenCalled();

    // Also stays active when linkState === 'Completed'
    mockPeer.linkState = 'Completed';
    ws.simulateMessage({ type: 'PEER_LEFT', peerId: 'guest-peer-1' });
    expect(host.getPlayers().some((p) => p.peerId === 'guest-peer-1')).toBe(true);
    expect(mockPeer.close).not.toHaveBeenCalled();

    // Explicit in-band CLIENT_LEAVE disconnects immediately even with healthy channels
    (host as any).handleReliableMessage('guest-peer-1', { type: 'CLIENT_LEAVE' });
    expect(host.getPlayers().some((p) => p.peerId === 'guest-peer-1')).toBe(false);
    expect(mockPeer.close).toHaveBeenCalledTimes(1);

    // When channels are closed, PEER_LEFT disconnects the peer
    const mockPeer2: any = {
      peerId: 'guest-peer-2',
      linkState: 'disconnected',
      areChannelsOpen: vi.fn(() => false),
      sendReliable: vi.fn(),
      close: vi.fn()
    };
    (host as any).peers.set('guest-peer-2', mockPeer2);
    (host as any).peerToPlayerId.set('guest-peer-2', 3);
    (host as any).players.set(3, {
      id: 3,
      peerId: 'guest-peer-2',
      nickname: 'GuestDropped',
      name: 'GuestDropped',
      team: 'blue',
      isAdmin: false,
      isHost: false
    });

    ws.simulateMessage({ type: 'PEER_LEFT', peerId: 'guest-peer-2' });
    expect(host.getPlayers().some((p) => p.peerId === 'guest-peer-2')).toBe(false);
    expect(mockPeer2.close).toHaveBeenCalledTimes(1);

    host.destroy();
    sig.disconnect();
  });

  it('Req 6: reconnecting guest re-attaches to activeGuestRoom instead of JOIN_LOBBY and NetworkClient reuses healthy PeerConnection', async () => {
    const sig = new SignalingClient('ws://localhost:8080', false);
    const app = new GameApp(sig);
    const p1 = sig.ensureConnected();
    const ws1 = MockWebSocket.instances[0]!;
    ws1.simulateOpen();
    await p1;

    // Prevent real RTCPeerConnection construction during initial join
    const connectToHostSpy = vi
      .spyOn(NetworkClient.prototype, 'connectToHost')
      .mockResolvedValue(undefined);

    const joinP = app.joinRoom('ROOM-GUEST-99', 'secret-pass');
    await Promise.resolve();
    ws1.simulateMessage({
      type: 'JOIN_SUCCESS',
      roomId: 'ROOM-GUEST-99',
      roomName: 'Ranked Arena',
      hostPeerId: 'host-peer-old',
      stadiumId: 'mediano'
    });
    const joined = await joinP;
    expect(joined).toBe(true);
    expect(app.networkClient).toBeTruthy();

    // Attach an existing healthy PeerConnection to NetworkClient
    const existingHealthyPeer: any = {
      linkState: 'connected',
      areChannelsOpen: vi.fn(() => true),
      sendReliable: vi.fn(),
      close: vi.fn()
    };
    (app.networkClient as any).peer = existingHealthyPeer;
    connectToHostSpy.mockClear();

    // Simulate transient signaling disconnect and reconnect
    ws1.simulateClose(1006, 'carrier reset');
    const p2 = sig.ensureConnected();
    const ws2 = MockWebSocket.instances[1]!;
    ws2.simulateOpen();
    await p2;

    // Must send join_room with activeGuestRoom metadata instead of JOIN_LOBBY
    const rejoinMsg = ws2.sentMessages.find((m) => m.type === 'join_room');
    expect(rejoinMsg).toBeDefined();
    expect(rejoinMsg?.roomId).toBe('ROOM-GUEST-99');
    expect(rejoinMsg?.password).toBe('secret-pass');
    expect(ws2.sentMessages.some((m) => m.type === 'JOIN_LOBBY')).toBe(false);

    // Server confirms rejoin with JOIN_SUCCESS -> NetworkClient reuses existing healthy PeerConnection
    ws2.simulateMessage({
      type: 'JOIN_SUCCESS',
      roomId: 'ROOM-GUEST-99',
      roomName: 'Ranked Arena',
      hostPeerId: 'host-peer-new'
    });
    await Promise.resolve();

    expect((app.networkClient as any).peer).toBe(existingHealthyPeer);
    expect(existingHealthyPeer.close).not.toHaveBeenCalled();
    expect(connectToHostSpy).not.toHaveBeenCalled();
    expect(app.currentRoomId).toBe('ROOM-GUEST-99');

    // Explicit leave sends CLIENT_LEAVE in-band and clears activeGuestRoom
    app.leaveCurrentRoom();
    expect(existingHealthyPeer.sendReliable).toHaveBeenCalledWith({ type: 'CLIENT_LEAVE' });
    expect(existingHealthyPeer.close).toHaveBeenCalledTimes(1);

    sig.disconnect();
  });

  it('Req 7: ranked report outbox queues when signaling is closed, retains activeMatchToken until RANKED_MATCH_RESULT, flushes on ROOM_RECLAIMED/reconnect, and clears on terminal errors', async () => {
    vi.useFakeTimers();

    const sig = new SignalingClient('ws://localhost:8080', false);
    const app = new GameApp(sig);
    vi.spyOn(userProfile, 'fetchLeaderboard').mockResolvedValue(undefined as any);
    vi.spyOn(userProfile, 'fetchPersonalRank').mockResolvedValue(undefined as any);

    const p1 = sig.ensureConnected();
    const ws1 = MockWebSocket.instances[0]!;
    ws1.simulateOpen();
    await p1;

    const createP = app.createRoom({
      name: 'Ranked Cup',
      stadium: 'mediano',
      roomType: 'ranked'
    });
    await Promise.resolve();
    ws1.simulateMessage({
      type: 'ROOM_CREATED',
      roomId: 'ROOM-RANKED-1',
      reclaimToken: 'tok-reclaim-1'
    });
    expect(await createP).toBe(true);

    app.activeMatchToken = 'ranked-match-tok-42';
    gameUI.isPracticeMode = false;
    gameUI.roomType = 'ranked';

    // Signaling drops right before fulltime!
    ws1.simulateClose(1006, 'brief drop');
    expect(sig.isOpen()).toBe(false);

    app.reportRankedMatchIfEligible({
      stadiumId: 'mediano',
      durationSeconds: 180,
      redScore: 3,
      blueScore: 1,
      winner: 'red',
      stats: [{ playerId: 1, team: 'red', goals: 3, assists: 0, saves: 1 }],
      mvpPlayerId: 1
    });

    // Queued in outbox, token retained, nothing sent while closed
    expect(app.getPendingRankedReportCount()).toBe(1);
    expect(app.activeMatchToken).toBe('ranked-match-tok-42');
    expect(ws1.sentMessages.some((m) => m.type === 'RANKED_MATCH_REPORT')).toBe(false);

    // Signaling reconnects -> sends RECLAIM_ROOM first, waits for ROOM_RECLAIMED
    const ws2 = MockWebSocket.instances[MockWebSocket.instances.length - 1]!;
    ws2.simulateOpen();
    expect(ws2.sentMessages.some((m) => m.type === 'RECLAIM_ROOM')).toBe(true);
    expect(ws2.sentMessages.some((m) => m.type === 'RANKED_MATCH_REPORT')).toBe(false);

    // Server confirms ROOM_RECLAIMED -> outbox flushes immediately
    ws2.simulateMessage({
      type: 'ROOM_RECLAIMED',
      roomId: 'ROOM-RANKED-1',
      hostPeerId: 'peer_host_reclaimed',
      reclaimToken: 'tok-reclaim-2'
    });

    const sentReports = ws2.sentMessages.filter((m) => m.type === 'RANKED_MATCH_REPORT');
    expect(sentReports.length).toBe(1);
    expect(sentReports[0]?.matchToken).toBe('ranked-match-tok-42');
    // Token still retained until RANKED_MATCH_RESULT arrives
    expect(app.activeMatchToken).toBe('ranked-match-tok-42');
    expect(app.getPendingRankedReportCount()).toBe(1);

    // Server confirms receipt with RANKED_MATCH_RESULT -> outbox and token cleared
    ws2.simulateMessage({
      type: 'RANKED_MATCH_RESULT',
      roomId: 'ROOM-RANKED-1',
      success: true
    });
    expect(app.getPendingRankedReportCount()).toBe(0);
    expect(app.activeMatchToken).toBeNull();

    // Terminal server validation error (success: false) also clears outbox to prevent infinite retry loops
    app.activeMatchToken = 'ranked-match-tok-invalid';
    app.reportRankedMatchIfEligible({
      stadiumId: 'mediano',
      durationSeconds: 90,
      redScore: 1,
      blueScore: 0,
      winner: 'red',
      stats: [{ playerId: 1, team: 'red', goals: 1, assists: 0, saves: 0 }],
      mvpPlayerId: 1
    });
    expect(app.getPendingRankedReportCount()).toBe(1);

    ws2.simulateMessage({
      type: 'RANKED_MATCH_RESULT',
      roomId: 'ROOM-RANKED-1',
      success: false,
      error: 'Reporte clasificatorio inválido.'
    });
    expect(app.getPendingRankedReportCount()).toBe(0);
    expect(app.activeMatchToken).toBeNull();

    // Bounded retries stop after max attempts when no RANKED_MATCH_RESULT ever arrives
    app.activeMatchToken = 'ranked-match-tok-bounded';
    ws2.sentMessages = [];
    app.reportRankedMatchIfEligible({
      stadiumId: 'mediano',
      durationSeconds: 120,
      redScore: 2,
      blueScore: 2,
      winner: 'draw',
      stats: [{ playerId: 1, team: 'red', goals: 2, assists: 0, saves: 0 }],
      mvpPlayerId: 1
    });
    await vi.advanceTimersByTimeAsync(120_000);
    const boundedReports = ws2.sentMessages.filter((m) => m.type === 'RANKED_MATCH_REPORT');
    expect(boundedReports.length).toBeLessThanOrEqual(6);
    expect(app.getPendingRankedReportCount()).toBe(0);

    app.teardownNetworkSession();
    sig.disconnect();
  });
});
