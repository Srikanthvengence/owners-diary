import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { storageService } from '@/lib/storage';
import { auditService } from '@/server/services/audit.service';
import { ActionSource, StorageProvider } from '@prisma/client';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const fy = searchParams.get('fy');

  const taxReceipts = await prisma.taxReceipt.findMany({
    where: {
      ownerId: user.id,
      financialYear: fy || undefined,
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json(taxReceipts);
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; name?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const title = formData.get('title') as string | null;
    const financialYear = formData.get('financialYear') as string | null;
    const notes = formData.get('notes') as string | null;

    if (!file || !title || !financialYear) {
      return NextResponse.json({ error: 'File, title, and financial year are required' }, { status: 400 });
    }

    // Limit size to 10 MB
    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: 'File size exceeds maximum limit of 10 MB' }, { status: 400 });
    }

    // Read buffer and validate PDF content signature (%PDF-)
    const buffer = Buffer.from(await file.arrayBuffer());
    const header = buffer.subarray(0, 5).toString('ascii');
    if (!header.startsWith('%PDF-')) {
      return NextResponse.json({ error: 'Invalid file format: Only genuine PDF files are permitted' }, { status: 400 });
    }

    // Store securely
    const storageResult = await storageService.saveFile(buffer, file.name);

    // Save FileObject record
    const fileObj = await prisma.fileObject.create({
      data: {
        ownerId: user.id,
        originalName: file.name,
        mimeType: 'application/pdf',
        sizeBytes: storageResult.sizeBytes,
        storageKey: storageResult.storageKey,
        provider: StorageProvider.LOCAL,
      },
    });

    // Save TaxReceipt record
    const taxReceipt = await prisma.taxReceipt.create({
      data: {
        ownerId: user.id,
        financialYear,
        title: title.trim(),
        fileId: fileObj.id,
        notes: notes?.trim() || null,
      },
    });

    await auditService.log({
      userId: user.id,
      source: ActionSource.WEB,
      action: 'UPLOAD_TAX_RECEIPT',
      entity: 'TaxReceipt',
      entityId: taxReceipt.id,
      after: { title: taxReceipt.title, financialYear },
    });

    return NextResponse.json(taxReceipt);
  } catch (error: any) {
    console.error('[API Tax Upload Error]:', error);
    return NextResponse.json({ error: 'Failed to upload tax receipt' }, { status: 500 });
  }
}
