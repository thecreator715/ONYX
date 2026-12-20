// Builds sandbox/index.html (one self-contained file) from template.html + src/onyx.js + examples/
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'src/onyx.js'), 'utf8');
const ex = fs.readdirSync(path.join(root, 'examples')).sort().map(f => ({ name: f.replace(/^\d+_/, '').replace(/\.onyx$/, '').replace(/_/g, ' '), file: f, code: fs.readFileSync(path.join(root, 'examples', f), 'utf8') }));
let html = fs.readFileSync(path.join(__dirname, 'template.html'), 'utf8');
const safe = t => t.replace(/<\/script/gi, '<\\/script');
const aix = fs.readFileSync(path.join(__dirname, 'aix.js'), 'utf8').replace('/*ONYX_GUIDE*/""', () => JSON.stringify(fs.readFileSync(path.join(root, 'LANGUAGE.md'), 'utf8')));
const studio = fs.readFileSync(path.join(__dirname, 'studio.js'), 'utf8');
const pack = fs.readFileSync(path.join(__dirname, 'pack.js'), 'utf8');
html = html.replace('/*PACK_SRC*/', () => safe(pack)).replace('/*STUDIO_SRC*/', () => safe(studio)).replace('/*AIX_SRC*/', () => safe(aix)).replace('/*ONYX_SRC*/', () => safe(src)).replace('/*EXAMPLES*/[]', () => safe(JSON.stringify(ex)));
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
console.log('built sandbox/index.html', (html.length / 1024).toFixed(0) + ' KB');
