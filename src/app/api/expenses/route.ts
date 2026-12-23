import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { expenseService } from '@/server/services/expense.service';
import { PaidBy, ActionSource } from '@prisma/client';
import { z } from 'zod';

const createExpenseSchema = z.object({
  propertyId: z.string().min(1),
  unitId: z.string().nullable().optional(),
  category: z.string().trim().min(1, 'Category is required'),
  description: z.string().trim().min(1, 'Description is required'),
  amountPaise: z.number().int().positive('Amount must be positive'),
  date: z.string().min(1),
  paidBy: z.enum(['OWNER', 'TENANT']).optional(),
  notes: z.string().optional(),
});

const patchExpenseSchema = z.object({
  id: z.string().min(1),
  action: z.enum(['restore']).optional(),
  propertyId: z.string().min(1).optional(),
  unitId: z.string().nullable().optional(),
  category: z.string().trim().min(1).optional(),
  description: z.string().trim().min(1).optional(),
  amountPaise: z.number().int().positive().optional(),
  date: z.string().optional(),
  paidBy: z.enum(['OWNER', 'TENANT']).optional(),
  notes: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const propertyId = searchParams.get('propertyId') || undefined;
  const unitId = searchParams.get('unitId') || undefined;
  const period = (searchParams.get('period') as 'ALL' | 'FY' | 'CY' | null) || undefined;
  const fy = searchParams.get('fy') || undefined;
  const yearParam = searchParams.get('year');
  const paidByParam = searchParams.get('paidBy') as PaidBy | null;
  const category = searchParams.get('category') || undefined;
  const categoriesOnly = searchParams.get('categories');

  if (categoriesOnly) {
    const categories = await expenseService.getExpenseCategories(user.id);
    return NextResponse.json(categories);
  }

  const data = await expenseService.getExpensesWithTotals(user.id, {
    propertyId,
    unitId,
    period,
    fy,
    year: yearParam ? parseInt(yearParam, 10) : undefined,
    paidBy: paidByParam || undefined,
    category,
  });

  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; name?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = createExpenseSchema.safeParse({
      ...body,
      amountPaise: typeof body.amountPaise === 'string' ? Number(body.amountPaise) : body.amountPaise,
    });
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid expense data' }, { status: 400 });
    }

    const expense = await expenseService.createExpense({
      ownerId: user.id,
      propertyId: parsed.data.propertyId,
      unitId: parsed.data.unitId || null,
      category: parsed.data.category,
      description: parsed.data.description,
      amountPaise: parsed.data.amountPaise,
      date: new Date(parsed.data.date),
      paidBy: (parsed.data.paidBy as PaidBy) || PaidBy.OWNER,
      notes: parsed.data.notes,
      enteredBy: user.name || 'Owner',
      source: ActionSource.WEB,
    });

    return NextResponse.json(expense);
  } catch (error: any) {
    console.error('[API Create Expense Error]:', error);
    const status = error.message === 'Not found' ? 404 : 400;
    return NextResponse.json({ error: error.message || 'Failed to record expense' }, { status });
  }
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = patchExpenseSchema.safeParse({
      ...body,
      amountPaise:
        body.amountPaise !== undefined && typeof body.amountPaise === 'string'
          ? Number(body.amountPaise)
          : body.amountPaise,
    });
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid update data' }, { status: 400 });
    }

    if (parsed.data.action === 'restore') {
      const restored = await expenseService.restoreExpense(user.id, parsed.data.id);
      return NextResponse.json(restored);
    }

    const updated = await expenseService.updateExpense(user.id, parsed.data.id, {
      propertyId: parsed.data.propertyId,
      unitId: parsed.data.unitId,
      category: parsed.data.category,
      description: parsed.data.description,
      amountPaise: parsed.data.amountPaise,
      date: parsed.data.date ? new Date(parsed.data.date) : undefined,
      paidBy: parsed.data.paidBy as PaidBy | undefined,
      notes: parsed.data.notes,
    });
    return NextResponse.json(updated);
  } catch (error: any) {
    const status = error.message === 'Not found' ? 404 : 400;
    return NextResponse.json({ error: error.message || 'Failed to update expense' }, { status });
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Expense id is required' }, { status: 400 });
    const res = await expenseService.deleteExpense(user.id, id);
    return NextResponse.json(res);
  } catch (error: any) {
    const status = error.message === 'Not found' ? 404 : 400;
    return NextResponse.json({ error: error.message || 'Failed to delete expense' }, { status });
  }
}
