<script lang="ts">
  import { userProfile } from '../state/userProfile.svelte.js';
  import LobbyDailyMissionsTile from './LobbyDailyMissionsTile.svelte';

  interface Props {
    onGoCreateAccount: () => void;
  }

  let { onGoCreateAccount }: Props = $props();

  const isGuest = $derived(userProfile.isGuest || !userProfile.isAuthenticated);

  const milestones = $derived([
    {
      id: 'goals_25',
      title: 'Artillero Letal',
      targetLabel: '25 goles oficiales',
      current: userProfile.stats.goals,
      target: 25,
      reward: 'Marco + Título «Francotirador»'
    },
    {
      id: 'assists_15',
      title: 'Arquitecto Magnus',
      targetLabel: '15 asistencias oficiales',
      current: userProfile.stats.assists,
      target: 15,
      reward: 'Marco + Título «Mago de la Curva»'
    },
    {
      id: 'saves_50',
      title: 'Muralla de Hierro',
      targetLabel: '50 atajadas oficiales',
      current: userProfile.stats.saves,
      target: 50,
      reward: 'Marco + Título «Guante de Oro»'
    },
    {
      id: 'wins_20',
      title: 'Imparable',
      targetLabel: '20 victorias oficiales',
      current: userProfile.stats.wins,
      target: 20,
      reward: 'Título «Imparable»'
    },
    {
      id: 'level_20',
      title: 'Veterano del Circuito',
      targetLabel: 'Alcanzar Nivel 20',
      current: userProfile.prestige > 0 ? 20 : userProfile.level,
      target: 20,
      reward: 'Marcos Nv. 5/15 + Título «Veterano»'
    },
    {
      id: 'level_50',
      title: 'Élite Legacy',
      targetLabel: 'Alcanzar Nivel 50',
      current: userProfile.prestige > 0 ? 50 : userProfile.level,
      target: 50,
      reward: 'Corona Dorada + Título «Élite»'
    }
  ]);
</script>

<section class="missions-view" aria-label="Misiones y logros">
  <div class="missions-col">
    <LobbyDailyMissionsTile {onGoCreateAccount} />
  </div>

  <section class="achievements-card" aria-label="Hitos y progresión">
    <header class="ach-head">
      <div>
        <span class="ach-kicker">CARRERA DE CUENTA</span>
        <h3 class="ach-title">HITOS Y LOGROS</h3>
      </div>
      {#if !isGuest}
        <span class="ach-xp-pill">
          {#if userProfile.prestige > 0}P{userProfile.prestige} ·
          {/if}
          Nv.{userProfile.level} ({userProfile.levelProgress.progressPct}%)
        </span>
      {/if}
    </header>

    {#if isGuest}
      <div class="ach-guest-box">
        <p>
          Los hitos competitivos desbloquean automáticamente marcos y títulos exclusivos según tus
          goles, asistencias, atajadas, victorias y nivel.
        </p>
        <button type="button" class="ach-cta-btn" onclick={onGoCreateAccount}>
          Iniciar sesión para guardar progreso
        </button>
      </div>
    {:else}
      <div class="ach-list custom-scrollbar">
        {#each milestones as m (m.id)}
          {@const done = m.current >= m.target}
          {@const pct = Math.min(100, Math.round((Math.max(0, m.current) / m.target) * 100))}
          <div class="ach-row" class:is-done={done}>
            <div class="ach-top">
              <div>
                <strong>{m.title}</strong>
                <span class="ach-target">{m.targetLabel} · {m.reward}</span>
              </div>
              <span class="ach-status"
                >{done ? 'Desbloqueado ✓' : `${Math.min(m.current, m.target)}/${m.target}`}</span
              >
            </div>
            <div class="ach-bar">
              <div class="ach-fill" style:width="{pct}%"></div>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </section>
</section>

<style>
  .missions-view {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    height: 100%;
    min-height: 0;
  }

  .missions-col {
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .missions-col :global(.missions-tile) {
    height: 100%;
    min-height: 0;
  }

  .achievements-card {
    background: rgba(10, 16, 26, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.22);
    border-radius: 12px;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
  }

  .ach-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-shrink: 0;
  }

  .ach-kicker {
    display: block;
    font-size: 0.65rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #f59e0b;
  }

  .ach-title {
    margin: 0;
    font-size: 0.92rem;
    font-weight: 900;
    color: #f8fafc;
  }

  .ach-xp-pill {
    font-size: 0.72rem;
    font-weight: 800;
    color: #00e5ff;
    background: rgba(0, 229, 255, 0.1);
    border: 1px solid rgba(0, 229, 255, 0.3);
    border-radius: 999px;
    padding: 3px 9px;
    white-space: nowrap;
  }

  .ach-guest-box {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 10px;
    background: rgba(15, 23, 42, 0.72);
    border: 1px dashed rgba(148, 163, 184, 0.28);
    border-radius: 9px;
    padding: 14px;
  }

  .ach-guest-box p {
    margin: 0;
    font-size: 0.78rem;
    line-height: 1.4;
    color: #94a3b8;
  }

  .ach-cta-btn {
    align-self: flex-start;
    padding: 7px 12px;
    border-radius: 8px;
    border: none;
    background: linear-gradient(135deg, #00e5ff, #10b981);
    color: #04101d;
    font-size: 0.76rem;
    font-weight: 900;
    cursor: pointer;
  }

  .ach-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    touch-action: pan-y;
    padding-right: 4px;
  }

  .ach-row {
    background: rgba(15, 23, 42, 0.85);
    border: 1px solid rgba(148, 163, 184, 0.16);
    border-radius: 9px;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .ach-row.is-done {
    border-color: rgba(16, 185, 129, 0.42);
    background: rgba(16, 185, 129, 0.08);
  }

  .ach-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
  }

  .ach-top strong {
    display: block;
    font-size: 0.8rem;
    color: #f8fafc;
  }

  .ach-target {
    display: block;
    font-size: 0.69rem;
    color: #94a3b8;
  }

  .ach-status {
    flex-shrink: 0;
    font-size: 0.7rem;
    font-weight: 800;
    color: #cbd5e1;
    white-space: nowrap;
  }

  .ach-row.is-done .ach-status {
    color: #4ade80;
  }

  .ach-bar {
    height: 6px;
    border-radius: 999px;
    background: rgba(2, 6, 23, 0.85);
    overflow: hidden;
  }

  .ach-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #f59e0b, #fbbf24);
  }

  .ach-row.is-done .ach-fill {
    background: linear-gradient(90deg, #10b981, #34d399);
  }

  @media (max-width: 960px) and (max-height: 540px),
    (max-width: 960px),
    (max-height: 500px) and (pointer: coarse) {
    .missions-view {
      gap: 8px;
    }

    .achievements-card {
      padding: 8px 10px;
      gap: 6px;
    }

    .ach-title {
      font-size: 0.82rem;
    }

    .ach-row {
      padding: 6px 8px;
      gap: 4px;
    }
  }
</style>
