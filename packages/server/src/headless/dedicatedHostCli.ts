import * as fs from 'node:fs';
import * as path from 'node:path';
import type { DedicatedHostConfig } from './DedicatedHost.js';

export function parseDedicatedHostCliArgs(
  args: string[] = process.argv.slice(2)
): Partial<DedicatedHostConfig> {
  const result: Partial<DedicatedHostConfig> = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--config' && i + 1 < args.length) {
      const configPath = path.resolve(process.cwd(), args[++i]);
      if (fs.existsSync(configPath)) {
        try {
          const raw = fs.readFileSync(configPath, 'utf-8');
          const parsed = JSON.parse(raw);
          Object.assign(result, parsed);
          console.log(`[DedicatedHost] Configuración cargada desde ${configPath}`);
        } catch (e: any) {
          console.error(
            `[DedicatedHost] Error al leer archivo de configuración ${configPath}:`,
            e.message
          );
        }
      }
    } else if (arg === '--name' && i + 1 < args.length) {
      result.roomName = args[++i];
    } else if (arg === '--stadium' && i + 1 < args.length) {
      result.stadiumId = args[++i];
    } else if (arg === '--password' && i + 1 < args.length) {
      result.password = args[++i];
    } else if (arg === '--max-players' && i + 1 < args.length) {
      result.maxPlayers = parseInt(args[++i], 10);
    } else if (arg === '--signaling' && i + 1 < args.length) {
      result.signalingUrl = args[++i];
    } else if (arg === '--bots-per-team' && i + 1 < args.length) {
      result.targetPlayersPerTeam = Math.max(0, parseInt(args[++i], 10) || 0);
    } else if (arg === '--bot-difficulty' && i + 1 < args.length) {
      const diff = args[++i];
      if (diff === 'easy' || diff === 'medium' || diff === 'hard') {
        result.botDifficulty = diff;
      }
    }
  }

  return result;
}
