// @vitest-environment happy-dom
import { fireEvent, render } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ClubView from '../../src/ui/components/ClubView.svelte';
import { clubStore, type ClubRecord } from '../../src/ui/state/ClubStore.svelte.js';

function makeClub(id: string, name: string, acronym: string): ClubRecord {
  return {
    id,
    name,
    acronym,
    crest_id: 'shield',
    primary_color: '#00e5ff',
    secondary_color: '#0f172a',
    accent_color: '#ffd700',
    outline_color: '#000000',
    description: `${name} description`,
    club_elo: 1200,
    matches_played: 10,
    wins: 6,
    recruitment_mode: 'open'
  } as ClubRecord;
}

function createJsonResponse(payload: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => payload
  } as unknown as Response;
}

describe('Club directory search debouncing and cancellation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clubStore.resetForTests();
    clubStore.directory = [];
    clubStore.leaderboard = [];
    clubStore.actionError = null;
  });

  afterEach(() => {
    clubStore.resetForTests();
    clubStore.directory = [];
    clubStore.leaderboard = [];
    clubStore.actionError = null;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('debounces rapid search input into a single /api/clubs?q=... request and never fetches leaderboard or /me', async () => {
    vi.spyOn(clubStore, 'loadClubState').mockResolvedValue(undefined);
    const fetchMock = vi.fn().mockResolvedValue(
      createJsonResponse({
        clubs: [makeClub('c-1', 'Cyber FC', 'CYB')]
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const { container, unmount } = render(ClubView);
    const input = container.querySelector<HTMLInputElement>('input[type="search"]');
    expect(input).not.toBeNull();

    await fireEvent.input(input!, { target: { value: 'c' } });
    vi.advanceTimersByTime(100);
    await fireEvent.input(input!, { target: { value: 'cy' } });
    vi.advanceTimersByTime(100);
    await fireEvent.input(input!, { target: { value: 'cyb' } });

    expect(fetchMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(250);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toBe('/api/clubs?q=cyb');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).includes('/api/clubs/leaderboard'))
    ).toBe(false);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/clubs/me'))).toBe(false);
    expect(clubStore.directory.map((c) => c.id)).toEqual(['c-1']);

    unmount();
  });

  it('queries /api/clubs without ?q= when clearing the search input', async () => {
    vi.spyOn(clubStore, 'loadClubState').mockResolvedValue(undefined);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        createJsonResponse({
          clubs: [makeClub('c-1', 'Cyber FC', 'CYB')]
        })
      )
      .mockResolvedValueOnce(
        createJsonResponse({
          clubs: [makeClub('c-1', 'Cyber FC', 'CYB'), makeClub('c-2', 'Nova United', 'NOV')]
        })
      );
    vi.stubGlobal('fetch', fetchMock);

    const { container, unmount } = render(ClubView);
    const input = container.querySelector<HTMLInputElement>('input[type="search"]');
    expect(input).not.toBeNull();

    await fireEvent.input(input!, { target: { value: 'cyber' } });
    await vi.advanceTimersByTimeAsync(250);
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/clubs?q=cyber', expect.any(Object));

    await fireEvent.input(input!, { target: { value: '   ' } });
    await vi.advanceTimersByTimeAsync(250);
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/clubs', expect.any(Object));
    expect(clubStore.directory.map((c) => c.id)).toEqual(['c-1', 'c-2']);

    unmount();
  });

  it('clears pending debounce timer and aborts in-flight search when ClubView unmounts', async () => {
    vi.spyOn(clubStore, 'loadClubState').mockResolvedValue(undefined);
    const signals: AbortSignal[] = [];
    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.signal) signals.push(init.signal);
      return new Promise<Response>(() => {
        // Keep pending to verify unmount abort
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    // 1. Unmount before debounce fires: no fetch should happen
    const firstView = render(ClubView);
    const firstInput = firstView.container.querySelector<HTMLInputElement>('input[type="search"]');
    await fireEvent.input(firstInput!, { target: { value: 'alpha' } });
    firstView.unmount();
    await vi.advanceTimersByTimeAsync(500);
    expect(fetchMock).not.toHaveBeenCalled();

    // 2. Unmount while request is in flight: AbortSignal should be aborted
    const secondView = render(ClubView);
    const secondInput =
      secondView.container.querySelector<HTMLInputElement>('input[type="search"]');
    await fireEvent.input(secondInput!, { target: { value: 'beta' } });
    await vi.advanceTimersByTimeAsync(250);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(signals[0]?.aborted).toBe(false);

    secondView.unmount();
    expect(signals[0]?.aborted).toBe(true);
  });

  it('aborts earlier in-flight searchDirectory requests and handles AbortError without clearing directory or setting actionError', async () => {
    const initialClub = makeClub('c-init', 'Initial Club', 'INI');
    const latestClub = makeClub('c-new', 'Alpha Squad', 'ALP');
    clubStore.directory = [initialClub];

    const signals: AbortSignal[] = [];
    let resolveSecond!: (res: Response) => void;

    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      const signal = init?.signal;
      if (signal) signals.push(signal);

      if (signals.length === 1) {
        return new Promise<Response>((_resolve, reject) => {
          signal?.addEventListener('abort', () => {
            const abortErr = new Error('The operation was aborted.');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        });
      }

      return new Promise<Response>((resolve) => {
        resolveSecond = resolve;
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const firstPromise = clubStore.searchDirectory('al');
    const secondPromise = clubStore.searchDirectory('alpha');

    expect(signals).toHaveLength(2);
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);

    await firstPromise;
    expect(clubStore.actionError).toBeNull();
    expect(clubStore.directory.map((c) => c.id)).toEqual(['c-init']);

    resolveSecond(createJsonResponse({ clubs: [latestClub] }));
    await secondPromise;

    expect(clubStore.actionError).toBeNull();
    expect(clubStore.directory.map((c) => c.id)).toEqual(['c-new']);
  });

  it('ignores stale out-of-order responses even if an older request resolves after a newer one', async () => {
    const staleClub = makeClub('c-stale', 'Stale Club', 'STL');
    const freshClub = makeClub('c-fresh', 'Fresh Club', 'FRS');

    let resolveFirst!: (res: Response) => void;
    let resolveSecond!: (res: Response) => void;

    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveFirst = resolve;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveSecond = resolve;
          })
      );
    vi.stubGlobal('fetch', fetchMock);

    const firstPromise = clubStore.searchDirectory('st');
    const secondPromise = clubStore.searchDirectory('fresh');

    resolveSecond(createJsonResponse({ clubs: [freshClub] }));
    await secondPromise;
    expect(clubStore.directory.map((c) => c.id)).toEqual(['c-fresh']);

    resolveFirst(createJsonResponse({ clubs: [staleClub] }));
    await firstPromise;
    expect(clubStore.directory.map((c) => c.id)).toEqual(['c-fresh']);
  });

  it('cancels in-flight directory search on resetSession', async () => {
    const lateClub = makeClub('c-late', 'Late Club', 'LAT');
    let capturedSignal: AbortSignal | undefined;
    let resolveReq!: (res: Response) => void;

    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>((resolve) => {
        resolveReq = resolve;
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const pending = clubStore.searchDirectory('late');
    expect(capturedSignal?.aborted).toBe(false);

    clubStore.resetSession();
    expect(capturedSignal?.aborted).toBe(true);

    resolveReq(createJsonResponse({ clubs: [lateClub] }));
    await pending;
    expect(clubStore.directory).toEqual([]);
  });
});
