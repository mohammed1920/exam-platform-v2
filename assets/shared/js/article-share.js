'use strict';

document.addEventListener('click', async event => {
  const button = event.target.closest('#share');
  if (!button) return;
  const data = { title: document.title, text: document.title, url: window.location.href };
  try {
    if (navigator.share) await navigator.share(data);
    else {
      await navigator.clipboard.writeText(window.location.href);
      window.alert('تم نسخ رابط المقال');
    }
  } catch (error) {
    if (error?.name !== 'AbortError') window.alert('تعذرت المشاركة؛ انسخ الرابط من شريط العنوان');
  }
});
