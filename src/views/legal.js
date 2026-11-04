import { esc } from '../ui.js';
import { t } from '../i18n.js';

const CONTACT = 'altynfarmhub@example.com';

const TERMS_RULES = [
  'legal.terms.s2.i1',
  'legal.terms.s2.i2',
  'legal.terms.s2.i3',
  'legal.terms.s2.i4',
];

const PRIVACY_DATA = [
  'legal.privacy.s1.i1',
  'legal.privacy.s1.i2',
  'legal.privacy.s1.i3',
  'legal.privacy.s1.i4',
  'legal.privacy.s1.i5',
  'legal.privacy.s1.i6',
  'legal.privacy.s1.i7',
];

const TERMS_SUMMARY = [
  'legal.summary.terms.p1',
  'legal.summary.terms.p2',
  'legal.summary.terms.p3',
  'legal.summary.terms.p4',
];

const PRIVACY_SUMMARY = [
  'legal.summary.privacy.p1',
  'legal.summary.privacy.p2',
  'legal.summary.privacy.p3',
];

function updatedBlock() {
  return `<div class="legal__updated">${esc(t('legal.updated', { date: t('legal.updated_date') }))}</div>`;
}

export const termsView = {
  title: 'legal.terms.title',
  render() {
    return `
    <article class="legal">
      <h1>${esc(t('legal.terms.h1'))}</h1>

      <h2>${esc(t('legal.terms.s1.h'))}</h2>
      <p>${esc(t('legal.terms.s1.p1'))}</p>
      <p>${esc(t('legal.terms.s1.p2'))}</p>

      <h2>${esc(t('legal.terms.s2.h'))}</h2>
      <ul>
        ${TERMS_RULES.map((k) => `<li>${esc(t(k))}</li>`).join('\n        ')}
      </ul>

      <h2>${esc(t('legal.terms.s3.h'))}</h2>
      <p>${esc(t('legal.terms.s3.p1'))}</p>
      <p>${esc(t('legal.terms.s3.p2'))}</p>

      <h2>${esc(t('legal.terms.s4.h'))}</h2>
      <p>${esc(t('legal.terms.s4.p1'))}</p>
      <p>${esc(t('legal.terms.s4.p2', { contact: CONTACT }))}</p>

      <h2>${esc(t('legal.terms.s5.h'))}</h2>
      <p>${esc(t('legal.terms.s5.p1'))}</p>

      <h2>${esc(t('legal.terms.s6.h'))}</h2>
      <p>${esc(t('legal.terms.s6.p1'))}</p>

      <h2>${esc(t('legal.terms.s7.h'))}</h2>
      <p>${esc(t('legal.terms.s7.p1', { contact: CONTACT }))}</p>

      <hr class="divider" />

      <h2>${esc(t('legal.summary.terms.h'))}</h2>
      ${TERMS_SUMMARY.map((k) => `<p>${esc(t(k))}</p>`).join('\n      ')}

      ${updatedBlock()}
    </article>`;
  },
};

export const privacyView = {
  title: 'legal.privacy.title',
  render() {
    return `
    <article class="legal">
      <h1>${esc(t('legal.privacy.h1'))}</h1>

      <h2>${esc(t('legal.privacy.s1.h'))}</h2>
      <ul>
        ${PRIVACY_DATA.map((k) => `<li>${esc(t(k))}</li>`).join('\n        ')}
      </ul>
      <p>${esc(t('legal.privacy.s1.p1'))}</p>

      <h2>${esc(t('legal.privacy.s2.h'))}</h2>
      <p>${esc(t('legal.privacy.s2.p1'))}</p>
      <p>${esc(t('legal.privacy.s2.p2'))}</p>

      <h2>${esc(t('legal.privacy.s3.h'))}</h2>
      <p>${esc(t('legal.privacy.s3.p1', { contact: CONTACT }))}</p>

      <h2>${esc(t('legal.privacy.s4.h'))}</h2>
      <p>${esc(t('legal.privacy.s4.p1'))}</p>
      <ul>
        <li>${esc(t('legal.privacy.s4.i1'))}: <a href="https://supabase.com/privacy" target="_blank" rel="noopener noreferrer">supabase.com/privacy</a></li>
        <li>${esc(t('legal.privacy.s4.i2'))}: <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">policies.google.com/privacy</a></li>
        <li>${esc(t('legal.privacy.s4.i3'))}: <a href="https://osmfoundation.org/wiki/Privacy_Policy" target="_blank" rel="noopener noreferrer">osmfoundation.org/wiki/Privacy_Policy</a></li>
        <li>${esc(t('legal.privacy.s4.i4'))}: <a href="https://www.esri.com/en-us/privacy/overview" target="_blank" rel="noopener noreferrer">esri.com/privacy</a></li>
      </ul>
      <p>${esc(t('legal.privacy.s4.p2'))}</p>

      <h2>${esc(t('legal.privacy.s5.h'))}</h2>
      <p>${esc(t('legal.privacy.s5.p1'))}</p>

      <h2>${esc(t('legal.privacy.s6.h'))}</h2>
      <p>${esc(t('legal.privacy.s6.p1'))}</p>

      <h2>${esc(t('legal.privacy.s7.h'))}</h2>
      <p>${esc(t('legal.privacy.s7.p1'))}</p>

      <h2>${esc(t('legal.privacy.s8.h'))}</h2>
      <p>${esc(t('legal.privacy.s8.p1', { contact: CONTACT }))}</p>

      <hr class="divider" />

      <h2>${esc(t('legal.summary.privacy.h'))}</h2>
      ${PRIVACY_SUMMARY.map((k) => `<p>${esc(t(k))}</p>`).join('\n      ')}

      ${updatedBlock()}
    </article>`;
  },
};
