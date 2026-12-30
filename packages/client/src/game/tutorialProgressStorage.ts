export const TUTORIAL_PROGRESS_STORAGE_KEY = 'legacyx_tutorial_progress_v1';
export const TUTORIAL_WELCOME_DISMISSED_STORAGE_KEY = 'legacyx_tutorial_welcome_dismissed_v1';

export interface PersistedTutorialProgress {
  completedStages: boolean[];
  isFinished: boolean;
  completedAt: string | null;
}

let welcomePromptDismissedInSession = false;

function readStorageItem(key: string): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorageItem(key: string, value: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore restricted/private-browsing storage errors
  }
}

export function createEmptyCompletedStages(stageCount: number): boolean[] {
  return Array.from({ length: stageCount }, () => false);
}

export function readPersistedTutorialProgress(stageCount: number): PersistedTutorialProgress {
  const empty: PersistedTutorialProgress = {
    completedStages: createEmptyCompletedStages(stageCount),
    isFinished: false,
    completedAt: null
  };
  const raw = readStorageItem(TUTORIAL_PROGRESS_STORAGE_KEY);
  if (!raw) return empty;

  try {
    const parsed = JSON.parse(raw) as Partial<PersistedTutorialProgress> | null;
    const stages = createEmptyCompletedStages(stageCount);
    if (Array.isArray(parsed?.completedStages)) {
      for (let i = 0; i < stageCount; i++) {
        stages[i] = Boolean(parsed.completedStages[i]);
      }
    }
    const completedAt =
      typeof parsed?.completedAt === 'string' && parsed.completedAt.trim().length > 0
        ? parsed.completedAt
        : null;
    const isFinished = Boolean(parsed?.isFinished) || Boolean(completedAt) || stages.every(Boolean);
    return { completedStages: stages, isFinished, completedAt };
  } catch {
    return empty;
  }
}

export function writePersistedTutorialProgress(progress: PersistedTutorialProgress): void {
  writeStorageItem(TUTORIAL_PROGRESS_STORAGE_KEY, JSON.stringify(progress));
}

export function hasDismissedTutorialWelcome(): boolean {
  if (welcomePromptDismissedInSession) return true;
  return readStorageItem(TUTORIAL_WELCOME_DISMISSED_STORAGE_KEY) !== null;
}

export function markTutorialWelcomeDismissed(): void {
  welcomePromptDismissedInSession = true;
  writeStorageItem(TUTORIAL_WELCOME_DISMISSED_STORAGE_KEY, new Date().toISOString());
}

export function resetTutorialWelcomeSessionFlag(): void {
  welcomePromptDismissedInSession = false;
}
