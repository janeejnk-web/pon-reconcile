'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { build } = require('../scripts/build.js');

const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8').replace(/\r\n?/g, '\n');

test('portable HTML embeds the actual assets in order, with exact CSP hashes', () => {
  const html = build();
  assert.equal(html, build());
  assert.ok(html.includes('<!--\n' + read('LICENSE').trimEnd() + '\n-->'));
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc=|<link\b[^>]*stylesheet/i);
  const meta = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/i);
  assert.ok(meta);
  const directives = meta[1].split(';').map(s => s.trim());
  assert.ok(directives.includes("default-src 'none'"));
  for (const [tag, files] of [
    ['style', ['style.css']],
    ['script', ['csv.js', 'compare.js', 'inventory.js', 'app.js']],
  ]) {
    const matches = html.matchAll(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>', 'gi'));
    const blocks = Array.from(matches, m => m[1]);
    assert.deepEqual(blocks, files.map(file => read('src/' + file)));
    const hashes = blocks.map(block => "'sha256-" + createHash('sha256').update(block).digest('base64') + "'");
    assert.deepEqual(directives.filter(d => d.startsWith(tag + '-src ')),
      [tag + '-src ' + hashes.join(' ')]);
  }
});

test('the build reads a closed list, normalizes CRLF and preserves literal $& sequences', () => {
  const files = {
    'index.html': `<meta http-equiv="Content-Security-Policy" content="script-src 'self'; style-src 'self'">
<link rel="stylesheet" href="src/style.css">
<script src="src/csv.js"></script>
<script src="src/compare.js"></script>
<script src="src/inventory.js"></script>
<script src="src/app.js"></script>`,
    'LICENSE': 'Example license\n',
    'src/style.css': 'body { color: navy; }\n',
    'src/csv.js': 'const csv = "$&";\n',
    'src/compare.js': 'const compare = 1;\n',
    'src/inventory.js': 'const inventory = 2;\n',
    'src/app.js': 'const app = 3;\n',
  };
  const requested = [];
  const html = build(name => {
    requested.push(name);
    return files[name].replace(/\n/g, '\r\n');
  });
  assert.deepEqual(requested.sort(), Object.keys(files).sort());
  assert.equal(html, build(name => files[name]));
  assert.ok(html.includes(files['src/csv.js']));
  assert.throws(() => build(name => name === 'src/style.css' ? '</style>' : files[name]), /closing/);
  assert.throws(() => build(name => name === 'src/app.js' ? '</SCRIPT>' : files[name]), /closing/);
  files['index.html'] += '<script src="unlisted.js"></script>';
  assert.throws(() => build(name => files[name]), /Unexpected/);
});

test('offline example uses the same files as the CLI quick start', () => {
  const sample = read('src/app.js').match(/const samples = (\[[\s\S]*?\]);/);
  assert.ok(sample);
  assert.deepEqual(JSON.parse(sample[1]), [read('examples/before.csv'), read('examples/after.csv')]);
});
