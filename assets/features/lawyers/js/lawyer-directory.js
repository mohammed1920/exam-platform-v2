/* دليل المحامين: طلبات الإضافة وعرض ملفات المحامين. */
(function () {
  'use strict';

  // هوية نقابة المحامي لا تُرفع أو تُخزّن داخل Firebase Storage.
  // يرسلها المتقدم يدويًا للأدمن عبر واتساب أو تلغرام.
  const WHATSAPP_NUMBER = '9647738511899';
  const TELEGRAM_USERNAME = 'Mo7m7med';
  const DEFAULT_LAWYER_IMAGE = 'assets/features/lawyers/images/default-lawyer.webp';
  const CAROUSEL_CONFIG = Object.freeze({
    W_MIN:168,W_MAX:340,WIDTH_RATIO:0.56,ASPECT:1.34,STAGE_EXTRA:40,CARD_TOP:8,
    NEAR_OFFSET:0.62,FAR_OFFSET:0.26,NEAR_DEPTH:0.38,FAR_DEPTH:0.28,ROTATION_DEG:36,
    SCALE_DROP:0.055,MAX_SCALE_DISTANCE:2.5,OPACITY_FALLOFF:1.1,FADE_EXTRA:0.3,MAX_PER_SIDE:3,
    PERSPECTIVE_FACTOR:5.2,MAX_SIDE_OVERLAP:0.40,
    LANDSCAPE_MAX_HEIGHT:520,DRAG_STEP:0.62,DRAG_INERTIA_MS:180,DRAG_START_RATIO:0.08,DRAG_AXIS_RATIO:1.15,WHEEL_DEBOUNCE_MS:240,WHEEL_THRESHOLD:2,CLICK_SUPPRESS_MS:350,NAV_BOTTOM_TOLERANCE:4,SHADE_STEP:0.17,SHADE_MAX:0.34,TRANSFORM_MS:420,OPACITY_MS:260,IMAGE_FADE_MS:220,
    MIN_TOUCH_TARGET:44,IMAGE_WIDTHS:[360,540,720],IMAGE_QUALITY:82
  });
  let carouselResizeObserver=null,carouselRows=[],carouselActiveIndex=0,carouselStage=null,carouselViewport=null;
  let carouselFrame=0,carouselWheelTimer=0,carouselWheelDelta=0,suppressCarouselClickUntil=0,carouselMetrics=null,svhProbe=null;
  const reducedMotionQuery=window.matchMedia('(prefers-reduced-motion: reduce)');
  const LAWYER_CROP_CONFIG=Object.freeze({WIDTH:900,HEIGHT:1098,MAX_ZOOM:3,MIN_ZOOM:1,QUALITY:0.84,MAX_SOURCE_BYTES:8*1024*1024});
  const lawyerCropper={image:null,objectUrl:'',zoom:1,offsetX:0,offsetY:0,pointer:null,context:null};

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
      <header class="lawyers-hero mizan-section-hero" aria-labelledby="lawyers-heading">
        <div class="mizan-section-hero-heading"><h2 id="lawyers-heading">دليل المحامين</h2></div>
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
            <div class="full lawyer-image-upload-field" id="lawyer-image-upload-field" hidden><label for="lawyer-profile-image">الصورة الشخصية الجديدة (اختياري)</label>
              <input name="lawyerImage" id="lawyer-profile-image" type="file" accept="image/jpeg,image/png,image/webp">
              <small>اختر الجزء الذي تريد إظهاره داخل البطاقة. اسحب الصورة لتغيير موضعها واستخدم التكبير لضبط الإطار قبل الحفظ.</small>
              <div class="lawyer-image-cropper" id="lawyer-image-cropper" hidden>
                <div class="lawyer-image-crop-frame"><canvas id="lawyer-image-crop-canvas" width="900" height="1098" role="img" aria-label="معاينة قص الصورة بنفس أبعاد بطاقة المحامي"></canvas></div>
                <div class="lawyer-image-crop-tools">
                  <label for="lawyer-image-crop-zoom">التكبير</label>
                  <input id="lawyer-image-crop-zoom" type="range" min="1" max="3" step="0.01" value="1">
                  <button type="button" id="lawyer-image-crop-reset">إعادة توسيط الصورة</button>
                </div>
                <span class="lawyer-image-crop-hint">اسحب الصورة داخل الإطار حتى يظهر الوجه والجزء المناسب. هذه هي النتيجة التي ستظهر في البطاقة.</span>
              </div>
              <span id="lawyer-image-upload-status" class="lawyer-form-status" aria-live="polite"></span>
            </div>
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
    bindLawyerImageCropper();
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
    resetLawyerCropper();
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

  // LAWYER_CROP_EDITOR_V1: preview and uploaded image share the exact same crop.
  function bindLawyerImageCropper() {
    const input=document.getElementById('lawyer-profile-image'),canvas=document.getElementById('lawyer-image-crop-canvas');
    const zoom=document.getElementById('lawyer-image-crop-zoom'),reset=document.getElementById('lawyer-image-crop-reset');
    if(!input||!canvas||!zoom||!reset)return;
    lawyerCropper.context=canvas.getContext('2d');
    input.addEventListener('change',handleLawyerCropFile);
    zoom.addEventListener('input',()=>{
      lawyerCropper.zoom=Math.max(1,Math.min(LAWYER_CROP_CONFIG.MAX_ZOOM,Number(zoom.value)||1));
      drawLawyerCropPreview();
    });
    reset.addEventListener('click',()=>{
      lawyerCropper.zoom=1;lawyerCropper.offsetX=0;lawyerCropper.offsetY=0;zoom.value='1';drawLawyerCropPreview();
    });
    canvas.addEventListener('pointerdown',event=>{
      if(!lawyerCropper.image)return;
      event.preventDefault();lawyerCropper.pointer={id:event.pointerId,x:event.clientX,y:event.clientY};
      canvas.setPointerCapture(event.pointerId);canvas.classList.add('is-dragging');
    });
    canvas.addEventListener('pointermove',event=>{
      if(!lawyerCropper.pointer||lawyerCropper.pointer.id!==event.pointerId)return;
      const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return;
      lawyerCropper.offsetX+=(event.clientX-lawyerCropper.pointer.x)*(canvas.width/rect.width);
      lawyerCropper.offsetY+=(event.clientY-lawyerCropper.pointer.y)*(canvas.height/rect.height);
      lawyerCropper.pointer.x=event.clientX;lawyerCropper.pointer.y=event.clientY;drawLawyerCropPreview();
    });
    const finish=event=>{
      if(!lawyerCropper.pointer||lawyerCropper.pointer.id!==event.pointerId)return;
      lawyerCropper.pointer=null;canvas.classList.remove('is-dragging');
    };
    canvas.addEventListener('pointerup',finish);canvas.addEventListener('pointercancel',finish);
    canvas.addEventListener('lostpointercapture',()=>{lawyerCropper.pointer=null;canvas.classList.remove('is-dragging');});
  }

  async function handleLawyerCropFile(event) {
    const input=event.currentTarget,file=input.files?.[0],cropper=document.getElementById('lawyer-image-cropper');
    if(!file){resetLawyerCropper();return;}
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)){
      input.value='';resetLawyerCropper();setLawyerImageStatus('اختر صورة JPG أو PNG أو WebP فقط.',true);return;
    }
    if(file.size>LAWYER_CROP_CONFIG.MAX_SOURCE_BYTES){
      input.value='';resetLawyerCropper();setLawyerImageStatus('حجم الصورة الأصلية يجب ألا يتجاوز 8 ميغابايت.',true);return;
    }
    setLawyerImageStatus('جارٍ تجهيز معاينة الصورة...');
    const objectUrl=URL.createObjectURL(file);
    try{
      const image=await new Promise((resolve,reject)=>{
        const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(new Error('تعذرت قراءة الصورة المختارة.'));img.src=objectUrl;
      });
      if(lawyerCropper.objectUrl)URL.revokeObjectURL(lawyerCropper.objectUrl);
      lawyerCropper.objectUrl=objectUrl;lawyerCropper.image=image;lawyerCropper.zoom=1;
      lawyerCropper.offsetX=0;lawyerCropper.offsetY=0;lawyerCropper.pointer=null;
      const zoom=document.getElementById('lawyer-image-crop-zoom');if(zoom)zoom.value='1';
      if(cropper)cropper.hidden=false;drawLawyerCropPreview();
      setLawyerImageStatus('حرّك الصورة داخل الإطار واضبط التكبير، ثم أرسل التعديل للمراجعة.');
    }catch(error){
      URL.revokeObjectURL(objectUrl);input.value='';resetLawyerCropper();
      setLawyerImageStatus(error.message||'تعذرت معاينة الصورة.',true);
    }
  }

  function getLawyerCropGeometry() {
    const image=lawyerCropper.image;if(!image)return null;
    const width=LAWYER_CROP_CONFIG.WIDTH,height=LAWYER_CROP_CONFIG.HEIGHT;
    const scale=Math.max(width/image.naturalWidth,height/image.naturalHeight)*lawyerCropper.zoom;
    const drawWidth=image.naturalWidth*scale,drawHeight=image.naturalHeight*scale;
    const maxX=Math.max(0,(drawWidth-width)/2),maxY=Math.max(0,(drawHeight-height)/2);
    lawyerCropper.offsetX=Math.max(-maxX,Math.min(maxX,lawyerCropper.offsetX));
    lawyerCropper.offsetY=Math.max(-maxY,Math.min(maxY,lawyerCropper.offsetY));
    const drawX=(width-drawWidth)/2+lawyerCropper.offsetX,drawY=(height-drawHeight)/2+lawyerCropper.offsetY;
    return {sx:Math.max(0,Math.min(image.naturalWidth,(-drawX)/scale)),sy:Math.max(0,Math.min(image.naturalHeight,(-drawY)/scale)),sw:width/scale,sh:height/scale,maxX,maxY};
  }

  function drawLawyerCropPreview() {
    const image=lawyerCropper.image,context=lawyerCropper.context;if(!image||!context)return;
    const geometry=getLawyerCropGeometry();if(!geometry)return;
    context.clearRect(0,0,LAWYER_CROP_CONFIG.WIDTH,LAWYER_CROP_CONFIG.HEIGHT);
    context.imageSmoothingEnabled=true;context.imageSmoothingQuality='high';
    context.drawImage(image,geometry.sx,geometry.sy,geometry.sw,geometry.sh,0,0,LAWYER_CROP_CONFIG.WIDTH,LAWYER_CROP_CONFIG.HEIGHT);
  }

  function getLawyerCropMetadata() {
    const geometry=getLawyerCropGeometry();if(!geometry)return null;
    return {version:1,aspect:1/1.22,zoom:Number(lawyerCropper.zoom.toFixed(3)),
      offsetX:geometry.maxX?Number((lawyerCropper.offsetX/geometry.maxX).toFixed(4)):0,
      offsetY:geometry.maxY?Number((lawyerCropper.offsetY/geometry.maxY).toFixed(4)):0};
  }

  function setLawyerImageStatus(message,error=false) {
    const status=document.getElementById('lawyer-image-upload-status');
    if(status){status.textContent=message||'';status.classList.toggle('error',Boolean(error));}
  }

  function resetLawyerCropper() {
    lawyerCropper.image=null;lawyerCropper.pointer=null;lawyerCropper.zoom=1;lawyerCropper.offsetX=0;lawyerCropper.offsetY=0;
    if(lawyerCropper.objectUrl){URL.revokeObjectURL(lawyerCropper.objectUrl);lawyerCropper.objectUrl='';}
    const cropper=document.getElementById('lawyer-image-cropper');if(cropper)cropper.hidden=true;
    const canvas=document.getElementById('lawyer-image-crop-canvas');
    if(canvas){canvas.classList.remove('is-dragging');lawyerCropper.context?.clearRect(0,0,canvas.width,canvas.height);}
    const zoom=document.getElementById('lawyer-image-crop-zoom');if(zoom)zoom.value='1';
  }

  async function uploadLawyerProfileImage(file) {
    if(!file)return null;
    if(!lawyerCropper.image)throw new Error('اختر الصورة واضبط موضعها داخل إطار البطاقة أولاً.');
    const geometry=getLawyerCropGeometry(),canvas=document.getElementById('lawyer-image-crop-canvas');
    if(!geometry||!canvas)throw new Error('تعذر تجهيز قص الصورة.');
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',LAWYER_CROP_CONFIG.QUALITY));
    if(!blob)throw new Error('تعذر تجهيز الصورة بصيغة WebP.');
    const crop=getLawyerCropMetadata();if(!crop)throw new Error('تعذر حفظ إعدادات قص الصورة.');
    setLawyerImageStatus('جارٍ تجهيز صلاحية الرفع الآمن...');
    const user=window.publicAuth?.user,idToken=await user?.getIdToken();
    if(!idToken)throw new Error('انتهت جلسة الدخول. سجّل الدخول مجدداً.');
    const authResponse=await fetch('/api/lawyer-imagekit-auth',{method:'POST',headers:{Authorization:'Bearer '+idToken,Accept:'application/json'}});
    const authData=await authResponse.json().catch(()=>({}));
    if(!authResponse.ok)throw new Error(authData.error||'تعذر الحصول على تصريح رفع الصورة.');
    setLawyerImageStatus('جارٍ رفع الصورة المضبوطة...');
    const form=new FormData();form.append('file',blob,'lawyer-profile-cropped.webp');
    form.append('fileName','profile-'+Date.now()+'-cropped.webp');form.append('folder',authData.folder);
    form.append('useUniqueFileName','true');form.append('token',authData.token);
    form.append('expire',String(authData.expire));form.append('signature',authData.signature);form.append('publicKey',authData.publicKey);
    const uploadResponse=await fetch('https://upload.imagekit.io/api/v1/files/upload',{method:'POST',body:form});
    const uploadData=await uploadResponse.json().catch(()=>({}));
    if(!uploadResponse.ok||!uploadData.url)throw new Error(uploadData.message||'فشل رفع الصورة إلى مخزن الصور.');
    setLawyerImageStatus('اكتمل رفع الصورة بعد تطبيق القص الذي اخترته.');
    return {url:String(uploadData.url),fileId:String(uploadData.fileId||''),crop};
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
          data.logoCrop = uploadedImage.crop;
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
  function lawyerImageVariant(value,width) {
    try { const url=new URL(value); if(!url.hostname.endsWith('imagekit.io'))return ''; url.searchParams.set('tr','w-'+width+',q-'+CAROUSEL_CONFIG.IMAGE_QUALITY+',f-auto'); return url.href; }
    catch (_) { return ''; }
  }
  function renderLawyerCard(profile,index,offset,w) {
    const originalImageUrl=safeLawyerImageUrl(profile.logoUrl);
    const imageUrl=originalImageUrl||DEFAULT_LAWYER_IMAGE;
    const initials=esc(lawyerInitials(profile.name)),cropComplete=Number(profile.logoCrop?.version)===1;
    const active=offset===0,loading=Math.abs(offset)<=1?'eager':'lazy';
    const srcset=originalImageUrl?CAROUSEL_CONFIG.IMAGE_WIDTHS.map(width=>{const variant=lawyerImageVariant(imageUrl,width);return variant?variant+' '+width+'w':'';}).filter(Boolean).join(', '):'';
    const imageAttrs=' src="'+esc(imageUrl)+'"'+(srcset?' srcset="'+esc(srcset)+'" sizes="'+Math.ceil(w)+'px"':'')+' loading="'+loading+'" decoding="async" referrerpolicy="no-referrer" data-default-fallback="'+String(!originalImageUrl)+'"'+(cropComplete?' data-crop-complete="true"':'');
    return '<article class="lawyer-card '+(active?'is-active':'is-side')+(Math.abs(offset)<=1?' is-motion-near':'')+'" data-lawyer-card data-profile-index="'+index+'" data-offset="'+offset+'" tabindex="0" role="button" aria-label="اختيار '+esc(profile.name)+'" aria-current="'+(active?'true':'false')+'">'+
      '<div class="lawyer-card-photo"><img class="lawyer-card-photo-gray"'+imageAttrs+' alt="" aria-hidden="true"><img class="lawyer-card-photo-color"'+imageAttrs+' alt="صورة المحامي '+esc(profile.name)+'">'+
      '<div class="lawyer-card-photo-fallback" hidden aria-hidden="true">'+initials+'</div></div>'+
      '<div class="lawyer-card-content"><h3 title="'+esc(profile.name||'المحامي')+'">'+esc(profile.name||'المحامي')+'</h3></div></article>';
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

  function isShortLandscape(){return window.matchMedia('(orientation: landscape) and (max-height: '+CAROUSEL_CONFIG.LANDSCAPE_MAX_HEIGHT+'px)').matches;}
  function carouselSvhHeight(){
    if(!svhProbe){svhProbe=document.createElement('span');svhProbe.className='lawyer-svh-probe';svhProbe.setAttribute('aria-hidden','true');document.body.appendChild(svhProbe);}
    const h=svhProbe.getBoundingClientRect().height;return h>0?h:(window.visualViewport?.height||window.innerHeight||0);
  }
  function fixedBottomNavigationHeight(height){
    let found=0;document.querySelectorAll('nav,[role="navigation"],[class*="bottom-nav"],[id*="bottom-nav"],[class*="mobile-nav"],[id*="mobile-nav"]').forEach(node=>{
      if(node.closest('.lawyer-carousel-viewport'))return;const style=getComputedStyle(node),rect=node.getBoundingClientRect();
      if(style.position==='fixed'&&rect.height>0&&rect.bottom>=height-CAROUSEL_CONFIG.NAV_BOTTOM_TOLERANCE&&rect.top<height)found=Math.max(found,rect.height);
    });return found;
  }
  function measureCarousel(stage,viewport){
    const rect=stage.getBoundingClientRect(),vs=getComputedStyle(viewport);
    const safeLeft=parseFloat(vs.paddingLeft)||0,safeRight=parseFloat(vs.paddingRight)||0,safeBottom=parseFloat(vs.paddingBottom)||0;
    const W=Math.max(0,viewport.clientWidth-safeLeft-safeRight),H=carouselSvhHeight();
    const anchor=document.querySelector('.mizan-header')||document.querySelector('header')||document.getElementById('lawyers-section');
    const anchorRect=anchor?.getBoundingClientRect(),topChrome=anchorRect?Math.max(0,rect.top-anchorRect.top):0;
    const landscape=isShortLandscape();
    const end=landscape?document.querySelector('.lawyer-carousel-hint'):(document.querySelector('.lawyer-info-actions')||document.querySelector('.lawyer-info-panel')||document.querySelector('.lawyer-carousel-hint'));
    const endRect=end?.getBoundingClientRect(),lowerChrome=endRect?Math.max(0,endRect.bottom-rect.bottom):0;
    const navHeight=fixedBottomNavigationHeight(H),CHROME=topChrome+lowerChrome+navHeight;
    return {W,H,CHROME,landscape};
  }
  function carouselOffsets(n,rows,activeIndex){
    const candidates=[0];for(let step=1;step<=n;step++)candidates.push(-step,step);
    const seen=new Set(),result=[];candidates.forEach(offset=>{const index=(activeIndex+offset+rows.length)%rows.length;if(!seen.has(index)){seen.add(index);result.push({offset,index});}});
    return result;
  }
  function getSideLayout(w,W,reduced=false){
    const c=CAROUSEL_CONFIG,p=c.PERSPECTIVE_FACTOR,angle=c.ROTATION_DEG*Math.PI/180;
    const sideScale=reduced?1:1-c.SCALE_DROP,depth=reduced?0:c.NEAR_DEPTH;
    const perspectiveScale=p/(p+depth),halfProjected=0.5*sideScale*(reduced?1:Math.cos(angle))*perspectiveScale;
    const maxOffset=Math.max(0,(W/(2*w)-halfProjected)/perspectiveScale);
    const projectedWidth=2*halfProjected,minStep=projectedWidth*(1-c.MAX_SIDE_OVERLAP);
    const available=Math.max(0,maxOffset-c.NEAR_OFFSET);
    const n=Math.min(c.MAX_PER_SIDE,1+Math.floor(available/minStep));
    const nearOffset=n>1?c.NEAR_OFFSET:Math.max(c.NEAR_OFFSET,maxOffset);
    const farStep=n>1?(maxOffset-nearOffset)/(n-1):c.FAR_OFFSET;
    return {n,nearOffset,farStep,maxOffset,minStep};
  }
  function sideProjection(w,offset,reduced=false){
    const c=CAROUSEL_CONFIG,a=Math.abs(offset),scale=reduced?1:1-Math.min(a,c.MAX_SCALE_DISTANCE)*c.SCALE_DROP;
    const depth=reduced?0:c.NEAR_DEPTH+Math.max(a-1,0)*c.FAR_DEPTH;
    const perspectiveScale=c.PERSPECTIVE_FACTOR/(c.PERSPECTIVE_FACTOR+depth);
    const half=0.5*scale*(reduced?1:Math.cos(c.ROTATION_DEG*Math.PI/180))*perspectiveScale*w;
    const center=a*perspectiveScale*w,inner=center-half,outer=center+half;
    const overlap=Math.max(0,Math.min(w/2,outer)-Math.max(-w/2,inner));
    return {center,half,inner,outer,overlap,coverRatio:overlap/Math.max(1,2*half)};
  }
  function carouselGeometry(offset,w,W,n,reduced){
    const c=CAROUSEL_CONFIG,a=Math.abs(offset),s=Math.sign(offset),m=Math.min(a,1),e=Math.max(a-1,0);
    const side=getSideLayout(w,W,reduced),near=side.nearOffset,step=side.farStep;
    const x=-s*(m*near*w+e*step*w),z=reduced?0:-(m*c.NEAR_DEPTH*w+e*c.FAR_DEPTH*w);
    const rotate=reduced?0:Math.max(-1,Math.min(1,offset))*c.ROTATION_DEG;
    const scale=reduced?1:1-Math.min(a,c.MAX_SCALE_DISTANCE)*c.SCALE_DROP,fade=n+c.FADE_EXTRA;
    const opacity=Math.max(0,Math.min(1,1-(a-fade)*c.OPACITY_FALLOFF));
    return {x,z,rotate,scale,opacity,zIndex:Math.round(100-a*10),shade:Math.min(c.SHADE_MAX,a*c.SHADE_STEP),distance:a};
  }
  function applyCarouselCardTransforms(stage,metrics,w,n){
    const reduced=reducedMotionQuery.matches;
    stage.querySelectorAll('[data-lawyer-card]').forEach(card=>{
      const offset=Number(card.dataset.offset)||0,g=carouselGeometry(offset,w,metrics.W,n,reduced);
      card.style.zIndex=String(g.zIndex);card.style.opacity=String(g.opacity);card.style.visibility=g.opacity>0?'visible':'hidden';card.style.pointerEvents=g.opacity>0?'auto':'none';
      card.style.setProperty('--shade',String(g.shade));
      card.style.transform='translateX(calc(-50% + '+g.x+'px)) translateZ('+g.z+'px) rotateY('+g.rotate+'deg) scale('+g.scale+')';
      card.style.willChange=g.distance<=1?'transform':'auto';card.classList.toggle('is-motion-near',g.distance<=1);
    });
  }
  function renderCarouselCardSet(stage,rows,activeIndex,offsets,w){
    stage.innerHTML=offsets.map(item=>renderLawyerCard(rows[item.index],item.index,item.offset,w)).join('');
    stage.dataset.visibleOffsets=offsets.map(item=>item.offset).join(',');stage.dataset.activeIndex=String(activeIndex);
    stage.querySelectorAll('.lawyer-card-photo img').forEach(img=>img.addEventListener('error',()=>{
      if(img.dataset.defaultFallback!=='true'){
        img.dataset.defaultFallback='true';
        img.removeAttribute('srcset');
        img.src=DEFAULT_LAWYER_IMAGE;
        return;
      }
      const card=img.closest('.lawyer-card');card?.querySelectorAll('.lawyer-card-photo img').forEach(image=>{image.hidden=true;});
      const fallback=card?.querySelector('.lawyer-card-photo-fallback');if(fallback)fallback.hidden=false;
    }));
  }
  function updateCarouselLayout(forceCards){
    if(!carouselStage?.isConnected||!carouselViewport?.isConnected||!carouselRows.length)return;
    const stage=carouselStage,viewport=carouselViewport,list=document.getElementById('lawyers-list');stage.classList.add('is-layouting');
    const metrics=measureCarousel(stage,viewport),c=CAROUSEL_CONFIG;
    const heightWidth=(metrics.H-metrics.CHROME)/c.ASPECT,preferred=Math.min(c.WIDTH_RATIO*metrics.W,c.W_MAX,heightWidth);
    const w=Math.min(c.W_MAX,Math.max(c.W_MIN,preferred));
    const sideLayout=getSideLayout(w,metrics.W,reducedMotionQuery.matches),n=sideLayout.n;
    const offsets=carouselOffsets(n,carouselRows,carouselActiveIndex),offsetKey=offsets.map(item=>item.offset).join(',');
    stage.style.setProperty('--w-min',c.W_MIN+'px');stage.style.setProperty('--w-max',c.W_MAX+'px');
    stage.style.setProperty('--aspect',String(c.ASPECT));stage.style.setProperty('--stage-extra',c.STAGE_EXTRA+'px');stage.style.setProperty('--card-top',c.CARD_TOP+'px');stage.style.setProperty('--touch-target',c.MIN_TOUCH_TARGET+'px');stage.style.setProperty('--transform-ms',c.TRANSFORM_MS+'ms');stage.style.setProperty('--opacity-ms',c.OPACITY_MS+'ms');stage.style.setProperty('--image-fade-ms',c.IMAGE_FADE_MS+'ms');
    stage.style.setProperty('--chrome',metrics.CHROME+'px');stage.style.setProperty('--perspective-factor',String(c.PERSPECTIVE_FACTOR));stage.style.setProperty('--w',w+'px');
    stage.style.height=(w*c.ASPECT+c.STAGE_EXTRA)+'px';if(list){list.style.setProperty('--chrome',metrics.CHROME+'px');list.style.setProperty('--touch-target',c.MIN_TOUCH_TARGET+'px');}
    if(forceCards||stage.dataset.visibleOffsets!==offsetKey||stage.dataset.activeIndex!==String(carouselActiveIndex))renderCarouselCardSet(stage,carouselRows,carouselActiveIndex,offsets,w);
    else stage.querySelectorAll('img[sizes]').forEach(img=>{img.sizes=Math.ceil(w)+'px';});
    applyCarouselCardTransforms(stage,metrics,w,n);
    const side=carouselGeometry(1,w,metrics.W,n,reducedMotionQuery.matches),projection=sideProjection(w,sideLayout.nearOffset,reducedMotionQuery.matches);
    const outermostOffset=sideLayout.nearOffset+(n-1)*sideLayout.farStep,outerProjection=sideProjection(w,outermostOffset,reducedMotionQuery.matches);
    carouselMetrics={W:metrics.W,H:metrics.H,CHROME:metrics.CHROME,w,n,visibleOffsets:offsetKey,sideOffsetPx:Math.abs(side.x),sideOuterGapPx:Math.max(0,metrics.W/2-outerProjection.outer),sideVisibleEdgePx:Math.max(0,Math.min(metrics.W/2,projection.outer)-Math.max(w/2,projection.inner)),sideCoverRatio:projection.coverRatio,sideNearOffset:sideLayout.nearOffset,sideFarStep:sideLayout.farStep,landscape:metrics.landscape};
    requestAnimationFrame(()=>{if(stage.isConnected)stage.classList.remove('is-layouting');});
  }
  function scheduleCarouselLayout(){if(carouselFrame)cancelAnimationFrame(carouselFrame);carouselFrame=requestAnimationFrame(()=>{carouselFrame=0;updateCarouselLayout(false);});}
  function bindCarouselResizeObserver(stage,viewport){
    if(carouselResizeObserver)carouselResizeObserver.disconnect();if(typeof ResizeObserver!=='function')return;
    carouselResizeObserver=new ResizeObserver(scheduleCarouselLayout);
    [viewport,stage,document.getElementById('lawyers-list'),document.querySelector('.mizan-header'),document.querySelector('.lawyers-hero'),
      document.querySelector('.lawyers-toolbar'),document.querySelector('.lawyers-regions'),document.querySelector('.lawyer-carousel-controls'),
      document.querySelector('.lawyer-carousel-hint'),document.querySelector('.lawyer-info-panel'),document.querySelector('.lawyer-info-actions')]
      .filter(Boolean).forEach(target=>carouselResizeObserver.observe(target));
  }
  function moveCarouselBy(steps){
    if(!carouselRows.length||!steps)return;const next=(carouselActiveIndex+steps%carouselRows.length+carouselRows.length)%carouselRows.length;
    if(next===carouselActiveIndex)return;activeLawyerId=carouselRows[next].id;renderProfiles();
  }
  function attachCarouselInteractions(stage,list){
    let pointer=null;
    stage.addEventListener('pointerdown',event=>{
      if(event.target.closest('button,a')||(event.pointerType==='mouse'&&event.button!==0))return;
      pointer={id:event.pointerId,startX:event.clientX,startY:event.clientY,lastX:event.clientX,lastTime:performance.now(),velocity:0,dragging:false,cardIndex:Number(event.target.closest('[data-lawyer-card]')?.dataset.profileIndex)};
      try{stage.setPointerCapture(event.pointerId);}catch(_){}
    });
    stage.addEventListener('pointermove',event=>{
      if(!pointer||pointer.id!==event.pointerId)return;const dx=event.clientX-pointer.startX,dy=event.clientY-pointer.startY,now=performance.now();
      pointer.velocity=(event.clientX-pointer.lastX)/Math.max(1,now-pointer.lastTime);pointer.lastX=event.clientX;pointer.lastTime=now;
      if(Math.abs(dx)>Math.max(8,(carouselMetrics?.w||CAROUSEL_CONFIG.W_MIN)*CAROUSEL_CONFIG.DRAG_START_RATIO)&&Math.abs(dx)>Math.abs(dy)*CAROUSEL_CONFIG.DRAG_AXIS_RATIO){pointer.dragging=true;event.preventDefault();}
    });
    const finish=event=>{
      if(!pointer||pointer.id!==event.pointerId)return;const gesture=pointer;pointer=null;
      try{if(stage.hasPointerCapture(event.pointerId))stage.releasePointerCapture(event.pointerId);}catch(_){}
      if(!gesture.dragging){if(Number.isInteger(gesture.cardIndex)&&carouselRows[gesture.cardIndex]&&carouselRows[gesture.cardIndex].id!==activeLawyerId){activeLawyerId=carouselRows[gesture.cardIndex].id;renderProfiles();}return;}suppressCarouselClickUntil=performance.now()+CAROUSEL_CONFIG.CLICK_SUPPRESS_MS;
      const dx=event.clientX-gesture.startX,velocity=reducedMotionQuery.matches?0:gesture.velocity;
      const stepPixels=CAROUSEL_CONFIG.DRAG_STEP*(carouselMetrics?.w||CAROUSEL_CONFIG.W_MIN);
      const steps=Math.round((-dx-velocity*CAROUSEL_CONFIG.DRAG_INERTIA_MS)/stepPixels);if(steps)moveCarouselBy(steps);
    };
    stage.addEventListener('pointerup',finish);stage.addEventListener('pointercancel',()=>{pointer=null;});stage.addEventListener('lostpointercapture',()=>{pointer=null;});
    stage.addEventListener('wheel',event=>{
      const delta=Math.abs(event.deltaX)>Math.abs(event.deltaY)?event.deltaX:event.deltaY;if(Math.abs(delta)<CAROUSEL_CONFIG.WHEEL_THRESHOLD)return;
      event.preventDefault();carouselWheelDelta+=delta;if(carouselWheelTimer)clearTimeout(carouselWheelTimer);
      carouselWheelTimer=setTimeout(()=>{const direction=Math.sign(carouselWheelDelta);carouselWheelDelta=0;carouselWheelTimer=0;if(direction)moveCarouselBy(direction);},CAROUSEL_CONFIG.WHEEL_DEBOUNCE_MS);
    },{passive:false});
    stage.addEventListener('click',event=>{
      if(performance.now()<suppressCarouselClickUntil){event.preventDefault();event.stopPropagation();return;}
      const card=event.target.closest('[data-lawyer-card]');if(!card)return;const index=Number(card.dataset.profileIndex);
      if(Number.isInteger(index)&&carouselRows[index]&&carouselRows[index].id!==activeLawyerId){activeLawyerId=carouselRows[index].id;renderProfiles();}
    });
    list.onclick=event=>{
      const prev=event.target.closest('[data-lawyer-prev]'),next=event.target.closest('[data-lawyer-next]');
      if(prev||next){moveCarouselBy(next?1:-1);return;}
      if(event.target.closest('a[data-lawyer-call],a[data-lawyer-whatsapp]'))return;
      if(event.target.closest('[data-lawyer-action="details"]')){event.preventDefault();openLawyerDetails(carouselRows[carouselActiveIndex]);return;}
    };
    list.onkeydown=event=>{
      if(event.target.closest('input,textarea,select,button,a'))return;
      if(event.key==='ArrowLeft'){event.preventDefault();moveCarouselBy(1);}
      else if(event.key==='ArrowRight'){event.preventDefault();moveCarouselBy(-1);}
      else if(event.key==='Home'){event.preventDefault();moveCarouselBy(-carouselActiveIndex);}
      else if(event.key==='End'){event.preventDefault();moveCarouselBy(carouselRows.length-1-carouselActiveIndex);}
      else if(event.key==='Enter'||event.key===' '){const card=event.target.closest('[data-lawyer-card]');if(card){event.preventDefault();const index=Number(card.dataset.profileIndex);if(carouselRows[index]){activeLawyerId=carouselRows[index].id;renderProfiles();}}}
    };
  }
  function renderProfiles(){
    const list=document.getElementById('lawyers-list');if(!list)return;
    const q=normalizeLawyerText(document.getElementById('lawyers-search-input')?.value||'');
    const rows=profiles.filter(p=>normalizeLawyerText([p.name,p.governorate,p.district,p.office,p.address,(p.specializations||[]).join(' ')].join(' ')).includes(q)&&lawyerMatchesRegion(p));
    if(!rows.length){
      activeLawyerId=null;carouselRows=[];carouselStage=null;carouselViewport=null;if(carouselResizeObserver)carouselResizeObserver.disconnect();
      list.innerHTML='<div class="lawyers-empty"><i class="fas fa-user-tie"></i><strong>لا توجد نتائج مطابقة</strong><span>جرّب تغيير المحافظة أو كلمات البحث. تظهر هنا الملفات التي اعتمدتها الإدارة ونشرتها.</span></div>';return;
    }
    let activeIndex=rows.findIndex(p=>p.id===activeLawyerId);if(activeIndex<0)activeIndex=0;activeLawyerId=rows[activeIndex].id;
    carouselRows=rows;carouselActiveIndex=activeIndex;const selected=rows[activeIndex];
    list.innerHTML='<div class="lawyer-carousel-viewport" aria-label="استعراض المحامين"><div class="lawyer-carousel-stage"></div></div>'+
      '<div class="lawyer-carousel-controls"><button type="button" class="lawyer-carousel-arrow" data-lawyer-prev aria-label="المحامي السابق"><i class="fas fa-chevron-right" aria-hidden="true"></i></button>'+
      '<span class="lawyer-carousel-position" aria-live="polite">'+String(activeIndex+1).padStart(2,'0')+' <span>/</span> '+String(rows.length).padStart(2,'0')+'</span>'+
      '<button type="button" class="lawyer-carousel-arrow" data-lawyer-next aria-label="المحامي التالي"><i class="fas fa-chevron-left" aria-hidden="true"></i></button></div>'+
      '<p class="lawyer-carousel-hint">اسحب البطاقات أو استخدم الأسهم لاستعراض المحامين</p>'+renderSelectedLawyerInfo(selected);
    carouselViewport=list.querySelector('.lawyer-carousel-viewport');carouselStage=list.querySelector('.lawyer-carousel-stage');
    attachCarouselInteractions(carouselStage,list);bindCarouselResizeObserver(carouselStage,carouselViewport);updateCarouselLayout(true);
  }
  function renderLawyerProfile(profile) {
    if (!profile) return false;
    const content = document.getElementById('lawyer-details-content');
    if (!content) return false;
    const location = [profile.governorate, profile.district].filter(Boolean).join(' — ');
    const specializations = Array.isArray(profile.specializations) ? profile.specializations : [];
    const originalProfileImage = safeLawyerImageUrl(profile.logoUrl);
    const profileImage = originalProfileImage || DEFAULT_LAWYER_IMAGE;
    const profilePhoto = '<img src="' + esc(profileImage) + '" data-default-fallback="' + String(!originalProfileImage) + '" alt="صورة أو شعار ' + esc(profile.name || 'المحامي') + '" loading="eager" decoding="async" referrerpolicy="no-referrer">';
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
      if (detailImage.dataset.defaultFallback !== 'true') {
        detailImage.dataset.defaultFallback = 'true';
        detailImage.src = DEFAULT_LAWYER_IMAGE;
        return;
      }
      const photo = detailImage.parentElement;
      detailImage.remove();
      photo.innerHTML = '<span aria-hidden="true">' + esc(lawyerInitials(profile.name)) + '</span>';
    });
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
    const refreshCarousel=()=>{if(profilesLoaded&&document.getElementById('lawyers-section')?.classList.contains('active'))scheduleCarouselLayout();};
    window.addEventListener('resize',refreshCarousel,{passive:true});
    window.addEventListener('orientationchange',refreshCarousel,{passive:true});
    window.visualViewport?.addEventListener('resize',refreshCarousel,{passive:true});
    document.fonts?.addEventListener?.('loadingdone',refreshCarousel);
    document.fonts?.ready?.then(refreshCarousel).catch(()=>{});
    if(reducedMotionQuery.addEventListener)reducedMotionQuery.addEventListener('change',refreshCarousel);else reducedMotionQuery.addListener?.(refreshCarousel);
    window.addEventListener('public-auth-state-changed', () => {});
    if (window.publicAuth?.whenReady) window.publicAuth.whenReady().then(loadProfiles);
    else loadProfiles();
  }

  window.lawyerDirectory = { load: loadProfiles, openApplication, restoreProfile: restoreLawyerProfile, loadSearchProfiles: async () => { await loadProfiles(); return profiles; }, openProfile: id => openLawyerDetails(profiles.find(profile => profile.id === id)), getCarouselDiagnostics: () => carouselMetrics ? {...carouselMetrics} : null };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();