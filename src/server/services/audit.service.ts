import { prisma } from '@/lib/prisma';
import { ActionSource } from '@prisma/client';

export interface CreateAuditLogParams {
  userId?: string;
  source?: ActionSource;
  action: string;
  entity: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  ipAddress?: string;
}

export class AuditService {
  /**
   * Records a security or financial audit log entry.
   * Aadhaar numbers or secrets must NEVER be passed to this function.
   */
  async log(params: CreateAuditLogParams) {
    try {
      return await prisma.auditLog.create({
        data: {
          userId: params.userId,
          source: params.source || ActionSource.WEB,
          action: params.action,
          entity: params.entity,
          entityId: params.entityId,
          before: params.before ? JSON.parse(JSON.stringify(params.before)) : undefined,
          after: params.after ? JSON.parse(JSON.stringify(params.after)) : undefined,
          ipAddress: params.ipAddress,
        },
      });
    } catch (error) {
      console.error('[AuditService] Failed to record audit log:', error);
      // Fail safely without crashing the main user action, but ensure error is printed
    }
  }

  async getLogsForUser(userId: string, limit = 50) {
    return prisma.auditLog.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async getLogsForAdmin(limit = 100) {
    return prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        user: {
          select: { name: true, phone: true, email: true },
        },
      },
    });
  }
}

export const auditService = new AuditService();
