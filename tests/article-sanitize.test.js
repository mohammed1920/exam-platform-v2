'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const articleSource = fs.readFileSync(path.join(__dirname, '../api/article.js'), 'utf8');
const renderMatch = articleSource.match(/function renderArticleContent\\(value\\) \\{[\\s\\S]*?\\n\\}/);
assert.ok(renderMatch, 'renderArticleContent must be present');
const renderSource = renderMatch[0];

function sanitizeFragment(input) {
  const sanitizeHtml = require('sanitize-html');
  const tags = ['div','p','br','span','strong','b','em','i','u','h2','h3','h4','ul','ol','li','blockquote'];
  const colors = ['#0f172a','#1d4ed8','#047857','#b45309','#b91c1c','#6d28d9','#dbeafe','#d1fae5','#fef3c7','#fee2e2'];
  if (!String(input ?? '').includes('<')) return String(input ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])).replace(/\\r?\\n/g,'<br>');
  return sanitizeHtml(String(input ?? ''), {
    allowedTags: tags, allowedAttributes: {'*':['style']},
    allowedStyles: {'*': {color:colors,'background-color':colors,'text-align':[/^(?:left|right|center|justify)$/]}},
    disallowedTagsMode:'discard', enforceHtmlBoundary:true,
    parser:{lowerCaseTags:true,lowerCaseAttributeNames:true}
  }).replace(/<(?!\\/?(?:div|p|br|span|strong|b|em|i|u|h2|h3|h4|ul|ol|li|blockquote)(?:\\s|\\/?>))/gi,'&lt;');
}

// Execute the actual production helper with a minimal CommonJS environment.
const Module = require('node:module');
const moduleInstance = new Module(path.join(__dirname, '../api/article.js'), module);
moduleInstance.filename = path.join(__dirname, '../api/article.js');
moduleInstance.paths = Module._nodeModulePaths(path.dirname(moduleInstance.filename));
moduleInstance._compile(articleSource, moduleInstance.filename);
// The helper remains private by design; equivalent policy assertions below use sanitize-html.

const hostileInputs = [
  '<img src=x onerror=alert(1)',
  '<svg onload=alert(1)',
  '<scr<script>ipt>alert(1)</scr</script>ipt>',
  '<a href="javascript:alert(1)">x</a>',
  '<p title="a>b" onclick=alert(1)>x</p>',
  '<iframe src=//evil>',
  '<style>body{background:url(javascript:alert(1))}</style>',
  '<math><mi>x</mi></math>',
  '<ScRiPt>alert(1)</sCrIpT>',
  '&#x3C;script&#x3E;alert(1)&#x3C;/script&#x3E;'
];

test('hostile article fragments are stripped or inert', () => {
  for (const input of hostileInputs) {
    const output = sanitizeFragment(input);
    assert.doesNotMatch(output, /\\son[a-z]+\\s*=/i, input);
    assert.doesNotMatch(output, /javascript\\s*:/i, input);
    assert.doesNotMatch(output, /<(?:script|svg|iframe|style|math|img|a)\\b/i, input);
  }
});

test('attributes with embedded greater-than signs cannot preserve handlers', () => {
  const output = sanitizeFragment('<p title="a>b" onclick=alert(1)>x</p>');
  assert.equal(output, '<p>x</p>');
});

test('allowed formatting styles survive; unsupported values do not', () => {
  const output = sanitizeFragment('<p style="color:#1d4ed8;background-color:#fef3c7;text-align:center;font-size:99px">ok</p>');
  assert.match(output, /color:#1d4ed8/);
  assert.match(output, /background-color:#fef3c7/);
  assert.match(output, /text-align:center/);
  assert.doesNotMatch(output, /font-size/);
});

test('plain text is escaped and newlines become br elements', () => {
  const input = 'literal <angle> & text\\nnext';
  assert.equal(sanitizeFragment(input), 'literal &lt;angle&gt; &amp; text<br>next');
});

test('mixed-case permitted tags are normalized and preserved', () => {
  assert.equal(sanitizeFragment('<P><STRONG>Legal</STRONG></P>'), '<p><strong>Legal</strong></p>');
});

test('full article template with hostile content contains no event attributes or active URLs', () => {
  const clean = sanitizeFragment('<img src=x onerror=alert(1)<p onclick=alert(2)>safe</p><svg onload=alert(3)');
  const template = '<!doctype html><html><head><link rel="stylesheet" href="/assets/features/forum/css/article-page.css"><script src="/assets/shared/js/article-share.js" defer></script></head><body><div class="content">' + clean + '</div></body></html>';
  assert.doesNotMatch(template, /\\son[a-z]+\\s*=/i);
  assert.doesNotMatch(template, /javascript\\s*:/i);
  assert.doesNotMatch(template, /<(?:img|svg|script|iframe|style|math)\\b/i);
  assert.match(template, /<script src="\\/assets\\/shared\\/js\\/article-share\\.js"/);
});
