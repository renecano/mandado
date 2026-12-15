/**
 * Separa lo que compartió la pantalla "Evaluación de OCR" de la app (una lista JSON por tanda)
 * en un archivo por ticket dentro de eval/tickets/.
 *
 *   npm run eval:split -- ruta/tanda1.txt ruta/tanda2.txt
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const outDir = 'eval/tickets';
if (files.length === 0) {
  console.error('Uso: npm run eval:split -- <archivo> [<archivo>…]');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

let count = 0;
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  // Al compartir por correo o chat a veces se agrega texto antes o después: se toma la lista.
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  const dumps = JSON.parse(text.slice(start, end + 1)) as { id: string }[];
  for (const dump of dumps) {
    if (!/^[\w.\-]+$/.test(dump.id)) {
      console.warn(`Id con caracteres raros, se omite: ${dump.id}`);
      continue;
    }
    writeFileSync(join(outDir, `${dump.id}.ocr.json`), JSON.stringify(dump), 'utf8');
    count++;
  }
}
console.log(`${count} lecturas escritas en ${outDir}/`);
