export interface LocViolation {
  file: string;
  lines: number;
  limit: number;
  isBaselined: boolean;
}

export interface ArchitectureCheckResult {
  fileCount: number;
  cycles: string[][];
  locViolations: LocViolation[];
  ok: boolean;
}

export interface ArchitectureCheckOptions {
  rootDir: string;
  baselinePath?: string;
  maxLines?: number;
  updateBaseline?: boolean;
}

export function countLines(source: string): number;
export function extractRuntimeImportSpecifiers(source: string, filePath: string): string[];
export function findRuntimeCycles(graph: Map<string, string[]>): string[][];
export function checkArchitecture(options: ArchitectureCheckOptions): ArchitectureCheckResult;
