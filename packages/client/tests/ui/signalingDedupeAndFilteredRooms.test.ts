import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SignalingClient } from '../../src/net/SignalingClient';
import { gameUI, type RoomInfo } from '../../src/ui/state/gameUI.svelte.js';

function makeRoom(overrides: Partial<RoomInfo> & { id: string; name: string }): RoomInfo {
  return {
    playersCount: 2,
    maxPlayers: 8,
    ping: 0,
    countryCode: 'ES',
    roomType: 'casual',
    isPrivate: false,
    stadium: 'AF 3v3',
    ...overrides
  };
}

function getListenerCount(client: SignalingClient, event: string): number {
  const listeners = (client as unknown as { listeners: Map<string, Set<Function>> }).listeners;
  return listeners.get(event)?.size ?? 0;
}

function emitSignaling(client: SignalingClient, event: string, payload: unknown): void {
  (client as unknown as { emit: (ev: string, data: unknown) => void }).emit(event, payload);
}

describe('GameUIStore signaling listener deduplication & memoized filteredRooms', () => {
  let hadWindow = false;
  let prevWindow: unknown;

  beforeEach(() => {
    hadWindow = 'window' in globalThis;
    prevWindow = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = {};
    gameUI.rooms = [];
    gameUI.filterLockedOnly = false;
    gameUI.roomFilterQuery = '';
  });

  afterEach(() => {
    if (hadWindow) {
      (globalThis as Record<string, unknown>).window = prevWindow;
    } else {
      delete (globalThis as Record<string, unknown>).window;
    }
    vi.restoreAllMocks();
  });

  it('keeps signaling listener counts at 1 per event and rebuilds rooms once across repeated reconnects', () => {
    const client = new SignalingClient('ws://localhost:0');
    const ensureConnectedSpy = vi.spyOn(client, 'ensureConnected').mockResolvedValue(undefined);
    const requestRoomsSpy = vi.spyOn(client, 'requestRooms').mockImplementation(() => {});
    const measurePingSpy = vi.spyOn(client, 'measurePing').mockImplementation(() => {});
    let open = false;
    vi.spyOn(client, 'isOpen').mockImplementation(() => open);

    gameUI.initSignaling(client);
    expect(getListenerCount(client, 'telemetry')).toBe(1);
    expect(getListenerCount(client, 'room_list')).toBe(1);
    expect(getListenerCount(client, 'ROOM_LIST')).toBe(1);
    expect(ensureConnectedSpy).toHaveBeenCalledTimes(1);

    // Simulate K=5 disconnect/reconnect cycles via refreshRooms()
    const K = 5;
    for (let i = 0; i < K; i++) {
      client.isConnected = false;
      open = false;
      gameUI.refreshRooms();
    }

    expect(getListenerCount(client, 'telemetry')).toBe(1);
    expect(getListenerCount(client, 'room_list')).toBe(1);
    expect(getListenerCount(client, 'ROOM_LIST')).toBe(1);
    expect(ensureConnectedSpy).toHaveBeenCalledTimes(1 + K);
    // While closed/reconnecting, refreshRooms() must not send an extra requestRooms()
    // because SignalingClient.socket.onopen already sends GET_ROOMS on reconnect.
    expect(requestRoomsSpy).not.toHaveBeenCalled();

    // Verify a single room_list emit rebuilds rooms exactly once (not K+1 times)
    const roomsPayload = [
      { id: 'R1', name: 'Alpha', playerCount: 4, maxPlayers: 8, isPrivate: false },
      { id: 'R2', name: 'Beta', playerCount: 2, maxPlayers: 6, isPrivate: true }
    ];
    const mapSpy = vi.spyOn(roomsPayload, 'map');
    emitSignaling(client, 'room_list', { rooms: roomsPayload, onlineCount: 42 });
    expect(mapSpy).toHaveBeenCalledTimes(1);
    expect(gameUI.rooms).toHaveLength(2);
    expect(gameUI.onlineUsersCount).toBe(42);

    // When socket is open, refreshRooms() requests rooms and measures ping without reconnecting
    client.isConnected = true;
    open = true;
    gameUI.refreshRooms();
    expect(requestRoomsSpy).toHaveBeenCalledTimes(1);
    expect(measurePingSpy).toHaveBeenCalledTimes(1);
    expect(ensureConnectedSpy).toHaveBeenCalledTimes(1 + K);
  });

  it('detaches listeners from the previous SignalingClient when switching clients', () => {
    const clientA = new SignalingClient('ws://localhost:0');
    const clientB = new SignalingClient('ws://localhost:0');
    vi.spyOn(clientA, 'ensureConnected').mockResolvedValue(undefined);
    vi.spyOn(clientB, 'ensureConnected').mockResolvedValue(undefined);

    gameUI.initSignaling(clientA);
    expect(getListenerCount(clientA, 'telemetry')).toBe(1);
    expect(getListenerCount(clientA, 'room_list')).toBe(1);
    expect(getListenerCount(clientA, 'ROOM_LIST')).toBe(1);
    expect(clientA.onRoomPingResult).toBeTypeOf('function');

    gameUI.initSignaling(clientB);
    expect(getListenerCount(clientA, 'telemetry')).toBe(0);
    expect(getListenerCount(clientA, 'room_list')).toBe(0);
    expect(getListenerCount(clientA, 'ROOM_LIST')).toBe(0);
    expect(clientA.onRoomPingResult).toBeNull();

    expect(getListenerCount(clientB, 'telemetry')).toBe(1);
    expect(getListenerCount(clientB, 'room_list')).toBe(1);
    expect(getListenerCount(clientB, 'ROOM_LIST')).toBe(1);
    expect(clientB.onRoomPingResult).toBeTypeOf('function');

    // Emitting on detached clientA must not mutate gameUI state
    gameUI.onlineUsersCount = 7;
    emitSignaling(clientA, 'telemetry', { pingMs: 99, onlineCount: 999 });
    expect(gameUI.onlineUsersCount).toBe(7);

    // Emitting on active clientB updates gameUI state
    emitSignaling(clientB, 'telemetry', { pingMs: 28, onlineCount: 15 });
    expect(gameUI.realPing).toBe(28);
    expect(gameUI.onlineUsersCount).toBe(15);
  });

  it('updates room ping in place, skips unchanged pings, and ignores unknown room IDs', () => {
    gameUI.rooms = [
      makeRoom({ id: 'R-1', name: 'Sala Uno', ping: 0 }),
      makeRoom({ id: 'R-2', name: 'Sala Dos', ping: 35 })
    ];

    const originalRoomRef = gameUI.rooms[0];
    gameUI.updateRoomHoverPing('R-1', 42.4);
    expect(gameUI.rooms[0]).toBe(originalRoomRef);
    expect(gameUI.rooms[0].ping).toBe(42);

    // Unchanged cleanPing (42.2 rounds to 42) is a no-op
    gameUI.updateRoomHoverPing('R-1', 42.2);
    expect(gameUI.rooms[0]).toBe(originalRoomRef);
    expect(gameUI.rooms[0].ping).toBe(42);

    // Values <= 0 clamp to 1
    gameUI.updateRoomHoverPing('R-1', 0);
    expect(gameUI.rooms[0].ping).toBe(1);

    // Unknown room ID is a safe no-op
    expect(() => gameUI.updateRoomHoverPing('DOES-NOT-EXIST', 50)).not.toThrow();
    expect(gameUI.rooms).toHaveLength(2);
    expect(gameUI.rooms[1].ping).toBe(35);
  });

  it('preserves filteredRooms predicate and avoids re-filtering across 8 room ping probes in Svelte 5 client runtime', async () => {
    gameUI.rooms = Array.from({ length: 8 }, (_, idx) =>
      makeRoom({
        id: `ROOM-${idx + 1}`,
        name: idx % 2 === 0 ? `Copa ${idx + 1}` : `Privada ${idx + 1}`,
        isPrivate: idx % 2 === 1,
        ping: 0
      })
    );

    // 1. Verify exact filter semantics on gameUI.filteredRooms
    expect(gameUI.filteredRooms).toHaveLength(8);

    gameUI.filterLockedOnly = true;
    expect(gameUI.filteredRooms.map((r) => r.id)).toEqual(['ROOM-2', 'ROOM-4', 'ROOM-6', 'ROOM-8']);

    gameUI.roomFilterQuery = 'ROOM-6';
    expect(gameUI.filteredRooms.map((r) => r.id)).toEqual(['ROOM-6']);

    gameUI.roomFilterQuery = 'copa 3';
    expect(gameUI.filteredRooms).toEqual([]);

    gameUI.filterLockedOnly = false;
    expect(gameUI.filteredRooms.map((r) => r.id)).toEqual(['ROOM-3']);

    gameUI.roomFilterQuery = '   ';
    expect(gameUI.filteredRooms).toHaveLength(8);

    // 2. Verify in-place ping updates keep identical room object references in gameUI.rooms
    const roomRefsBefore = gameUI.rooms.map((r) => r);
    for (let idx = 0; idx < 8; idx++) {
      gameUI.updateRoomHoverPing(`ROOM-${idx + 1}`, 25 + idx * 5);
    }
    expect(gameUI.rooms.map((r) => r)).toEqual(roomRefsBefore);
    expect(gameUI.rooms.map((r) => r.ping)).toEqual([25, 30, 35, 40, 45, 50, 55, 60]);

    // 3. Verify Svelte 5 client-runtime $derived.by memoization (Vitest runs SSR transforms in Node,
    // so we exercise svelte/internal/client directly with the exact compiled $derived.by graph)
    const $ = await import('svelte/internal/client');
    const reactiveRooms = $.state(
      $.proxy(
        Array.from({ length: 8 }, (_, idx) =>
          makeRoom({
            id: `ROOM-${idx + 1}`,
            name: idx % 2 === 0 ? `Copa ${idx + 1}` : `Privada ${idx + 1}`,
            isPrivate: idx % 2 === 1,
            ping: 0
          })
        )
      )
    );
    const filterLockedOnly = $.state(false);
    const roomFilterQuery = $.state('');

    let filterEvaluations = 0;
    const filteredRooms = $.derived(() => {
      filterEvaluations++;
      const lockedOnly = $.get(filterLockedOnly);
      const rawQuery = $.get(roomFilterQuery);
      const hasQuery = rawQuery.trim().length > 0;
      const q = hasQuery ? rawQuery.toLowerCase() : '';
      return $.get(reactiveRooms).filter((room: RoomInfo) => {
        if (lockedOnly && !room.isPrivate) return false;
        if (hasQuery) {
          return room.name.toLowerCase().includes(q) || room.id.toLowerCase().includes(q);
        }
        return true;
      });
    });

    let pingConsumerRuns = 0;
    let latestFiltered: RoomInfo[] = [];
    const cleanup = $.effect_root(() => {
      $.render_effect(() => {
        latestFiltered = $.get(filteredRooms);
      });
      $.render_effect(() => {
        // Simulates Lobby.svelte ping badges / averageLobbyPing reading room.ping
        $.get(reactiveRooms).forEach((r: RoomInfo) => void r.ping);
        pingConsumerRuns++;
      });
    });

    try {
      $.flush();
      expect(filterEvaluations).toBe(1);
      const initialFilteredRef = latestFiltered;
      const initialPingRuns = pingConsumerRuns;

      // Simulate 8 room ping probes with in-place updates and 2 reads of filteredRooms per probe
      for (let idx = 0; idx < 8; idx++) {
        const cleanPing = Math.max(1, Math.round(25 + idx * 5));
        const room = $.get(reactiveRooms).find((r: RoomInfo) => r.id === `ROOM-${idx + 1}`);
        if (room && room.ping !== cleanPing) {
          room.ping = cleanPing;
        }
        $.flush();
        expect($.get(filteredRooms)).toBe(initialFilteredRef);
        expect($.get(filteredRooms)).toBe(initialFilteredRef);
      }

      // 0 re-evaluations of filteredRooms across all 8 probes, while ping badges updated 8 times
      expect(filterEvaluations).toBe(1);
      expect(pingConsumerRuns - initialPingRuns).toBe(8);

      // Changing a filter input invalidates and recomputes filteredRooms once
      $.set(filterLockedOnly, true);
      $.flush();
      expect(filterEvaluations).toBe(2);
      expect(latestFiltered.map((r) => r.id)).toEqual(['ROOM-2', 'ROOM-4', 'ROOM-6', 'ROOM-8']);
    } finally {
      cleanup();
    }
  });
});
