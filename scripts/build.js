'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const scripts = ['src/csv.js', 'src/compare.js', 'src/inventory.js', 'src/summary.js', 'src/app.js'];

function hash(text) {
  return "'sha256-" + createHash('sha256').update(text).digest('base64') + "'";
}

// Only the fixed file list below is read. No path is taken from the page.
function build(read = name => fs.readFileSync(path.join(root, name), 'utf8')) {
  // HTML parsers normalize newlines before checking hashes.
  const load = name => read(name).replace(/\r\n?/g, '\n');
  let page = load('index.html');
  const license = load('LICENSE');
  const style = load('src/style.css');
  const sources = scripts.map(load);

  function replaceOnce(marker, replacement) {
    if (page.split(marker).length !== 2) throw new Error('Expected exactly one ' + marker);
    // A callback preserves literal replacement sequences like $& in JavaScript.
    page = page.replace(marker, () => replacement);
  }

  if (/<\/style\b/i.test(style) || sources.some(source => /<\/script\b/i.test(source))) {
    throw new Error('Asset contains a closing HTML tag. Escape it before inlining.');
  }
  if (license.includes('-->')) throw new Error('License contains an HTML comment terminator.');

  replaceOnce("script-src 'self'", 'script-src ' + sources.map(hash).join(' '));
  replaceOnce("style-src 'self'", 'style-src ' + hash(style));
  replaceOnce('<link rel="stylesheet" href="src/style.css">', '<style>' + style + '</style>');
  scripts.forEach((file, i) => {
    replaceOnce(`<script src="${file}"></script>`, '<script>' + sources[i] + '</script>');
  });

  // Refuse any newly introduced external scripts or stylesheets.
  if (/<script\b[^>]*\bsrc\s*=|<link\b[^>]*\bstylesheet\b/i.test(page)) {
    throw new Error('Unexpected script or stylesheet dependency.');
  }
  return page.trimEnd() + '\n<!--\n' + license.trimEnd() + '\n-->\n';
}

if (require.main === module) {
  const html = build();
  const output = path.join(root, 'dist');
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'pon-reconcile.html'), html);
  console.log('Built dist/pon-reconcile.html');
}

module.exports = { build };
