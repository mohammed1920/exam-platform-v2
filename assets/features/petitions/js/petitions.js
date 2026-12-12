/* Mizan — Smart Legal Petitions */
(function(){
  'use strict';
  const state={templates:[],template:null,branded:false,templatesLoaded:false,categories:[],categoriesLoaded:false,categoryTemplates:{},petitionIndex:[],petitionIndexLoaded:false,petitionIndexPromise:null,categoryId:null,mode:'read',editedBody:'',savedBody:'',editedLetterhead:'',savedLetterhead:'',editorSavedHtml:''};
  window.petitions = window.petitions || {};
  const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
  const FAVORITES_STORAGE_KEY='mizan-petition-favorites';
  function readFavorites(){try{const raw=localStorage.getItem(FAVORITES_STORAGE_KEY);if(!raw)return [];const value=JSON.parse(raw);const ids=Array.isArray(value)?value:(value&&value.version===1&&Array.isArray(value.ids)?value.ids:[]);return [...new Set(ids.filter(id=>typeof id==='string'&&id.trim()))];}catch(error){console.warn('Mizan favorites read failed:',error);return [];}}
  function writeFavorites(ids){try{localStorage.setItem(FAVORITES_STORAGE_KEY,JSON.stringify({version:1,ids:[...new Set(ids)]}));return true;}catch(error){console.warn('Mizan favorites save failed:',error);return false;}}
  function isFavorite(uid){return readFavorites().includes(String(uid));}
  function favoriteButtonHtml(uid){const active=isFavorite(uid);return '<button type="button" class="petition-favorite-toggle'+(active?' is-active':'')+'" data-petition-favorite="'+esc(uid)+'" aria-label="'+(active?'إزالة من المفضلة':'إضافة إلى المفضلة')+'" aria-pressed="'+active+'" title="'+(active?'إزالة من المفضلة':'إضافة إلى المفضلة')+'"><i class="'+(active?'fas':'far')+' fa-star" aria-hidden="true"></i></button>';}
  function toggleFavorite(uid){const id=String(uid||'');if(!id)return null;const ids=readFavorites();const next=ids.includes(id)?ids.filter(value=>value!==id):[...ids,id];if(!writeFavorites(next)){window.alert('تعذر حفظ المفضلة على هذا الجهاز. تحقق من إعدادات المتصفح.');return null;}return next.includes(id);}
  function bindFavoriteButtons(root,onChange){root?.querySelectorAll('[data-petition-favorite]').forEach(button=>button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();const active=toggleFavorite(button.dataset.petitionFavorite);if(active===null)return;button.classList.toggle('is-active',active);button.setAttribute('aria-pressed',String(active));button.setAttribute('aria-label',active?'إزالة من المفضلة':'إضافة إلى المفضلة');button.title=active?'إزالة من المفضلة':'إضافة إلى المفضلة';button.innerHTML='<i class="'+(active?'fas':'far')+' fa-star" aria-hidden="true"></i>';onChange?.(button.dataset.petitionFavorite,active);}));}
  const dataCache=new Map();
  function dataUrl(path){const base=location.pathname.includes('/exam-platform-v2')?'/exam-platform-v2':'';return base+'/'+path;}
  async function fetchJson(path){if(dataCache.has(path))return dataCache.get(path);const pending=fetch(dataUrl(path),{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('تعذر تحميل '+path);return r.json();});dataCache.set(path,pending);try{return await pending;}catch(e){dataCache.delete(path);throw e;}}
  async function loadCategories(){if(state.categoriesLoaded)return state.categories;state.categories=await fetchJson('data/petitions/categories.json');state.categoriesLoaded=true;return state.categories;}
  async function loadPetitionIndex(){
    if(state.petitionIndexLoaded)return state.petitionIndex;
    if(state.petitionIndexPromise)return state.petitionIndexPromise;
    const db=window.publicAuth?.firestore;if(!db)throw Error('خدمة العرائض غير متاحة.');
    state.petitionIndexPromise=db.collection('publicIndexes').doc('petitions').get().then(snap=>{
      state.petitionIndex=snap.exists&&Array.isArray(snap.data()?.items)?snap.data().items:[];
      state.petitionIndexLoaded=true;
      return state.petitionIndex;
    }).catch(error=>{state.petitionIndexPromise=null;throw error;});
    return state.petitionIndexPromise;
  }
  async function loadTemplates(categoryId){
    if(!categoryId){state.templates=[];state.templatesLoaded=true;return state.templates;}
    if(state.categoryTemplates?.[categoryId])return state.categoryTemplates[categoryId];
    const all=await loadPetitionIndex();
    const items=all.filter(x=>x.categoryId===categoryId);state.categoryTemplates=state.categoryTemplates||{};state.categoryTemplates[categoryId]=items;state.templates=items;state.templatesLoaded=true;return items;
  }
  async function loadDocument(uid){
    const cached=dataCache.get('document:'+uid);if(cached)return cached;
    const db=window.publicAuth?.firestore;if(!db)throw Error('خدمة العرائض غير متاحة.');
    const snap=await db.collection('petitionDocuments').doc(uid).get();if(!snap.exists)throw Error('النموذج غير موجود في قاعدة البيانات.');
    const doc={uid:snap.id,...snap.data()};if(doc.published!==true)throw Error('هذا النموذج غير منشور.');dataCache.set('document:'+uid,doc);return doc;
  }
  let petitionAccessCache={uid:null,expiresAt:0,value:null};
  const PETITION_ACCESS_CACHE_MS=15000;
  async function loadPetitionAccess(force=false){
    const auth=window.publicAuth,user=auth?.user,db=auth?.firestore;
    if(!user||!db)return {status:'signed-out',enabled:false};
    if(!force&&petitionAccessCache.uid===user.uid&&petitionAccessCache.expiresAt>Date.now()&&petitionAccessCache.value)return petitionAccessCache.value;
    // These three independent documents are checked together to avoid serial network round trips.
    const [admin,grant,request]=await Promise.all([
      db.collection('admins').doc(user.uid).get(),
      db.collection('petitionAccess').doc(user.uid).get(),
      db.collection('petitionAccessRequests').doc(user.uid).get()
    ]);
    const adminData=admin.exists?admin.data():null;
    let value;
    if(adminData?.role==='admin'&&adminData.enabled!==false)value={status:'approved',enabled:true,admin:true};
    else if(grant.exists&&grant.data()?.enabled===true)value={status:'approved',enabled:true};
    else value={status:request.exists?String(request.data()?.status||'none'):'none',enabled:false};
    petitionAccessCache={uid:user.uid,expiresAt:Date.now()+PETITION_ACCESS_CACHE_MS,value};
    return value;
  }
  function renderAccessGate(access){
    const root=document.getElementById('petition-browse');if(!root)return;
    const contactNote='<div class="petition-access-note"><i class="fas fa-circle-info" aria-hidden="true"></i><p>عند تقديم طلبك، تواصل مع الإدارة من قسم <button type="button" class="petition-contact-link">تواصل معنا</button> لتأكيد حسابك.</p></div>';
    if(access.status==='pending'){
      root.innerHTML='<section class="petition-access-card petition-access-pending"><div class="petition-access-icon"><i class="fas fa-hourglass-half" aria-hidden="true"></i></div><span class="petition-access-eyebrow">طلب الوصول</span><h3>طلبك قيد المراجعة</h3><p class="petition-access-description">استلمنا طلبك بنجاح. سيظهر محتوى العرائض بعد موافقة الإدارة.</p>'+contactNote+'</section>';
      root.querySelector('.petition-contact-link')?.addEventListener('click',()=>window.app?.navigateTo('contact'));
      return;
    }
    const canRequest=['none','rejected','revoked'].includes(access.status);
    root.innerHTML='<section class="petition-access-card"><div class="petition-access-icon"><i class="fas fa-lock" aria-hidden="true"></i></div><span class="petition-access-eyebrow">العرائض والطلبات</span><h3>الوصول إلى العرائض يتطلب موافقة الإدارة</h3><p class="petition-access-description">قدّم طلباً يوضح سبب حاجتك إلى النماذج القانونية. تبقى الموافقة سارية حتى تسحبها الإدارة.</p>'+(canRequest?'<form id="petition-access-request" class="petition-access-request"><label for="petition-access-reason">سبب طلب الوصول</label><textarea id="petition-access-reason" rows="4" minlength="10" maxlength="1000" required placeholder="اكتب سبب طلبك (10 محارف على الأقل)"></textarea><button type="submit" class="petition-primary"><i class="fas fa-paper-plane" aria-hidden="true"></i> إرسال طلب الوصول</button></form>':'')+contactNote+'</section>';
    root.querySelector('.petition-contact-link')?.addEventListener('click',()=>window.app?.navigateTo('contact'));
    const form=document.getElementById('petition-access-request');
    if(form)form.onsubmit=async event=>{event.preventDefault();const reason=String(form.querySelector('textarea').value||'').trim(),auth=window.publicAuth,user=auth?.user,db=auth?.firestore;if(reason.length<10||!user||!db)return;const button=form.querySelector('button');button.disabled=true;try{const ref=db.collection('petitionAccessRequests').doc(user.uid),existing=access.status!=='none',payload={uid:user.uid,displayName:auth.displayName(user),email:user.email||'',reason,status:'pending',updatedAt:firebase.firestore.FieldValue.serverTimestamp()};if(existing)await ref.update(payload);else await ref.set({...payload,createdAt:firebase.firestore.FieldValue.serverTimestamp()});petitionAccessCache={uid:user.uid,expiresAt:Date.now()+PETITION_ACCESS_CACHE_MS,value:{status:'pending',enabled:false}};petitionAccessCache={uid:user.uid,expiresAt:Date.now()+PETITION_ACCESS_CACHE_MS,value:{status:'pending',enabled:false}};renderAccessGate({status:'pending',enabled:false});}catch(e){console.error('Petition access request failed:',e);button.disabled=false;alert('تعذر إرسال الطلب. حاول مرة أخرى بعد التحقق من اتصالك.');}};
  }
  function navigateBack(target){
    // All petition screens share one app view, so browser history alone cannot
    // distinguish their visible sub-screens. Restore the requested parent UI directly.
    if(target==='home'){
      window.app.navigateTo('home');
      return;
    }
    if(target==='categories'){
      state.template=null;
      state.categoryId=null;
      renderHome();
      renderCategories();
      return;
    }
    if(target==='legal-tables'){
      window.app?.navigateTo?.('petitions',{parentView:'petitions',petitionLevel:'legal-tables'});
      state.template=null;
      state.categoryId=null;
      renderHome();
      renderLegalTables();
      return;
    }
    if(target==='category'){
      // Prefer the selected category's cached manifest, and never depend on
      // the document-loading promise to finish before restoring the list UI.
      state.template=null;
      state.mode='read';
      if(state.categoryId){
        const category=state.categories.find(c=>c.id===state.categoryId);
        const items=state.categoryTemplates[state.categoryId];
        if(category&&items){
          renderHome();
          renderCards('',category,items);
        }else{
          renderHome();
          openCategory(state.categoryId,false);
        }
      }else{
        state.categoryId=null;
        renderHome();
        renderCategories();
      }
    }
  }
  async function open(pushHistory=true){
    if(pushHistory)window.app.navigateTo('petitions',{parentView:'home'});
    state.template=null;state.categoryId=null;renderHome();
    const auth=window.publicAuth;if(!auth?.user){auth?.requireAuth?.(()=>open(false));return;}
    try{
      await auth.whenFirestoreReady?.();
      // Category metadata is a small static JSON file; load it while the access check runs.
      const [access]=await Promise.all([loadPetitionAccess(),loadCategories()]);
      if(!access.enabled){renderAccessGate(access);return;}
      await loadPetitionIndex();
      renderCategories();
    }catch(e){console.error('Petitions access check failed:',e);renderLoadError('تعذر التحقق من صلاحية الوصول أو تحميل الأقسام. حاول مرة أخرى.');}
  }
  async function openFavorites(pushHistory=true){
    if(pushHistory)window.app.navigateTo('petitions',{parentView:'home',petitionLevel:'favorites'});
    state.template=null;state.categoryId=null;
    const section=document.getElementById('petitions-section');
    if(section)section.innerHTML='<div class="petitions-shell"><div id="petition-browse"></div></div>';
    const auth=window.publicAuth;if(!auth?.user){auth?.requireAuth?.(()=>openFavorites(false));return;}
    try{await auth.whenFirestoreReady?.();const [access]=await Promise.all([loadPetitionAccess(),loadCategories()]);if(!access.enabled){renderAccessGate(access);return;}await loadPetitionIndex();renderFavorites();}
    catch(error){console.error('Petition favorites access check failed:',error);renderLoadError('تعذر التحقق من صلاحية الوصول أو تحميل المفضلة. حاول مرة أخرى.');}
  }
  function renderFavorites(){
    const root=document.getElementById('petition-browse');if(!root)return;
    const saved=readFavorites();const available=saved.map(uid=>state.petitionIndex.find(item=>String(item.uid)===uid)).filter(Boolean);
    if(available.length!==saved.length)writeFavorites(available.map(item=>String(item.uid)));
    const cards=available.map(item=>{const category=state.categories.find(entry=>entry.id===item.categoryId);return '<div class="petition-template-card-wrap"><button type="button" class="petition-template-card" data-favorite-template="'+esc(item.uid)+'"><div class="petition-template-icon"><i class="'+esc(item.icon||'fas fa-file-signature')+'" aria-hidden="true"></i></div><div><span>'+esc(category?.name||'نموذج قانوني')+'</span><h3>'+esc(item.name||'نموذج قانوني')+'</h3><p>'+esc(item.description||'نموذج قابل للتعبئة والتعديل')+'</p></div><b>فتح النموذج ←</b></button>'+favoriteButtonHtml(item.uid)+'</div>';}).join('');
    root.innerHTML='<div class="petition-favorites-head"><button type="button" class="back-btn" id="petition-favorites-back"><i class="fas fa-arrow-right"></i> العودة إلى الرئيسية</button><div><span class="petition-favorites-eyebrow"><i class="fas fa-star" aria-hidden="true"></i> مكتبتك القانونية</span><h2>المفضلة</h2><p>النماذج التي حفظتها على هذا الجهاز.</p></div><span class="petition-favorites-count">'+available.length.toLocaleString('en-US')+' نموذج</span></div><div class="petition-template-grid petition-favorites-grid">'+(cards||'<div class="petition-empty petition-favorites-empty"><i class="far fa-star" aria-hidden="true"></i><strong>لا توجد نماذج محفوظة حتى الآن</strong><span>أضف النماذج التي تحتاجها إلى المفضلة لتصل إليها بسرعة.</span></div>')+'</div>';
    const favoritesBack=root.querySelector('#petition-favorites-back');favoritesBack?.addEventListener('click',()=>window.app?.navigateTo('home'));
    window.MizanSectionNavigation?.wrapButton(favoritesBack,{section:'العرائض والطلبات',trail:['المفضلة']});
    root.querySelectorAll('[data-favorite-template]').forEach(button=>button.addEventListener('click',()=>{const item=state.petitionIndex.find(entry=>String(entry.uid)===button.dataset.favoriteTemplate);if(!item)return;state.categoryId=item.categoryId;state.templates=state.petitionIndex.filter(entry=>entry.categoryId===item.categoryId);state.categoryTemplates[item.categoryId]=state.templates;start(item.uid);}));
    bindFavoriteButtons(root,renderFavorites);
  }
  function renderHome(){
    const root=document.getElementById('petitions-section');if(!root)return;
    root.innerHTML='<div class="petitions-shell"><div class="petitions-hero mizan-section-hero"><div class="mizan-section-hero-heading"><h2>العرائض والطلبات</h2></div></div><div id="petition-browse"></div></div>';

  }
  function renderLoadError(message){const root=document.getElementById('petition-browse');if(root)root.innerHTML='<div class="petition-empty">'+esc(message)+' <button type="button" id="petition-retry">إعادة المحاولة</button></div>';const b=document.getElementById('petition-retry');if(b)b.onclick=()=>open();}
  function openLegalTables(pushHistory=true){
    state.template=null;state.categoryId=null;
    if(pushHistory)window.app.navigateTo('petitions',{parentView:'petitions',petitionLevel:'legal-tables'});
    renderHome();renderLegalTables();
  }
  const LEGAL_TABLES_STORAGE_KEY='mizan.legalTables.v1';
  let activeLegalTable=null;
  const legalTableTemplates={
    'marital-furniture':{title:'قائمة أثاث الزوجية',columns:['ت','وصف الأثاث والموجودات','العدد','سعر المفرد (د.ع)','السعر الكلي (د.ع)','مصدر التملك','ملاحظات'],rows:6},
    'materials-prices':{title:'جدول المواد والأسعار',columns:['ت','نوع المادة','الكمية','السعر (د.ع)','الإجمالي (د.ع)'],rows:6}
  };
  function readLegalTables(){
    try{const value=JSON.parse(localStorage.getItem(LEGAL_TABLES_STORAGE_KEY)||'[]');if(!Array.isArray(value))return[];return value.filter(item=>item&&typeof item.id==='string'&&Array.isArray(item.columns)&&Array.isArray(item.rows)).map(item=>{if(item.type==='marital-furniture'){const unitIndex=item.columns.findIndex(name=>/سعر\s*المفرد|السعر\s*المفرد|سعر\s*الوحدة/i.test(String(name).trim()));const totalIndex=item.columns.findIndex(name=>/السعر\s*الكلي|القيمة\s*الكلية|الإجمالي/i.test(String(name).trim()));if(unitIndex<0){let insertAt=totalIndex;if(insertAt<0)insertAt=item.columns.findIndex(name=>/القيمة|السعر|المبلغ/i.test(String(name).trim()));if(insertAt<0)insertAt=item.columns.findIndex(name=>String(name).trim()==='مصدر التملك');if(insertAt<0)insertAt=item.columns.length;item.columns.splice(insertAt,0,'سعر المفرد (د.ع)');item.rows.forEach(row=>row.splice(insertAt,0,''));}const existingTotal=item.columns.findIndex(name=>/^القيمة\s*(\(د\.ع\))?$/i.test(String(name).trim()));if(existingTotal>=0)item.columns[existingTotal]='السعر الكلي (د.ع)';if(!item.columns.includes('مصدر التملك')){const noteIndex=item.columns.findIndex(name=>String(name).trim()==='ملاحظات');const insertAt=noteIndex>=0?noteIndex:item.columns.length;item.columns.splice(insertAt,0,'مصدر التملك');item.rows.forEach(row=>row.splice(insertAt,0,''));}}item.metadataFields=Array.isArray(item.metadataFields)?item.metadataFields.map(field=>typeof field==='string'?{value:field}:{value:String(field?.label?[field.label,field.value].filter(Boolean).join(': '):(field?.value??''))}):[];return item;});}
    catch(error){console.warn('تعذر قراءة الجداول المحفوظة:',error);return[];}
  }
  function writeLegalTables(items){
    try{localStorage.setItem(LEGAL_TABLES_STORAGE_KEY,JSON.stringify(items));return true;}
    catch(error){console.error('تعذر حفظ الجداول القانونية:',error);window.app?.showHomeNotice?.('تعذر الحفظ','مساحة التخزين المحلية غير كافية أو غير متاحة.');return false;}
  }
  function createLegalTable(type){
    const template=legalTableTemplates[type];if(!template)return;
    return {id:'lt-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),type,title:template.title,metadataFields:[],columns:[...template.columns],rows:Array.from({length:template.rows},()=>template.columns.map(()=>'')),printSettings:{fontSize:13,orientation:'portrait'},updatedAt:new Date().toISOString()};
  }
  function parseLegalAmount(value){
    let normalized=String(value??'')
      .replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-0x0660))
      .replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-0x06F0))
      .replace(/[\s٬]/g,'')
      .replace(/[،٫]/g,'.')
      .replace(/[^0-9.,+-]/g,'');
    if(!normalized||!/[0-9]/.test(normalized))return null;
    const sign=normalized.startsWith('-')?'-':'';
    normalized=normalized.replace(/[+-]/g,'');
    const separators=[...normalized.matchAll(/[.,]/g)].map(match=>match.index);
    if(separators.length){
      const groups=normalized.split(/[.,]/);
      const isGrouped=groups.length>1&&groups.slice(1).every(group=>group.length===3)&&groups.every(group=>/^\d+$/.test(group));
      if(isGrouped)normalized=groups.join('');
      else{
        const last=separators[separators.length-1];
        const integerPart=normalized.slice(0,last).replace(/[.,]/g,'');
        const fractionPart=normalized.slice(last+1).replace(/[.,]/g,'');
        normalized=integerPart+'.'+fractionPart;
      }
    }
    const number=Number(sign+normalized);
    return Number.isFinite(number)?number:null;
  }
  function legalTableTotal(table){
    const totalIndex=table.columns.findIndex(name=>/الإجمالي|المجموع|السعر\s*الكلي|القيمة\s*الكلية/i.test(String(name)));
    const amountIndex=table.columns.findIndex(name=>/^(?!.*المفرد)(?!.*الوحدة).*(?:القيمة|السعر|المبلغ)/i.test(String(name)));
    if(totalIndex<0&&amountIndex<0)return 0;
    return table.rows.reduce((sum,row)=>{
      const totalValue=totalIndex>=0?parseLegalAmount(row[totalIndex]):null;
      const amountValue=amountIndex>=0?parseLegalAmount(row[amountIndex]):null;
      return sum+(totalValue!==null?totalValue:(amountValue!==null?amountValue:0));
    },0);
  }
  function renderLegalTables(){
    const root=document.getElementById('petition-browse');if(!root)return;
    const cards=[
      {id:'marital-furniture',icon:'fas fa-couch',title:'قائمة أثاث الزوجية',description:'قائمة تفصيلية للموجودات والأثاث والكميات والقيم والملاحظات.',tag:'قالب جاهز'},
      {id:'materials-prices',icon:'fas fa-calculator',title:'جدول المواد والأسعار',description:'تنظيم المواد والكميات والأسعار مع احتساب الإجماليات.',tag:'قالب جاهز'}
    ];
    const saved=readLegalTables();
    root.innerHTML='<div class="legal-tables-page"><button type="button" class="back-btn legal-tables-back" id="legal-tables-back"><i class="fas fa-arrow-right"></i> العودة إلى العرائض والطلبات</button><section class="legal-tables-hero mizan-section-hero"><div class="mizan-section-hero-heading"><h2>قسم الجداول القانونية</h2></div></section><div class="legal-tables-section-heading"><div><span>قوالب جاهزة</span><h3>إنشاء جدول جديد</h3></div><small>اختر القالب المناسب وابدأ التعديل</small></div><div class="legal-tables-grid">'+cards.map(item=>'<button type="button" class="legal-table-card" data-legal-table="'+item.id+'"><span class="legal-table-card-icon"><i class="'+item.icon+'" aria-hidden="true"></i></span><span class="legal-table-card-tag">'+item.tag+'</span><strong>'+item.title+'</strong><small>'+item.description+'</small><span class="legal-table-card-action">إنشاء جدول <i class="fas fa-arrow-left" aria-hidden="true"></i></span></button>').join('')+'</div><section class="legal-tables-saved"><div class="legal-tables-section-heading"><div><span>مساحة العمل</span><h3>الجداول المحفوظة</h3></div><small>'+saved.length.toLocaleString('en-US')+' جدول</small></div><div class="legal-tables-saved-list">'+(saved.length?saved.map(item=>'<article class="legal-tables-saved-card"><span class="legal-table-card-icon"><i class="fas fa-table" aria-hidden="true"></i></span><div><strong>'+esc(item.title||'جدول قانوني')+'</strong><small>آخر تعديل: '+esc(item.updatedAt?new Date(item.updatedAt).toLocaleDateString('en-GB'):'—')+'</small></div><button type="button" data-open-saved-table="'+esc(item.id)+'">فتح وتعديل</button><button type="button" class="legal-tables-delete" data-delete-saved-table="'+esc(item.id)+'" aria-label="حذف الجدول"><i class="fas fa-trash"></i></button></article>').join(''):'<div class="legal-tables-empty-state"><span><i class="fas fa-folder-open" aria-hidden="true"></i></span><div><strong>لا توجد جداول محفوظة بعد</strong><p>أنشئ جدولاً من أحد القوالب أعلاه، وبعد حفظه سيظهر هنا ويمكنك فتحه وتعديله لاحقاً.</p></div></div>')+'</div></section></div>';
    const tablesBack=document.getElementById('legal-tables-back');tablesBack?.addEventListener('click',()=>navigateBack('categories'));
    window.MizanSectionNavigation?.wrapButton(tablesBack,{section:'العرائض والطلبات',trail:['الجداول القانونية']});
    root.querySelectorAll('[data-legal-table]').forEach(button=>button.addEventListener('click',()=>openLegalTableEditor(button.dataset.legalTable)));
    root.querySelectorAll('[data-open-saved-table]').forEach(button=>button.addEventListener('click',()=>openLegalTableEditor(null,button.dataset.openSavedTable)));
    root.querySelectorAll('[data-delete-saved-table]').forEach(button=>button.addEventListener('click',()=>{
      const item= saved.find(entry=>entry.id===button.dataset.deleteSavedTable);if(!item)return;
      if(!window.confirm('هل تريد حذف الجدول «'+(item.title||'جدول قانوني')+'» نهائياً من هذا الجهاز؟'))return;
      writeLegalTables(saved.filter(entry=>entry.id!==item.id));renderLegalTables();
    }));
  }
  function openLegalTableEditor(type,savedId=null,pushHistory=true){
    const table=savedId?readLegalTables().find(item=>item.id===savedId):createLegalTable(type);
    if(!table)return;
    activeLegalTable=JSON.parse(JSON.stringify(table));
    if(pushHistory)window.app?.navigateTo('petitions',{parentView:'petitions',petitionLevel:'legal-table-editor',legalTableId:activeLegalTable.id});
    renderLegalTableEditor();
  }
  function renderLegalTableEditor(){
    const root=document.getElementById('petition-browse');const table=activeLegalTable;if(!root||!table)return;
    const total=legalTableTotal(table);
    const hasSerialColumn=table.columns.some(column=>/^(ت|التسلسل|#)$/.test(String(column).trim()));
    const autoIndexHeader=hasSerialColumn?'':'<th class="legal-table-index">#</th>';
    table.metadataFields=Array.isArray(table.metadataFields)?table.metadataFields:[];
    root.innerHTML='<div class="legal-table-editor"><div class="legal-table-editor-top"><button type="button" class="back-btn" id="legal-table-editor-back"><i class="fas fa-arrow-right"></i> الجداول القانونية</button><span class="legal-table-editor-status"><i class="fas fa-shield-halved"></i> حفظ محلي على هذا الجهاز</span></div><section class="legal-table-editor-heading"><span>محرر الجداول القانونية</span><label for="legal-table-title">عنوان الجدول</label><input id="legal-table-title" maxlength="140" value="'+esc(table.title)+'" placeholder="اكتب عنوان الجدول"><div class="legal-table-meta-heading"><strong>البيانات الإضافية أعلى الجدول</strong><button type="button" id="legal-table-add-meta"><i class="fas fa-plus"></i> إضافة حقل</button></div><div class="legal-table-meta-fields">'+(table.metadataFields.length?table.metadataFields.map((field,index)=>'<div class="legal-table-meta-field"><input data-meta-value="'+index+'" maxlength="320" value="'+esc(field.value||'')+'" placeholder="مثلاً: اسم المدعية: زهراء — رقم الدعوى: 123"><button type="button" data-remove-meta="'+index+'" aria-label="حذف الحقل"><i class="fas fa-trash"></i></button></div>').join(''):'<p class="legal-table-meta-empty">اكتب في كل حقل أي معلومة تريد إظهارها أعلى الجدول.</p>')+'</div></section><div class="legal-table-editor-hint"><i class="fas fa-circle-info"></i> اضغط داخل أي خلية لتعديلها. يمكنك تعديل أسماء الأعمدة، وإضافة أو حذف الصفوف والأعمدة.</div><div class="legal-table-scroll"><table class="legal-table-grid" aria-label="'+esc(table.title)+'"><thead><tr>'+autoIndexHeader+table.columns.map((column,index)=>'<th><input class="legal-table-column-name" data-column-name="'+index+'" aria-label="اسم العمود '+(index+1)+'" value="'+esc(column)+'"><button type="button" class="legal-table-remove-column" data-remove-column="'+index+'" aria-label="حذف العمود"><i class="fas fa-xmark"></i></button></th>').join('')+'<th class="legal-table-actions-heading">إجراء</th></tr></thead><tbody>'+table.rows.map((row,rowIndex)=>'<tr>'+(hasSerialColumn?'': '<th class="legal-table-row-number">'+(rowIndex+1).toLocaleString('en-US')+'</th>')+table.columns.map((column,columnIndex)=>'<td><input class="legal-table-cell" data-row="'+rowIndex+'" data-column="'+columnIndex+'" aria-label="الصف '+(rowIndex+1)+'، '+esc(column)+'" value="'+esc(/^(ت|التسلسل|#)$/.test(column.trim())?(rowIndex+1):(row[columnIndex]||''))+'" placeholder="—" '+(/^(ت|التسلسل|#)$/.test(column.trim())?'readonly':'')+'></td>').join('')+'<td class="legal-table-row-actions"><button type="button" data-remove-row="'+rowIndex+'" aria-label="حذف الصف '+(rowIndex+1)+'"><i class="fas fa-trash"></i></button></td></tr>').join('')+'</tbody></table></div><div class="legal-table-editor-footer"><div><span>عدد الصفوف</span><strong>'+table.rows.length.toLocaleString('en-US')+'</strong></div><div><span>عدد الأعمدة</span><strong>'+table.columns.length.toLocaleString('en-US')+'</strong></div><div><span>مجموع القيم المدخلة</span><strong>'+total.toLocaleString('en-US')+' د.ع</strong></div></div><div class="legal-table-print-settings"><label for="legal-table-print-font">حجم خط الطباعة</label><select id="legal-table-print-font"><option value="10">10</option><option value="11">11</option><option value="12">12</option><option value="13" selected>13</option><option value="14">14</option><option value="15">15</option><option value="16">16</option></select><label for="legal-table-print-orientation">اتجاه الورقة</label><select id="legal-table-print-orientation"><option value="portrait" selected>عمودي</option><option value="landscape">أفقي</option></select></div><div class="legal-table-toolbar legal-table-toolbar-bottom"><button type="button" class="primary" id="legal-table-add-row"><i class="fas fa-plus"></i> إضافة صف</button><button type="button" id="legal-table-add-column"><i class="fas fa-columns"></i> إضافة عمود</button><button type="button" id="legal-table-save"><i class="fas fa-floppy-disk"></i> حفظ الجدول</button><button type="button" id="legal-table-print"><i class="fas fa-file-pdf"></i> طباعة / PDF</button></div>';
    const tableEditorBack=document.getElementById('legal-table-editor-back');tableEditorBack?.addEventListener('click',()=>navigateBack('legal-tables'));
    window.MizanSectionNavigation?.wrapButton(tableEditorBack,{section:'العرائض والطلبات',trail:['الجداول القانونية',table.title||'تحرير الجدول']});
    document.getElementById('legal-table-title')?.addEventListener('input',event=>{table.title=event.target.value;});
    document.getElementById('legal-table-add-meta')?.addEventListener('click',()=>{table.metadataFields.push({value:''});renderLegalTableEditor();const fields=root.querySelectorAll('[data-meta-value]');fields[fields.length-1]?.focus();});
    root.querySelectorAll('[data-meta-value]').forEach(input=>input.addEventListener('input',event=>{table.metadataFields[Number(event.target.dataset.metaValue)].value=event.target.value;}));
    root.querySelectorAll('[data-remove-meta]').forEach(button=>button.addEventListener('click',()=>{table.metadataFields.splice(Number(button.dataset.removeMeta),1);renderLegalTableEditor();}));
    root.querySelectorAll('[data-column-name]').forEach(input=>input.addEventListener('input',event=>{table.columns[Number(event.target.dataset.columnName)]=event.target.value;}));
    root.querySelectorAll('[data-row][data-column]').forEach(input=>input.addEventListener('input',event=>{
      const row=Number(event.target.dataset.row),column=Number(event.target.dataset.column);table.rows[row][column]=event.target.value;
      if(/القيمة|السعر|المبلغ|الإجمالي|المجموع/i.test(table.columns[column])){const footer=root.querySelector('.legal-table-editor-footer div:last-child strong');if(footer)footer.textContent=legalTableTotal(table).toLocaleString('en-US')+' د.ع';}
    }));
    document.getElementById('legal-table-add-row')?.addEventListener('click',()=>{table.rows.push(table.columns.map(()=>''));renderLegalTableEditor();});
    document.getElementById('legal-table-add-column')?.addEventListener('click',()=>{
      const name='عمود جديد';table.columns.push(name);table.rows.forEach(row=>row.push(''));renderLegalTableEditor();
      const inputs=root.querySelectorAll('.legal-table-column-name');inputs[inputs.length-1]?.focus();inputs[inputs.length-1]?.select();
    });
    root.querySelectorAll('[data-remove-column]').forEach(button=>button.addEventListener('click',()=>{
      if(table.columns.length<=1){window.app?.showHomeNotice?.('تنبيه','يجب أن يحتوي الجدول على عمود واحد على الأقل.');return;}
      const index=Number(button.dataset.removeColumn);if(!window.confirm('حذف العمود «'+table.columns[index]+'» وجميع خلاياه؟'))return;
      table.columns.splice(index,1);table.rows.forEach(row=>row.splice(index,1));renderLegalTableEditor();
    }));
    root.querySelectorAll('[data-remove-row]').forEach(button=>button.addEventListener('click',()=>{
      if(table.rows.length<=1){window.app?.showHomeNotice?.('تنبيه','يجب أن يحتوي الجدول على صف واحد على الأقل.');return;}
      const index=Number(button.dataset.removeRow);table.rows.splice(index,1);renderLegalTableEditor();
    }));
    document.getElementById('legal-table-save')?.addEventListener('click',()=>{
      table.title=String(document.getElementById('legal-table-title')?.value||'').trim()||'جدول قانوني';
      table.updatedAt=new Date().toISOString();
      const saved=readLegalTables();const index=saved.findIndex(item=>item.id===table.id);
      if(index>=0)saved[index]=table;else saved.unshift(table);
      if(writeLegalTables(saved))window.app?.showHomeNotice?.('تم الحفظ','تم حفظ الجدول على هذا الجهاز بنجاح.');
    });
    table.printSettings=table.printSettings||{fontSize:13,orientation:'portrait'};
    const printFont=document.getElementById('legal-table-print-font'),printOrientation=document.getElementById('legal-table-print-orientation');
    if(printFont){printFont.value=String(table.printSettings.fontSize||13);printFont.addEventListener('change',event=>{table.printSettings.fontSize=Math.min(16,Math.max(10,Number(event.target.value)||13));});}
    if(printOrientation){printOrientation.value=table.printSettings.orientation==='landscape'?'landscape':'portrait';printOrientation.addEventListener('change',event=>{table.printSettings.orientation=event.target.value==='landscape'?'landscape':'portrait';});}
    document.getElementById('legal-table-print')?.addEventListener('click',()=>printLegalTable(table));
  }
  function printLegalTable(table){
    const popup=window.open('','_blank');if(!popup){window.app?.showHomeNotice?.('تعذر فتح الطباعة','اسمح بالنوافذ المنبثقة لهذا الموقع ثم حاول مجدداً.');return;}
    const serialIndex=table.columns.findIndex(column=>/^(ت|التسلسل|#)$/.test(String(column).trim()));
    const metadata=(table.metadataFields||[]).map(field=>String(field.value||'').trim()).filter(Boolean).map(value=>'<div class="meta-item">'+esc(value)+'</div>').join('');
    const printHeaders=(serialIndex<0?'<th>#</th>':'')+table.columns.map(name=>'<th>'+esc(name)+'</th>').join('');
    const rows=table.rows.map((row,rowIndex)=>'<tr>'+(serialIndex<0?'<td>'+(rowIndex+1).toLocaleString('en-US')+'</td>':'')+table.columns.map((column,index)=>'<td>'+esc(serialIndex===index?(rowIndex+1).toLocaleString('en-US'):(row[index]||''))+'</td>').join('')+'</tr>').join('');
    const totalIndex=table.columns.findIndex(name=>/الإجمالي|المجموع|السعر\s*الكلي|القيمة\s*الكلية/i.test(String(name)));
    const totalValue=legalTableTotal(table);
    const amountIndex=table.columns.findIndex(name=>/^(?!.*المفرد)(?!.*الوحدة).*(?:القيمة|السعر|المبلغ)/i.test(String(name)));
    const hasMoneyColumn=totalIndex>=0||amountIndex>=0;
    const totalRow=hasMoneyColumn?'<tfoot><tr class="legal-table-total-row"><th colspan="'+Math.max(1,table.columns.length+(serialIndex<0?1:0)-1)+'">المجموع الكلي</th><th>'+esc(totalValue.toLocaleString('en-US'))+' د.ع</th></tr></tfoot>':'';

    const settings=table.printSettings||{},fontSize=Math.min(16,Math.max(10,Number(settings.fontSize)||13)),orientation=settings.orientation==='landscape'?'landscape':'portrait';
    const pageSize=orientation==='portrait'?'A4 portrait':'A4 landscape';
    const tablePrintRoot=getComputedStyle(document.documentElement);
    const tablePrintTheme=':root{--mizan-print-table-ink:'+tablePrintRoot.getPropertyValue('--mizan-print-table-ink').trim()+';--mizan-print-table-paper:'+tablePrintRoot.getPropertyValue('--mizan-print-table-paper').trim()+';--mizan-print-table-header:'+tablePrintRoot.getPropertyValue('--mizan-print-table-header').trim()+';--mizan-print-table-total:'+tablePrintRoot.getPropertyValue('--mizan-print-table-total').trim()+'}';
    popup.document.open();
    popup.document.write('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(table.title)+'</title><style>'+tablePrintTheme+'*{box-sizing:border-box}html,body{margin:0;padding:0}body{font-family:Arial,Tahoma,sans-serif;font-size:'+fontSize+'pt;line-height:1.45;color:var(--mizan-print-table-ink);background:var(--mizan-print-table-paper);direction:rtl}h1{text-align:center;font-size:18pt;margin:0 0 7mm;font-weight:700}.meta{display:flex;flex-wrap:wrap;gap:3mm 8mm;margin-bottom:6mm;font-size:'+fontSize+'pt}.meta-item{min-width:28%;white-space:pre-wrap}table{width:100%;max-width:100%;border-collapse:collapse;border-spacing:0;table-layout:auto;direction:rtl;break-inside:avoid;page-break-inside:avoid}thead{display:table-header-group}tbody{break-inside:avoid;page-break-inside:avoid}th,td{border:1.2px solid var(--mizan-print-table-ink)!important;padding:2.2mm 1.8mm;text-align:center;vertical-align:middle;font-size:'+fontSize+'pt;line-height:1.35;overflow-wrap:anywhere;color:var(--mizan-print-table-ink)!important;background:var(--mizan-print-table-paper)}th{font-weight:700;background:var(--mizan-print-table-header)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}tbody tr{break-inside:avoid;page-break-inside:avoid}tfoot{display:table-row-group;break-inside:avoid;page-break-inside:avoid}.legal-table-total-row th,.legal-table-total-row td{font-weight:700;border-top:2px solid var(--mizan-print-table-ink)!important;background:var(--mizan-print-table-total)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact} @page{size:'+pageSize+';margin:8mm}@media print{html,body{width:auto;min-height:0;padding:0;margin:0}table{width:100%}}</style></head><body><h1>'+esc(table.title)+'</h1><section class="meta">'+metadata+'</section><table><thead><tr>'+printHeaders+'</tr></thead><tbody>'+rows+'</tbody>'+totalRow+'</table><script>window.addEventListener("load",()=>setTimeout(()=>window.print(),250));<\/script></body></html>');
    popup.document.close();
  }
  function renderCategories(){
    const root=document.getElementById('petition-browse');if(!root)return;
    const displayOrder=['civil','family','criminal','administrative','agency','correspondence-contracts','acknowledgments-undertakings'];
    const displayNames={
      civil:'عرائض البداءة',
      family:'أحوال شخصية',
      criminal:'جزائية وتحقيق',
      administrative:'إدارية'
    };
    const cards=displayOrder.map(id=>{
      const category=state.categories.find(item=>item.id===id);
      if(!category)return null;
      const count=state.petitionIndex.filter(item=>item.categoryId===id).length;
      return {
        title:displayNames[id]||category.name,
        description:category.description,
        icon:category.icon,
        count,
        unit:'نموذج',
        action:'category:'+id
      };
    }).filter(Boolean);
    root.innerHTML=window.MizanSectionCard.renderGrid(cards)+
      '<section class="petition-tools-section"><h3>أدوات مساعدة</h3>'+
      window.MizanSectionCard.renderGrid([{
        title:'الجداول القانونية',
        description:'إنشاء قوائم الأثاث والجداول القانونية وتنظيمها.',
        icon:'fas fa-table-cells-large',
        count:1,
        unit:'أداة',
        action:'legal-tables',
        variant:'wide'
      }])+'</section>';
    root.querySelector('[data-mizan-section-card-action="legal-tables"]')?.addEventListener('click',()=>openLegalTables());
    root.querySelectorAll('[data-mizan-section-card-action^="category:"]').forEach(button=>{
      button.addEventListener('click',()=>openCategory(button.dataset.mizanSectionCardAction.slice('category:'.length)));
    });
  }
  async function openCategory(categoryId,pushHistory=true){
    const category=state.categories.find(c=>c.id===categoryId);if(!category)return;
    state.categoryId=categoryId;state.templates=[];
    if(pushHistory)window.app.navigateTo('petitions',{parentView:'petitions',petitionLevel:'category',categoryId});
    const root=document.getElementById('petition-browse');if(!root)return;
    root.innerHTML='<div class="petition-loading">جاري تحميل نماذج القسم...</div>';
    try{const items=await loadTemplates(categoryId);if(state.categoryId!==categoryId)return;renderCards('',category,items);}
    catch(e){renderLoadError('تعذر تحميل نماذج هذا القسم. حاول مرة أخرى.');}
  }
  function renderCards(query,category,items){
    const root=document.getElementById('petition-browse');if(!root)return;
    const q=String(query||'').trim().toLowerCase();const source=items||state.templates;
    const filtered=source.filter(t=>!q||[t.name,t.category,t.description].join(' ').toLowerCase().includes(q));
    root.innerHTML='<button class="back-btn petition-category-back" id="petition-category-back"><i class="fas fa-arrow-right"></i> الأقسام</button><div class="petition-category-heading"><span>'+esc(category.name)+'</span></div><div class="petition-tools"><label><i class="fas fa-search"></i><input id="petition-search" placeholder="ابحث ضمن نماذج هذا القسم..."></label><span id="petition-count">'+filtered.length+' نموذج</span></div><div id="petition-template-grid" class="petition-template-grid"></div>';
    const categoryBack=document.getElementById('petition-category-back');categoryBack.onclick=()=>navigateBack('categories');
    window.MizanSectionNavigation?.wrapButton(categoryBack,{section:'العرائض والطلبات',trail:[category.name]});
    document.getElementById('petition-search').oninput=e=>drawTemplateCards(e.target.value,category,source);
    drawTemplateCards(q,category,source);
  }
  function drawTemplateCards(query,category,items){
    const grid=document.getElementById('petition-template-grid');if(!grid)return;const q=String(query||'').trim().toLowerCase();
    const filtered=items.filter(t=>!q||[t.name,t.category,t.description].join(' ').toLowerCase().includes(q));
    const count=document.getElementById('petition-count');if(count)count.textContent=filtered.length+' نموذج';
    grid.innerHTML=filtered.length?filtered.map(t=>'<div class="petition-template-card-wrap"><button type="button" class="petition-template-card" data-template="'+esc(t.uid)+'"><div class="petition-template-icon"><i class="'+esc(t.icon||'fas fa-file-signature')+'"></i></div><div><span>'+esc(category.name)+'</span><h3>'+esc(t.name)+'</h3><p>'+esc(t.description||'نموذج قابل للتعبئة والتعديل')+'</p></div><b>فتح النموذج ←</b></button>'+favoriteButtonHtml(t.uid)+'</div>').join(''):('<div class="petition-empty">'+(q?'لا توجد نماذج مطابقة حالياً.':'لا توجد نماذج منشورة في هذا القسم حالياً. يمكنك إضافة النماذج من لوحة الإدارة.')+'</div>');
    grid.querySelectorAll('[data-template]').forEach(btn=>btn.onclick=()=>start(btn.dataset.template));
    bindFavoriteButtons(grid,()=>drawTemplateCards(query,category,items));
  }
  async function start(uid,pushHistory=true){
    const categoryId=state.categoryId;
    const meta=Object.values(state.categoryTemplates).flat().find(t=>t.uid===uid)||state.templates.find(t=>t.uid===uid);
    if(!meta)return;
    const root=document.getElementById('petitions-section');if(!root)return;
    if(pushHistory)window.app.navigateTo('petitions',{parentView:'petitions',petitionLevel:'document',categoryId:state.categoryId,templateUid:uid});
    root.innerHTML='<div class="petitions-shell"><button class="back-btn" id="petition-loading-back"><i class="fas fa-arrow-right"></i> العودة للنماذج</button><div class="petition-loading">جاري تحميل النموذج...</div></div>';
    document.getElementById('petition-loading-back').onclick=()=>navigateBack('category');
    try{
      state.template=await loadDocument(uid);
      if(state.categoryId!==categoryId||!document.getElementById('petitions-section')?.isConnected)return;
      const drafts=readDrafts();
      state.branded=drafts[uid]?.branded===true;
      state.editedBody=plainTextToEditor(drafts[uid]?.body??state.template.body);
      state.savedBody=state.editedBody;
      state.editedLetterhead=normalizeLetterheadHtml(drafts[uid]?.letterhead||'');
      state.savedLetterhead=state.editedLetterhead;
      state.mode='read';
      renderDocument();
    }catch(e){
      if(state.categoryId!==categoryId)return;
      root.innerHTML='<div class="petitions-shell"><button class="back-btn" id="petition-load-fail-back">العودة للنماذج</button><div class="petition-empty">تعذر تحميل النموذج. حاول مرة أخرى.</div></div>';
      document.getElementById('petition-load-fail-back').onclick=()=>navigateBack('category');
    }
  }
  function documentHeader(){
    const t=state.template;
    return '<div class="petition-builder-head"><div><span>'+esc(t.category||'نموذج قانوني')+'</span><h2>'+esc(t.name)+'</h2><p>'+esc(t.description||'')+'</p></div></div>';
  }
  function documentBodyHtml(){
    return plainTextToEditor(state.editedBody??'');
  }
  function sanitizeLetterheadStyle(styleText){
    const parsed=document.createElement('span');
    parsed.setAttribute('style',String(styleText||''));
    const safe=[];
    const length=/^-?\d+(?:\.\d+)?(?:px|pt|em|rem|mm|cm|%)$/;
    const align=parsed.style.textAlign;
    const direction=parsed.style.direction;
    const bidi=parsed.style.unicodeBidi;
    const indent=parsed.style.textIndent;
    const whiteSpace=parsed.style.whiteSpace;
    const display=parsed.style.display;
    const size=parsed.style.fontSize;
    const weight=parsed.style.fontWeight;
    const fontStyle=parsed.style.fontStyle;
    const decoration=parsed.style.textDecoration;
    if(/^(left|right|center|justify|start|end)$/.test(align))safe.push('text-align:'+align);
    if(/^(rtl|ltr)$/.test(direction))safe.push('direction:'+direction);
    if(/^(normal|embed|bidi-override|isolate|isolate-override|plaintext)$/.test(bidi))safe.push('unicode-bidi:'+bidi);
    if(length.test(indent))safe.push('text-indent:'+indent);
    if(/^(normal|nowrap|pre|pre-wrap|pre-line)$/.test(whiteSpace))safe.push('white-space:'+whiteSpace);
    if(/^(block|inline|inline-block)$/.test(display))safe.push('display:'+display);
    ['marginLeft','marginRight','paddingLeft','paddingRight'].forEach(prop=>{
      const value=parsed.style[prop];
      if(length.test(value))safe.push(prop.replace(/[A-Z]/g,m=>'-'+m.toLowerCase())+':'+value);
    });
    if(/^(?:\d+(?:\.\d+)?)(?:px|pt|em|rem|%)$/.test(size))safe.push('font-size:'+size);
    if(/^(?:normal|bold|[1-9]00)$/.test(weight))safe.push('font-weight:'+weight);
    if(/^(?:normal|italic|oblique)$/.test(fontStyle))safe.push('font-style:'+fontStyle);
    if(/^(?:none|underline|line-through|overline)$/.test(decoration))safe.push('text-decoration:'+decoration);
    return safe.join(';');
  }
  function sanitizeLetterheadStyle(styleText){
    const parsed=document.createElement('span');
    parsed.setAttribute('style',String(styleText||''));
    const safe=[];
    const length=/^-?\d+(?:\.\d+)?(?:px|pt|em|rem|mm|cm|%)$/;
    const align=parsed.style.textAlign,direction=parsed.style.direction,bidi=parsed.style.unicodeBidi;
    const indent=parsed.style.textIndent,whiteSpace=parsed.style.whiteSpace,display=parsed.style.display;
    if(/^(left|right|center|justify|start|end)$/.test(align))safe.push('text-align:'+align);
    if(/^(rtl|ltr)$/.test(direction))safe.push('direction:'+direction);
    if(/^(normal|embed|bidi-override|isolate|isolate-override|plaintext)$/.test(bidi))safe.push('unicode-bidi:'+bidi);
    if(length.test(indent))safe.push('text-indent:'+indent);
    if(/^(normal|nowrap|pre|pre-wrap|pre-line)$/.test(whiteSpace))safe.push('white-space:'+whiteSpace);
    if(/^(block|inline|inline-block|flex|grid)$/.test(display))safe.push('display:'+display);
    ['marginLeft','marginRight','paddingLeft','paddingRight'].forEach(prop=>{
      const value=parsed.style[prop];
      if(length.test(value))safe.push(prop.replace(/[A-Z]/g,m=>'-'+m.toLowerCase())+':'+value);
    });
    const size=parsed.style.fontSize,weight=parsed.style.fontWeight,fontStyle=parsed.style.fontStyle,decoration=parsed.style.textDecoration;
    if(/^(?:\d+(?:\.\d+)?)(?:px|pt|em|rem|%)$/.test(size))safe.push('font-size:'+size);
    if(/^(?:normal|bold|[1-9]00)$/.test(weight))safe.push('font-weight:'+weight);
    if(/^(?:normal|italic|oblique)$/.test(fontStyle))safe.push('font-style:'+fontStyle);
    if(/^(?:none|underline|line-through|overline)$/.test(decoration))safe.push('text-decoration:'+decoration);
    return safe.join(';');
  }
  function sanitizeLetterheadCellHtml(source){
    const doc=new DOMParser().parseFromString(String(source??''),'text/html');
    const allowed=new Set(['SPAN','DIV','P','B','STRONG','EM','I','U','BR','SMALL']);
    Array.from(doc.body.querySelectorAll('*')).reverse().forEach(node=>{
      if(!allowed.has(node.tagName)){
        node.replaceWith(...Array.from(node.childNodes));
        return;
      }
      const style=sanitizeLetterheadStyle(node.getAttribute('style')||'');
      Array.from(node.attributes).forEach(attr=>node.removeAttribute(attr.name));
      if(style)node.setAttribute('style',style);
    });
    return doc.body.innerHTML;
  }
  function letterheadHtml(lawyerHtml,logoOverride,associationHtml,lawyerStyle,associationStyle,editable=false){
    const logoBase=location.pathname.includes('/exam-platform-v2')?'/exam-platform-v2/':'/';
    const imgUrl=logoOverride||(logoBase+'assets/iraqi-bar-association-modern.svg');
    const lawyer=lawyerHtml===undefined?'اسم المحامي':sanitizeLetterheadCellHtml(lawyerHtml);
    const association=associationHtml===undefined?'<strong>جمهورية العراق</strong><b>نقابة المحامين العراقيين</b>':sanitizeLetterheadCellHtml(associationHtml);
    const lawyerCss=sanitizeLetterheadStyle(lawyerStyle),associationCss=sanitizeLetterheadStyle(associationStyle);
    const editAttr=editable?' contenteditable="true" spellcheck="false"':'';
    return '<header class="petition-letterhead">'+
      '<div class="petition-head-cell petition-head-association petition-head-left" dir="rtl"'+editAttr+(associationCss?' style="'+esc(associationCss)+'"':'')+'>'+association+'</div>'+
      '<div class="petition-head-cell petition-head-logo petition-bar-logo" contenteditable="false"><img src="'+esc(imgUrl)+'" alt="شعار نقابة المحامين العراقيين"></div>'+
      '<div class="petition-head-cell petition-head-lawyer petition-head-right" dir="rtl"'+editAttr+(lawyerCss?' style="'+esc(lawyerCss)+'"':'')+'>'+lawyer+'</div>'+
      '</header>';
  }
  function normalizeLetterheadHtml(source,editable=false){
    if(!source)return '';
    try{
      const doc=new DOMParser().parseFromString(String(source),'text/html');
      const header=doc.body.querySelector('.petition-letterhead');
      if(!header)return '';
      const lawyer=header.querySelector('.petition-head-lawyer,.petition-head-right');
      const association=header.querySelector('.petition-head-association,.petition-head-left');
      const logo=header.querySelector('.petition-bar-logo img')?.getAttribute('src')||'';
      return letterheadHtml(
        lawyer?.innerHTML??'اسم المحامي',
        logo||undefined,
        association?.innerHTML??undefined,
        lawyer?.getAttribute('style')||'',
        association?.getAttribute('style')||'',
        editable
      );
    }catch(e){return '';}
  }
  function brandingToggleHtml(){
    return '<button type="button" class="petition-brand-toggle" id="petition-brand-toggle" aria-pressed="'+String(state.branded)+'"><i class="fas fa-scale-balanced"></i> '+(state.branded?'إخفاء ترويسة المحامي':'إظهار تصميم المحامي')+'</button>';
  }
  function renderDocument(){
    const root=document.getElementById('petitions-section'),t=state.template;
    if(!root||!t)return;
    root.innerHTML='<div class="petitions-shell petition-document-shell"><button class="back-btn" id="petition-document-back"><i class="fas fa-arrow-right"></i> النماذج</button>'+documentHeader()+brandingToggleHtml()+
      '<div class="petition-live-preview petition-document-preview" aria-label="معاينة المستند بحجم A4"><iframe class="petition-a4-preview-frame" title="معاينة المستند بحجم A4" tabindex="0"></iframe></div>'+
      '<div class="petition-document-actions">'+favoriteButtonHtml(t.uid)+'<button type="button" class="petition-primary" id="petition-edit"><i class="fas fa-pen-to-square"></i> تعديل المستند</button></div></div>';
    const documentPreview=root.querySelector('.petition-document-preview');
    const documentFrame=documentPreview?.querySelector('.petition-a4-preview-frame');
    if(documentFrame&&documentPreview)fitPetitionPreview(documentFrame,documentPreview,true);
    const documentBack=document.getElementById('petition-document-back');documentBack.onclick=()=>navigateBack('category');
    window.MizanSectionNavigation?.wrapButton(documentBack,{section:'العرائض والطلبات',trail:[state.categories.find(item=>item.id===state.categoryId)?.name||'النماذج',t.name||t.title||'معاينة المستند']});
    document.getElementById('petition-brand-toggle').onclick=()=>{state.branded=!state.branded;renderDocument();};
    bindFavoriteButtons(root);
    document.getElementById('petition-edit').onclick=()=>{state.mode='edit';renderEditor();};
  }
  function petitionEditorPagesHtml(bodyHtml,headerHtml){
    const chunks=String(bodyHtml??'').split(/<div data-petition-page-break="true"><\/div>/i);
    return chunks.map((chunk,index)=>'<article class="petition-a4 petition-rich-editor '+(state.branded?'is-branded':'')+'" data-petition-page="'+(index+1)+'">'+(index===0?(headerHtml||''):'')+'<div class="petition-doc-body">'+chunk+'</div></article>').join('');
  }
  function renderEditor(){
    const root=document.getElementById('petitions-section'),t=state.template;
    if(!root||!t)return;
    root.innerHTML='<div class="petitions-shell petition-editor-shell"><button class="back-btn" id="petition-editor-back"><i class="fas fa-arrow-right"></i> العودة للقراءة</button>'+documentHeader()+
      '<div class="petition-editor-branding">'+brandingToggleHtml()+'<input type="file" id="petition-logo-file" accept="image/*" hidden></div><div class="petition-editor-panel"><div class="petition-editor-toolbar" role="toolbar" aria-label="أدوات تنسيق المستند">'+
      '<label class="petition-font-size-control" title="حجم الخط">حجم الخط <select id="petition-font-size" aria-label="اختيار حجم الخط"><option value="">اختر</option><option value="12">12</option><option value="14">14</option><option value="16">16</option><option value="18">18</option><option value="20" selected>20</option><option value="22">22</option><option value="24">24</option><option value="28">28</option><option value="32">32</option><option value="36">36</option><option value="40">40</option><option value="48">48</option></select></label>'+
      '<span class="petition-editor-separator"></span>'+
      '<button type="button" data-indent-step="1" aria-label="إزاحة إلى اليمين" title="إزاحة إلى اليمين"><i class="fas fa-indent fa-flip-horizontal"></i></button>'+
      '<button type="button" data-indent-step="-1" aria-label="إزاحة إلى اليسار" title="إزاحة إلى اليسار"><i class="fas fa-outdent fa-flip-horizontal"></i></button>'+
      '<span class="petition-editor-separator"></span>'+
      '<button type="button" data-command="bold" aria-label="خط عريض" title="خط عريض"><strong>B</strong></button>'+
      '<button type="button" data-command="italic" aria-label="خط مائل" title="خط مائل"><em>I</em></button>'+
      '<button type="button" data-command="underline" aria-label="تسطير" title="تسطير"><u>U</u></button>'+
      '<span class="petition-editor-separator"></span>'+
      '<button type="button" data-command="justifyRight" aria-label="محاذاة لليمين" title="محاذاة لليمين"><i class="fas fa-align-right"></i></button>'+
      '<button type="button" data-command="justifyCenter" aria-label="توسيط" title="توسيط"><i class="fas fa-align-center"></i></button>'+
      '<button type="button" data-command="justifyLeft" aria-label="محاذاة لليسار" title="محاذاة لليسار"><i class="fas fa-align-left"></i></button>'+
      '<button type="button" data-command="insertUnorderedList" title="قائمة نقطية">• قائمة</button>'+
      '<button type="button" data-command="insertOrderedList" title="قائمة مرقمة">1. قائمة</button>'+
      '<button type="button" data-command="undo" aria-label="تراجع" title="تراجع"><i class="fas fa-rotate-left"></i></button>'+
      '<button type="button" data-command="redo" aria-label="إعادة" title="إعادة"><i class="fas fa-rotate-right"></i></button>'+
      '</div><div class="petition-editor-page-wrap" id="petition-editor-page-wrap"><div class="petition-editor-pages" id="petition-rich-editor" contenteditable="true" role="textbox" aria-multiline="true" aria-label="تحرير المستند كاملاً" dir="rtl">' + petitionEditorPagesHtml(plainTextToEditor(state.editedBody),state.branded?normalizeLetterheadHtml(state.editedLetterhead||letterheadHtml(),true):'') + '</div></div></div>'+
      '<div class="petition-live-preview" id="petition-live-preview" aria-label="معاينة ورقة A4" hidden><iframe class="petition-a4-preview-frame" title="معاينة المستند بحجم A4" tabindex="0"></iframe></div>'+
      '<div class="petition-document-actions petition-editor-actions" role="group" aria-label="إجراءات المستند"><button type="button" class="petition-secondary" id="petition-editor-cancel">إلغاء التعديلات</button><button type="button" class="petition-secondary" id="petition-editor-save">حفظ نسخة العمل</button><button type="button" class="petition-secondary" id="petition-editor-restore"><i class="fas fa-rotate-left"></i> استعادة النص الأصلي</button><button type="button" class="petition-primary" id="petition-editor-preview"><i class="fas fa-eye"></i> معاينة</button><button type="button" class="petition-primary" id="petition-editor-print"><i class="fas fa-print"></i> طباعة / حفظ PDF</button><button type="button" class="petition-secondary" id="petition-editor-word">تصدير Word</button></div></div>';
    const editor=document.getElementById('petition-rich-editor');
    const editorPageWrap=document.getElementById('petition-editor-page-wrap');
    if(editor&&editorPageWrap){paginatePetitionEditor(editor);fitPetitionEditorPage(editor,editorPageWrap);}
    if(editor){
      editor.addEventListener('input',()=>{
        paginatePetitionEditorPreservingCaret(editor);
        fitPetitionEditorPage(editor,editorPageWrap);
        syncEditorContent(editor);
      });
      // Keep Enter inside the lawyer-name grid cell. Native contenteditable
      // paragraph splitting creates a new grid item and moves it to the left.
      editor.addEventListener('keydown',event=>{
        if(event.key!=='Enter'||event.isComposing)return;
        const selection=window.getSelection();
        if(!selection||!selection.rangeCount)return;
        const range=selection.getRangeAt(0);
        let node=range.startContainer;
        if(node.nodeType===Node.TEXT_NODE)node=node.parentElement;
        const lawyerName=node?.closest?.('.petition-head-right');
        if(!lawyerName||!editor.contains(lawyerName))return;
        event.preventDefault();
        const lineBreak=document.createElement('br');
        range.deleteContents();
        range.insertNode(lineBreak);
        const caret=document.createRange();
        caret.setStartAfter(lineBreak);
        caret.collapse(true);
        selection.removeAllRanges();
        selection.addRange(caret);
      });
    }
    let savedEditorHtml=editor?.innerHTML??'';
    state.editorSavedHtml=savedEditorHtml;
    const editorToolbar=root.querySelector('.petition-editor-toolbar');
    if(editor&&editorToolbar){
      const mobileEditorQuery=window.matchMedia('(max-width: 600px) and (pointer: coarse)');
      const viewport=window.visualViewport;
      const toolbarHome=editorToolbar.parentNode;
      const toolbarMarker=document.createComment('petition-editor-toolbar-home');
      toolbarHome.insertBefore(toolbarMarker,editorToolbar);
      let keyboardActive=false;
      let baselineHeight=window.innerHeight;
      let closeTimer=0;
      let toolbarInteractionUntil=0;
      const toolbarIsActive=()=>editorToolbar.contains(document.activeElement);
      const markToolbarInteraction=()=>{toolbarInteractionUntil=Date.now()+2500;clearTimeout(closeTimer);};
      const setKeyboardToolbar=(active)=>{
        if(!mobileEditorQuery.matches)active=false;
        if(active===keyboardActive)return;
        keyboardActive=active;
        if(active){
          // Portal to body so fixed positioning is independent of the scrolling/transformed app shell.
          document.body.appendChild(editorToolbar);
          editorToolbar.classList.add('petition-toolbar-docked');
        }else{
          editorToolbar.classList.remove('petition-toolbar-docked');
          root.classList.remove('petition-keyboard-active');
          root.style.removeProperty('--petition-keyboard-offset');
          if(toolbarMarker.parentNode)toolbarMarker.parentNode.insertBefore(editorToolbar,toolbarMarker.nextSibling);
          baselineHeight=window.innerHeight;
        }
      };
      const updateMobileEditorToolbar=()=>{
        if(!mobileEditorQuery.matches){
          setKeyboardToolbar(false);
          return;
        }
        const visibleHeight=viewport?viewport.height:window.innerHeight;
        const visibleTop=viewport?viewport.offsetTop:0;
        const layoutHeight=window.innerHeight;
        const keyboardGap=Math.max(0,layoutHeight-visibleHeight-visibleTop);
        const keyboardReduced=baselineHeight-visibleHeight>100;
        const editorHasFocus=document.activeElement===editor;
        const toolbarHasFocus=toolbarIsActive();
        const toolbarInteractionPending=Date.now()<toolbarInteractionUntil;
        const keyboardOpen=(keyboardGap>100||keyboardReduced)&&
          (editorHasFocus||keyboardActive||toolbarHasFocus||toolbarInteractionPending);
        if(keyboardOpen){
          clearTimeout(closeTimer);
          setKeyboardToolbar(true);
          // Track the visual viewport's lower edge; do not add a second offset when the
          // browser has already resized the layout viewport to the keyboard.
          editorToolbar.style.bottom=Math.max(0,keyboardGap)+'px';
        }else if(keyboardActive&&!toolbarInteractionPending&&visibleHeight>=baselineHeight-80){
          // The keyboard can be dismissed while the editor retains focus.
          // Visibility, not editor blur, is the reliable close signal on mobile.
          clearTimeout(closeTimer);
          closeTimer=setTimeout(()=>{
            const nowHeight=viewport?viewport.height:window.innerHeight;
            const nowGap=Math.max(0,window.innerHeight-nowHeight-(viewport?viewport.offsetTop:0));
            const focusStillInToolbar=toolbarIsActive();
            if(nowHeight>=baselineHeight-80&&nowGap<=80&&!focusStillInToolbar&&Date.now()>=toolbarInteractionUntil){
              setKeyboardToolbar(false);
              editorToolbar.style.removeProperty('bottom');
            }
          },350);
        }else if(!keyboardActive){
          editorToolbar.style.removeProperty('bottom');
        }
      };
      editor.addEventListener('focus',()=>{
        clearTimeout(closeTimer);
        baselineHeight=Math.max(baselineHeight,window.innerHeight,viewport?viewport.height:0);
        setTimeout(updateMobileEditorToolbar,80);
      });
      editor.addEventListener('blur',()=>{
        clearTimeout(closeTimer);
        closeTimer=setTimeout(updateMobileEditorToolbar,250);
      });
      editorToolbar.addEventListener('pointerdown',markToolbarInteraction,{passive:true});
      editorToolbar.addEventListener('touchstart',markToolbarInteraction,{passive:true});
      editorToolbar.addEventListener('mousedown',markToolbarInteraction);
      editorToolbar.addEventListener('focusin',markToolbarInteraction);
      editorToolbar.addEventListener('change',markToolbarInteraction,true);
      if(viewport){
        viewport.addEventListener('resize',updateMobileEditorToolbar,{passive:true});
        viewport.addEventListener('scroll',updateMobileEditorToolbar,{passive:true});
      }
      window.addEventListener('resize',updateMobileEditorToolbar,{passive:true});
      mobileEditorQuery.addEventListener?.('change',updateMobileEditorToolbar);
    }
    const logoInput=document.getElementById('petition-logo-file');
    const logoImage=editor?.querySelector('.petition-bar-logo img');
    if(logoImage&&logoInput){
      logoImage.title='اضغط لاستبدال الشعار';
      logoImage.style.cursor='pointer';
      logoImage.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();logoInput.click();});
      logoInput.addEventListener('change',()=>{
        const file=logoInput.files&&logoInput.files[0];
        if(!file)return;
        if(!file.type.startsWith('image/')){alert('يرجى اختيار ملف صورة صالح.');logoInput.value='';return;}
        if(file.size>5*1024*1024){alert('حجم الصورة كبير. اختر صورة لا يتجاوز حجمها 5 ميغابايت.');logoInput.value='';return;}
        const reader=new FileReader();
        reader.onload=()=>{
          const image=new Image();
          image.onload=()=>{
            const scale=Math.min(1,360/Math.max(image.naturalWidth,image.naturalHeight));
            const canvas=document.createElement('canvas');
            canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
            canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
            canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
            logoImage.src=canvas.toDataURL('image/webp',0.82);
            syncEditorContent(editor);
            const preview=document.getElementById('petition-live-preview');
            if(preview&&!preview.hidden){const frame=preview.querySelector('.petition-a4-preview-frame');if(frame){fitPetitionPreview(frame,preview,true);}}
          };
          image.onerror=()=>alert('تعذر قراءة الصورة. جرّب صورة أخرى.');
          image.src=String(reader.result);
        };
        reader.onerror=()=>alert('تعذر تحميل الصورة.');
        reader.readAsDataURL(file);
        logoInput.value='';
      });
    }
    let dotPressTimer=null,dotPressStart=null;
    const clearDotPress=()=>{if(dotPressTimer!==null){clearTimeout(dotPressTimer);dotPressTimer=null;}};
    const selectDottedPlaceholder=(x,y)=>{
      let caret=null;
      if(document.caretPositionFromPoint){
        const point=document.caretPositionFromPoint(x,y);
        if(point)caret={node:point.offsetNode,offset:point.offset};
      }else if(document.caretRangeFromPoint){
        const point=document.caretRangeFromPoint(x,y);
        if(point)caret={node:point.startContainer,offset:point.startOffset};
      }
      if(!caret||caret.node.nodeType!==Node.TEXT_NODE||!editor.contains(caret.node))return;
      const text=caret.node.nodeValue||'';
      const pattern=/[.．…]{4,}/g;
      let match;
      while((match=pattern.exec(text))){
        const end=match.index+match[0].length;
        if(caret.offset>=match.index&&caret.offset<=end){
          const range=document.createRange();
          range.setStart(caret.node,match.index);
          range.setEnd(caret.node,end);
          const selection=window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          return;
        }
      }
    };
    editor.addEventListener('pointerdown',event=>{
      if(event.pointerType==='mouse'&&event.button!==0)return;
      clearDotPress();
      dotPressStart={x:event.clientX,y:event.clientY};
      const x=event.clientX,y=event.clientY;
      dotPressTimer=setTimeout(()=>{selectDottedPlaceholder(x,y);dotPressTimer=null;},500);
    });
    editor.addEventListener('pointermove',event=>{
      if(!dotPressStart)return;
      if(Math.abs(event.clientX-dotPressStart.x)>10||Math.abs(event.clientY-dotPressStart.y)>10)clearDotPress();
    });
    ['pointerup','pointercancel','pointerleave'].forEach(type=>editor.addEventListener(type,()=>{clearDotPress();dotPressStart=null;}));
    document.getElementById('petition-editor-back').onclick=()=>{
      const hasUnsavedChanges=editor.innerHTML!==savedEditorHtml;
      syncEditorContent(editor);
      if(hasUnsavedChanges){
        const leave=window.confirm('تنبيه: الرجوع الآن سيؤدي إلى فقدان التعديلات التي لم تحفظها كنسخة عمل. هل تريد الرجوع إلى معاينة المستند؟');
        if(!leave)return;
        state.editedBody=state.savedBody??t.body;
        state.editedLetterhead=state.savedLetterhead||'';
      }
      state.mode='read';
      renderDocument();
    };
    window.MizanSectionNavigation?.wrapButton(document.getElementById('petition-editor-back'),{section:'العرائض والطلبات',trail:[state.categories.find(item=>item.id===state.categoryId)?.name||'النماذج',t.name||t.title||'المستند','تعديل']});
    document.getElementById('petition-brand-toggle').onclick=()=>{syncEditorContent(editor);state.branded=!state.branded;renderEditor();};
    document.getElementById('petition-editor-cancel').onclick=()=>{state.editedBody=state.savedBody??t.body;state.editedLetterhead=state.savedLetterhead||'';renderDocument();};
    document.getElementById('petition-editor-save').onclick=()=>{if(saveDraft(editor)){savedEditorHtml=editor.innerHTML;state.editorSavedHtml=savedEditorHtml;}};
    document.getElementById('petition-editor-restore').onclick=()=>{
      if(!window.confirm('هل تريد استعادة النص الأصلي للمستند؟ ستُحذف نسخة العمل المحفوظة لهذا النموذج.'))return;
      state.editedBody=plainTextToEditor(t.body);
      state.savedBody=state.editedBody;
      state.editedLetterhead='';
      state.savedLetterhead='';
      try{
        const drafts=readDrafts();
        delete drafts[t.uid];
        localStorage.setItem('mizan-petition-drafts',JSON.stringify(drafts));
      }catch(e){
        alert('تعذّر حذف نسخة العمل المحفوظة. حاول مرة أخرى.');
        return;
      }
      renderEditor();
    };
    document.getElementById('petition-editor-preview').onclick=()=>{
      syncEditorContent(editor);
      const preview=document.getElementById('petition-live-preview');
      const panel=document.querySelector('.petition-editor-panel');
      const button=document.getElementById('petition-editor-preview');
      const showing=preview&&!preview.hidden;
      if(preview){
        const frame=preview.querySelector('.petition-a4-preview-frame');
        if(!showing){
          preview.hidden=false;
          if(frame){fitPetitionPreview(frame,preview,true);}
        }else{
          preview.hidden=true;
        }
      }
      if(panel)panel.hidden=!showing;
      if(button)button.innerHTML=showing?'<i class="fas fa-eye"></i> معاينة':'<i class="fas fa-pen"></i> متابعة التعديل';
      if(showing)editor.focus();
    };
    document.getElementById('petition-editor-print').onclick=()=>{syncEditorContent(editor);printPetition();};
    document.getElementById('petition-editor-word').onclick=()=>{syncEditorContent(editor);exportWord();};
    let savedEditorRange=null;
    const rememberEditorSelection=()=>{
      const selection=window.getSelection();
      if(selection&&selection.rangeCount&&editor.contains(selection.anchorNode))savedEditorRange=selection.getRangeAt(0).cloneRange();
    };
    editor.addEventListener('keyup',rememberEditorSelection);
    editor.addEventListener('mouseup',rememberEditorSelection);
    editor.addEventListener('input',rememberEditorSelection);
    // Mobile browsers may collapse the native selection when the font-size
    // control receives focus. Never replace the user's saved text range with
    // that temporary caret while interacting with the editor toolbar.
    document.addEventListener('selectionchange',()=>{
      if(editorToolbar?.contains(document.activeElement))return;
      rememberEditorSelection();
    });
    const restoreEditorSelection=()=>{
      if(!savedEditorRange||!editor.contains(savedEditorRange.commonAncestorContainer))return false;
      const selection=window.getSelection();selection.removeAllRanges();selection.addRange(savedEditorRange);return true;
    };
    const applyFontSize=size=>{
      if(!restoreEditorSelection())return;
      const selection=window.getSelection();
      if(!selection||!selection.rangeCount)return;
      const range=selection.getRangeAt(0).cloneRange();
      if(!editor.contains(range.commonAncestorContainer))return;

      if(range.collapsed){
        let target=range.startContainer;
        if(target.nodeType===Node.TEXT_NODE)target=target.parentElement;
        const block=target?.closest?.('.petition-head-right, p, li, h1, h2, h3, h4, h5, h6, div')||target;
        if(!block||!editor.contains(block))return;
        block.style.fontSize=size+'px';
      }else{
        // Insert boundary comments so a selection spanning multiple paragraphs
        // or A4 pages can be formatted without extracting/re-parenting block HTML.
        const startMarker=document.createComment('petition-font-start');
        const endMarker=document.createComment('petition-font-end');
        const endRange=range.cloneRange();
        endRange.collapse(false);
        endRange.insertNode(endMarker);
        const startRange=range.cloneRange();
        startRange.collapse(true);
        startRange.insertNode(startMarker);

        const walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT);
        const selectedNodes=[];
        let node;
        while((node=walker.nextNode())){
          const followsStart=!!(startMarker.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING);
          const precedesEnd=!!(endMarker.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_PRECEDING);
          if(followsStart&&precedesEnd&&node.nodeValue)selectedNodes.push(node);
        }

        // Wrap only the selected text nodes. Existing paragraphs, lists, page
        // containers and inline emphasis remain intact.
        for(let index=selectedNodes.length-1;index>=0;index--){
          const textNode=selectedNodes[index];
          if(!textNode.parentNode)continue;
          const span=document.createElement('span');
          span.style.fontSize=size+'px';
          textNode.parentNode.insertBefore(span,textNode);
          span.appendChild(textNode);
        }

        const restoredRange=document.createRange();
        restoredRange.setStartAfter(startMarker);
        restoredRange.setEndBefore(endMarker);
        startMarker.remove();
        endMarker.remove();
        selection.removeAllRanges();
        selection.addRange(restoredRange);
      }

      const activeSelection=window.getSelection();
      savedEditorRange=activeSelection&&activeSelection.rangeCount
        ?activeSelection.getRangeAt(0).cloneRange()
        :null;
      paginatePetitionEditorPreservingSelection(editor);
      rememberEditorSelection();
      fitPetitionEditorPage(editor,editorPageWrap);
      syncEditorContent(editor);
    };
    const fontSizeSelect=document.getElementById('petition-font-size');
    if(fontSizeSelect){
      fontSizeSelect.addEventListener('pointerdown',rememberEditorSelection);
      fontSizeSelect.addEventListener('mousedown',rememberEditorSelection);
      fontSizeSelect.addEventListener('touchstart',rememberEditorSelection,{passive:true});
      fontSizeSelect.addEventListener('change',()=>{
        const size=Number(fontSizeSelect.value);
        if(size>=8&&size<=72)applyFontSize(size);
        // Restore the text selection without immediately stealing focus from the
        // native mobile select popup; return focus to the editor after its UI closes.
        setTimeout(()=>{
          editor.focus({preventScroll:true});
          restoreEditorSelection();
        },120);
      });
    }
    const changeIndent=step=>{
      if(!restoreEditorSelection())return;
      const selection=window.getSelection();
      if(!selection||!selection.rangeCount)return;
      let range=selection.getRangeAt(0);
      if(!editor.contains(range.startContainer))return;
      const indentText='\u00a0\u00a0\u00a0\u00a0';
      if(step>0){
        const textNode=document.createTextNode(indentText);
        range.insertNode(textNode);
        range=document.createRange();
        range.setStart(textNode,indentText.length);
        range.collapse(true);
      }else{
        let node=range.startContainer,offset=range.startOffset;
        if(node.nodeType!==Node.TEXT_NODE){
          const walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT);
          let current,last=null;
          while((current=walker.nextNode())){
            if(current===node.childNodes?.[offset-1])last=current;
            if(current.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING)last=current;
          }
          if(last){node=last;offset=node.nodeValue.length;}
          else return;
        }
        let remaining=4;
        while(remaining>0&&node){
          const value=node.nodeValue||'';
          let i=offset-1;
          while(i>=0&&remaining>0&&(value[i]==='\u00a0'||value[i]===' ')){i--;remaining--;}
          const removeFrom=i+1,removeCount=offset-removeFrom;
          if(removeCount>0){node.deleteData(removeFrom,removeCount);offset=removeFrom;}
          if(remaining===0)break;
          let previous=node.previousSibling;
          while(previous&&previous.nodeType!==Node.TEXT_NODE){
            if(previous.nodeType===Node.ELEMENT_NODE&&previous.lastChild){previous=previous.lastChild;while(previous&&previous.lastChild)previous=previous.lastChild;}
            else previous=previous.previousSibling;
          }
          if(!previous||previous.nodeType!==Node.TEXT_NODE)break;
          node=previous;offset=node.nodeValue.length;
        }
        range=document.createRange();
        range.setStart(node,Math.min(offset,node.nodeValue.length));
        range.collapse(true);
      }
      editor.focus();
      selection.removeAllRanges();selection.addRange(range);
      savedEditorRange=range.cloneRange();
      // Pagination rebuilds page containers and moves content nodes. Preserve
      // the live caret through that operation, then refresh the saved range.
      paginatePetitionEditorPreservingCaret(editor);
      rememberEditorSelection();
      fitPetitionEditorPage(editor,editorPageWrap);
      syncEditorContent(editor);
    };
    root.querySelectorAll('[data-indent-step]').forEach(btn=>{
      btn.addEventListener('mousedown',event=>{rememberEditorSelection();event.preventDefault();});
      btn.onclick=()=>changeIndent(Number(btn.dataset.indentStep));
    });
    root.querySelectorAll('[data-command]').forEach(btn=>{
      btn.addEventListener('mousedown',event=>event.preventDefault());
      btn.addEventListener('pointerdown',event=>{rememberEditorSelection();event.preventDefault();});
      btn.onclick=()=>{
        if(!restoreEditorSelection())return;
        editor.focus({preventScroll:true});
        if(!restoreEditorSelection())return;
        const applied=document.execCommand(btn.dataset.command,false,null);
        if(applied){
          const selection=window.getSelection();
          if(selection&&selection.rangeCount&&editor.contains(selection.anchorNode)){
            savedEditorRange=selection.getRangeAt(0).cloneRange();
          }
          paginatePetitionEditorPreservingSelection(editor);
          rememberEditorSelection();
          fitPetitionEditorPage(editor,editorPageWrap);
          syncEditorContent(editor);
        }
      };
    });
  }
  function plainTextToEditor(text){
    const value=String(text??'');
    const html=/<\/?(?:p|br|strong|b|em|i|u|ul|ol|li|div|h[1-6])\b/i.test(value)
      ?value
      :esc(value).split('\n').map(line=>line?'<p>'+line+'</p>':'<p><br></p>').join('');
    return indentPetitionSignature(html);
  }
  function indentPetitionSignature(html){
    const doc=new DOMParser().parseFromString(String(html??''),'text/html');
    const paragraphs=Array.from(doc.body.querySelectorAll('p'));
    const thanksIndex=paragraphs.findIndex(p=>/مع\s+الشكر\s+والتقدير/.test(p.textContent||''));
    if(thanksIndex<0)return doc.body.innerHTML;
    let found=false;
    for(let i=thanksIndex+1;i<paragraphs.length;i++){
      const p=paragraphs[i];
      const text=(p.textContent||'').trim();
      if(/^(المرفقات|المرفقـات)\s*[:：]?/.test(text))break;
      if(!text)continue;
      if(/^(المدعي|المدعية|وكيله\s+المحامي|وكيلها\s+المحامي|بموجب\s+الوكالة\s+المرفقة)/.test(text)){
        p.removeAttribute('dir');
        p.style.removeProperty('text-align');
        p.style.removeProperty('direction');
        p.style.removeProperty('width');
        p.style.removeProperty('display');
        p.style.whiteSpace='pre-wrap';
        if(p.dataset.petitionIndent==='true'){
          const first=p.firstChild;
          if(first&&first.nodeType===Node.TEXT_NODE){
            first.textContent=first.textContent.replace(/^[ \u00a0]+/,'');
            if(!first.textContent)p.removeChild(first);
          }
        }
        p.insertBefore(doc.createTextNode('                                                                                               '),p.firstChild);
        p.dataset.petitionIndent='true';
        found=true;
      }else if(found)break;
    }
    return doc.body.innerHTML;
  }
  function syncEditorContent(editor){
    if(!editor)return;
    const pages=Array.from(editor.querySelectorAll('[data-petition-page]'));
    const first=pages[0];
    const header=first?.querySelector('.petition-letterhead');
    state.editedLetterhead=header?header.outerHTML:'';
    state.editedBody=pages.map(page=>page.querySelector('.petition-doc-body')?.innerHTML||'').join('<div data-petition-page-break="true"></div>');
  }
  function readDrafts(){
    try{return JSON.parse(localStorage.getItem('mizan-petition-drafts')||'{}');}
    catch(e){return {};}
  }
  function saveDraft(editor){
    syncEditorContent(editor);
    try{
      const drafts=readDrafts();
      drafts[state.template.uid]={name:state.template.name,body:state.editedBody,letterhead:state.editedLetterhead,branded:state.branded===true,updatedAt:new Date().toISOString()};
      localStorage.setItem('mizan-petition-drafts',JSON.stringify(drafts));
      state.savedBody=state.editedBody;
      state.savedLetterhead=state.editedLetterhead;
      const button=document.getElementById('petition-editor-save');
      if(button){button.innerHTML='<i class="fas fa-check"></i> تم حفظ نسخة العمل';setTimeout(()=>{if(button.isConnected)button.textContent='حفظ نسخة العمل';},1800);}
      return true;
    }catch(e){alert('تعذر حفظ نسخة العمل على هذا الجهاز. انسخ النص أو صدّره إلى Word.');return false;}
  }
  function buildPrintHtml(){
    const t=state.template;if(!t)return '';
    const bodyHtml=plainTextToEditor(state.editedBody??t.body);
    const bodyPages=bodyHtml.split(/<div data-petition-page-break="true"><\/div>/i);
    const branded=state.branded;
    const header=branded?normalizeLetterheadHtml(state.editedLetterhead||letterheadHtml(),false):'';
    const pageMarkup=bodyPages.map((part,index)=>'<article class="petition-a4 '+(branded?'is-branded':'')+'" data-petition-page="'+(index+1)+'">'+(index===0?header:'')+'<div class="petition-doc-body">'+part+'</div></article>').join('');
    const petitionPrintRoot=getComputedStyle(document.documentElement);const petitionPrintTheme=':root{--mizan-petition-print-navy:'+petitionPrintRoot.getPropertyValue('--mizan-petition-print-navy').trim()+';--mizan-petition-print-ink:'+petitionPrintRoot.getPropertyValue('--mizan-petition-print-ink').trim()+';--mizan-petition-print-paper:'+petitionPrintRoot.getPropertyValue('--mizan-petition-print-paper').trim()+';--mizan-petition-print-gold:'+petitionPrintRoot.getPropertyValue('--mizan-petition-print-gold').trim()+';--mizan-petition-print-watermark:'+petitionPrintRoot.getPropertyValue('--mizan-petition-print-watermark').trim()+'}';const css=petitionPrintTheme+'@font-face{font-family:"AMoshref Thulth";src:url("https://cdn.jsdelivr.net/gh/mokhtarbsaid/rare-arabic-fonts@415c96ea2ee5bd29f46691460f944c0cc9676e1b/amoshref-thulth/amoshref-thulth.ttf") format("truetype");font-style:normal;font-weight:400;font-display:swap}@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;background:var(--mizan-petition-print-paper);color:var(--mizan-petition-print-ink);font-family:Arial,Tahoma,sans-serif;direction:rtl}.petition-a4{position:relative;width:210mm;height:297mm;min-height:297mm;margin:0 auto;padding:'+(branded?'12mm 14mm 17mm':'20mm 17mm')+';background:var(--mizan-petition-print-paper);color:var(--mizan-petition-print-ink);direction:rtl;border:1.4mm solid var(--mizan-petition-print-navy);outline:.55mm solid var(--mizan-petition-print-gold);outline-offset:-3mm;overflow:hidden;break-after:auto;page-break-after:auto}.petition-a4:before{content:"";position:absolute;inset:4.5mm;border:.35mm solid var(--mizan-petition-print-gold);pointer-events:none}.petition-a4:after{content:"⚖";position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);font-size:105mm;color:var(--mizan-petition-print-watermark);pointer-events:none}.petition-letterhead{position:relative;z-index:1;display:grid;grid-template-columns:minmax(0,1fr) 17mm minmax(0,1fr);grid-template-rows:22mm;align-items:center;gap:3mm;padding:1mm 1mm 4mm;margin:0 0 4mm;border-bottom:.7mm solid var(--mizan-petition-print-navy);direction:ltr}.petition-head-side{text-align:center;color:var(--mizan-petition-print-navy);line-height:1.25;min-width:0;direction:rtl;unicode-bidi:plaintext}.petition-head-side strong,.petition-head-side b{direction:rtl;unicode-bidi:plaintext}.petition-head-side strong{display:block;font-size:16px}.petition-head-side b{display:block;margin-top:1.5mm;font-size:12px}.petition-head-right,.petition-head-right *{font-family:"AMoshref Thulth",Tahoma,serif;font-synthesis:weight}.petition-head-cell{box-sizing:border-box;min-width:0;min-height:22mm;display:flex;flex-direction:column;justify-content:center;overflow:visible;direction:rtl;unicode-bidi:plaintext}.petition-head-right{display:flex;min-height:22mm;flex-direction:column;justify-content:center;text-align:right;font-size:17px;font-weight:400;white-space:normal;overflow:visible}.petition-head-left{min-height:22mm;display:flex;flex-direction:column;justify-content:center;text-align:center}.petition-head-logo{width:17mm;height:22mm;min-height:0;margin:auto;display:flex;align-items:center;justify-content:center}.petition-bar-logo img{width:100%;height:100%;object-fit:contain}.petition-doc-body{position:relative;z-index:1;font-size:20px;line-height:1.5;text-align:justify;overflow-wrap:break-word;word-spacing:0;height:234mm;max-height:234mm;min-height:0;overflow:hidden}.petition-a4:not(.is-branded) .petition-doc-body{height:254mm;max-height:254mm}.petition-doc-body p{margin:0;line-height:1.5;orphans:2;widows:2;white-space:pre-wrap}.petition-doc-body li{line-height:1.5}.petition-doc-body u,.petition-doc-body [style*="text-decoration: underline"],.petition-doc-body [style*="text-decoration-line: underline"],.petition-doc-body [style*="underline"]{text-underline-offset:.35em!important;text-decoration-thickness:1px}.petition-doc-body ul,.petition-doc-body ol{padding-right:1.6em}.petition-document-title{font-size:21px;font-weight:bold}.petition-signature{margin-top:12mm;position:relative;z-index:1}';
    return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(t.name)+'</title><style>'+css+'.petition-a4{height:297mm;min-height:297mm;max-height:297mm;overflow:hidden;break-after:page;page-break-after:always}.petition-a4:last-child{break-after:auto;page-break-after:auto} .petition-a4[data-petition-page]:not([data-petition-page="1"]) .petition-doc-body{height:265mm;max-height:265mm}.petition-doc-body{min-height:0;overflow:hidden}</style></head><body>'+pageMarkup+'</body></html>';
  }
  function splitPetitionBlock(block,targetBody){
    if(!block||!['P','DIV','LI'].includes(block.tagName)||!block.textContent||block.textContent.length<2)return null;
    const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
    const nodes=[];let total=0,node;
    while((node=walker.nextNode())){nodes.push({node,start:total,end:total+node.nodeValue.length});total+=node.nodeValue.length;}
    if(total<2)return null;
    const locate=offset=>{
      for(const item of nodes)if(offset<=item.end)return {node:item.node,offset:Math.max(0,offset-item.start)};
      const last=nodes[nodes.length-1];return {node:last.node,offset:last.node.nodeValue.length};
    };
    const fits=count=>{
      const end=locate(count),range=document.createRange();
      range.setStart(nodes[0].node,0);range.setEnd(end.node,end.offset);
      const fragment=range.cloneContents(),probe=block.cloneNode(false);
      probe.appendChild(fragment);targetBody.appendChild(probe);
      const fit=targetBody.scrollHeight<=targetBody.clientHeight+1;
      targetBody.removeChild(probe);return fit;
    };
    let low=1,high=total-1,best=0;
    while(low<=high){
      const mid=(low+high)>>1;
      if(fits(mid)){best=mid;low=mid+1;}else high=mid-1;
    }
    if(!best)return null;
    while(best>0){
      const previous=block.textContent.slice(0,best);
      if(/\s$/.test(previous))break;
      best--;
    }
    if(!best)return null;
    const end=locate(best),range=document.createRange();
    range.setStart(nodes[0].node,0);range.setEnd(end.node,end.offset);
    const first=block.cloneNode(false),firstContent=range.extractContents();
    first.appendChild(firstContent);
    const remainder=block.cloneNode(false);
    while(block.firstChild)remainder.appendChild(block.firstChild);
    return {first,remainder};
  }
  function paginatePetitionEditorPreservingSelection(editor){
    const selection=window.getSelection();
    let startMarker=null,endMarker=null;
    if(selection&&selection.rangeCount&&editor.contains(selection.anchorNode)&&editor.contains(selection.focusNode)){
      const range=selection.getRangeAt(0).cloneRange();
      const makeMarker=attribute=>{
        const marker=document.createElement('span');
        marker.setAttribute(attribute,'');
        marker.setAttribute('aria-hidden','true');
        marker.textContent='\u200b';
        return marker;
      };
      if(range.collapsed){
        startMarker=makeMarker('data-petition-selection-caret');
        const caret=range.cloneRange();
        caret.insertNode(startMarker);
      }else{
        endMarker=makeMarker('data-petition-selection-end');
        const end=range.cloneRange();
        end.collapse(false);
        end.insertNode(endMarker);
        startMarker=makeMarker('data-petition-selection-start');
        const start=range.cloneRange();
        start.collapse(true);
        start.insertNode(startMarker);
      }
    }
    paginatePetitionEditor(editor);
    const liveStart=startMarker&&editor.querySelector('[data-petition-selection-start],[data-petition-selection-caret]');
    const liveEnd=endMarker&&editor.querySelector('[data-petition-selection-end]');
    if(liveStart&&selection){
      const restored=document.createRange();
      if(liveEnd)restored.setStartAfter(liveStart);
      else restored.setStartBefore(liveStart);
      if(liveEnd)restored.setEndBefore(liveEnd);
      else restored.collapse(true);
      selection.removeAllRanges();
      selection.addRange(restored);
      liveStart.remove();
      if(liveEnd)liveEnd.remove();
    }
  }
  function paginatePetitionEditorPreservingCaret(editor){
    paginatePetitionEditorPreservingSelection(editor);
  }
  function paginatePetitionEditor(editor){
    if(!editor)return;
    const existing=Array.from(editor.querySelectorAll('[data-petition-page]'));
    if(!existing.length)return;
    const first=existing[0];
    const header=first.querySelector('.petition-letterhead');
    const allBlocks=existing.flatMap(page=>Array.from(page.querySelector('.petition-doc-body')?.children||[]));
    existing.slice(1).forEach(page=>page.remove());
    let body=first.querySelector('.petition-doc-body');
    if(!body)return;
    body.replaceChildren();
    const makePage=number=>{
      const next=first.cloneNode(false);
      next.dataset.petitionPage=String(number);
      next.classList.toggle('is-branded',state.branded);
      const nextHeader=next.querySelector('.petition-letterhead');
      if(nextHeader)nextHeader.remove();
      const nextBody=document.createElement('div');
      nextBody.className='petition-doc-body';
      next.appendChild(nextBody);
      editor.appendChild(next);
      return {page:next,body:nextBody};
    };
    let pageNumber=1;
    for(const original of allBlocks){
      let block=original;
      while(block){
        body.appendChild(block);
        if(body.scrollHeight<=body.clientHeight+1)break;
        body.removeChild(block);
        if(body.children.length===0){
          const split=splitPetitionBlock(block,body);
          if(split){
            body.appendChild(split.first);
            block=split.remainder;
            const next=makePage(++pageNumber);body=next.body;
            continue;
          }
          body.appendChild(block);
          break;
        }
        const next=makePage(++pageNumber);body=next.body;
      }
    }
    if(header&&first.firstChild!==header)first.insertBefore(header,first.firstChild);
    if(!allBlocks.length)body.replaceChildren(document.createElement('p'));
  }
  function fitPetitionEditorPage(editor,container){
    if(!editor||!container)return;
    const applyScale=()=>{
      if(!editor.isConnected||!container.isConnected)return;
      const layoutWidth=container.clientWidth;
      if(!layoutWidth)return;
      const previousWidth=Number(editor.dataset.petitionFitWidth||0);
      const pageWidth=210*96/25.4;
      const pageHeight=pageWidth*(297/210);
      const pages=Array.from(editor.querySelectorAll('[data-petition-page]'));
      // Preserve the user's current page scale across pinch zoom and keyboard
      // changes. Recalculate it only when the actual layout column changes.
      const currentScale=pages.length?parseFloat(pages[0].style.zoom)||1:1;
      const scale=previousWidth&&Math.abs(previousWidth-layoutWidth)<2
        ?currentScale
        :Math.min(1,Math.max(1,layoutWidth-24)/pageWidth);
      editor.style.display='flex';
      editor.style.flexDirection='column';
      editor.style.alignItems='center';
      editor.style.justifyContent='flex-start';
      editor.style.boxSizing='border-box';
      editor.style.width='100%';
      editor.style.minWidth='0';
      editor.style.maxWidth='100%';
      pages.forEach(page=>{
        page.style.boxSizing='border-box';
        page.style.width='210mm';
        page.style.minWidth='210mm';
        page.style.maxWidth='210mm';
        page.style.flex='0 0 auto';
        page.style.zoom=String(scale);
        page.style.transform='none';
        page.style.margin='0 0 8mm';
        page.style.position='relative';
      });
      if(pages.length)pages[pages.length-1].style.marginBottom='0';
      container.style.boxSizing='border-box';
      container.style.width='100%';
      container.style.maxWidth='100%';
      container.style.minWidth='0';
      container.style.overflow='visible';
      container.style.height=(pages.length*pageHeight*scale+(Math.max(0,pages.length-1)*8*96/25.4*scale))+'px';
      editor.dataset.petitionFitWidth=String(layoutWidth);
    };
    applyScale();
    if(!container.dataset.fitBound){
      if('ResizeObserver' in window){
        const observer=new ResizeObserver(entries=>{
          const entry=entries[0];
          if(entry&&Math.abs(entry.contentRect.width-Number(editor.dataset.petitionFitWidth||0))>=2)applyScale();
        });
        observer.observe(container);
        container._petitionResizeObserver=observer;
      }
      // Window resize is retained for orientation/layout changes. The width
      // guard prevents keyboard appearance or pinch zoom from resetting scale.
      window.addEventListener('resize',()=>applyScale(),{passive:true});
      container.dataset.fitBound='true';
    }
  }
  function fitPetitionPreview(frame,container,refresh=false){
    if(!frame||!container)return;
    const applyPageScale=()=>{
      const pageWidth=210*96/25.4;
      const availableWidth=Math.max(1,container.clientWidth);
      const scale=Math.min(1,availableWidth/pageWidth);
      const pageHeight=pageWidth*(297/210);
      const doc=frame.contentDocument;
      if(!doc)return;
      const pages=Array.from(doc.querySelectorAll('.petition-a4'));
      frame.style.display='block';
      frame.style.width='100%';
      frame.style.height=(Math.max(1,pages.length)*pageHeight*scale)+'px';
      frame.style.border='0';
      frame.style.margin='0';
      doc.documentElement.style.width='210mm';
      doc.documentElement.style.minWidth='210mm';
      doc.documentElement.style.direction='ltr';
      doc.documentElement.style.margin='0';
      doc.documentElement.style.padding='0';
      doc.documentElement.style.overflow='hidden';
      doc.body.style.width='210mm';
      doc.body.style.minWidth='210mm';
      doc.body.style.direction='ltr';
      doc.body.style.margin='0';
      doc.body.style.padding='0';
      doc.body.style.overflow='visible';
      doc.body.style.transformOrigin='top left';
      doc.body.style.transform='scale('+scale+')';
      doc.body.style.height=(pages.length*297)+'mm';
      pages.forEach(page=>{
        page.style.width='210mm';
        page.style.height='297mm';
        page.style.minHeight='297mm';
        page.style.maxHeight='297mm';
        page.style.margin='0';
        page.style.direction='rtl';
        page.style.transform='none';
      });
    };
    if(refresh||!frame.srcdoc){
      const html=buildPrintHtml();
      if(!html)return;
      frame.onload=applyPageScale;
      frame.srcdoc=html;
    }else applyPageScale();
    if(!container.dataset.fitBound){
      window.addEventListener('resize',applyPageScale,{passive:true});
      container.dataset.fitBound='true';
    }
  }
  function printPetition(){
    const html=buildPrintHtml();if(!html)return;
    const w=window.open('','_blank');
    if(!w)return alert('اسمح بالنوافذ المنبثقة من المتصفح ثم أعد المحاولة.');
    w.document.open();w.document.write(html);w.document.close();
    const print=()=>{w.focus();w.print();};
    if(w.document.readyState==='complete')setTimeout(print,100);else w.onload=()=>setTimeout(print,100);
  }
  function exportWord(){
    const html=buildPrintHtml();if(!html)return;
    const blob=new Blob(['\ufeff',html],{type:'application/msword'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);
    a.download=(state.template.name||'مستند').replace(/[\\/:*?"<>|]/g,'_')+'.doc';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  async function restoreHistoryState(historyState={}){
    const level=historyState.petitionLevel||'categories';
    try{
      const auth=window.publicAuth;
      if(!auth?.user){renderHome();auth?.requireAuth?.(()=>open(false));return;}
      await auth.whenFirestoreReady?.();
      const [access]=await Promise.all([loadPetitionAccess(),loadCategories()]);
      if(!access.enabled){renderHome();renderAccessGate(access);return;}
      if(level==='favorites'){await openFavorites(false);return;}
      if(level==='legal-tables'){state.template=null;state.categoryId=null;renderHome();renderLegalTables();return;}
      if(level==='legal-table-editor'&&historyState.legalTableId){const table=readLegalTables().find(item=>item.id===historyState.legalTableId);if(table){state.template=null;state.categoryId=null;renderHome();openLegalTableEditor(null,table.id,false);return;}state.template=null;state.categoryId=null;renderHome();renderLegalTables();return;}
      if(level==='document'&&historyState.categoryId&&historyState.templateUid){
        state.categoryId=historyState.categoryId;
        await loadTemplates(state.categoryId);
        await start(historyState.templateUid,false);
        return;
      }
      if(level==='category'&&historyState.categoryId){
        state.template=null;
        await openCategory(historyState.categoryId,false);
        return;
      }
      state.template=null;
      state.categoryId=null;
      renderHome();
      renderCategories();
    }catch(e){
      state.template=null;
      state.categoryId=null;
      renderHome();
      renderLoadError('تعذر استعادة قسم العرائض. حاول مرة أخرى.');
    }
  }
  function handleEditorHistoryBack(){
    if(state.mode!=='edit'||!state.template)return false;
    const editor=document.getElementById('petition-rich-editor');
    const hasUnsavedChanges=!!editor&&editor.innerHTML!==(state.editorSavedHtml??'');
    if(hasUnsavedChanges){
      const leave=window.confirm('تنبيه: الرجوع الآن سيؤدي إلى فقدان التعديلات التي لم تحفظها كنسخة عمل. هل تريد الخروج من محرر المستند؟');
      if(!leave){
        // popstate has already moved one entry back; restore the editor entry so
        // Android's physical Back button leaves the user in the same editor.
        history.pushState({
          ...(history.state || {}),
          view:'petitions',
          petitionLevel:'document',
          categoryId:state.categoryId,
          templateUid:state.template.uid,
          bookId:null,
          chapter:null
        },'',window.location.href);
        return true;
      }
      state.editedBody=state.savedBody??state.template.body;
      state.editedLetterhead=state.savedLetterhead||'';
    }
    state.mode='read';
    return false;
  }
  function getCurrentDocumentCategory(){return state.template&&state.categoryId?state.categoryId:null;}
  function backToCategoryFromDocument(){
    const categoryId=getCurrentDocumentCategory();
    if(!categoryId)return false;
    state.template=null;
    state.mode='read';
    const category=state.categories.find(c=>c.id===categoryId);
    const items=state.categoryTemplates[categoryId];
    renderHome();
    if(category&&items)renderCards('',category,items);
    else openCategory(categoryId,false);
    return true;
  }
  Object.assign(window.petitions,{open,openFavorites,openLegalTables,renderHome,loadTemplates,loadCategories,restoreHistoryState,handleEditorHistoryBack,getCurrentDocumentCategory,backToCategoryFromDocument,loadSearchIndex:loadPetitionIndex});
})();
