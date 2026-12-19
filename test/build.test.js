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
    ['script', ['csv.js', 'compare.js', 'inventory.js', 'summary.js', 'app.js']],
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
<script src="src/summary.js"></script>
<script src="src/app.js"></script>`,
    'LICENSE': 'Example license\n',
    'src/style.css': 'body { color: navy; }\n',
    'src/csv.js': 'const csv = "$&";\n',
    'src/compare.js': 'const compare = 1;\n',
    'src/inventory.js': 'const inventory = 2;\n',
    'src/summary.js': 'const summary = 4;\n',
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

test('the multi-OLT demo uses the CLI fixtures and a matching release number', () => {
  const sample = read('src/app.js').match(/const siteSamples = (\[[\s\S]*?\]);/);
  assert.deepEqual(JSON.parse(sample[1]), [read('examples/sites-before.csv'), read('examples/sites-after.csv')]);
  const version = 'v' + JSON.parse(read('package.json')).version;
  assert.ok(read('index.html').includes(version));
  assert.ok(read('src/summary.js').includes(version));
});

test('online, portable and print versions share only the public two-site exercise', () => {
  const demo = 'https://janeejnk-web.github.io/pon-reconcile/#sites';
  const discussion = 'https://github.com/janeejnk-web/pon-reconcile/discussions/1';
  const guide = read('guide/try.html');
  for (const page of [read('index.html'), build()]) {
    const tag = page.match(/<input id="demoLink"[^>]*>/)[0];
    assert.match(tag, /\breadonly\b/);
    assert.equal(tag.match(/value="([^"]+)"/)[1], demo);
    assert.ok(page.includes('href="' + discussion + '"'));
  }
  assert.ok(guide.includes('href="' + discussion + '"'));
  assert.equal(guide.split('href="' + demo + '"').length - 1, 2);
  assert.ok(guide.includes('src="demo-qr.svg"'));
  assert.doesNotMatch(guide, /<script\b|<form\b|\bsrc="https?:/i);
  assert.doesNotMatch(read('guide/demo-qr.svg'), /<script\b|<image\b|\bhref=/i);
});
