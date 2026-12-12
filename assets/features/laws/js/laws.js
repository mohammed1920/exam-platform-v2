/* نظام عرض القوانين العراقية — تحميل عند الطلب دون Firestore. */
(function () {
  'use strict';

  const REGISTRY_URL = 'data/laws/laws.json';
  const sectionId = 'laws-section';
  let registryPromise = null;
  const lawCache = new Map();
  let currentLaw = null;

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  const formatCount = value => Math.max(0, Number(value) || 0).toLocaleString('en-US');

  function normalizeSearch(value) {
    return String(value ?? '')
      .toLocaleLowerCase('ar')
      .normalize('NFD')
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
      .trim();
  }

  function section() {
    return document.getElementById(sectionId);
  }

  function loadRegistry() {
    if (!registryPromise) {
      registryPromise = fetch(REGISTRY_URL, { cache: 'default' })
        .then(response => {
          if (!response.ok) throw new Error('تعذر تحميل فهرس القوانين');
          return response.json();
        })
        .then(data => {
          if (!data || !Array.isArray(data.laws)) throw new Error('تنسيق فهرس القوانين غير صحيح');
          return data;
        })
        .catch(error => { registryPromise = null; throw error; });
    }
    return registryPromise;
  }

  function loadLaw(meta) {
    if (lawCache.has(meta.id)) return Promise.resolve(lawCache.get(meta.id));
    return fetch(meta.file, { cache: 'default' })
      .then(response => {
        if (!response.ok) throw new Error('تعذر تحميل ملف القانون');
        return response.json();
      })
      .then(data => {
        if (!data || data.id !== meta.id || !Array.isArray(data.articles)) {
          throw new Error('ملف القانون غير مكتمل أو لا يطابق الفهرس');
        }
        lawCache.set(meta.id, data);
        return data;
      });
  }

  function lawIcon(meta) {
    const identity = String(meta.id || '').toLowerCase();
    const category = String(meta.category || '').toLowerCase();
    const name = String(meta.name || '');
    if (identity.includes('constitution') || category.includes('دستور')) return 'fa-landmark';
    if (identity.includes('penal') || category.includes('جزائي')) return 'fa-shield-halved';
    if (identity.includes('execution') || name.includes('التنفيذ')) return 'fa-gavel';
    if (identity.includes('civil') || name.includes('المرافعات')) return 'fa-file-lines';
    return 'fa-scale-balanced';
  }

  function renderLawCard(law) {
    const articles = Number.isInteger(law.articlesCount) ? formatCount(law.articlesCount) + ' مادة' : 'تشريع عراقي';
    const category = String(law.category || 'تشريع عراقي');
    return \`
      <button type="button" class="laws-card" data-law-id="\${escapeHtml(law.id)}">
        <span class="laws-card-icon" aria-hidden="true"><i class="fas \${lawIcon(law)}"></i></span>
        <span class="laws-card-copy">
          <strong>\${escapeHtml(law.name)}</strong>
          <small>\${escapeHtml(category)} <span aria-hidden="true">·</span> \${articles}</small>
        </span>
        <span class="laws-card-arrow" aria-hidden="true"><i class="fas fa-chevron-left"></i></span>
      </button>\`;
  }

  function renderLawList() {
    const target = section();
    if (!target) return;
    target.innerHTML = \`
      <div class="laws-page">
        <section class="laws-landing-header" aria-labelledby="laws-page-title">
          <div class="laws-heading-copy">
            <h1 id="laws-page-title">القوانين العراقية</h1>
            <p>نصوص التشريعات مع إمكانية البحث برقم المادة.</p>
          </div>
          <div class="laws-overview-stats" aria-label="إحصائيات مكتبة القوانين">
            <span class="laws-stat"><strong data-laws-count>—</strong><span>قوانين</span></span>
            <span class="laws-stat"><strong data-laws-articles>—</strong><span>مادة</span></span>
          </div>
        </section>
        <label class="laws-search" for="laws-library-search">
          <i class="fas fa-magnifying-glass" aria-hidden="true"></i>
          <input id="laws-library-search" type="search" data-laws-search placeholder="ابحث عن قانون..." autocomplete="off" aria-label="ابحث في القوانين العراقية">
        </label>
        <div class="laws-list" data-laws-list aria-live="polite">
          <div class="laws-loading" role="status">جارٍ تحميل فهرس القوانين…</div>
        </div>
      </div>\`;

    loadRegistry().then(data => {
      const list = target.querySelector('[data-laws-list]');
      const search = target.querySelector('[data-laws-search]');
      const count = target.querySelector('[data-laws-count]');
      const articles = target.querySelector('[data-laws-articles]');
      if (!list || !search || !count || !articles) return;

      const laws = data.laws;
      const articleTotal = laws.reduce((total, law) => total + (Number.isInteger(law.articlesCount) ? law.articlesCount : 0), 0);
      count.textContent = formatCount(laws.length);
      articles.textContent = formatCount(articleTotal);

      const renderResults = query => {
        const term = normalizeSearch(query);
        const matches = term
          ? laws.filter(law => normalizeSearch([law.name, law.category, law.description, law.id].join(' ')).includes(term))
          : laws;
        list.innerHTML = matches.length
          ? matches.map(renderLawCard).join('')
          : '<div class="laws-empty-state"><span class="laws-empty-icon"><i class="fas fa-magnifying-glass" aria-hidden="true"></i></span><h2>لم نعثر على قانون مطابق</h2><p>جرّب البحث باسم القانون أو تصنيفه.</p></div>';
      };

      search.addEventListener('input', () => renderResults(search.value));
      list.addEventListener('click', event => {
        const button = event.target.closest('[data-law-id]');
        if (!button || !list.contains(button)) return;
        const meta = laws.find(item => item.id === button.dataset.lawId);
        if (meta) openLaw(meta);
      });
      renderResults('');
    }).catch(() => {
      const list = target.querySelector('[data-laws-list]');
      if (list) list.innerHTML = '<div class="laws-error" role="alert">تعذر تحميل فهرس القوانين. تحقق من الاتصال ثم أعد المحاولة.</div>';
    });
  }

  function openLaw(meta) {
    const target = section();
    if (!target) return;
    const articleCount = Number.isInteger(meta.articlesCount) ? meta.articlesCount : 0;
    target.innerHTML = \`
      <div class="laws-page laws-detail-page">
        <div class="laws-detail-toolbar">
          <span class="laws-breadcrumb"><span>القوانين العراقية</span><i class="fas fa-chevron-left" aria-hidden="true"></i><strong>\${escapeHtml(meta.name)}</strong></span>
          <button type="button" class="laws-back-btn" data-laws-list-back><i class="fas fa-arrow-right" aria-hidden="true"></i> رجوع</button>
        </div>
        <header class="laws-detail-heading">
          <h1>\${escapeHtml(meta.name)}</h1>
          <span class="laws-detail-count">\${formatCount(articleCount)} مادة</span>
        </header>
        <form class="laws-article-search" data-law-search-form>
          <label class="laws-article-search-field" for="laws-article-number">
            <i class="fas fa-magnifying-glass" aria-hidden="true"></i>
            <input id="laws-article-number" name="article" type="number" min="1" \${articleCount ? 'max="' + articleCount + '"' : ''} step="1" inputmode="numeric" placeholder="رقم المادة" required>
          </label>
          <button type="submit" class="laws-search-submit">انتقال</button>
        </form>
        <p class="laws-search-hint">\${articleCount ? 'أدخل رقماً من 1 إلى ' + formatCount(articleCount) : 'أدخل رقم المادة المطلوبة.'}</p>
        <button type="button" class="laws-read-all" data-law-read>
          <span><i class="fas fa-book-open" aria-hidden="true"></i><strong>قراءة القانون كاملاً</strong></span>
          <i class="fas fa-chevron-left laws-read-arrow" aria-hidden="true"></i>
        </button>
        <div class="laws-content" data-law-content><div class="laws-loading" role="status">اختر قراءة القانون كاملاً أو ابحث عن رقم مادة.</div></div>
      </div>\`;

    const backButton = target.querySelector('[data-laws-list-back]');
    backButton.addEventListener('click', renderLawList);
    window.MizanSectionNavigation?.wrapButton(backButton, { section: 'القوانين العراقية', trail: [meta.name] });
    target.querySelector('[data-law-read]').addEventListener('click', () => loadAndRender(meta, null));
    target.querySelector('[data-law-search-form]').addEventListener('submit', event => {
      event.preventDefault();
      const number = Number(new FormData(event.currentTarget).get('article'));
      if (!Number.isInteger(number) || number < 1 || (articleCount && number > articleCount)) return;
      loadAndRender(meta, number);
    });
  }

  function renderArticle(article) {
    const text = Array.isArray(article.paragraphs) ? article.paragraphs.join('\\n\\n') : (article.text || '');
    return \`
      <article class="law-article" id="law-article-\${Number(article.number)}">
        <div class="law-article-heading"><span>المادة (\${Number(article.number)})</span><button type="button" data-copy-article="\${Number(article.number)}" aria-label="نسخ نص المادة"><i class="fas fa-copy"></i><span>نسخ</span></button></div>
        \${article.title ? '<h3>' + escapeHtml(article.title) + '</h3>' : ''}
        <div class="law-article-text">\${escapeHtml(text)}</div>
      </article>\`;
  }

  function bindCopyButtons(target) {
    target.querySelectorAll('[data-copy-article]').forEach(button => {
      button.addEventListener('click', async () => {
        const article = currentLaw?.articles.find(item => Number(item.number) === Number(button.dataset.copyArticle));
        if (!article) return;
        const text = 'المادة (' + article.number + ')\\n' + (article.text || (article.paragraphs || []).join('\\n'));
        try {
          await navigator.clipboard.writeText(text);
          button.querySelector('span').textContent = 'تم النسخ';
          setTimeout(() => { const label = button.querySelector('span'); if (label) label.textContent = 'نسخ'; }, 1400);
        } catch {
          const field = document.createElement('textarea');
          field.value = text;
          field.setAttribute('readonly', '');
          field.style.position = 'fixed';
          field.style.opacity = '0';
          document.body.appendChild(field);
          field.select();
          const copied = document.execCommand('copy');
          field.remove();
          button.querySelector('span').textContent = copied ? 'تم النسخ' : 'تعذر النسخ';
        }
      });
    });
  }

  function loadAndRender(meta, articleNumber) {
    const target = section();
    const content = target?.querySelector('[data-law-content]');
    if (!content) return;
    content.innerHTML = '<div class="laws-loading" role="status">جارٍ تحميل نص القانون…</div>';
    loadLaw(meta).then(data => {
      currentLaw = data;
      const articles = [...data.articles].sort((a, b) => Number(a.number) - Number(b.number));
      if (articleNumber !== null) {
        const article = articles.find(item => Number(item.number) === articleNumber);
        if (!article) {
          content.innerHTML = '<div class="laws-error" role="status">لم يُعثر على المادة المطلوبة في هذا القانون.</div>';
          return;
        }
        content.innerHTML = '<div class="laws-results-heading">نتيجة البحث</div>' + renderArticle(article);
        bindCopyButtons(content);
        content.querySelector('.law-article')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      const preamble = data.preamble ? '<section class="law-preamble"><h2>الديباجة</h2><div>' + escapeHtml(data.preamble) + '</div></section>' : '';
      const contentsIndex = articles.length
        ? '<form class="law-contents-index" aria-label="الانتقال إلى مادة"><label for="law-article-number">الانتقال إلى رقم المادة</label><div class="law-contents-search"><input id="law-article-number" name="articleNumber" type="number" min="1" max="' +
          Math.max(...articles.map(article => Number(article.number) || 0)) + '" step="1" inputmode="numeric" placeholder="اكتب رقم المادة" required><button type="submit">انتقال</button></div><p class="law-contents-status" role="status" aria-live="polite">عدد المواد: ' +
          articles.length + '</p></form>'
        : '';
      const closing = data.closing || data.conclusion || data.epilogue;
      const closingMarkup = typeof closing === 'string' && closing.trim()
        ? '<section class="law-closing"><h2>الخاتمة</h2><div>' + escapeHtml(closing) + '</div></section>'
        : '';
      content.innerHTML = '<div class="laws-reading-toolbar"><strong>نص القانون</strong><span>' + formatCount(articles.length) + ' مادة</span></div>' +
        preamble + contentsIndex + articles.map(renderArticle).join('') + closingMarkup;
      const contentsForm = content.querySelector('.law-contents-index');
      contentsForm?.addEventListener('submit', event => {
        event.preventDefault();
        const input = contentsForm.querySelector('input[name="articleNumber"]');
        const status = contentsForm.querySelector('.law-contents-status');
        const number = Number(input.value);
        const article = articles.find(item => Number(item.number) === number);
        if (!article) {
          status.textContent = 'لم يُعثر على المادة رقم ' + number + ' في هذا القانون.';
          input.setAttribute('aria-invalid', 'true');
          return;
        }
        input.removeAttribute('aria-invalid');
        status.textContent = 'تم العثور على المادة (' + number + ').';
        content.querySelector('#law-article-' + number)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      bindCopyButtons(content);
    }).catch(() => {
      content.innerHTML = '<div class="laws-error" role="alert">تعذر تحميل ملف هذا القانون. تحقق من مسار ملف JSON وصحة تنسيقه.</div>';
    });
  }

  function open() {
    if (window.app?.navigateTo) window.app.navigateTo('laws');
    renderLawList();
  }

  window.mizanLaws = { open, loadRegistry, loadLaw };
})();