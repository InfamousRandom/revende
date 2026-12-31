// Convierte un respaldo (worker/respaldo.js) en SQL que solo agrega lo que falta: lo que ya está en la base no se toca.
//   npx wrangler r2 object get revende-fotos/respaldos/AAAA-MM-DD.json --remote --file respaldo.json
//   node scripts/recuperar.mjs respaldo.json > recuperar.sql
//   npx wrangler d1 execute revende-db --remote --file recuperar.sql
import { readFileSync } from 'node:fs';

const { version, tablas } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
if (version !== 1) throw new Error(`No conozco la versión ${version} del respaldo`);

const valor = (v) => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
// Los artículos necesitan que su producto ya exista, y las fotos y los cambios, que exista su artículo.
const primero = ['productos', 'operaciones'];
const orden = [...primero, ...Object.keys(tablas).filter((t) => !primero.includes(t) && t !== 'd1_migrations')];
for (const tabla of orden) {
  const { columnas, filas } = tablas[tabla];
  for (const fila of filas) console.log(`INSERT OR IGNORE INTO "${tabla}" (${columnas.map((c) => `"${c}"`).join(', ')}) VALUES (${fila.map(valor).join(', ')});`);
}
