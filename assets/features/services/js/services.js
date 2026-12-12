/* Mizan Services Portal — category navigation and searchable service catalogue. */
(function(){
  'use strict';
  const DATA_URL='assets/features/services/data/services.json';
  const state={categories:[],services:[],activeCategory:'all',query:''};
  const categoryRoot=document.getElementById('services-categories');
  const resultsRoot=document.getElementById('services-results');
  const searchInput=document.getElementById('services-search-input');
  const backButton=document.getElementById('services-back');
  const toolbar=document.querySelector('.services-toolbar');
  const toolbarTitle=toolbar?.querySelector('h3');
  const toolbarDescription=toolbar?.querySelector('p');
  const searchLabel=searchInput?.closest('.services-search');
  if(!categoryRoot||!resultsRoot||!searchInput||!backButton||!toolbar||!toolbarTitle||!toolbarDescription)return;
  let categoryBackButton=null;

  function escapeHtml(value){
    return String(value==null?'':value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  }
  function safeUrl(value){
    try{const url=new URL(String(value||''),window.location.href);return ['http:','https:'].includes(url.protocol)?url.href:'';}catch(_){return '';}
  }
  function renderCategories(){
    categoryRoot.innerHTML=state.categories.map(category=>{
      return '<button type="button" class="services-category" data-services-category="'+escapeHtml(category.id)+'" aria-label="فتح '+escapeHtml(category.label)+'"><i class="fas '+escapeHtml(category.icon||'fa-link')+'" aria-hidden="true"></i><span>'+escapeHtml(category.label)+'</span></button>';
    }).join('');
  }
  function renderServices(){
    const query=state.query.toLocaleLowerCase('ar').trim();
    const visible=state.services.filter(service=>{
      const categoryMatch=!state.activeCategory||service.category===state.activeCategory;
      const haystack=[service.name,service.description,service.category,...(Array.isArray(service.tags)?service.tags:[])].join(' ').toLocaleLowerCase('ar');
      return categoryMatch&&(!query||haystack.includes(query));
    });
    if(!visible.length){
      const hasServices=state.services.length>0;
      resultsRoot.innerHTML='<div class="services-empty"><i class="fas '+(hasServices?'fa-filter-circle-xmark':'fa-compass')+'" aria-hidden="true"></i><strong>'+(hasServices?'لا توجد نتائج مطابقة':'لا توجد خدمات منشورة حالياً')+'</strong><p>'+(hasServices?'جرّب تغيير التصنيف أو كلمات البحث.':'سيتم عرض المواقع والتطبيقات والأدوات بعد إضافتها إلى دليل الخدمات.')+'</p></div>';
      return;
    }
    resultsRoot.innerHTML=visible.map(service=>{
      const url=safeUrl(service.url);
      const primaryLink=url?'<a class="services-card-link" href="'+escapeHtml(url)+'" target="_blank" rel="noopener noreferrer"><i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i><span>زيارة</span></a>':'';
      const downloads=Array.isArray(service.downloads)?service.downloads.map(download=>{
        const downloadUrl=safeUrl(download.url);
        if(!downloadUrl)return '';
        const icon=download.platform==='iOS'?'fa-apple':'fa-android';
        const platformLabel=download.platform==='iOS'?'آيفون':'أندرويد';
        return '<a class="services-card-link" href="'+escapeHtml(downloadUrl)+'" target="_blank" rel="noopener noreferrer"><i class="fab '+icon+'" aria-hidden="true"></i><span>'+platformLabel+'</span></a>';
      }).join(''):'';
      const logoUrl=safeUrl(service.logo);
      const fallbackIcon='<i class="fas '+escapeHtml(service.icon||'fa-link')+'" aria-hidden="true"></i>';
      const logoMarkup=logoUrl?fallbackIcon+'<img src="'+escapeHtml(logoUrl)+'" alt="" loading="lazy" decoding="async" onerror="this.style.display=\'none\'">':fallbackIcon;
      return '<article class="services-card"><div class="services-card-head"><span class="services-card-icon'+(logoUrl?' has-logo':'')+'">'+logoMarkup+'</span><h4>'+escapeHtml(service.name)+'</h4></div><p>'+escapeHtml(service.description)+'</p><div class="services-card-actions">'+primaryLink+downloads+'</div></article>';
    }).join('');
  }
  function restoreCategory(categoryId, updateHistory=false){
    const category=state.categories.find(item=>item.id===categoryId);
    state.activeCategory=category?category.id:null;
    categoryRoot.hidden=!!category;
    resultsRoot.hidden=!category;
    toolbarTitle.textContent=category?category.label:'استكشف الخدمات';
    toolbarDescription.textContent=category?'تصفح الخدمات المتاحة ضمن هذا القسم.':'مصادر وأدوات مختارة في مكان واحد.';
    if(searchLabel)searchLabel.hidden=false;
    if(category){
      if(!categoryBackButton){
        categoryBackButton=document.createElement('button');
        categoryBackButton.type='button';
        categoryBackButton.className='services-back services-category-back';
        categoryBackButton.innerHTML='<i class="fas fa-arrow-right" aria-hidden="true"></i> العودة إلى التصنيفات';
        categoryBackButton.addEventListener('click',()=>history.back());
        toolbar.parentElement.insertBefore(categoryBackButton,toolbar);
        window.MizanSectionNavigation?.wrapButton(categoryBackButton,{section:'بوابة الخدمات',trail:[category.label]});
      }
      categoryBackButton.hidden=false;
      categoryBackButton.closest('.mizan-section-nav')?.removeAttribute('hidden');
      searchInput.placeholder='ابحث داخل '+category.label;
    }else{
      if(categoryBackButton){categoryBackButton.hidden=true;categoryBackButton.closest('.mizan-section-nav')?.setAttribute('hidden','');}
      searchInput.placeholder='ابحث عن موقع أو تطبيق أو خدمة';
      state.query='';
      searchInput.value='';
    }
    renderServices();
    if(updateHistory){
      const current=history.state&&typeof history.state==='object'?history.state:{};
      history.pushState({...current,view:'services',servicesCategory:category?category.id:null},'',window.location.href);
    }
  }
  categoryRoot.addEventListener('click',event=>{
    const button=event.target.closest('[data-services-category]');
    if(!button)return;
    restoreCategory(button.dataset.servicesCategory,true);
  });
  searchInput.addEventListener('input',()=>{
    state.query=searchInput.value||'';
    if(!state.activeCategory){
      const searching=!!state.query.trim();
      categoryRoot.hidden=searching;
      resultsRoot.hidden=!searching;
      toolbarTitle.textContent=searching?'نتائج البحث':'استكشف الخدمات';
      toolbarDescription.textContent=searching?'نتائج البحث في جميع أقسام بوابة الخدمات.':'مصادر وأدوات مختارة في مكان واحد.';
    }
    renderServices();
  });
  backButton.addEventListener('click',()=>window.app?.navigateTo?.('home'));
  async function init(){
    try{
      const response=await fetch(DATA_URL,{cache:'no-store'});
      if(!response.ok)throw new Error('تعذر تحميل بيانات بوابة الخدمات');
      const data=await response.json();
      state.categories=Array.isArray(data.categories)?data.categories:[];
      state.services=Array.isArray(data.services)?data.services:[];
    }catch(error){
      console.error('Mizan Services Portal:',error);
      state.categories=[];
      state.services=[];
    }
    renderCategories();
    const savedCategory=history.state?.view==='services'?history.state.servicesCategory:null;
    restoreCategory(savedCategory,false);
  }
  window.mizanServices={refresh:init,restoreHistoryState:state=>restoreCategory(state?.servicesCategory||null,false)};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();