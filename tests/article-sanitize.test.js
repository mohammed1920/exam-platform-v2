'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const apiPath = path.join(__dirname, '../api/article.js');
const articleSource = fs.readFileSync(apiPath, 'utf8');
const source = articleSource.replace('module.exports = async function handler', 'module.exports.renderArticleContent = renderArticleContent;\nmodule.exports = async function handler');
const instance = new Module(apiPath + '.test', module);
instance.filename = apiPath + '.test';
instance.paths = Module._nodeModulePaths(path.dirname(apiPath));
instance._compile(source, instance.filename);
const sanitize = instance.exports.renderArticleContent;

const payloads = [
  '<img src=x onerror=alert(1)',
  '<svg onload=alert(1)',
  '<scr<script>ipt>alert(1)</scr</script>ipt>',
  '<a href="javascript:alert(1)">link</a>',
  '<p title="a>b" onclick=alert(1)>x</p>',
  '<iframe src=//evil>',
  '<style>body{background:url(javascript:alert(1))}</style>',
  '<math><mi>x</mi></math>'
];

test('production sanitizer neutralizes malformed XSS payloads', () => {
  for (const payload of payloads) {
    const output = sanitize(payload);
    assert.doesNotMatch(output, /\\son[a-z]+\\s*=/i, payload);
    assert.doesNotMatch(output, /javascript\\s*:/i, payload);
    assert.doesNotMatch(output, /<(?:img|svg|script|iframe|style|math|a)\\b/i, payload);
  }
});

test('allowed mixed-case tags are normalized', () => {
  assert.equal(sanitize('<P><STRONG>Legal</STRONG></P>'), '<p><strong>Legal</strong></p>');
});

test('approved styles survive and other style values are removed', () => {
  const output = sanitize('<p style="color:#1d4ed8;background-color:#fef3c7;text-align:center;font-size:40px">ok</p>');
  assert.match(output, /color:#1d4ed8/);
  assert.match(output, /background-color:#fef3c7/);
  assert.match(output, /text-align:center/);
  assert.doesNotMatch(output, /font-size/);
  assert.equal(sanitize('<p style="color:red;text-align:inherit">x</p>'), '<p>x</p>');
});

test('plain text is escaped and newlines become br elements', () => {
  assert.equal(sanitize('literal <angle> & text\\nnext'), 'literal &lt;angle&gt; &amp; text<br>next');
});

test('encoded HTML entities stay inert', () => {
  const output = sanitize('&#x3C;script&#x3E;alert(1)&#x3C;/script&#x3E;');
  assert.doesNotMatch(output, /<script\\b/i);
});

test('full article page template with hostile content has no active attributes or URLs', () => {
  const clean = sanitize('<img src=x onerror=alert(1)<p onclick=alert(2)>safe</p><svg onload=alert(3)');
  const html = '<!doctype html><html><head><script src="/assets/shared/js/article-share.js" defer></script><link rel="stylesheet" href="/assets/features/forum/css/article-page.css"></head><body><div class="content">' + clean + '</div></body></html>';
  assert.doesNotMatch(html, /\\son[a-z]+\\s*=/i);
  assert.doesNotMatch(html, /javascript\\s*:/i);
  assert.doesNotMatch(html, /<(?:img|svg|iframe|style|math)\\b/i);
  assert.match(html, /<script src="\\/assets\\/shared\\/js\\/article-share\\.js"/);
});
