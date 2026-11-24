// Copy third-party browser builds into vendor/ after upgrading: `npm install && npm run vendor`.
import { copyFile } from 'node:fs/promises';

const out = new URL('../vendor/', import.meta.url);
await copyFile('node_modules/jspdf/dist/jspdf.umd.min.js', new URL('jspdf.umd.min.js', out));
console.log('Copied jsPDF into vendor/');
