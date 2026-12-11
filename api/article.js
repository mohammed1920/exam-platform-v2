const sanitizeHtml = require('sanitize-html');
const ARTICLE_SHARE_SCRIPT = '<script src="/assets/shared/js/article-share.js" defer></script>';\n\nconst FIRESTORE_PROJECT = 'iraq-law-test';
const FIREBASE_API_KEY = 'AIzaSyDDZNWGjUfcuyXHyWtILZ06hnOWW-ZxGIM';
const SITE_URL = 'https://www.mizan-iraq.com';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}
const ARTICLE_TAGS = ['div','p','br','span','strong','b','em','i','u','h2','h3','h4','ul','ol','li','blockquote'];
const ARTICLE_COLORS = ['#0f172a','#1d4ed8','#047857','#b45309','#b91c1c','#6d28d9','#dbeafe','#d1fae5','#fef3c7','#fee2e2'];

function renderArticleContent(value) {
  const source = String(value ?? '');
  if (!source.includes('<')) return escapeHtml(source).replace(/\\r?\\n/g, '<br>');

  const clean = sanitizeHtml(source, {
    allowedTags: ARTICLE_TAGS,
    allowedAttributes: { '*': ['style'] },
    allowedStyles: {
      '*': {
        color: ARTICLE_COLORS,
        'background-color': ARTICLE_COLORS,
        'text-align': [/^(?:left|right|center|justify)$/]
      }
    },
    disallowedTagsMode: 'discard',
    enforceHtmlBoundary: true,
    parser: { lowerCaseTags: true, lowerCaseAttributeNames: true }
  });

  // Escape stray angle brackets left as text, but preserve valid sanitized tags/entities.
  return clean.replace(/<(?!\\/?(?:div|p|br|span|strong|b|em|i|u|h2|h3|h4|ul|ol|li|blockquote)(?:\\s|\\/?>))/gi, '&lt;');
}


function field(fields, name) {
  const value = fields?.[name];
  if (!value) return '';
  if (typeof value.stringValue === 'string') return value.stringValue;
  if (typeof value.timestampValue === 'string') return value.timestampValue;
  if (typeof value.integerValue === 'string') return value.integerValue;
  if (typeof value.doubleValue === 'number') return String(value.doubleValue);
  return '';
}

function dateLabel(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('ar-IQ', {
    year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Baghdad'
  }).format(date);
}

function page(status, title, description, canonical, body) {
  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description);
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${safeTitle}</title>
<meta name="description" content="${safeDescription}">
<meta name="robots" content="${status === 200 ? 'index,follow' : 'noindex,nofollow'}">
<link rel="canonical" href="${escapeHtml(canonical)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="منبر ميزان">
<meta property="og:locale" content="ar_IQ">
<meta property="og:title" content="${safeTitle}">
<meta property="og:description" content="${safeDescription}">
<meta property="og:url" content="${escapeHtml(canonical)}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${safeTitle}">
<meta name="twitter:description" content="${safeDescription}">
<link rel="stylesheet" href="/assets/features/forum/css/article-page.css">
</head>
<body>
<header class="top"><a href="/">⚖ ميزان — منبر المقالات القانونية</a></header>
<main class="wrap">${body}</main>
<footer>© ميزان. المحتوى للتعلم والمعرفة القانونية ولا يغني عن الرجوع إلى المصادر الرسمية.</footer>
</body>
</html>`;
}

module.exports = async function handler(req, res) {
  const rawId = req.query?.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  if (req.method !== 'GET' || typeof id !== 'string' || !id.trim() || id.length > 512) {
    res.setHeader('Allow', 'GET');
    res.status(400).send('طلب غير صالح');
    return;
  }

  const canonical = `${SITE_URL}/pulpit/${encodeURIComponent(id)}`;
  if (req.query?.format === 'json') {
    try {
      const endpoint = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT}/databases/(default)/documents/mizanArticles/${encodeURIComponent(id)}?key=${FIREBASE_API_KEY}`;
      const response = await fetch(endpoint, { headers: { Accept: 'application/json' } });
      if (!response.ok) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(response.status === 404 ? 404 : 502).json({ error: 'article_unavailable' });
        return;
      }
      const document = await response.json();
      const fields = document.fields || {};
      if (field(fields, 'status') !== 'published') {
        res.setHeader('Cache-Control', 'no-store');
        res.status(404).json({ error: 'article_unavailable' });
        return;
      }
      const value = name => field(fields, name);
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
      res.status(200).json({
        id,
        title: value('title') || 'مقال قانوني من منبر ميزان',
        excerpt: value('excerpt'),
        content: value('content'),
        authorName: value('authorName') || 'كاتب مساهم',
        authorUid: value('authorUid'),
        authorTitle: value('authorTitle'),
        authorSpecialization: value('authorSpecialization'),
        type: value('type') || 'مقالة قانونية',
        publishedAt: value('publishedAt') || value('createdAt'),
        status: 'published'
      });
      return;
    } catch (error) {
      console.error('Mizan article JSON endpoint error:', error);
      res.setHeader('Cache-Control', 'no-store');
      res.status(502).json({ error: 'article_fetch_failed' });
      return;
    }
  }
  // Serve rendered article HTML to visitors and crawlers so deep links work
  // without requiring the SPA and Firebase client to boot first.
  try {
    const endpoint = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT}/databases/(default)/documents/mizanArticles/${encodeURIComponent(id)}?key=${FIREBASE_API_KEY}`;
    const response = await fetch(endpoint, { headers: { Accept: 'application/json' } });
    if (!response.ok) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(response.status === 404 ? 404 : 502).send(page(404, 'المقال غير متاح | ميزان', 'هذا المقال غير متاح أو غير منشور.', canonical, '<section class="article"><h1>المقال غير متاح</h1><p>قد يكون المقال غير منشور أو لم يعد متاحاً.</p><div class="actions"><a href="/">العودة إلى ميزان</a></div></section>'));
      return;
    }

    const document = await response.json();
    const fields = document.fields || {};
    if (field(fields, 'status') !== 'published') {
      res.setHeader('Cache-Control', 'no-store');
      res.status(404).send(page(404, 'المقال غير متاح | ميزان', 'هذا المقال غير متاح أو غير منشور.', canonical, '<section class="article"><h1>المقال غير متاح</h1><p>قد يكون المقال غير منشور أو لم يعد متاحاً.</p><div class="actions"><a href="/">العودة إلى ميزان</a></div></section>'));
      return;
    }

    const title = field(fields, 'title') || 'مقال قانوني من منبر ميزان';
    const excerpt = field(fields, 'excerpt');
    const content = field(fields, 'content');
    const author = field(fields, 'authorName') || 'كاتب مساهم';
    const type = field(fields, 'type') || 'مقالة قانونية';
    const publishedAt = dateLabel(field(fields, 'publishedAt') || field(fields, 'createdAt'));
    const description = (excerpt || content).replace(/\s+/g, ' ').trim().slice(0, 240) || 'مقال قانوني منشور في منبر ميزان.';
    const body = `<article class="article"><div class="meta"><span>${escapeHtml(type)}</span>${publishedAt ? `<time>${escapeHtml(publishedAt)}</time>` : ''}<span>${escapeHtml(author)}</span></div><h1>${escapeHtml(title)}</h1>${excerpt ? `<div class="excerpt">${escapeHtml(excerpt)}</div>` : ''}<div class="content">${renderArticleContent(content)}</div><div class="actions"><button type="button" id="share">مشاركة المقال</button><a class="secondary" href="/">العودة إلى ميزان</a></div></article><script src="/assets/shared/js/article-share.js" defer></script>`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    res.status(200).send(page(200, `${title} | منبر ميزان`, description, canonical, body));
  } catch (error) {
    console.error('Article page render failed:', error);
    res.setHeader('Cache-Control', 'no-store');
    res.status(500).send(page(500, 'تعذر تحميل المقال | ميزان', 'تعذر تحميل المقال حالياً.', canonical, '<section class="article"><h1>تعذر تحميل المقال</h1><p>حاول مرة أخرى بعد قليل.</p><div class="actions"><a href="/">العودة إلى ميزان</a></div></section>'));
  }
};
