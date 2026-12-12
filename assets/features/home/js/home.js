/* الصفحة الرئيسية: طبقة تنقل مستقلة عن محرك الاختبارات. */
(function () {
  'use strict';

  function showNotice(title, text) {
    let box = document.getElementById('home-notice');
    if (!box) {
      box = document.createElement('div');
      box.id = 'home-notice';
      box.className = 'home-notice';
      document.body.appendChild(box);
    }
    box.innerHTML = '<strong>' + title + '</strong><span>' + text + '</span>';
    box.classList.add('is-visible');
    clearTimeout(box._timer);
    box._timer = setTimeout(() => box.classList.remove('is-visible'), 2600);
  }

  function runWithLoading(label, task) {
    const execute = () => Promise.resolve().then(task);
    return window.MizanLoading?.track(execute, { label }) || execute();
  }

  let mizanPulpitLoadPromise = null;

  function loadMizanPulpit() {
    if (window.mizanPulpit && typeof window.mizanPulpit.open === 'function') return Promise.resolve(window.mizanPulpit);
    if (mizanPulpitLoadPromise) return mizanPulpitLoadPromise;
    // mizan-pulpit.css is loaded once by index.html; this loader owns JavaScript only.
    mizanPulpitLoadPromise = new Promise((resolve, reject) => {
      // index.html loads this module before home.js. If its API is still absent
      // when the user requests the forum, the initial load did not initialize;
      // retry once rather than waiting for an already-fired load/error event.
      document.querySelector('script[data-mizan-pulpit-loader]')?.remove();
      const script = document.createElement('script');
      script.src = 'assets/features/forum/js/mizan-pulpit.js?v=2.0';
      script.dataset.mizanPulpitLoader = '1';
      script.onload = () => resolve(window.mizanPulpit);
      script.onerror = () => reject(new Error('تعذر تحميل منبر ميزان'));
      document.body.appendChild(script);
    }).catch(error => { mizanPulpitLoadPromise = null; throw error; });
    return mizanPulpitLoadPromise;
  }

  window.loadMizanPulpit = loadMizanPulpit;

  function run(action) {
    if (action === 'books') {
      if (window.app && typeof window.app.navigateTo === 'function') window.app.navigateTo('books');
      return;
    }
    if (action === 'documents') {
      if (window.app && typeof window.app.navigateTo === 'function') window.app.navigateTo('documents');
      return;
    }
    if (action === 'services') {
      if (window.app && typeof window.app.navigateTo === 'function') window.app.navigateTo('services');
      return;
    }
    if (action === 'dashboard') {
      if (window.studentDashboard) window.studentDashboard.open('exam-dashboard');
      else showNotice('لوحة الاختبارات', 'جارٍ تجهيز حساب الطالب، حاول مرة أخرى.');
      return;
    }
    if (action === 'leaderboard') {
      if (!window.publicAuth || !window.publicAuth.user) {
        window.publicAuth && window.publicAuth.openLogin();
        return;
      }
      if (window.app) window.app.navigateTo('student-dashboard', { dashboardTarget: 'leaderboard' });
      if (window.studentLeaderboard) window.studentLeaderboard.render();
      return;
    }
    if (action === 'mizan-pulpit') {
      runWithLoading('جارٍ تحميل منبر ميزان...', () => loadMizanPulpit().then(api => api?.open?.()))
        .catch(() => showNotice('منبر ميزان', 'تعذر تحميل المنبر. تحقق من الاتصال ثم أعد المحاولة.'));
      return;
    }
    if (action === 'laws') {
      runWithLoading('جارٍ تحميل القوانين العراقية...', () => loadLaws().then(api => api?.open?.()))
        .catch(() => showNotice('القوانين العراقية', 'تعذر تحميل القسم. تحقق من الاتصال ثم أعد المحاولة.'));
      return;
    }
    if (action === 'judicial') {
      runWithLoading('جارٍ تحميل أرشيف المعهد القضائي...', () => window.judicialInstitute?.open?.())
        .catch(() => showNotice('المعهد القضائي', 'تعذر تحميل القسم. تحقق من الاتصال ثم أعد المحاولة.'));
      return;
    }
    if (action === 'procedures') {
      runWithLoading('جارٍ تحميل الإجراءات القانونية...', () => window.procedures?.open?.())
        .catch(() => showNotice('إجراءات الدعاوى', 'تعذر تحميل القسم. تحقق من الاتصال ثم أعد المحاولة.'));
      return;
    }
    if (action === 'contact') {
      if (window.app && typeof window.app.navigateTo === 'function') window.app.navigateTo('contact');
      return;
    }
    if (action === 'lawyers') {
      runWithLoading('جارٍ تحميل دليل المحامين...', () => loadLawyerDirectory().then(() => window.app?.navigateTo('lawyers')))
        .catch(() => showNotice('دليل المحامين', 'تعذر تحميل الدليل. تحقق من الاتصال ثم أعد المحاولة.'));
      return;
    }
    if (action === 'petitions') {
      runWithLoading('جارٍ تحميل العرائض والطلبات...', () => loadPetitions().then(api => api?.open?.()))
        .catch(() => showNotice('العرائض والطلبات', 'تعذر تحميل القسم. تحقق من الاتصال ثم أعد المحاولة.'));
      return;
    }
    if (action === 'favorites') {
      runWithLoading('جارٍ تحميل المفضلة...', () => loadPetitions().then(api => api?.openFavorites?.()))
        .catch(() => showNotice('المفضلة', 'تعذر تحميل المفضلة. تحقق من الاتصال ثم أعد المحاولة.'));
      return;
    }
  }

  window.MizanHomeActions = { run };

  let lawsLoadPromise = null;
  function loadLaws() {
    if (window.mizanLaws && typeof window.mizanLaws.open === 'function') return Promise.resolve(window.mizanLaws);
    if (lawsLoadPromise) return lawsLoadPromise;
    // laws.css is loaded once by index.html; do not replace its version or inject duplicates.
    lawsLoadPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-mizan-laws-loader]');
      if (existing) {
        existing.addEventListener('load', () => window.mizanLaws ? resolve(window.mizanLaws) : reject(new Error('تعذر تهيئة قسم القوانين')), { once: true });
        existing.addEventListener('error', () => reject(new Error('تعذر تحميل قسم القوانين')), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = 'assets/features/laws/js/laws.js?v=2.0';
      script.dataset.mizanLawsLoader = '1';
      script.onload = () => window.mizanLaws ? resolve(window.mizanLaws) : reject(new Error('تعذر تهيئة قسم القوانين'));
      script.onerror = () => reject(new Error('تعذر تحميل قسم القوانين'));
      document.body.appendChild(script);
    }).catch(error => { lawsLoadPromise = null; throw error; });
    return lawsLoadPromise;
  }
  window.loadMizanLaws = loadLaws;

  function syncVisibility() {
    const home = document.querySelector('.platform-home');
    const books = document.getElementById('books-section');
    if (!home || !books) return;
    // app.js هو المسؤول عن تحديد الشاشة الحالية؛ لا نعيد إظهار الكتب فوق الصفحة الرئيسية.
    if (books.classList.contains('active')) home.style.display = 'none';
    else if (history.state && history.state.view === 'home') home.style.display = '';
  }

  window.app = window.app || {};
  window.app.showHomeNotice = showNotice;

  let lawyerDirectoryLoadPromise = null;
  function loadLawyerDirectory() {
    if (window.lawyerDirectory) return Promise.resolve(window.lawyerDirectory);
    if (lawyerDirectoryLoadPromise) return lawyerDirectoryLoadPromise;
    lawyerDirectoryLoadPromise = new Promise((resolve, reject) => {
      const finish = () => window.lawyerDirectory ? resolve(window.lawyerDirectory) : reject(new Error('تعذر تحميل دليل المحامين'));
      const injectDirectory = () => {
        let directoryStylesheet = document.querySelector('link[data-lawyer-directory-css]');
        if (!directoryStylesheet) {
          directoryStylesheet = document.createElement('link');
          directoryStylesheet.rel = 'stylesheet';
          directoryStylesheet.dataset.lawyerDirectoryCss = '1';
          document.head.appendChild(directoryStylesheet);
        }
        directoryStylesheet.href = 'assets/features/lawyers/css/lawyer-directory.css?v=6.6';
        const existing = document.querySelector('script[data-lawyer-directory]');
        if (existing) {
          existing.addEventListener('load', finish, { once: true });
          existing.addEventListener('error', () => reject(new Error('تعذر تحميل دليل المحامين')), { once: true });
          return;
        }
        const script = document.createElement('script');
        script.src = 'assets/features/lawyers/js/lawyer-directory.js?v=4.6';
        script.dataset.lawyerDirectory = '1';
        script.onload = finish;
        script.onerror = () => reject(new Error('تعذر تحميل دليل المحامين'));
        document.body.appendChild(script);
      };
      const existingStorage = document.querySelector('script[data-lawyer-storage-loader]');
      if (existingStorage) {
        existingStorage.addEventListener('load', injectDirectory, { once: true });
        existingStorage.addEventListener('error', () => reject(new Error('تعذر تحميل خدمات دليل المحامين')), { once: true });
        return;
      }
      const storage = document.createElement('script');
      storage.src = 'https://www.gstatic.com/firebasejs/10.12.5/firebase-storage-compat.js';
      storage.dataset.lawyerStorageLoader = '1';
      storage.onload = injectDirectory;
      storage.onerror = () => reject(new Error('تعذر تحميل خدمات دليل المحامين'));
      document.head.appendChild(storage);
    }).catch(error => {
      lawyerDirectoryLoadPromise = null;
      throw error;
    });
    return lawyerDirectoryLoadPromise;
  }

  window.loadLawyerDirectory = loadLawyerDirectory;

  let petitionsLoadPromise = null;
  function loadPetitions() {
    if (window.petitions && typeof window.petitions.open === 'function') return Promise.resolve(window.petitions);
    if (petitionsLoadPromise) return petitionsLoadPromise;
    // petitions.css is loaded once by index.html; this loader owns JavaScript only.
    petitionsLoadPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-petitions-loader]');
      if (existing) {
        existing.addEventListener('load', () => resolve(window.petitions), { once: true });
        existing.addEventListener('error', () => reject(new Error('تعذر تحميل قسم العرائض والطلبات')), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = 'assets/features/petitions/js/petitions.js?v=3.14';
      script.dataset.petitionsLoader = '1';
      script.onload = () => resolve(window.petitions);
      script.onerror = () => reject(new Error('تعذر تحميل قسم العرائض والطلبات'));
      document.body.appendChild(script);
    }).catch(error => {
      petitionsLoadPromise = null;
      throw error;
    });
    return petitionsLoadPromise;
  }

  window.loadPetitions = loadPetitions;

  function install() {
    syncVisibility();
    const observer = new MutationObserver(syncVisibility);
    document.querySelectorAll('.view-section').forEach(section => observer.observe(section, { attributes: true, attributeFilter: ['class'] }));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();

(function setupFooterLinks(){
  const routes = {about:'about',terms:'terms',privacy:'privacy',disclaimer:'disclaimer',faq:'faq'};
  function installFooter(){
    document.addEventListener('click', event => {
      const link = event.target.closest('[data-footer-action]');
      if(link){
        const view = routes[link.dataset.footerAction];
        if(view && window.app?.navigateTo) window.app.navigateTo(view);
        return;
      }
      if(event.target.closest('[data-footer-back]') && window.app?.navigateTo){
        window.app.navigateTo('home');
      }
    });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installFooter);
  else installFooter();
})();
