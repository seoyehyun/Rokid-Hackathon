// Builds web/nav-preview.html: a single self-contained file (no server needed) that reuses
// the app's pet renderer (shared/*.js) so the web preview matches what the glasses draw.
import { readFile, writeFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');

// Wrap each ES module in a function scope so identically named helpers cannot collide.
function wrap(name, src) {
  const exported = new Set();
  let out = src.replace(/^import\s*\{([^}]*)\}\s*from\s*'\.\/([\w-]+)\.js';?\s*$/gm, (_, names, mod) => {
    const list = names.replace(/\s+as\s+/g, ': ');
    return `const {${list}} = __m_${mod.replace(/-/g, '_')};`;
  });
  out = out.replace(/^export\s*\{([^}]*)\};?\s*$/gm, (_, names) => {
    for (const n of names.split(',').map((s) => s.trim()).filter(Boolean)) exported.add(n);
    return '';
  });
  out = out.replace(/^export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm, (m, n) => {
    exported.add(n);
    return m.replace(/^export\s+(?:default\s+)?/, '');
  });
  return `const __m_${name.replace(/-/g, '_')} = (() => {\n${out}\nreturn { ${[...exported].join(', ')} };\n})();`;
}
const parts = [];
for (const n of ['studio-engine', 'pet', 'renderer']) parts.push(wrap(n, await read(`../shared/${n}.js`)));
parts.push('const { drawPet } = __m_renderer; const { defaultPet } = __m_pet;');
const template = await read('../web/nav-preview/template.html');
const html = template.replace('/*__BUNDLE__*/', () => parts.join('\n'));
await writeFile(new URL('../web/nav-preview.html', import.meta.url), html);
console.log('wrote web/nav-preview.html', html.length, 'bytes');
