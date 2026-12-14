export interface AuditEntry {
  actor: string;
  action: string;
  entityType: string;
  entityId: string;
  reason?: string;
  createdAt: string;
}

export function auditEntry(
  actor: string,
  action: string,
  entityType: string,
  entityId: string,
  reason?: string,
): AuditEntry {
  return {
    actor,
    action,
    entityType,
    entityId,
    reason,
    createdAt: new Date().toISOString(),
  };
}
