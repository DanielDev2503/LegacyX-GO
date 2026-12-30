<script lang="ts">
  import type { PublicClubRosterEntry } from '@legacyx/core';
  import AvatarWithFrame from './AvatarWithFrame.svelte';

  const {
    memberCount,
    roster
  }: {
    memberCount: number;
    roster: PublicClubRosterEntry[];
  } = $props();

  function roleLabel(role: string): string {
    if (role === 'president') return 'Presidente';
    if (role === 'captain') return 'Capitán';
    return 'Miembro';
  }
</script>

<section class="roster-card">
  <div class="roster-head">
    <h2>Plantel Activo ({memberCount})</h2>
    <span class="roster-sort">ORDENADO POR ELO</span>
  </div>

  {#if roster.length === 0}
    <p class="empty-note">Este club todavía no tiene jugadores listados.</p>
  {:else}
    <div class="roster-list">
      {#each roster as m (m.userId)}
        <a class="roster-row" href={`/u/${encodeURIComponent(m.username)}`}>
          <div class="roster-player">
            <AvatarWithFrame
              avatarUrl={m.avatarUrl}
              avatarPresetId={m.avatarPresetId}
              fallbackText={m.username}
              frameId={m.equippedFrameId}
              level={m.level}
              prestige={m.prestige}
              size="xs"
              showLevelBadge={false}
            />
            <div class="roster-meta">
              <div class="roster-name-line">
                <strong>{m.username}</strong>
                <span
                  class="role-badge"
                  class:is-pres={m.role === 'president'}
                  class:is-cap={m.role === 'captain'}
                >
                  {roleLabel(m.role)}
                </span>
              </div>
              <span class="roster-lvl">Nvl {m.level}</span>
            </div>
          </div>
          <div class="roster-right">
            <span class="roster-elo" class:is-top={m.role === 'president' || m.role === 'captain'}>
              {m.elo.toLocaleString('es-ES')} ELO
            </span>
            <span class="roster-chev" aria-hidden="true">›</span>
          </div>
        </a>
      {/each}
    </div>
  {/if}
</section>

<style>
  .roster-card {
    min-width: 0;
    background: #1b2029;
    border: 1px solid #3b494c;
    border-radius: 10px;
    overflow: hidden;
  }

  .roster-head {
    padding: 1rem 1.35rem;
    border-bottom: 1px solid #3b494c;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.5rem 0.75rem;
  }

  .roster-head h2 {
    margin: 0;
    font-family: 'Space Grotesk', system-ui, sans-serif;
    font-size: 1.08rem;
    font-weight: 600;
    color: #dfe2f0;
  }

  .roster-sort {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    color: #bac9cc;
    letter-spacing: 0.06em;
  }

  .roster-list {
    display: flex;
    flex-direction: column;
  }

  .roster-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.85rem;
    padding: 0.85rem 1.35rem;
    text-decoration: none;
    color: inherit;
    border-bottom: 1px solid #262a34;
    transition: background 0.15s ease;
  }

  .roster-row:last-child {
    border-bottom: none;
  }

  .roster-row:hover {
    background: #262a34;
  }

  .roster-player {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    min-width: 0;
  }

  .roster-meta {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
  }

  .roster-name-line {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .roster-name-line strong {
    font-size: 0.92rem;
    color: #dfe2f0;
  }

  .role-badge {
    padding: 0.12rem 0.45rem;
    border-radius: 4px;
    background: #31353f;
    border: 1px solid #3b494c;
    color: #bac9cc;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.64rem;
    font-weight: 600;
  }

  .role-badge.is-pres {
    background: rgba(255, 185, 95, 0.14);
    border-color: rgba(255, 185, 95, 0.42);
    color: #ffb95f;
  }

  .role-badge.is-cap {
    background: rgba(0, 229, 255, 0.14);
    border-color: rgba(0, 229, 255, 0.42);
    color: #00e5ff;
  }

  .roster-lvl {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.68rem;
    color: #bac9cc;
  }

  .roster-right {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-shrink: 0;
  }

  .roster-elo {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.8rem;
    font-weight: 600;
    color: #dfe2f0;
    font-variant-numeric: tabular-nums;
  }

  .roster-elo.is-top {
    color: #ffb95f;
  }

  .roster-chev {
    color: #849396;
    font-size: 1.1rem;
  }

  .empty-note {
    padding: 1.5rem;
    margin: 0;
    color: #849396;
    font-size: 0.86rem;
  }
</style>
