// 英文界面：监听页面文字与提示属性，按词典就地翻译。中文界面什么都不做。
import { lang, t } from './locales.ts';

const ATTRIBUTES = ['title', 'placeholder', 'aria-label'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA']);

function visit(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const out = t(node.data);
    if (out !== node.data) node.data = out;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE || node.hasAttribute('data-no-i18n')) return;
  for (const name of ATTRIBUTES) attribute(node, name);
  if (!SKIP.has(node.tagName)) for (const child of node.childNodes) visit(child);
}

function attribute(element, name) {
  const value = element.getAttribute(name);
  if (!value) return;
  const out = t(value);
  if (out !== value) element.setAttribute(name, out);
}

export function startI18n() {
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  if (lang !== 'en') return;
  document.title = t(document.title);
  visit(document.body);
  new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'childList') record.addedNodes.forEach(visit);
      else if (record.type === 'characterData') {
        if (!record.target.parentElement?.closest('[data-no-i18n]')) visit(record.target);
      } else if (!record.target.closest('[data-no-i18n]')) attribute(record.target, record.attributeName);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
}
