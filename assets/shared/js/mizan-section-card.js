/* Mizan shared section card component. */
(function () {
  'use strict';

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  }[character]));

  function renderGrid(items) {
    const cards = (Array.isArray(items) ? items : []).map(item => {
      const count = Math.max(0, Number(item.count) || 0);
      const disabled = item.disabled === true;
      const wide = item.variant === 'wide';
      const classes = [
        'mizan-section-card',
        wide ? 'mizan-section-card--wide' : '',
        disabled ? 'mizan-section-card--disabled' : ''
      ].filter(Boolean).join(' ');
      const badge = count > 0
        ? '<span class="mizan-section-card__badge"><b>' + count.toLocaleString('en-US') + '</b><span>' + escapeHtml(item.unit || '') + '</span></span>'
        : '';
      const actionAttribute = /^[a-z][a-z0-9-]*$/i.test(item.actionAttribute || '')
        ? item.actionAttribute
        : 'data-mizan-section-card-action';
      const content = '<span class="mizan-section-card__icon" aria-hidden="true"><i class="' +
        escapeHtml(item.icon || 'fas fa-file-lines') + '"></i></span>' +
        '<span class="mizan-section-card__copy"><strong class="mizan-section-card__title">' +
        escapeHtml(item.title) + '</strong>' +
        (item.description ? '<small class="mizan-section-card__description">' +
          escapeHtml(item.description) + '</small>' : '') + '</span>' + badge +
        (wide ? '<i class="fas fa-chevron-left mizan-section-card__arrow" aria-hidden="true"></i>' : '');

      if (disabled) {
        return '<article class="' + classes + '" aria-disabled="true">' + content + '</article>';
      }

      return '<button type="button" class="' + classes + '" ' + actionAttribute + '="' +
        escapeHtml(item.action || '') + '" aria-label="' + escapeHtml(item.ariaLabel || item.title) +
        '">' + content + '</button>';
    }).join('');

    return '<div class="mizan-section-card-grid">' + cards + '</div>';
  }

  window.MizanSectionCard = Object.freeze({ renderGrid });
})();
