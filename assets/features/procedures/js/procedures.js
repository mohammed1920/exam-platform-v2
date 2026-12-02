/* Mizan legal procedures: request-based access and protected section entry. */
(function () {
  'use strict';

  const collectionNames = { requests: 'procedureAccessRequests', access: 'procedureAccess' };
  let root = null;
  let currentUser = null;
  let currentRequest = null;
  let hasAccess = false;
  let busy = false;
  let titles = [];
  let titlesLoaded = false;
  let titleIndexLoadedAt = 0;
  let titleIndexPromise = null;
  let procedureAccessCache = { uid: null, expiresAt: 0, hasAccess: false, request: null };
  const PROCEDURE_ACCESS_CACHE_MS = 15000;
  const detailCache = new Map();

  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[ch]));

  function ensureSection() {
    if (root && document.body.contains(root)) return root;
    root = document.getElementById('procedures-section');
    if (root) return root;
    root = document.createElement('section');
    root.id = 'procedures-section';
    root.className = 'view-section procedures-view';
    const footer = document.querySelector('footer');
    const main = document.querySelector('main.container');
    if (main) {
      if (footer && footer.parentNode === main) main.insertBefore(root, footer);
      else main.appendChild(root);
    } else {
      document.body.appendChild(root);
    }
    return root;
  }

  function setMessage(message, error) {
    const el = root?.querySelector('#procedures-feedback');
    if (!el) return;
    el.textContent = message || '';
    el.hidden = !message;
    el.classList.toggle('is-error', Boolean(error));
  }

  function renderIntro() {
    root.innerHTML = `
      <div class="procedures-shell">
        <section class="procedures-hero mizan-section-hero">
          <div class="mizan-section-hero-heading">
            <span class="mizan-section-hero-icon" aria-hidden="true"><i class="fas fa-file-signature"></i></span>
            <h2>إجراءات الدعاوى والمعاملات</h2>
          </div>
          <p>دليل عملي منظم للإجراءات القضائية في العراق</p>
        </section>
        <div id="procedures-feedback" class="procedures-feedback" role="status" hidden></div>
        <div id="procedures-access-state" class="procedures-access-state"></div>
        <p class="procedures-disclaimer">المحتوى للتثقيف والمعرفة القانونية، ويجب مراجعة النصوص الرسمية النافذة والتحقق من المدد والاختصاص قبل اتخاذ أي إجراء.</p>
      </div>`;
  }

  function contactNotice() {
    return `<div class="procedures-contact-note"><i class="fas fa-circle-info" aria-hidden="true"></i><p>عند تقديم طلبك، تواصل مع الإدارة من قسم <button type="button" class="procedures-contact-link">تواصل معنا</button> لتأكيد حسابك.</p></div>`;
  }

  function bindContactLink(host) {
    host.querySelector('.procedures-contact-link')?.addEventListener('click', () => window.app?.navigateTo('contact'));
  }

  function renderRequestState(kind, detail) {
    const host = root.querySelector('#procedures-access-state');
    if (!host) return;
    const states = {
      login: { icon: 'fa-user-lock', title: 'سجّل الدخول لتقديم طلب الوصول', body: 'القسم ظاهر للجميع، لكن قراءة الإجراءات تتطلب حساباً وموافقة إدارية.' },
      pending: { icon: 'fa-hourglass-half', title: 'طلبك قيد المراجعة', body: 'استلمت ميزان طلبك. ستُفتح الإجراءات بعد مراجعة الإدارة والموافقة عليه.' },
      rejected: { icon: 'fa-circle-exclamation', title: 'لم تتم الموافقة على طلبك', body: 'يمكنك تقديم طلب جديد مع توضيح سبب الحاجة إلى القسم.' },
      revoked: { icon: 'fa-lock', title: 'صلاحية الوصول غير مفعّلة', body: 'تم إيقاف صلاحية الوصول لهذا الحساب. يمكنك إرسال طلب جديد لمراجعته.' },
      error: { icon: 'fa-triangle-exclamation', title: 'تعذر التحقق من صلاحية الوصول', body: 'تحقق من اتصال الإنترنت ثم أعد المحاولة. لن يُعرض المحتوى قبل التحقق من الصلاحية.' }
    };
    const state = states[kind] || states.error;
    host.innerHTML = `
      <div class="procedures-lock-card">
        <div class="procedures-lock-icon"><i class="fas ${state.icon}" aria-hidden="true"></i></div>
        <div class="procedures-lock-copy"><span class="procedures-lock-label">الوصول إلى المحتوى</span><h3>${state.title}</h3><p>${state.body}</p></div>
        ${kind === 'login' ? '<button type="button" class="procedures-primary" id="procedures-login">تسجيل الدخول</button>' : ''}
        ${kind === 'rejected' || kind === 'revoked' ? requestForm() : ''}
        ${kind === 'error' ? '<button type="button" class="procedures-secondary" id="procedures-retry">إعادة المحاولة</button>' : ''}
        ${kind === 'pending' ? contactNotice() : ''}
      </div>`;
    bindContactLink(host);
    const login = host.querySelector('#procedures-login');
    if (login) login.addEventListener('click', () => window.publicAuth?.requireAuth(() => open()));
    const retry = host.querySelector('#procedures-retry');
    if (retry) retry.addEventListener('click', () => refreshAccess());
    host.querySelector('#procedures-request-form')?.addEventListener('submit', submitRequest);
  }

  function requestForm() {
    return `<form id="procedures-request-form" class="procedures-request-form">
      <label for="procedures-request-reason">سبب طلب الوصول <span>مطلوب</span></label>
      <textarea id="procedures-request-reason" name="reason" rows="3" maxlength="1000" required placeholder="اكتب باختصار كيف ستستفيد من دليل الإجراءات القانونية..."></textarea>
      <button type="submit" class="procedures-primary" id="procedures-submit-request"><i class="fas fa-paper-plane" aria-hidden="true"></i> إرسال طلب الوصول</button>
    </form>${contactNotice()}`;
  }

  function renderNewRequest() {
    const host = root.querySelector('#procedures-access-state');
    host.innerHTML = `
      <div class="procedures-lock-card">
        <div class="procedures-lock-icon"><i class="fas fa-lock" aria-hidden="true"></i></div>
        <div class="procedures-lock-copy"><span class="procedures-lock-label">قسم محمي</span><h3>اطلب الوصول إلى إجراءات الدعاوى</h3><p>قدّم طلبك مرة واحدة، وستراجعه الإدارة. لا تُفتح تفاصيل الإجراءات إلا بعد الموافقة.</p></div>
        ${requestForm()}
      </div>`;
    bindContactLink(host);
    host.querySelector('#procedures-request-form')?.addEventListener('submit', submitRequest);
  }

  function renderPending() { renderRequestState('pending'); }

  async function loadTitleIndex(force = false) {
    if (titlesLoaded && !force && Date.now() - titleIndexLoadedAt < 60000) return titles;
    if (titleIndexPromise && !force) return titleIndexPromise;
    const db = window.publicAuth?.firestore;
    if (!db) throw new Error('خدمة قاعدة البيانات غير متاحة');
    titleIndexPromise = (async () => {
      const snapshot = await db.collection('publicIndexes').doc('procedures').get();
      const data = snapshot.exists ? snapshot.data()?.items : [];
      if (!Array.isArray(data)) throw new Error('صيغة فهرس الإجراءات غير صحيحة');
      const validCategories = new Set(['civil', 'criminal', 'administrative', 'personal']);
      const publishedItems = data.filter(item => item && typeof item.id === 'string' && typeof item.title === 'string' && item.title.trim() && validCategories.has(item.category))
        .map(item => ({ id: item.id, title: item.title.trim(), category: item.category, categoryTitle: typeof item.categoryTitle === 'string' ? item.categoryTitle : '', summary: typeof item.summary === 'string' ? item.summary : '' }));
      titles = publishedItems;
      titlesLoaded = true;
      titleIndexLoadedAt = Date.now();
      return titles;
    })();
    try { return await titleIndexPromise; }
    catch (error) { titlesLoaded = false; titleIndexPromise = null; throw error; }
  }
  const procedureCategories = [{id:'civil',title:'الدعاوى المدنية',description:'المطالبة بالحقوق المدنية والديون والعقود والتعويض.'},{id:'criminal',title:'الدعاوى الجزائية',description:'الشكوى والتحقيق والمحاكمة والطعن في الدعاوى الجزائية.'},{id:'administrative',title:'الدعاوى الإدارية',description:'الطعن بالقرارات الإدارية وطلبات الإلغاء بحسب الاختصاص.'},{id:'personal',title:'دعاوى الأحوال الشخصية',description:'الزواج والطلاق والنفقة والحضانة وما يتصل بها.'}];
  const generalClaimStages = [
    { title: 'التهيئة وإعداد العريضة', body: 'تحديد المحكمة المختصة ونوع الطلب، وصياغة عريضة الدعوى وبيان الخصوم والوقائع والأسانيد والطلبات، مع تجهيز المستندات والنسخ اللازمة.' },
    { title: 'تقديم العريضة وعرضها على القاضي', body: 'تُقدَّم العريضة إلى الجهة المختصة في المحكمة، وتُعرض وفق تنظيم العمل على القاضي المختص للنظر في الاختصاص واستكمال المتطلبات وتوجيه الإجراء التالي. تفاصيل مسار التهميش الداخلي قد تختلف بين المحاكم.' },
    { title: 'استيفاء الرسم القضائي', body: 'تُحال المعاملة إلى الجهة الحسابية المختصة لتقدير الرسم واستيفائه أو استكمال قرار الإعفاء أو التأجيل إن توافرت شروطه، وفق نوع الدعوى وقيمتها وقانون الرسوم العدلية.' },
    { title: 'تسجيل الدعوى وتحديد موعدها', body: 'بعد استكمال الرسم أو الإعفاء أو التأجيل، تُسجّل الدعوى ويُثبت رقمها وسنتها وتاريخها، ويُحدد موعد المرافعة وتُستكمل بيانات جدول الدعاوى.' },
    { title: 'إجراء التبليغات', body: 'تُنظّم أوراق التبليغ وتُرفق بها نسخ العريضة والمرفقات المطلوبة، ثم تُرسل إلى الجهة المختصة بالتبليغ وتُعاد نتيجة التبليغ إلى إضبارة الدعوى.' },
    { title: 'انعقاد المرافعة', body: 'في الموعد المحدد تُعرض الإضبارة وينادى على الخصوم، ويتحقق القاضي من الحضور والصفة والوكالة وصحة التبليغ، ثم تُسمع أقوال المدعي وجواب المدعى عليه.' },
    { title: 'تبادل اللوائح والدفوع', body: 'يقدم كل طرف دفوعه وطلباته ومستنداته، ويُمكّن الطرف الآخر من الاطلاع والرد وفق ما تقرره المحكمة وأحكام المرافعات.' },
    { title: 'التحقيق وجمع الأدلة', body: 'عند الحاجة، تتخذ المحكمة إجراءات الإثبات المناسبة، مثل استجواب الخصوم أو سماع الشهود أو الكشف أو الخبرة أو طلب المستندات أو توجيه اليمين في الحالات القانونية.' },
    { title: 'استكمال التحقيق وتأجيل المرافعة', body: 'تستمر الجلسات لاستكمال النواقص وتنفيذ قرارات المحكمة ومناقشة تقارير الخبرة والاعتراضات، ويُثبت ما جرى وموعد الجلسة التالية في محضر المرافعة.' },
    { title: 'ختام المرافعة', body: 'عندما تتهيأ الدعوى للفصل، تقرر المحكمة ختام المرافعة. ولا تُقبل بعد ذلك طلبات أو مستندات جديدة إلا وفق الحالات التي يجيزها القانون، وللمحكمة فتح باب المرافعة مجدداً عند مقتضى.' },
    { title: 'إصدار الحكم وتنظيمه', body: 'تصدر المحكمة حكمها وفق الأصول، متضمناً الوقائع والأسباب والدفوع والأساس القانوني والمنطوق، ويُثبت ويُوقّع ويُتلى في الموعد المحدد قانوناً.' },
    { title: 'الحصول على صورة الحكم والتبليغ به', body: 'تُستكمل إجراءات تنظيم الحكم وتبليغه، ويمكن للخصوم طلب الصور الرسمية اللازمة لمعرفة المنطوق والأسباب ومباشرة طرق الطعن.' },
    { title: 'الطعن بالحكم عند جوازه', body: 'بحسب نوع الحكم والمحكمة التي أصدرته، قد يكون متاحاً الاعتراض أو الاستئناف أو التمييز، ولكل طريق شروط ومدة تبدأ وفق قواعد التبليغ والتفهيم والنص الخاص.' },
    { title: 'اكتساب الحكم الدرجة القطعية', body: 'يُحدد الموقف من القطعية بعد التحقق من قابلية الحكم للطعن، ومضي المدة القانونية أو صدور القرار النهائي من جهة الطعن. القطعية لا تعني دائماً أن الحكم غير مشمول بالنفاذ المعجل قبلها.' },
    { title: 'فتح الإضبارة التنفيذية', body: 'عند توافر شروط التنفيذ، يقدم المحكوم له طلباً إلى مديرية التنفيذ المختصة ويرفق السند التنفيذي والصورة التنفيذية والمستندات المطلوبة، ثم تُدقق المعاملة وتُسجل إضبارة تنفيذية.' },
    { title: 'تبليغ المدين ومباشرة التنفيذ', body: 'تتخذ دائرة التنفيذ إجراءات التبليغ وتمنح المدين الفرصة القانونية للوفاء، ثم تباشر وسائل التنفيذ المناسبة لطبيعة الحكم، كاستيفاء مبلغ أو تسليم مال أو إخلاء أو تنفيذ التزام.' },
    { title: 'إتمام التنفيذ وغلق الإضبارة', body: 'بعد تنفيذ مضمون السند واستكمال الرسوم والمصاريف والحسابات، يثبت ما تم في الإضبارة ويصدر القرار المناسب بإنهاء التنفيذ وغلقها وفق القانون.' }
  ];
  const generalClaimSummary = [
    'إعداد العريضة والمستندات',
    'تقديمها وعرضها على القاضي',
    'الرسم والتسجيل وتحديد الجلسة',
    'التبليغ وانعقاد المرافعة',
    'الدفوع والتحقيق وجمع الأدلة',
    'ختام المرافعة وإصدار الحكم',
    'الطعن واكتساب القطعية',
    'التنفيذ وإنهاء الإضبارة'
  ];

  function normalizeProcedureSearch(value){return String(value||'').toLocaleLowerCase('ar').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/\s+/g,' ').trim();}
  function procedureCategory(item){return ['civil','criminal','administrative','personal'].includes(item?.category)?item.category:null;}
  let activeProcedureCategory = null;
  let activeProcedureDetail = null;
  let restoringProcedureHistory = false;
  function pushProcedureState(level, extra = {}) {
    if (restoringProcedureHistory) return;
    window.app?.navigateTo('procedures', {
      proceduresLevel: level,
      procedureCategoryId: extra.procedureCategoryId ?? activeProcedureCategory,
      procedureId: extra.procedureId ?? activeProcedureDetail
    });
  }
  function returnToProcedureParent() {
    if (history.state?.view === 'procedures' && history.state?.proceduresLevel) {
      history.back();
      return;
    }
    if (activeProcedureCategory) {
      activeProcedureDetail = null;
      renderProcedureCategoryResults(activeProcedureCategory, false);
      return;
    }
    activeProcedureDetail = null;
    renderCatalog();
  }
  function renderCatalog(){
    activeProcedureCategory = null;
    activeProcedureDetail = null;
    const host=root.querySelector('#procedures-access-state');
    const counts=procedureCategories.reduce((result,category)=>{result[category.id]=titles.filter(item=>procedureCategory(item)===category.id).length;return result;},{});
    host.innerHTML=`
      <div class="procedures-approved-banner"><i class="fas fa-circle-check" aria-hidden="true"></i><div><strong>تم تفعيل وصولك</strong><span>ابحث عن الإجراء أو اختر تصنيف الدعوى. تُحمّل التفاصيل عند فتح الإجراء فقط.</span></div></div>
      <div class="procedures-catalog-heading"><div><span>فهرس الإجراءات</span><h3>اختر نوع الدعوى</h3></div><span class="procedures-count">${titles.length} إجراء</span></div>
      <button type="button" class="procedures-overview-entry" id="procedures-overview-open">
        <span class="procedures-overview-entry-icon"><i class="fas fa-route" aria-hidden="true"></i></span>
        <span class="procedures-overview-entry-copy"><strong>إجراءات إقامة الدعوى بصورة عامة</strong><small>من إعداد العريضة والتهميش والرسم إلى الحكم والتنفيذ</small></span>
        <span class="procedures-overview-entry-action">عرض الدليل <i class="fas fa-arrow-left" aria-hidden="true"></i></span>
      </button>
      <section class="procedures-search-panel" aria-label="البحث في إجراءات الدعاوى"><label for="procedures-search-input"><i class="fas fa-magnifying-glass" aria-hidden="true"></i> ابحث عن الإجراء الذي تحتاجه</label><div class="procedures-search-field"><input id="procedures-search-input" type="search" autocomplete="off" placeholder="مثلاً: مطالبة بدين أو مدة الطعن"><button type="button" id="procedures-search-clear" hidden aria-label="مسح البحث"><i class="fas fa-xmark" aria-hidden="true"></i></button></div><div id="procedures-search-results" class="procedures-search-results" aria-live="polite"><p class="procedures-search-empty">اكتب اسم الإجراء أو جزءاً منه للعثور عليه بسرعة.</p></div></section>
      <section id="procedures-content-panel" class="procedures-content-panel"><div id="procedures-category-grid" class="procedures-category-grid">${procedureCategories.map(category=>`<button type="button" class="procedures-category-card procedures-category-card--${category.id}" data-procedure-category="${category.id}"><span class="procedures-category-title">${esc(category.title)}</span><span class="procedures-category-description">${esc(category.description)}</span><span class="procedures-category-count">${counts[category.id]} إجراء <i class="fas fa-angle-left" aria-hidden="true"></i></span></button>`).join('')}</div><section id="procedures-category-results" class="procedures-category-results" hidden></section><section id="procedures-overview" class="procedures-overview" hidden></section><div id="procedures-detail" class="procedures-detail" hidden></div></section>`;
    host.querySelector('#procedures-overview-open')?.addEventListener('click', () => {
      activeProcedureCategory = null;
      activeProcedureDetail = null;
      window.app?.navigateTo('procedures', { proceduresLevel: 'overview', procedureCategoryId: null, procedureId: null });
      renderGeneralClaimOverview();
    });
    host.querySelectorAll('[data-procedure-category]').forEach(button=>button.addEventListener('click',()=>{
      const categoryId = button.dataset.procedureCategory;
      activeProcedureDetail = null;
      window.app?.navigateTo('procedures', { proceduresLevel: 'category', procedureCategoryId: categoryId, procedureId: null });
      renderProcedureCategoryResults(categoryId,false);
    }));
    const input=host.querySelector('#procedures-search-input'),clear=host.querySelector('#procedures-search-clear');
    input.addEventListener('input',()=>{clear.hidden=!input.value;renderProcedureSearchResults(input.value);});
    clear.addEventListener('click',()=>{input.value='';clear.hidden=true;renderProcedureSearchResults('');input.focus();});
  }

  function renderGeneralClaimOverview() {
    const grid = root.querySelector('#procedures-category-grid');
    const results = root.querySelector('#procedures-category-results');
    const detail = root.querySelector('#procedures-detail');
    const overview = root.querySelector('#procedures-overview');
    const search = root.querySelector('.procedures-search-panel');
    if (!overview || !grid || !results || !detail) return;
    grid.hidden = true;
    results.hidden = true;
    detail.hidden = true;
    if (search) search.hidden = true;
    overview.hidden = false;
    const summary = generalClaimSummary.map((label, index) =>
      '<li class="procedures-overview-summary-item"><span>' + (index + 1) + '</span><strong>' + esc(label) + '</strong></li>'
    ).join('');
    const steps = generalClaimStages.map((step, index) =>
      '<li class="procedures-overview-step"><span class="procedures-overview-step-number">' + (index + 1) +
      '</span><div class="procedures-overview-step-body"><span class="procedures-overview-step-kicker">المرحلة ' + (index + 1) +
      '</span><h4>' + esc(step.title) + '</h4><p>' + esc(step.body) + '</p></div></li>'
    ).join('');
    overview.innerHTML = `
      <button type="button" class="procedures-detail-back" id="procedures-overview-back"><i class="fas fa-arrow-right" aria-hidden="true"></i> العودة إلى تصنيفات الإجراءات</button>
      <article class="procedures-overview-article">
        <header class="procedures-overview-header">
          <span class="procedures-overview-eyebrow"><i class="fas fa-scale-balanced" aria-hidden="true"></i> الدليل الإجرائي العام · ميزان</span>
          <h3>إجراءات إقامة الدعوى في المحاكم العراقية</h3>
          <p>خريطة عملية لمسار الدعوى المدنية والحقوقية أمام محكمة البداءة، من إعداد العريضة حتى تنفيذ الحكم، مع بيان المراحل التي قد تختلف بحسب نوع الدعوى وقرار المحكمة.</p>
        </header>
        <section class="procedures-overview-summary">
          <div class="procedures-overview-section-heading"><span>01</span><div><h4>المختصر المفيد</h4><p>المسار العام للدعوى بنظرة واحدة</p></div></div>
          <ol class="procedures-overview-summary-grid">${summary}</ol>
        </section>
        <section class="procedures-overview-detail">
          <div class="procedures-overview-section-heading"><span>02</span><div><h4>الإجراءات بالتفصيل</h4><p>تفاصيل كل مرحلة وما يجري خلالها</p></div></div>
          <ol class="procedures-overview-timeline">${steps}</ol>
        </section>
        <aside class="procedures-overview-note"><i class="fas fa-circle-info" aria-hidden="true"></i><div><strong>تنبيه قانوني وإجرائي</strong><p>هذا عرض تثقيفي للمسار المعتاد في الدعوى المدنية والحقوقية، وليس وصفاً إلزامياً موحداً لكل محكمة. التهميش والإحالة الداخلية والرسم وتفاصيل التسجيل قد تختلف إدارياً، كما تختلف طرق الطعن ومددها بحسب نوع الحكم والنص الخاص. يُرجع دائماً إلى التشريعات الرسمية النافذة وقرارات المحكمة المختصة.</p></div></aside>
        <div class="procedures-overview-references"><strong>أهم التشريعات ذات الصلة</strong><span>قانون المرافعات المدنية رقم 83 لسنة 1969 المعدل · قانون الرسوم العدلية رقم 114 لسنة 1981 المعدل · قانون التنفيذ رقم 45 لسنة 1980 المعدل.</span></div>
      </article>`;
    overview.querySelector('#procedures-overview-back')?.addEventListener('click', returnToProcedureParent);
    overview.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderProcedureItems(items,heading,target){if(!target)return;target.hidden=false;target.innerHTML=`<div class="procedures-results-heading"><h4>${esc(heading)}</h4><span>${items.length} نتيجة</span></div>${items.length?`<div class="procedures-title-list">${items.map(item=>`<button type="button" class="procedures-title-item" data-procedure-id="${esc(item.id)}"><span>${esc(item.title)}</span><i class="fas fa-angle-left" aria-hidden="true"></i></button>`).join('')}</div>`:'<p class="procedures-empty">ما لقينا إجراءات مطابقة. جرّب كلمة ثانية.</p>'}`;target.querySelectorAll('[data-procedure-id]').forEach(button=>button.addEventListener('click',()=>openDetail(button.dataset.procedureId)));}
  function renderProcedureCategoryResults(categoryId, updateHistory=true){const category=procedureCategories.find(item=>item.id===categoryId),grid=root.querySelector('#procedures-category-grid'),target=root.querySelector('#procedures-category-results'),detail=root.querySelector('#procedures-detail');if(!category||!target||!grid||!detail)return;if(updateHistory)pushProcedureState('category',{procedureCategoryId:categoryId,procedureId:null});activeProcedureCategory=categoryId;activeProcedureDetail=null;grid.hidden=true;detail.hidden=true;detail.innerHTML='';target.hidden=false;renderProcedureItems(titles.filter(item=>procedureCategory(item)===categoryId),category.title,target);target.insertAdjacentHTML('afterbegin','<button type="button" class="procedures-detail-back procedures-category-back" id="procedures-category-back"><i class="fas fa-arrow-right" aria-hidden="true"></i> العودة إلى تصنيفات الدعاوى</button>');target.querySelector('#procedures-category-back')?.addEventListener('click',returnToProcedureParent);target.scrollIntoView({behavior:'smooth',block:'start'});}
  function renderProcedureSearchResults(query){const target=root.querySelector('#procedures-search-results');if(!target)return;const normalized=normalizeProcedureSearch(query);if(!normalized){target.innerHTML='<p class="procedures-search-empty">اكتب اسم الإجراء أو جزءاً منه للعثور عليه بسرعة.</p>';return;}const terms=normalized.split(' ').filter(Boolean);const matches=titles.filter(item=>{const text=normalizeProcedureSearch([item.title,item.categoryTitle,item.summary].filter(Boolean).join(' '));return terms.every(term=>text.includes(term));}).slice(0,30);renderProcedureItems(matches,'نتائج البحث في إجراءات الدعاوى',target);}
  function detailBlock(title, value) {
    const values = (Array.isArray(value) ? value : [value])
      .flatMap(item => String(item || '').replace(/\r\n?/g, '\n').split('\n'));
    const clean = values.map(v => String(v || '').trim()).filter(Boolean);
    if (!clean.length) return '';
    if (title === 'خطوات الإجراء') {
      const steps = [];
      clean.forEach(line => {
        const markers = [...line.matchAll(/(?:^|\s)([0-9٠-٩]{1,2})\s*[-.)،ـ]\s*/g)];
        if (markers.length > 1 && markers[0].index === 0) {
          markers.forEach((marker, index) => {
            const stepStart = marker.index + marker[0].length;
            const stepEnd = index + 1 < markers.length ? markers[index + 1].index : line.length;
            const text = line.slice(stepStart, stepEnd).trim();
            if (text) steps.push(text);
          });
        } else {
          const text = line.replace(/^(?:[0-9٠-٩]{1,2})\s*[-.)،ـ]\s*/, '').trim();
          if (text) steps.push(text);
        }
      });
      if (!steps.length) return '';
      const items = steps.map((step, index) =>
        '<li class="procedures-step-card"><span class="procedures-step-number" aria-hidden="true">' +
        (index + 1) +
        '</span><div class="procedures-step-content"><span class="procedures-step-label">الخطوة ' +
        (index + 1) +
        '</span><p>' + esc(step) + '</p></div></li>'
      ).join('');
      return '<section class="procedures-detail-section procedures-steps-section"><h4>' +
        esc(title) + '</h4><ol class="procedures-steps-list">' + items +
        '</ol></section>';
    }
    const body = clean.length > 1
      ? '<ol>' + clean.map(v => '<li>' + esc(v) + '</li>').join('') + '</ol>'
      : '<p>' + esc(clean[0]) + '</p>';
    return '<section class="procedures-detail-section"><h4>' + esc(title) +
      '</h4>' + body + '</section>';
  }

  async function openDetail(id, restore = false) {
    if (!hasAccess || !currentUser) return;
    if (!restore) {
      activeProcedureDetail = id;
      window.app?.navigateTo('procedures', {
        proceduresLevel: 'detail',
        procedureCategoryId: activeProcedureCategory,
        procedureId: id
      });
    } else activeProcedureDetail = id;
    const host = root.querySelector('#procedures-detail');
    const grid = root.querySelector('#procedures-category-grid');
    const categoryResults = root.querySelector('#procedures-category-results');
    if (!host || !grid || !categoryResults) return;
    grid.hidden = true;
    categoryResults.hidden = true;
    host.hidden = false;
    host.innerHTML = '<p class="procedures-loading" role="status">جارٍ تحميل الإجراء...</p>';
    try {
      let data = detailCache.get(id);
      if (!data) {
        const snap = await window.publicAuth.firestore.collection('legalProcedures').doc(id).get();
        if (!snap.exists || snap.data()?.published !== true) throw new Error('الإجراء غير متاح أو لم يعد منشوراً');
        data = { id: snap.id, ...snap.data() };
        detailCache.set(id, data);
      }
      host.innerHTML = `<button type="button" class="procedures-detail-back" id="procedures-detail-back"><i class="fas fa-arrow-right" aria-hidden="true"></i> العودة إلى الفهرس</button><article class="procedures-detail-card"><div class="procedures-detail-kicker">إجراءات الدعاوى · ميزان</div><h3>${esc(data.title || titles.find(item => item.id === id)?.title || 'إجراء قانوني')}</h3>${detailBlock('نبذة عن الإجراء', data.summary)}${detailBlock('الشروط والاختصاص', data.requirements)}${detailBlock('المستندات المطلوبة', data.documents)}${detailBlock('خطوات الإجراء', data.steps)}${detailBlock('السند القانوني', data.legalBasis)}${detailBlock('الرسوم', data.fees)}${detailBlock('المدد القانونية أو المتوقعة', data.duration)}<p class="procedures-detail-disclaimer">تحقّق من النصوص الرسمية النافذة قبل اتخاذ أي إجراء.</p></article>`;
      host.querySelector('#procedures-detail-back')?.addEventListener('click', returnToProcedureParent);
      host.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      console.error('Mizan procedure detail load failed:', error);
      host.innerHTML = '<div class="procedures-lock-card"><div class="procedures-lock-copy"><h3>تعذر تحميل الإجراء</h3><p>تحقق من الاتصال والصلاحية ثم أعد المحاولة.</p></div><button type="button" class="procedures-secondary" id="procedures-detail-retry">إعادة المحاولة</button></div>';
      host.querySelector('#procedures-detail-retry')?.addEventListener('click', () => openDetail(id));
    }
  }
  async function refreshAccess(force = false) {
    ensureSection();
    if (!window.publicAuth?.user) {
      detailCache.clear();
      currentUser = null; currentRequest = null; hasAccess = false;
      procedureAccessCache = { uid: null, expiresAt: 0, hasAccess: false, request: null };
      renderRequestState('login');
      return;
    }
    if (currentUser?.uid && currentUser.uid !== window.publicAuth.user.uid) {
      detailCache.clear();
      procedureAccessCache = { uid: null, expiresAt: 0, hasAccess: false, request: null };
    }
    currentUser = window.publicAuth.user;
    const db = window.publicAuth.firestore;
    if (!db) { renderRequestState('error'); return; }
    try {
      const isAdmin = window.firebaseAdminPanel?.isAdmin === true;
      const cacheValid = !force && procedureAccessCache.uid === currentUser.uid && procedureAccessCache.expiresAt > Date.now();
      if (isAdmin) {
        hasAccess = true;
        currentRequest = null;
        procedureAccessCache = { uid: currentUser.uid, expiresAt: Date.now() + PROCEDURE_ACCESS_CACHE_MS, hasAccess: true, request: null };
        await loadTitleIndex();
        renderCatalog();
        return;
      }
      if (cacheValid) {
        hasAccess = procedureAccessCache.hasAccess;
        currentRequest = procedureAccessCache.request;
        if (hasAccess) {
          await loadTitleIndex();
          renderCatalog();
        } else if (!currentRequest) renderNewRequest();
        else if (currentRequest.status === 'pending') renderPending();
        else if (currentRequest.status === 'rejected') renderRequestState('rejected');
        else if (currentRequest.status === 'revoked') renderRequestState('revoked');
        else renderNewRequest();
        return;
      }

      // Fetch the permission document and public index together; the index is reused in memory.
      const [accessSnap, indexResult] = await Promise.all([
        db.collection(collectionNames.access).doc(currentUser.uid).get(),
        loadTitleIndex().then(value => ({ value }), error => ({ error }))
      ]);
      hasAccess = Boolean(accessSnap.exists && accessSnap.data()?.enabled === true);
      if (hasAccess) {
        if (indexResult.error) throw indexResult.error;
        currentRequest = null;
        procedureAccessCache = { uid: currentUser.uid, expiresAt: Date.now() + PROCEDURE_ACCESS_CACHE_MS, hasAccess: true, request: null };
        renderCatalog();
        return;
      }

      detailCache.clear();
      const requestSnap = await db.collection(collectionNames.requests).doc(currentUser.uid).get();
      currentRequest = requestSnap.exists ? { id: requestSnap.id, ...requestSnap.data() } : null;
      procedureAccessCache = { uid: currentUser.uid, expiresAt: Date.now() + PROCEDURE_ACCESS_CACHE_MS, hasAccess: false, request: currentRequest };
      if (!currentRequest) { renderNewRequest(); return; }
      if (currentRequest.status === 'pending') { renderPending(); return; }
      if (currentRequest.status === 'rejected') { renderRequestState('rejected'); return; }
      if (currentRequest.status === 'revoked') { renderRequestState('revoked'); return; }
      renderNewRequest();
    } catch (error) {
      console.error('Mizan procedures access check failed:', error);
      hasAccess = false;
      detailCache.clear();
      procedureAccessCache = { uid: currentUser.uid, expiresAt: 0, hasAccess: false, request: null };
      renderRequestState('error');
    }
  }

  async function submitRequest(event) {
    event.preventDefault();
    if (busy) return;
    const user = window.publicAuth?.user;
    const db = window.publicAuth?.firestore;
    if (!user) { window.publicAuth?.requireAuth(() => open()); return; }
    if (!db) { setMessage('خدمة حفظ الطلب غير متاحة حالياً. حاول لاحقاً.', true); return; }
    const reasonInput = root.querySelector('#procedures-request-reason');
    const reason = String(reasonInput?.value || '').trim();
    if (reason.length < 10) { setMessage('يرجى توضيح سبب الطلب بعشر كلمات/محارف على الأقل.', true); reasonInput?.focus(); return; }
    const button = root.querySelector('#procedures-submit-request');
    busy = true;
    if (button) { button.disabled = true; button.textContent = 'جارٍ إرسال الطلب...'; }
    try {
      const ref = db.collection(collectionNames.requests).doc(user.uid);
      const now = firebase.firestore.FieldValue.serverTimestamp();
      const payload = {
        uid: user.uid,
        displayName: String(user.displayName || user.email || 'مستخدم ميزان').slice(0, 120),
        email: String(user.email || '').slice(0, 254),
        reason: reason.slice(0, 1000),
        status: 'pending',
        updatedAt: now
      };
      if (currentRequest) {
        if (!['rejected', 'revoked'].includes(currentRequest.status)) {
          setMessage('لديك طلب سابق؛ لا يمكن إرسال طلب مكرر.', true);
          return;
        }
        await ref.update(payload);
      } else {
        payload.createdAt = now;
        await ref.set(payload);
      }
      currentRequest = { ...payload, status: 'pending' };
      procedureAccessCache = { uid: user.uid, expiresAt: Date.now() + PROCEDURE_ACCESS_CACHE_MS, hasAccess: false, request: currentRequest };
      renderPending();
      setMessage('تم إرسال طلبك إلى الإدارة بنجاح.', false);
    } catch (error) {
      console.error('Mizan procedures request failed:', error);
      setMessage('تعذر إرسال الطلب. تحقق من قواعد Firestore المنشورة ثم أعد المحاولة.', true);
    } finally {
      busy = false;
      const submit = root.querySelector('#procedures-submit-request');
      if (submit) submit.disabled = false;
    }
  }


  async function restoreHistoryState(historyState) {
    if (!root) ensureSection();
    if (!hasAccess || !currentUser) { await refreshAccess(); return; }
    const level = historyState?.proceduresLevel || 'catalog';
    restoringProcedureHistory = true;
    try {
      if (!root.querySelector('#procedures-category-grid')) renderCatalog();
      if (level === 'overview') {
        activeProcedureCategory = null; activeProcedureDetail = null; renderGeneralClaimOverview();
      } else if (level === 'detail' && historyState.procedureId) {
        const categoryId = historyState.procedureCategoryId || titles.find(item => item.id === historyState.procedureId)?.category || null;
        if (categoryId) renderProcedureCategoryResults(categoryId, false);
        activeProcedureDetail = historyState.procedureId;
        await openDetail(historyState.procedureId, true);
      } else if (level === 'category' && historyState.procedureCategoryId) {
        renderProcedureCategoryResults(historyState.procedureCategoryId, false);
      } else {
        activeProcedureCategory = null; activeProcedureDetail = null; renderCatalog();
      }
    } finally { restoringProcedureHistory = false; }
  }

  async function open(pushState = true) {
    ensureSection();
    if (!root.querySelector('.procedures-shell')) renderIntro();
    if (pushState) window.app?.navigateTo('procedures');
    else window.app?.navigateTo('procedures', {}, false);
    await refreshAccess();
  }

  function init() {
    ensureSection();
    if (!root.querySelector('.procedures-shell')) renderIntro();
    window.addEventListener('public-auth-state-changed', () => {
      if (root?.classList.contains('active')) refreshAccess(true);
    });
    window.addEventListener('firebase-admin-state-changed', () => {
      if (root?.classList.contains('active')) refreshAccess(true);
    });
    window.procedures = { open, refreshAccess, restoreHistoryState, loadSearchIndex: loadTitleIndex };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
