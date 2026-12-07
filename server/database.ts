import type {
  AppDatabaseState,
  AuditLogEntry,
  QueueState,
} from '../src/types.ts';

export const MANDATORY_DELAY_MS = 1500;

export function createInitialQueue(): QueueState {
  return {
    isRunning: false,
    isPaused: false,
    activeCampaignId: null,
    activeTemplateId: null,
    activeTemplateName: null,
    currentJobId: null,
    intervalMs: MANDATORY_DELAY_MS,
    nextDispatchAt: null,
    startedAt: null,
    jobs: [],
  };
}

function createEmptyState(): AppDatabaseState {
  return {
    folders: [],
    users: [],
    templates: [],
    signatures: [],
    queue: createInitialQueue(),
    auditLogs: [],
  };
}

class SessionDispatchStore {
  private state: AppDatabaseState;

  constructor() {
    this.state = createEmptyState();
  }

  public save(): void {
    // Active dispatch queue lives in memory; persistent records are stored in Cloud Firestore.
  }

  public getState(): AppDatabaseState {
    return this.state;
  }

  public nextId(prefix: string, existingIds: string[]): string {
    let maxNum = 0;
    for (const id of existingIds) {
      const match = id.match(/(\d+)$/);
      if (match) {
        const num = Number.parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    }
    const padLength = prefix === 'AUD' ? 5 : prefix === 'USR' ? 4 : 3;
    return `${prefix}-${String(maxNum + 1).padStart(padLength, '0')}`;
  }

  public addAuditLog(entry: Omit<AuditLogEntry, 'id'>): AuditLogEntry {
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    const id = `AUD-${Date.now()}-${suffix}`;
    const created: AuditLogEntry = { id, ...entry };
    this.state.auditLogs.unshift(created);
    if (this.state.auditLogs.length > 200) {
      this.state.auditLogs = this.state.auditLogs.slice(0, 200);
    }
    return created;
  }
}

export const db = new SessionDispatchStore();
