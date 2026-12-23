import { prisma } from '@/lib/prisma';
import { AccessStatus, UserRole, ActionSource, Prisma } from '@prisma/client';
import { auditService } from './audit.service';

export interface AdminUserFilter {
  status?: AccessStatus;
  search?: string;
  limit?: number;
  offset?: number;
}

export class AdminService {
  async getDashboardCounts() {
    const [totalUsers, pendingUsers, approvedUsers, deniedUsers, suspendedUsers] = await Promise.all([
      prisma.user.count({ where: { deletedAt: null } }),
      prisma.user.count({ where: { accessStatus: AccessStatus.PENDING, deletedAt: null } }),
      prisma.user.count({ where: { accessStatus: AccessStatus.APPROVED, deletedAt: null } }),
      prisma.user.count({ where: { accessStatus: AccessStatus.DENIED, deletedAt: null } }),
      prisma.user.count({ where: { accessStatus: AccessStatus.SUSPENDED, deletedAt: null } }),
    ]);

    const accessModeSetting = await prisma.appSetting.findUnique({
      where: { key: 'ACCESS_MODE' },
    });

    return {
      totalUsers,
      pendingUsers,
      approvedUsers,
      deniedUsers,
      suspendedUsers,
      accessMode: accessModeSetting?.value || process.env.ACCESS_MODE || 'MANUAL',
    };
  }

  async listUsers(filter: AdminUserFilter = {}) {
    const { status, search, limit = 50, offset = 0 } = filter;

    const where: Prisma.UserWhereInput = {
      deletedAt: null,
    };

    if (status) {
      where.accessStatus = status;
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
          role: true,
          accessStatus: true,
          rejectionReason: true,
          createdAt: true,
          updatedAt: true,
          _count: {
            select: { properties: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      prisma.user.count({ where }),
    ]);

    return { users, total };
  }

  async updateUserStatus(
    adminUserId: string,
    targetUserId: string,
    newStatus: AccessStatus,
    reason?: string
  ) {
    const existing = await prisma.user.findUnique({
      where: { id: targetUserId },
    });

    if (!existing) {
      throw new Error('User not found');
    }

    const updated = await prisma.user.update({
      where: { id: targetUserId },
      data: {
        accessStatus: newStatus,
        rejectionReason: reason || null,
        ...(newStatus === AccessStatus.DENIED || newStatus === AccessStatus.SUSPENDED
          ? { sessionEpoch: { increment: 1 } }
          : {}),
      },
    });

    await auditService.log({
      userId: adminUserId,
      source: ActionSource.ADMIN,
      action: `USER_STATUS_${newStatus}`,
      entity: 'User',
      entityId: targetUserId,
      before: { accessStatus: existing.accessStatus, rejectionReason: existing.rejectionReason },
      after: { accessStatus: newStatus, rejectionReason: reason },
    });

    return updated;
  }

  async setAccessMode(adminUserId: string, mode: 'MANUAL' | 'SUBSCRIPTION') {
    const setting = await prisma.appSetting.upsert({
      where: { key: 'ACCESS_MODE' },
      update: { value: mode },
      create: { key: 'ACCESS_MODE', value: mode },
    });

    await auditService.log({
      userId: adminUserId,
      source: ActionSource.ADMIN,
      action: 'UPDATE_ACCESS_MODE',
      entity: 'AppSetting',
      entityId: 'ACCESS_MODE',
      after: { mode },
    });

    return setting;
  }
}

export const adminService = new AdminService();
