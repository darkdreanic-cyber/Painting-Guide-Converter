// A QR code as the path of an SVG, so an address can be shown for a phone's camera
// without drawing to a canvas or loading a picture.
import qrcode from 'qrcode-generator';

export interface QrPath {
  /** How many cells across, quiet margin included. */
  size: number;
  /** The dark cells, as one path in cell units. */
  path: string;
}

/** The QR code for a piece of text, with the quiet margin a camera needs round it. */
export function qrPath(text: string, margin = 4): QrPath {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const cells = code.getModuleCount();
  let path = '';
  for (let row = 0; row < cells; row += 1) {
    for (let column = 0; column < cells; column += 1) {
      if (code.isDark(row, column)) {path += `M${column + margin} ${row + margin}h1v1h-1z`;}
    }
  }
  return { size: cells + margin * 2, path };
}
