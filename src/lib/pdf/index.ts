import path from 'path';
import PdfPrinter from 'pdfmake';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';

export function getPdfPrinter(): PdfPrinter {
  const fontPath = path.resolve(process.cwd(), 'public/fonts/PlusJakartaSans.ttf');

  const fonts = {
    PlusJakartaSans: {
      normal: fontPath,
      bold: fontPath,
      italics: fontPath,
      bolditalics: fontPath,
    },
    Helvetica: {
      normal: 'Helvetica',
      bold: 'Helvetica-Bold',
      italics: 'Helvetica-Oblique',
      bolditalics: 'Helvetica-BoldOblique',
    },
  };

  return new PdfPrinter(fonts);
}

/**
 * Creates a PDF Buffer from a pdfmake document definition.
 */
export async function createPdfBuffer(docDefinition: TDocumentDefinitions): Promise<Buffer> {
  const printer = getPdfPrinter();

  // Set default font to PlusJakartaSans so ₹ renders correctly
  if (!docDefinition.defaultStyle) {
    docDefinition.defaultStyle = {};
  }
  docDefinition.defaultStyle.font = 'PlusJakartaSans';

  const pdfDoc = printer.createPdfKitDocument(docDefinition);

  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    pdfDoc.on('data', (chunk) => chunks.push(chunk));
    pdfDoc.on('end', () => resolve(Buffer.concat(chunks)));
    pdfDoc.on('error', (err) => reject(err));
    pdfDoc.end();
  });
}
