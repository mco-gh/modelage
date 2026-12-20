// Check that every language has the same texts as French: node build/check-i18n.mjs
import { readFileSync } from 'node:fs';
import { STRINGS } from '../i18n.js';

const problems = [];
function compare(lang, a, b, path) {
  if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b)) problems.push(`${lang}: ${path} is missing or of another kind`);
  else if (a && typeof a === 'object') {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) compare(lang, a[key], b[key], path ? `${path}.${key}` : key);
  } else if (typeof a === 'function' && a('#') === b('#')) problems.push(`${lang}: ${path} is still in French`);
  else if (b === '') problems.push(`${lang}: ${path} is empty`);
}
for (const [lang, strings] of Object.entries(STRINGS)) if (lang !== 'fr') compare(lang, STRINGS.fr, strings, '');

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
for (const [, key] of page.matchAll(/data-i18n(?:-\w+)?="(\w+)"/g)) if (!(key in STRINGS.fr)) problems.push(`index.html: ${key} isn't in i18n.js`);
for (const lang of Object.keys(STRINGS)) if (!page.includes(`data-lang="${lang}"`)) problems.push(`index.html: no button for ${lang}`);

console.log(problems.length ? `${problems.length} problems:\n  ${problems.join('\n  ')}` : 'No problems.');
process.exitCode = problems.length ? 1 : 0;
