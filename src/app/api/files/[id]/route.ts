import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { storageService } from '@/lib/storage';
import { auditService } from '@/server/services/audit.service';
import { ActionSource } from '@prisma/client';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const fileId = params.id;
  const fileObj = await prisma.fileObject.findFirst({
    where: { id: fileId, ownerId: user.id },
  });

  if (!fileObj) {
    return NextResponse.json({ error: 'File not found or access denied' }, { status: 404 });
  }

  try {
    const fileBuffer = await storageService.readFile(fileObj.storageKey);

    await auditService.log({
      userId: user.id,
      source: ActionSource.WEB,
      action: 'DOWNLOAD_FILE',
      entity: 'FileObject',
      entityId: fileObj.id,
      after: { originalName: fileObj.originalName },
    });

    const headers = new Headers();
    headers.set('Content-Type', fileObj.mimeType);
    headers.set('Content-Length', fileBuffer.length.toString());
    headers.set('Content-Disposition', `inline; filename="${fileObj.originalName}"`);
    headers.set('Cache-Control', 'private, max-age=3600');

    return new NextResponse(new Uint8Array(fileBuffer), { headers });
  } catch (error) {
    console.error('[API File Download Error]:', error);
    return NextResponse.json({ error: 'Failed to retrieve file from storage' }, { status: 500 });
  }
}
