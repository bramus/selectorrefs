/**
 * `selectorrefs` entry point.
 * Automatically activates the `$()` / `$$()` IDREF polyfill on `document`
 * when loaded in a browser environment, and exports all utilities and APIs.
 */

import {
  SelectorRefsObserver,
  observe,
  update,
  applyToElement,
  getSelectorRef,
  getSelectorRefs,
} from './polyfill.js';
import {
  SINGLE_IDREF_ATTRIBUTES,
  MULTI_IDREFS_ATTRIBUTES,
  DEFAULT_ATTRIBUTES,
  isMultiTargetAttribute,
  parseAttributeValue,
  hasSelectorRef,
  splitSelectorList,
  parseSelectorClause,
  containsSelfToken,
  replaceSelfToken,
  hasSubjectSelfHas,
} from './utils/selector-parser.js';
import {
  SELF_MARKER_ATTR,
  resolveSelector,
  resolveChain,
  resolveTarget,
  resolveTargets,
  resolveAttributeValue,
} from './utils/resolver.js';
import {
  DEFAULT_ID_PREFIX,
  ensureElementId,
  isGeneratedId,
  resetIdCounter,
} from './utils/id-manager.js';

/** @type {SelectorRefsObserver | null} */
let defaultObserver = null;

if (typeof document !== 'undefined') {
  defaultObserver = observe(document);

  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      () => {
        defaultObserver?.update();
      },
      { once: true }
    );
  }
}

export {
  SelectorRefsObserver,
  defaultObserver,
  observe,
  update,
  applyToElement,
  getSelectorRef,
  getSelectorRefs,
  resolveSelector,
  resolveChain,
  resolveTarget,
  resolveTargets,
  resolveAttributeValue,
  parseAttributeValue,
  hasSelectorRef,
  parseSelectorClause,
  splitSelectorList,
  isMultiTargetAttribute,
  containsSelfToken,
  replaceSelfToken,
  hasSubjectSelfHas,
  ensureElementId,
  isGeneratedId,
  resetIdCounter,
  SINGLE_IDREF_ATTRIBUTES,
  MULTI_IDREFS_ATTRIBUTES,
  DEFAULT_ATTRIBUTES,
  SELF_MARKER_ATTR,
  DEFAULT_ID_PREFIX,
};

export default defaultObserver;
