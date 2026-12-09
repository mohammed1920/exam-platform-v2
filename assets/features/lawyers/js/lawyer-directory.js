/* دليل المحامين: طلبات الإضافة وعرض ملفات المحامين. */
(function () {
  'use strict';

  // هوية نقابة المحامي لا تُرفع أو تُخزّن داخل Firebase Storage.
  // يرسلها المتقدم يدويًا للأدمن عبر واتساب أو تلغرام.
  const WHATSAPP_NUMBER = '9647738511899';
  const TELEGRAM_USERNAME = 'Mo7m7med';

  const esc = value => String(value ?? '').replace(/[&<>"']/g, m => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'
  }[m]));

  function toWhatsAppNumber(value) {
    let number = String(value ?? '').replace(/\D/g, '');
    if (number.startsWith('00')) number = number.slice(2);
    if (number.startsWith('0')) return '964' + number.slice(1);
    if (number.startsWith('7')) return '964' + number;
    return number;
  }

  function notify(title, message) {
    if (window.app?.showHomeNotice) window.app.showHomeNotice(title, message);
    else alert(title + '\n' + message);
  }

  function buildSection() {
    if (document.getElementById('lawyers-section')) return;
    const main = document.querySelector('main.container');
    if (!main) return;
    const section = document.createElement('section');
    section.id = 'lawyers-section';
    section.className = 'view-section lawyers-section';
    section.innerHTML = `
      <header class="lawyers-hero" aria-labelledby="lawyers-heading">
        <h2 id="lawyers-heading">دليل المحامين</h2>
        <p>محامون في مختلف المحافظات</p>
      </header>
      <div class="lawyers-toolbar">
        <div class="lawyers-search"><i class="fas fa-search" aria-hidden="true"></i><input id="lawyers-search-input" type="search" placeholder="ابحث باسم المحامي أو الاختصاص أو المحافظة..." aria-label="البحث في دليل المحامين"></div>
      </div>
      <nav class="lawyers-regions" id="lawyers-region-filters" aria-label="تصفية المحامين حسب المنطقة">
        <button type="button" class="lawyers-region-chip" data-lawyer-region="all" aria-pressed="true">الكل</button>
        <button type="button" class="lawyers-region-chip" data-lawyer-region="baghdad" aria-pressed="false">بغداد</button>
        <button type="button" class="lawyers-region-chip" data-lawyer-region="central-south" aria-pressed="false">الوسط والجنوب</button>
        <button type="button" class="lawyers-region-chip" data-lawyer-region="north" aria-pressed="false">الشمال والإقليم</button>
      </nav>
      <div id="lawyers-apply-panel" class="lawyer-apply-panel" hidden>
        <div class="lawyer-form-head"><div><span>طلب جديد</span><h3>أرسل بياناتك للمراجعة</h3><p>لن تُنشر البيانات أو بطاقة النقابة قبل مراجعة الأدمن والموافقة عليها.</p></div><button id="lawyer-form-close" type="button" aria-label="إغلاق">×</button></div>
        <div class="lawyer-identity-notice">
          <strong><i class="fas fa-id-card"></i> التحقق من هوية النقابة</strong>
          <span>لا نرفع أو نخزن صورة الهوية داخل المنصة. بعد إرسال الطلب، أرسل صورة بطاقة/هوية نقابة المحامين يدويًا للأدمن عبر واتساب أو تلغرام.</span>
          <div class="lawyer-identity-actions">
            <a class="lawyer-identity-btn whatsapp" href="https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent('السلام عليكم، أريد إرسال هوية نقابة المحامين الخاصة بطلب إضافة ملفي إلى دليل المحامين في المنصة القانونية.')}" target="_blank" rel="noopener noreferrer"><i class="fab fa-whatsapp"></i> إرسال الهوية عبر واتساب</a>
            <a class="lawyer-identity-btn telegram" href="https://t.me/${TELEGRAM_USERNAME}?text=${encodeURIComponent('السلام عليكم، أريد إرسال هوية نقابة المحامين الخاصة بطلب إضافة ملفي إلى دليل المحامين في المنصة القانونية.')}" target="_blank" rel="noopener noreferrer"><i class="fab fa-telegram-plane"></i> إرسال الهوية عبر تلغرام</a>
          </div>
        </div>
        <form id="lawyer-application-form" class="lawyer-form">
          <div class="lawyer-form-grid">
            <label>الاسم الكامل<input name="name" required maxlength="120" autocomplete="name"></label>
            <label>المحافظة<input name="governorate" required maxlength="60"></label>
            <label>القضاء / المنطقة<input name="district" maxlength="100"></label>
            <label>رقم الهاتف<input name="phone" required maxlength="30" inputmode="tel"></label>
            <label>اسم المكتب<input name="office" maxlength="140"></label>
            <label>عنوان المكتب<input name="address" maxlength="220"></label>
            <label class="full">الاختصاصات <input name="specializations" required maxlength="180" placeholder="مثال: مدني، أحوال شخصية، تجاري"></label>
            <label class="full">أوقات الدوام <input name="workingHours" maxlength="180" placeholder="مثال: السبت–الخميس 4م–9م"></label>
            <label class="full">نبذة مختصرة<textarea name="description" rows="4" maxlength="600"></textarea></label>
            <label class="full lawyer-image-upload-field" id="lawyer-image-upload-field" hidden>الصورة الشخصية الجديدة (اختياري)
              <input name="lawyerImage" id="lawyer-profile-image" type="file" accept="image/jpeg,image/png,image/webp">
              <small>تُضغط الصورة تلقائياً بصيغة WebP، ولا تظهر للعامة إلا بعد موافقة الإدارة.</small>
              <span id="lawyer-image-upload-status" class="lawyer-form-status" aria-live="polite"></span>
            </label>
          </div>
          <label class="lawyer-consent"><input name="consent" type="checkbox" required> أقر بأن البيانات تخصني، وأوافق على نشر البيانات العامة فقط في الدليل عند الموافقة على الطلب.</label>
          <button class="lawyers-primary-btn" id="lawyer-submit-btn" type="submit"><i class="fas fa-paper-plane"></i> إرسال الطلب للمراجعة</button>
          <div id="lawyer-form-status" class="lawyer-form-status" aria-live="polite"></div>
        </form>
      </div>
      <div id="lawyers-list" class="lawyers-list" aria-live="polite" aria-busy="true"><div class="lawyers-empty">جاري تجهيز الدليل...</div></div>
      <div id="lawyers-account-area" class="lawyers-account-area">
        <div id="lawyer-my-application" class="lawyer-my-application" hidden></div>
        <button id="lawyer-apply-btn" class="lawyers-primary-btn lawyers-apply-bottom-btn" type="button"><i class="fas fa-user-plus" aria-hidden="true"></i> طلب إضافة محامٍ</button>
      </div>
    `;
    main.appendChild(section);

    const profileSection = document.createElement('section');
    profileSection.id = 'lawyer-profile-section';
    profileSection.className = 'view-section lawyer-profile-section';
    profileSection.innerHTML = `
      <button type="button" class="lawyer-profile-back" id="lawyer-profile-back">
        <i class="fas fa-arrow-right" aria-hidden="true"></i>
        <span>العودة إلى دليل المحامين</span>
      </button>
      <div id="lawyer-details-content"></div>
    `;
    main.appendChild(profileSection);
    document.getElementById('lawyer-profile-back').addEventListener('click', () => {
      if (history.state?.view === 'lawyer-profile') history.back();
      else window.app?.navigateTo('lawyers');
    });

    renderProfilesSkeleton();
    document.getElementById('lawyer-apply-btn').onclick = () => openApplication();
    document.getElementById('lawyer-form-close').onclick = () => closeApplication();
    document.getElementById('lawyer-application-form').addEventListener('submit', submitApplication);
    document.getElementById('lawyers-search-input').addEventListener('input', renderProfiles);
    document.getElementById('lawyers-region-filters').addEventListener('click', event => {
      const chip = event.target.closest('[data-lawyer-region]');
      if (!chip) return;
      activeLawyerRegion = chip.dataset.lawyerRegion || 'all';
      document.querySelectorAll('#lawyers-region-filters [data-lawyer-region]').forEach(item => item.setAttribute('aria-pressed', String(item === chip)));
      activeLawyerId = null;
      renderProfiles();
    });
  }

  function openApplication() {
    if (!window.publicAuth?.user) {
      window.publicAuth?.requireAuth(() => openApplication());
      return;
    }
    document.getElementById('lawyers-apply-panel').hidden = false;
    document.getElementById('lawyer-apply-btn').hidden = true;
    document.getElementById('lawyers-list').hidden = true;
    document.getElementById('lawyers-apply-panel').scrollIntoView({behavior:'smooth', block:'start'});
  }

  function closeApplication() {
    const panel = document.getElementById('lawyers-apply-panel');
    if (panel) panel.hidden = true;
    const btn = document.getElementById('lawyer-apply-btn');
    if (btn) btn.hidden = false;
    const form = document.getElementById('lawyer-application-form');
    const notice = document.querySelector('.lawyer-identity-notice');
    if (form) { form.hidden = false; resetLawyerFormMode(); }
    if (notice) notice.hidden = false;
    const list = document.getElementById('lawyers-list');
    if (list) list.hidden = false;
  }

  function setFormStatus(text, error) {
    const el = document.getElementById('lawyer-form-status');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'lawyer-form-status' + (error ? ' error' : '');
  }

  function applicationStatusLabel(application) {
    const status = String(application?.status || 'pending').toLowerCase();
    if (status === 'approved') return {label:'تم اعتماد الطلب', className:'approved', icon:'fa-circle-check'};
    if (status === 'rejected') return {label:'لم يتم اعتماد الطلب', className:'rejected', icon:'fa-circle-xmark'};
    return {label:'قيد التحقق — بانتظار تأكيد الهوية', className:'pending', icon:'fa-hourglass-half'};
  }

  function fillLawyerForm(data) {
    const form = document.getElementById('lawyer-application-form');
    if (!form) return;
    form.elements.name.value = data?.name || '';
    form.elements.governorate.value = data?.governorate || '';
    form.elements.district.value = data?.district || '';
    form.elements.phone.value = data?.phone || '';
    form.elements.office.value = data?.office || '';
    form.elements.address.value = data?.address || '';
    form.elements.specializations.value = Array.isArray(data?.specializations) ? data.specializations.join('، ') : String(data?.specializations || '');
    form.elements.workingHours.value = data?.workingHours || '';
    form.elements.description.value = data?.description || '';
    form.elements.consent.checked = true;
  }

  function openLawyerEditForm(application, profile, pendingEdit) {
    const panel = document.getElementById('lawyers-apply-panel');
    const list = document.getElementById('lawyers-list');
    const btn = document.getElementById('lawyer-apply-btn');
    const form = document.getElementById('lawyer-application-form');
    if (!panel || !form) return;
    form.dataset.mode = 'edit';
    form.dataset.applicationId = application?.id || '';
    form.dataset.profileId = profile?.id || '';
    panel.querySelector('.lawyer-form-head h3').textContent = 'تعديل بيانات ملفي';
    panel.querySelector('.lawyer-form-head > div > span').textContent = 'تعديل البيانات';
    panel.querySelector('.lawyer-form-head p').textContent = 'يمكنك تعديل بياناتك. لن تظهر التعديلات في الدليل إلا بعد مراجعة الإدارة والموافقة عليها.';
    document.querySelector('.lawyer-identity-notice').hidden = true;
    document.getElementById('lawyer-submit-btn').innerHTML = '<i class="fas fa-paper-plane"></i> إرسال التعديل للمراجعة';
    fillLawyerForm(pendingEdit || profile || application);
    const imageField = document.getElementById('lawyer-image-upload-field');
    if (imageField) imageField.hidden = false;
    const imageInput = document.getElementById('lawyer-profile-image');
    if (imageInput) imageInput.value = '';
    const imageStatus = document.getElementById('lawyer-image-upload-status');
    if (imageStatus) imageStatus.textContent = profile?.logoUrl ? 'الصورة الحالية محفوظة. اختر صورة جديدة إذا رغبت باستبدالها.' : 'يمكنك إضافة صورة شخصية لملفك.';
    panel.hidden = false;
    btn.hidden = true;
    list.hidden = true;
    panel.scrollIntoView({behavior:'smooth', block:'start'});
  }

  function resetLawyerFormMode() {
    const form = document.getElementById('lawyer-application-form');
    const panel = document.getElementById('lawyers-apply-panel');
    if (!form || !panel) return;
    delete form.dataset.mode;
    delete form.dataset.applicationId;
    delete form.dataset.profileId;
    panel.querySelector('.lawyer-form-head h3').textContent = 'أرسل بياناتك للمراجعة';
    panel.querySelector('.lawyer-form-head > div > span').textContent = 'طلب جديد';
    panel.querySelector('.lawyer-form-head p').textContent = 'لن تُنشر البيانات أو بطاقة النقابة قبل مراجعة الأدمن والموافقة عليها.';
    document.querySelector('.lawyer-identity-notice').hidden = false;
    const imageField = document.getElementById('lawyer-image-upload-field');
    if (imageField) imageField.hidden = true;
    const imageInput = document.getElementById('lawyer-profile-image');
    if (imageInput) imageInput.value = '';
    const imageStatus = document.getElementById('lawyer-image-upload-status');
    if (imageStatus) imageStatus.textContent = '';
    document.getElementById('lawyer-submit-btn').innerHTML = '<i class="fas fa-paper-plane"></i> إرسال الطلب للمراجعة';
  }

  async function loadMyApplication() {
    const db = window.publicAuth?.firestore;
    const user = window.publicAuth?.user;
    const box = document.getElementById('lawyer-my-application');
    if (!db || !user || !box) return;
    try {
      const snap = await db.collection('lawyerApplications').where('applicantUid','==',user.uid).get();
      const apps = snap.docs.map(d => ({id:d.id, ...d.data()})).sort((a,b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      const active = apps.find(a => ['pending','approved'].includes(String(a.status || '').toLowerCase()));
      if (!active) { box.hidden = true; return; }
      const state = applicationStatusLabel(active);
      let pendingEdit = null;
      if (String(active.status || '').toLowerCase() === 'approved') {
        try {
          const editSnap = await db.collection('lawyerEditRequests').where('applicantUid','==',user.uid).get();
          pendingEdit = editSnap.docs.map(d => ({id:d.id, ...d.data()})).filter(a => String(a.status || '').toLowerCase() === 'pending').sort((a,b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))[0] || null;
        } catch (editError) {
          console.warn('Lawyer edit request load failed:', editError);
        }
      }
      const profileSnap = String(active.status || '').toLowerCase() === 'approved' ? await db.collection('lawyerProfiles').doc(active.id).get() : null;
      const profile = profileSnap?.exists ? {id:profileSnap.id, ...profileSnap.data()} : active;
      const message = state.className === 'pending'
        ? 'لا تحتاج إلى إعادة إرسال النموذج. إذا لم ترسل هوية نقابة المحامين بعد، أرسلها للإدارة لإكمال التحقق.'
        : (pendingEdit ? 'لديك تعديل مرسل إلى الإدارة وهو الآن قيد المراجعة. ستظهر البيانات الجديدة في الدليل بعد الموافقة.' : 'تم اعتماد ملفك. يمكنك طلب تعديل رقم الهاتف أو العنوان أو أي بيانات أخرى، وسيتم تحديثها بعد مراجعة الإدارة.');
      const editButton = state.className === 'approved' && !pendingEdit
        ? '<button type="button" class="lawyer-my-application-edit" id="lawyer-edit-my-data"><i class="fas fa-pen"></i> تعديل بياناتي</button>'
        : '';
      box.innerHTML = '<div class="lawyer-my-application-head"><i class="fas '+state.icon+'"></i><div><span>ملفك في دليل المحامين</span><h3>'+esc(profile.name || active.name || 'المحامي')+'</h3></div><strong class="'+state.className+'">'+esc(state.label)+'</strong></div><p>'+message+'</p>' + (state.className === 'pending' ? '<div class="lawyer-identity-actions"><a class="lawyer-identity-btn whatsapp" href="https://wa.me/'+WHATSAPP_NUMBER+'?text='+encodeURIComponent('السلام عليكم، أريد إرسال هوية نقابة المحامين الخاصة بطلب إضافة ملفي إلى دليل المحامين في المنصة القانونية.')+'" target="_blank" rel="noopener noreferrer"><i class="fab fa-whatsapp"></i> واتساب</a><a class="lawyer-identity-btn telegram" href="https://t.me/'+TELEGRAM_USERNAME+'?text='+encodeURIComponent('السلام عليكم، أريد إرسال هوية نقابة المحامين الخاصة بطلب إضافة ملفي إلى دليل المحامين في المنصة القانونية.')+'" target="_blank" rel="noopener noreferrer"><i class="fab fa-telegram-plane"></i> تلغرام</a></div>' : '') + editButton;
      box.hidden = false;
      document.getElementById('lawyer-apply-btn').hidden = true;
      document.getElementById('lawyers-apply-panel').hidden = true;
      document.getElementById('lawyer-edit-my-data')?.addEventListener('click', () => openLawyerEditForm(active, profile, pendingEdit?.data || null));
    } catch (error) { console.error('My lawyer application load failed:', error); }
  }
  async function uploadLawyerProfileImage(file) {
    if (!file) return '';
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('اختر صورة JPG أو PNG أو WebP فقط.');
    if (file.size > 8 * 1024 * 1024) throw new Error('حجم الصورة الأصلية يجب ألا يتجاوز 8 ميغابايت.');
    const status = document.getElementById('lawyer-image-upload-status');
    const setStatus = value => { if (status) status.textContent = value; };
    const image = await new Promise((resolve,reject) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('تعذرت قراءة الصورة المختارة.')); };
      img.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(image.width,image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(image.width*scale));
    canvas.height = Math.max(1,Math.round(image.height*scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('تعذر تجهيز الصورة.');
    context.drawImage(image,0,0,canvas.width,canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/webp',0.82));
    if (!blob) throw new Error('تعذر ضغط الصورة بصيغة WebP.');
    setStatus('جارٍ تجهيز صلاحية الرفع الآمن...');
    const user = window.publicAuth?.user;
    const idToken = await user?.getIdToken();
    if (!idToken) throw new Error('انتهت جلسة الدخول. سجّل الدخول مجدداً.');
    const authResponse = await fetch('/api/lawyer-imagekit-auth', {
      method:'POST', headers:{Authorization:'Bearer '+idToken,Accept:'application/json'}
    });
    const authData = await authResponse.json().catch(()=>({}));
    if (!authResponse.ok) throw new Error(authData.error || 'تعذر الحصول على تصريح رفع الصورة.');
    setStatus('جارٍ رفع الصورة...');
    const form = new FormData();
    form.append('file',blob,'lawyer-profile.webp');
    form.append('fileName','profile-'+Date.now()+'.webp');
    form.append('folder',authData.folder);
    form.append('useUniqueFileName','true');
    form.append('token',authData.token);
    form.append('expire',String(authData.expire));
    form.append('signature',authData.signature);
    form.append('publicKey',authData.publicKey);
    const uploadResponse = await fetch('https://upload.imagekit.io/api/v1/files/upload',{method:'POST',body:form});
    const uploadData = await uploadResponse.json().catch(()=>({}));
    if (!uploadResponse.ok || !uploadData.url) throw new Error(uploadData.message || 'فشل رفع الصورة إلى مخزن الصور.');
    setStatus('اكتمل رفع الصورة. ستُنشر بعد موافقة الإدارة على التعديل.');
    return { url:String(uploadData.url), fileId:String(uploadData.fileId || '') };
  }

  async function submitApplication(event) {
    event.preventDefault();
    const user = window.publicAuth?.user;
    const db = window.publicAuth?.firestore;
    if (!user || !db) {
      notify('طلب إضافة محامٍ', 'يجب تسجيل الدخول أولاً.');
      return;
    }

    const form = event.currentTarget;
    const fd = new FormData(form);
    const submit = document.getElementById('lawyer-submit-btn');
    submit.disabled = true;
    setFormStatus('جارٍ حفظ الطلب...');

    try {
      const data = {
        name: String(fd.get('name') || '').trim(),
        governorate: String(fd.get('governorate') || '').trim(),
        district: String(fd.get('district') || '').trim(),
        phone: String(fd.get('phone') || '').trim(),
        office: String(fd.get('office') || '').trim(),
        address: String(fd.get('address') || '').trim(),
        specializations: String(fd.get('specializations') || '').split(/[،,]/).map(v => v.trim()).filter(Boolean).slice(0, 10),
        workingHours: String(fd.get('workingHours') || '').trim(),
        description: String(fd.get('description') || '').trim()
      };

      if (!data.name || !data.governorate || !data.phone || !data.specializations.length || !fd.has('consent')) {
        setFormStatus('يرجى إكمال الاسم والمحافظة ورقم الهاتف والاختصاصات والموافقة المطلوبة.', true);
        return;
      }

      if (form.dataset.mode === 'edit') {
        const applicationId = form.dataset.applicationId;
        const profileId = form.dataset.profileId;
        if (!applicationId || !profileId) throw new Error('بيانات ملف المحامي غير مكتملة.');
        const existing = await db.collection('lawyerEditRequests').where('applicantUid','==',user.uid).get();
        const hasPending = existing.docs.some(d => String(d.data().status || '').toLowerCase() === 'pending');
        if (hasPending) {
          setFormStatus('لديك تعديل قيد المراجعة بالفعل. انتظر قرار الإدارة قبل إرسال تعديل جديد.', true);
          return;
        }
        const selectedImage = document.getElementById('lawyer-profile-image')?.files?.[0];
        if (selectedImage) {
          const uploadedImage = await uploadLawyerProfileImage(selectedImage);
          data.logoUrl = uploadedImage.url;
          if (uploadedImage.fileId) data.logoFileId = uploadedImage.fileId;
        }
        await db.collection('lawyerEditRequests').add({
          applicantUid: user.uid,
          applicantEmail: user.email || null,
          applicationId,
          profileId,
          data,
          status: 'pending',
          createdAt: firebase.firestore.FieldValue.serverTimestamp(),
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        form.reset();
        resetLawyerFormMode();
        await loadMyApplication();
        setFormStatus('');
        document.getElementById('lawyer-my-application')?.scrollIntoView({behavior:'smooth', block:'start'});
        return;
      }

      const ref = db.collection('lawyerApplications').doc();
      const applicationId = ref.id;
      await ref.set({
        id: applicationId,
        applicantUid: user.uid,
        applicantEmail: user.email || null,
        ...data,
        identityVerification: 'external_whatsapp_or_telegram',
        status: 'pending',
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });

      form.reset();
      await loadMyApplication();
      document.getElementById('lawyers-apply-panel').scrollIntoView({behavior:'smooth', block:'start'});
    } catch (error) {
      console.error('Lawyer application failed:', error);
      setFormStatus('تعذر حفظ العملية. تحقق من اتصالك وحاول مرة أخرى.', true);
    } finally {
      submit.disabled = false;
    }
  }

  let profiles = [];
  let profilesLoaded = false;
  let profilesRequest = null;

  function renderProfilesSkeleton(count = 1) {
    const list = document.getElementById('lawyers-list');
    if (!list) return;
    list.setAttribute('aria-busy', 'true');
    list.innerHTML = Array.from({length: count}, () => `
      <div class="lawyer-skeleton-card" aria-hidden="true">
        <div class="lawyer-skeleton-icon"></div>
        <div class="lawyer-skeleton-main">
          <span class="lawyer-skeleton-line title"></span>
          <span class="lawyer-skeleton-line medium"></span>
          <span class="lawyer-skeleton-line short"></span>
        </div>
        <div class="lawyer-skeleton-actions">
          <span class="lawyer-skeleton-action"></span>
          <span class="lawyer-skeleton-action"></span>
        </div>
      </div>
    `).join('');
  }

  function finishProfilesLoading() {
    document.getElementById('lawyers-list')?.removeAttribute('aria-busy');
  }

  async function loadProfiles(options = {}) {
    buildSection();
    const list = document.getElementById('lawyers-list');
    if (!list) return;

    // عرض القائمة المحفوظة فوراً عند الرجوع إلى الدليل.
    if (profilesLoaded && !options.force) {
      renderProfiles();
      loadMyApplication().catch(error => console.warn('Lawyer application refresh failed:', error));
      return;
    }

    // مشاركة الطلب الجاري بدلاً من تكرار طلب Firestore.
    if (profilesRequest) return profilesRequest;

    // عند التحديث نُبقي النتائج السابقة ظاهرة، والهيكل يظهر في أول تحميل فقط.
    if (!profiles.length) renderProfilesSkeleton();

    profilesRequest = (async () => {
      const db = window.publicAuth?.firestore;
      if (!db) {
        if (!profiles.length) {
          list.innerHTML = '<div class="lawyers-empty"><i class="fas fa-triangle-exclamation"></i><strong>تعذر الاتصال بقاعدة البيانات</strong><span>تحقق من الاتصال ثم حاول مرة أخرى.</span><button type="button" class="lawyers-retry-btn" id="lawyers-retry-btn">إعادة المحاولة</button></div>';
          document.getElementById('lawyers-retry-btn')?.addEventListener('click', () => loadProfiles({force:true}));
        }
        return;
      }

      // بيانات الدليل العامة لا تنتظر تحميل طلب المستخدم الشخصي.
      const applicationPromise = loadMyApplication().catch(error => {
        console.warn('Lawyer application load failed:', error);
      });

      try {
        const snap = await db.collection('lawyerProfiles').where('published','==',true).get();
        profiles = snap.docs.map(d => ({id:d.id, ...d.data()}));
        profilesLoaded = true;
        renderProfiles();
      } catch (error) {
        console.error('Lawyer profiles load failed:', error);
        if (!profiles.length) {
          list.innerHTML = '<div class="lawyers-empty"><i class="fas fa-triangle-exclamation"></i><strong>تعذر تحميل الدليل حالياً</strong><span>تحقق من اتصالك ثم حاول مرة أخرى.</span><button type="button" class="lawyers-retry-btn" id="lawyers-retry-btn">إعادة المحاولة</button></div>';
          document.getElementById('lawyers-retry-btn')?.addEventListener('click', () => loadProfiles({force:true}));
        } else {
          renderProfiles();
        }
      }

      await applicationPromise;
    })().finally(() => {
      profilesRequest = null;
      finishProfilesLoading();
    });

    return profilesRequest;
  }

  let activeLawyerId = null;
  let activeLawyerRegion = 'all';
  let lastLawyerCarouselWidth = 0;
  const lawyerRegions = {
    baghdad: ['بغداد'],
    'central-south': ['البصرة','ذي قار','ميسان','المثنى','القادسية','الديوانية','النجف','كربلاء','واسط','بابل'],
    north: ['نينوى','الموصل','كركوك','صلاح الدين','الانبار','الأنبار','اربيل','أربيل','السليمانية','دهوك','حلبجة']
  };
  function normalizeLawyerText(value) {
    return String(value || '').trim().toLowerCase().replace(/[\u064B-\u065F\u0670]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
  }
  function lawyerMatchesRegion(profile) {
    if (activeLawyerRegion === 'all') return true;
    const governorate = normalizeLawyerText(profile.governorate);
    return (lawyerRegions[activeLawyerRegion] || []).some(name => normalizeLawyerText(name) === governorate || governorate.includes(normalizeLawyerText(name)));
  }
  function safeLawyerImageUrl(value) {
    const raw=String(value||'').trim(); if(!raw)return '';
    try { const url=new URL(raw,window.location.href); return url.protocol==='https:'||url.origin===window.location.origin?url.href:''; } catch(_){return '';}
  }
  function lawyerInitials(name) {
    return String(name||'م').trim().split(/\s+/).filter(Boolean).slice(0,2).map(word=>Array.from(word)[0]||'').join('')||'م';
  }
  function renderLawyerCard(profile,index,offset) {
    const imageUrl=safeLawyerImageUrl(profile.logoUrl), initials=esc(lawyerInitials(profile.name));
    const active=offset===0;
    return '<article class="lawyer-card '+(active?'is-active':'is-side')+'" data-lawyer-card data-profile-index="'+index+'" data-offset="'+offset+'" tabindex="0" role="button" aria-label="اختيار '+esc(profile.name)+'" aria-current="'+(active?'true':'false')+'">'+
      '<div class="lawyer-card-photo">'+(imageUrl?'<img src="'+esc(imageUrl)+'" alt="صورة المحامي '+esc(profile.name)+'" loading="'+(active?'eager':'lazy')+'" decoding="async" referrerpolicy="no-referrer">':'')+
      '<div class="lawyer-card-photo-fallback"'+(imageUrl?' hidden':'')+' aria-hidden="true">'+initials+'</div></div>'+
      '<div class="lawyer-card-content"><h3>'+esc(profile.name||'المحامي')+'</h3></div></article>';
  }
  function renderSelectedLawyerInfo(profile) {
    if (!profile) return '';
    const location=[profile.governorate,profile.district].filter(Boolean).join('، ');
    const phone=String(profile.phone||'').trim(), whatsapp=toWhatsAppNumber(phone);
    const hasPhone=Boolean(phone), hasWhatsapp=Boolean(whatsapp&&whatsapp.length>=10);
    const address=profile.address||location||'غير محدد';
    const specialties=Array.isArray(profile.specializations)?profile.specializations.filter(Boolean).join('، '):String(profile.specializations||'');
    const hours=profile.workingHours||'يرجى التواصل للاستفسار';
    const row=(icon,label,value)=>'<div class="lawyer-info-row"><span class="lawyer-info-icon"><i class="fas '+icon+'" aria-hidden="true"></i></span><div class="lawyer-info-copy"><span>'+label+'</span><strong>'+esc(value)+'</strong></div></div>';
    const disabled=(icon,label)=>'<span class="lawyer-info-action is-disabled" aria-disabled="true"><i class="fas '+icon+'" aria-hidden="true"></i> '+label+'</span>';
    return '<section class="lawyer-info-panel" aria-label="معلومات المحامي">'+
      row('fa-location-dot','العنوان',address)+
      '<div class="lawyer-info-bottom">'+
      row('fa-briefcase','الاختصاص',specialties||'غير محدد')+
      row('fa-clock','ساعات الدوام',hours)+
      '</div></section>'+
      '<div class="lawyer-info-actions" aria-label="وسائل التواصل والإجراءات">'+
      (hasPhone?'<a class="lawyer-info-action primary" href="tel:'+esc(phone)+'" data-lawyer-call><i class="fas fa-phone" aria-hidden="true"></i> اتصال</a>':disabled('fa-phone','اتصال'))+
      (hasWhatsapp?'<a class="lawyer-info-action whatsapp" href="https://wa.me/'+esc(whatsapp)+'" target="_blank" rel="noopener noreferrer" data-lawyer-whatsapp><i class="fab fa-whatsapp" aria-hidden="true"></i> واتساب</a>':disabled('fa-whatsapp','واتساب'))+
      '<button type="button" class="lawyer-info-action" data-lawyer-action="details"><i class="fas fa-arrow-left" aria-hidden="true"></i> التفاصيل</button>'+
      '</div>';
  }

  function renderProfiles() {
    const list=document.getElementById('lawyers-list'); if(!list)return;
    const q=normalizeLawyerText(document.getElementById('lawyers-search-input')?.value||'');
    const rows=profiles.filter(p=>normalizeLawyerText([p.name,p.governorate,p.district,p.office,p.address,(p.specializations||[]).join(' ')].join(' ')).includes(q)&&lawyerMatchesRegion(p));
    if(!rows.length){activeLawyerId=null;list.innerHTML='<div class="lawyers-empty"><i class="fas fa-user-tie"></i><strong>لا توجد نتائج مطابقة</strong><span>جرّب تغيير المحافظة أو كلمات البحث. تظهر هنا الملفات التي اعتمدتها الإدارة ونشرتها.</span></div>';return;}
    let activeIndex=rows.findIndex(p=>p.id===activeLawyerId);if(activeIndex<0)activeIndex=0;
    activeLawyerId=rows[activeIndex].id;
    const selected=rows[activeIndex],cards=[];
    [-1,0,1].forEach(offset=>{if(rows.length===1&&offset!==0)return;const index=(activeIndex+offset+rows.length)%rows.length;if(cards.some(card=>card.id===rows[index].id))return;cards.push({id:rows[index].id,html:renderLawyerCard(rows[index],index,offset)});});
    list.innerHTML='<div class="lawyer-carousel-viewport" aria-label="استعراض المحامين"><div class="lawyer-carousel-stage">'+cards.map(card=>card.html).join('')+'</div></div>'+
      '<div class="lawyer-carousel-controls"><button type="button" class="lawyer-carousel-arrow" data-lawyer-prev aria-label="المحامي السابق"><i class="fas fa-chevron-right" aria-hidden="true"></i></button>'+
      '<span class="lawyer-carousel-position" aria-live="polite">'+String(activeIndex+1).padStart(2,'0')+' <span>/</span> '+String(rows.length).padStart(2,'0')+'</span>'+
      '<button type="button" class="lawyer-carousel-arrow" data-lawyer-next aria-label="المحامي التالي"><i class="fas fa-chevron-left" aria-hidden="true"></i></button></div>'+
      '<p class="lawyer-carousel-hint">اسحب البطاقات أو استخدم الأسهم لاستعراض المحامين</p>'+renderSelectedLawyerInfo(selected)+
      '';
    const stage=list.querySelector('.lawyer-carousel-stage'),mobile=window.matchMedia('(max-width: 700px)').matches;
    const stageWidth=stage.clientWidth||list.clientWidth;
    const shift=stageWidth*(mobile?0.095:0.14);
    lastLawyerCarouselWidth=list.clientWidth||lastLawyerCarouselWidth;
    stage.querySelectorAll('[data-lawyer-card]').forEach(card=>{
      const offset=Number(card.dataset.offset)||0,distance=Math.abs(offset),img=card.querySelector('.lawyer-card-photo img');
      if(img)img.addEventListener('error',()=>{img.hidden=true;const fallback=card.querySelector('.lawyer-card-photo-fallback');if(fallback)fallback.hidden=false;},{once:true});
      card.style.width=(distance===0?52:82)+'%';
      card.style.zIndex=String(distance===0?10:5);
      card.style.opacity=distance===0?'1':'.96';
      card.style.visibility='visible';
      card.style.pointerEvents='auto';
      card.style.transform='translateX(calc(-50% + '+offset*shift+'px)) translateZ('+(-distance*36)+'px) rotateY('+(offset*-12)+'deg) scale('+(distance===0?1:.94)+')';
      card.tabIndex=0;
      card.addEventListener('click',event=>{
        if(event.target.closest('a,button'))return;
        const chosen=rows[Number(card.dataset.profileIndex)];
        if(chosen&&chosen.id!==activeLawyerId){activeLawyerId=chosen.id;renderProfiles();}
      });
    });
    list.onclick=event=>{
      const prev=event.target.closest('[data-lawyer-prev]'),next=event.target.closest('[data-lawyer-next]');
      if(prev||next){const current=rows.findIndex(p=>p.id===activeLawyerId);activeLawyerId=rows[(current+(next?1:rows.length-1))%rows.length].id;renderProfiles();return;}
      if(event.target.closest('a[data-lawyer-call],a[data-lawyer-whatsapp]'))return;
      if(event.target.closest('[data-lawyer-action="details"]')){event.preventDefault();openLawyerDetails(selected);return;}
    };
    list.onkeydown=event=>{
      if(event.target.closest('input,textarea,select,button,a'))return;
      if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();const current=rows.findIndex(p=>p.id===activeLawyerId);activeLawyerId=rows[(current+(event.key==='ArrowLeft'?1:rows.length-1))%rows.length].id;renderProfiles();}
      else if(event.key==='Enter'||event.key===' '){const card=event.target.closest('[data-lawyer-card]');if(card){event.preventDefault();const chosen=rows[Number(card.dataset.profileIndex)];if(chosen&&chosen.id!==activeLawyerId){activeLawyerId=chosen.id;renderProfiles();}}}
    };
    let pointerStart=null,touchStart=null,touchMoved=false;
    const moveBySwipe=dx=>{
      if(Math.abs(dx)<35)return;
      const current=rows.findIndex(p=>p.id===activeLawyerId);
      activeLawyerId=rows[(current+(dx<0?1:rows.length-1))%rows.length].id;
      renderProfiles();
    };
    stage.addEventListener('pointerdown',event=>{
      if(event.pointerType!=='mouse'||event.button!==0||event.target.closest('button,a'))return;
      pointerStart={id:event.pointerId,x:event.clientX,y:event.clientY};
    });
    stage.addEventListener('pointerup',event=>{
      if(!pointerStart||pointerStart.id!==event.pointerId)return;
      const dx=event.clientX-pointerStart.x,dy=event.clientY-pointerStart.y;
      pointerStart=null;
      if(Math.abs(dx)<35||Math.abs(dx)<Math.abs(dy)*1.15)return;
      moveBySwipe(dx);
    });
    stage.addEventListener('pointercancel',()=>{pointerStart=null;});
    stage.addEventListener('touchstart',event=>{
      if(event.touches.length!==1)return;
      touchStart={x:event.touches[0].clientX,y:event.touches[0].clientY};
      touchMoved=false;
    },{passive:true});
    stage.addEventListener('touchmove',event=>{
      if(!touchStart||!event.touches.length)return;
      const dx=event.touches[0].clientX-touchStart.x,dy=event.touches[0].clientY-touchStart.y;
      if(Math.abs(dx)>10&&Math.abs(dx)>Math.abs(dy)*1.1){touchMoved=true;if(event.cancelable)event.preventDefault();}
    },{passive:false});
    stage.addEventListener('touchend',event=>{
      if(!touchStart||!event.changedTouches.length)return;
      const dx=event.changedTouches[0].clientX-touchStart.x,dy=event.changedTouches[0].clientY-touchStart.y;
      const shouldMove=touchMoved&&Math.abs(dx)>35&&Math.abs(dx)>Math.abs(dy)*1.15;
      touchStart=null;touchMoved=false;
      if(shouldMove)moveBySwipe(dx);
    },{passive:true});
    stage.addEventListener('touchcancel',()=>{touchStart=null;touchMoved=false;},{passive:true});
  }

  function renderLawyerProfile(profile) {
    if (!profile) return false;
    const content = document.getElementById('lawyer-details-content');
    if (!content) return false;
    const location = [profile.governorate, profile.district].filter(Boolean).join(' — ');
    const specializations = Array.isArray(profile.specializations) ? profile.specializations : [];
    const profileImage = safeLawyerImageUrl(profile.logoUrl);
    const profilePhoto = profileImage ? '<img src="' + esc(profileImage) + '" alt="صورة أو شعار ' + esc(profile.name || 'المحامي') + '" loading="eager" decoding="async" referrerpolicy="no-referrer">' : '<span aria-hidden="true">' + esc(lawyerInitials(profile.name)) + '</span>';
    content.innerHTML = `
      <div class="lawyer-details-head">
        <div class="lawyer-details-photo">${profilePhoto}</div>
        <div><span>ملف المحامي</span><h2 id="lawyer-details-title">${esc(profile.name || 'المحامي')}</h2></div>
      </div>
      <div class="lawyer-details-grid">
        ${location ? '<div class="lawyer-detail-item"><span>الموقع</span><strong><i class="fas fa-location-dot"></i> '+esc(location)+'</strong></div>' : ''}
        ${profile.office ? '<div class="lawyer-detail-item"><span>اسم المكتب</span><strong><i class="fas fa-building"></i> '+esc(profile.office)+'</strong></div>' : ''}
        ${profile.address ? '<div class="lawyer-detail-item full"><span>عنوان المكتب</span><strong><i class="fas fa-map-pin"></i> '+esc(profile.address)+'</strong></div>' : ''}
        ${profile.phone ? '<div class="lawyer-detail-item"><span>رقم الهاتف</span><strong><i class="fas fa-phone"></i> '+esc(profile.phone)+'</strong></div>' : ''}
        ${profile.workingHours ? '<div class="lawyer-detail-item"><span>أوقات الدوام</span><strong><i class="fas fa-clock"></i> '+esc(profile.workingHours)+'</strong></div>' : ''}
      </div>
      ${specializations.length ? '<div class="lawyer-details-section"><span>الاختصاصات</span><div class="lawyer-tags lawyer-details-tags">'+specializations.map(s=>'<span>'+esc(s)+'</span>').join('')+'</div></div>' : ''}
      ${profile.description ? '<div class="lawyer-details-section"><span>نبذة عن المحامي</span><p>'+esc(profile.description)+'</p></div>' : ''}
      <div class="lawyer-details-actions">
        ${profile.phone ? '<a href="tel:'+esc(profile.phone)+'"><i class="fas fa-phone"></i> الاتصال بالمحامي</a>' : ''}
      </div>`;
    const detailImage = content.querySelector('.lawyer-details-photo img');
    if (detailImage) detailImage.addEventListener('error', () => {
      const photo = detailImage.parentElement;
      detailImage.remove();
      photo.innerHTML = '<span aria-hidden="true">' + esc(lawyerInitials(profile.name)) + '</span>';
    }, {once:true});
    return true;
  }

  function openLawyerDetails(profile) {
    if (!renderLawyerProfile(profile)) return;
    window.app?.navigateTo('lawyer-profile', {lawyerId:profile.id, lawyerReturnScrollY:window.scrollY});
  }

  function restoreLawyerProfile(lawyerId) {
    const profile = profiles.find(item => item.id === lawyerId);
    if (profile) {
      renderLawyerProfile(profile);
      return;
    }
    loadProfiles().then(() => {
      const restored = profiles.find(item => item.id === lawyerId);
      if (restored) renderLawyerProfile(restored);
      else window.app?.navigateTo('lawyers', {}, false);
    }).catch(() => window.app?.navigateTo('lawyers', {}, false));
  }

  function install() {
    buildSection();
    window.addEventListener('resize', () => {
      const section = document.getElementById('lawyers-section');
      const list = document.getElementById('lawyers-list');
      if (!profilesLoaded || !section?.classList.contains('active') || !list) return;
      const width = list.clientWidth;
      if (Math.abs(width - lastLawyerCarouselWidth) < 32) return;
      lastLawyerCarouselWidth = width;
      renderProfiles();
    }, {passive:true});
    window.addEventListener('public-auth-state-changed', () => {});
    if (window.publicAuth?.whenReady) window.publicAuth.whenReady().then(loadProfiles);
    else loadProfiles();
  }

  window.lawyerDirectory = { load: loadProfiles, openApplication, restoreProfile: restoreLawyerProfile, loadSearchProfiles: async () => { await loadProfiles(); return profiles; }, openProfile: id => openLawyerDetails(profiles.find(profile => profile.id === id)) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();