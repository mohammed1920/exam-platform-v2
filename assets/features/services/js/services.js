/* Mizan Services Portal — category navigation and searchable service catalogue. */
(function(){
  'use strict';
  const DATA_URL='assets/features/services/data/services.json';
  const state={categories:[],services:[],activeCategory:'all',query:''};
  const categoryRoot=document.getElementById('services-categories');
  const resultsRoot=document.getElementById('services-results');
  const searchInput=document.getElementById('services-search-input');
  const backButton=document.getElementById('services-back');
  if(!categoryRoot||!resultsRoot||!searchInput||!backButton)return;

  function escapeHtml(value){
    return String(value==null?'':value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  }
  function safeUrl(value){
    try{const url=new URL(String(value||''),window.location.href);return ['http:','https:'].includes(url.protocol)?url.href:'';}catch(_){return '';}
  }
  function renderCategories(){
    const all=[{id:'all',label:'كل الخدمات',icon:'fa-layer-group'}].concat(state.categories);
    categoryRoot.innerHTML=all.map(category=>{
      const active=state.activeCategory===category.id?' is-active':'';
      return '<button type="button" class="services-category'+active+'" data-services-category="'+escapeHtml(category.id)+'" aria-pressed="'+(state.activeCategory===category.id)+'"><i class="fas '+escapeHtml(category.icon||'fa-link')+'" aria-hidden="true"></i><span>'+escapeHtml(category.label)+'</span></button>';
    }).join('');
  }
  function renderServices(){
    const query=state.query.toLocaleLowerCase('ar').trim();
    const visible=state.services.filter(service=>{
      const categoryMatch=state.activeCategory==='all'||service.category===state.activeCategory;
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
      const imageUrl=safeUrl(service.image);
      const appIcon=imageUrl?'<img src="'+escapeHtml(imageUrl)+'" alt="" loading="lazy" decoding="async" onerror="this.remove();this.parentElement.classList.remove(\'has-image\');this.parentElement.innerHTML=\'<i class=\\\'fas '+escapeHtml(service.icon||'fa-link')+'\\\' aria-hidden=\\\'true\\\'></i>\'">':'<i class="fas '+escapeHtml(service.icon||'fa-link')+'" aria-hidden="true"></i>';
      return '<article class="services-card"><div class="services-card-head"><span class="services-card-icon'+(imageUrl?' has-image':'')+'">'+appIcon+'</span><h4>'+escapeHtml(service.name)+'</h4></div><p>'+escapeHtml(service.description)+'</p><div class="services-card-actions">'+primaryLink+downloads+'</div></article>';
    }).join('');
  }
  categoryRoot.addEventListener('click',event=>{
    const button=event.target.closest('[data-services-category]');
    if(!button)return;
    state.activeCategory=button.dataset.servicesCategory||'all';
    renderCategories();
    renderServices();
  });
  searchInput.addEventListener('input',()=>{
    state.query=searchInput.value||'';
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
    renderServices();
  }
  window.mizanServices={refresh:init};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();