/* Central Mizan section navigation. Keeps each feature's existing back action intact. */
(function(){
  'use strict';
  function escapeHtml(value){
    return String(value==null?'':value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  }
  function trailMarkup(section,trail){
    const items=[section,...(Array.isArray(trail)?trail:[])].map(value=>String(value||'').trim()).filter(Boolean);
    return '<div class="mizan-section-nav__trail">'+items.map((item,index)=>
      (index?'<i class="fas fa-chevron-left mizan-section-nav__separator" aria-hidden="true"></i>':'')+
      '<span class="mizan-section-nav__item '+(index===items.length-1?'mizan-section-nav__item--current':'mizan-section-nav__item--section')+'"'+(index===items.length-1?' aria-current="page"':'')+'>'+escapeHtml(item)+'</span>'
    ).join('')+'</div>';
  }
  function render(options){
    const config=options||{};
    const actionAttribute=['data-ji-action','data-mizan-nav-action'].includes(config.actionAttribute)?config.actionAttribute:'data-mizan-nav-action';
    const action=escapeHtml(config.action||'back');
    return '<nav class="mizan-section-nav" aria-label="مسار التنقل">'+
      '<button type="button" class="mizan-section-nav__back" '+actionAttribute+'="'+action+'" aria-label="'+escapeHtml(config.backLabel||'رجوع')+'"><i class="fas fa-arrow-right" aria-hidden="true"></i><span>'+escapeHtml(config.backLabel||'رجوع')+'</span></button>'+
      trailMarkup(config.section,config.trail)+
    '</nav>';
  }
  function wrapButton(button,options){
    if(!button||!button.parentNode)return null;
    const existing=button.closest('.mizan-section-nav');
    if(existing){
      const oldTrail=existing.querySelector('.mizan-section-nav__trail');
      if(oldTrail)oldTrail.outerHTML=trailMarkup(options?.section,options?.trail);
      button.classList.add('mizan-section-nav__back');
      button.innerHTML='<i class="fas fa-arrow-right" aria-hidden="true"></i><span>'+escapeHtml(options?.backLabel||'رجوع')+'</span>';
      button.setAttribute('aria-label',options?.backLabel||'رجوع');
      return existing;
    }
    const nav=document.createElement('nav');
    nav.className='mizan-section-nav';
    nav.setAttribute('aria-label','مسار التنقل');
    button.classList.add('mizan-section-nav__back');
    button.innerHTML='<i class="fas fa-arrow-right" aria-hidden="true"></i><span>'+escapeHtml(options?.backLabel||'رجوع')+'</span>';
    button.setAttribute('aria-label',options?.backLabel||'رجوع');
    const parent=button.parentNode;
    parent.insertBefore(nav,button);
    nav.append(button);
    nav.insertAdjacentHTML('beforeend',trailMarkup(options?.section,options?.trail));
    return nav;
  }
  window.MizanSectionNavigation=Object.freeze({render,wrapButton});
})();
