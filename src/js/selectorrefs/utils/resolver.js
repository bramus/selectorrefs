/**
 * DOM selector and traversal chain resolution engine for `selectorrefs`.
 * Resolves CSS selector refs (`$()`, `$$()`), traversal chains (`$.*`, `$$.*`),
 * and complete attribute values mixing static IDs and selector references.
 */

import {
  parseAttributeValue,
  splitSelectorList,
  parseSelectorClause,
  containsSelfToken,
  replaceSelfToken,
} from './selector-parser.js';
import {
  DEFAULT_ID_PREFIX,
  ensureElementId,
} from './id-manager.js';

export const SELF_MARKER_ATTR = 'data-selectorrefs-self';

const DOC_POS_PRECEDING = 2; // Node.DOCUMENT_POSITION_PRECEDING
const DOC_POS_FOLLOWING = 4; // Node.DOCUMENT_POSITION_FOLLOWING
const DOC_POS_CONTAINS = 8; // Node.DOCUMENT_POSITION_CONTAINS
const DOC_POS_CONTAINED_BY = 16; // Node.DOCUMENT_POSITION_CONTAINED_BY

let selfTokenCounter = 0;

/**
 * Safely runs `querySelectorAll` on `queryRoot`, including `queryRoot` itself
 * when `queryRoot` is a detached Element.
 *
 * @param {Document | ShadowRoot | Element | DocumentFragment} queryRoot
 * @param {string} selector
 * @returns {Element[]}
 */
function queryAllSafe(queryRoot, selector) {
  if (!queryRoot || typeof queryRoot.querySelectorAll !== 'function') {
    return [];
  }
  try {
    const results = Array.from(queryRoot.querySelectorAll(selector));
    if (
      queryRoot.nodeType === 1 &&
      typeof queryRoot.matches === 'function' &&
      queryRoot.matches(selector)
    ) {
      results.unshift(queryRoot);
    }
    return results;
  } catch {
    return [];
  }
}

/**
 * Queries all elements matching `selector` within `queryRoot`, substituting any
 * `$0` token with a transient self-marker attribute on `element`.
 *
 * @param {Document | ShadowRoot | Element | DocumentFragment} queryRoot
 * @param {Element} element
 * @param {string} selector
 * @returns {Element[]}
 */
function queryAllWithSelf(queryRoot, element, selector) {
  if (!containsSelfToken(selector)) {
    return queryAllSafe(queryRoot, selector);
  }

  const token = String(++selfTokenCounter);
  const compiled = replaceSelfToken(selector, `[${SELF_MARKER_ATTR}="${token}"]`);

  try {
    element.setAttribute(SELF_MARKER_ATTR, token);
    return queryAllSafe(queryRoot, compiled);
  } finally {
    element.removeAttribute(SELF_MARKER_ATTR);
  }
}

/**
 * Resolves a single parsed CSS selector clause relative to `element`.
 *
 * @param {Element} element
 * @param {object} parsed
 * @param {Document | ShadowRoot | Element | DocumentFragment} root
 * @param {boolean} multiple
 * @returns {Element[]}
 */
function resolveClause(element, parsed, root, multiple) {
  if (!parsed || parsed.type === 'invalid') {
    return [];
  }

  if (parsed.type === 'self') {
    return [element];
  }

  if (parsed.type === 'css') {
    // Fast path for `+ *` (immediate next sibling, no DOM mutation)
    if (parsed.leadingCombinator === '+' && parsed.rawRest === '*') {
      return element.nextElementSibling ? [element.nextElementSibling] : [];
    }

    // Fast path for `> ...` without extra `$0` tokens (no DOM mutation)
    if (parsed.leadingCombinator === '>' && !parsed.hasExtraSelf) {
      try {
        const scopedSelector = `:scope > ${parsed.rawRest}`;
        if (multiple) {
          return Array.from(element.querySelectorAll(scopedSelector));
        }
        const match = element.querySelector(scopedSelector);
        return match ? [match] : [];
      } catch {
        return [];
      }
    }

    // Standard CSS selector without `$0`
    if (!parsed.hasSelf) {
      if (multiple) {
        return queryAllSafe(root, parsed.selector);
      }
      try {
        if (root.nodeType === 1 && typeof root.matches === 'function' && root.matches(parsed.selector)) {
          return [root];
        }
        const match = typeof root.querySelector === 'function'
          ? root.querySelector(parsed.selector)
          : null;
        return match ? [match] : [];
      } catch {
        return [];
      }
    }

    // Selector containing `$0` or leading `+` / `~` combinator
    const queryRoot =
      (parsed.leadingCombinator === '+' || parsed.leadingCombinator === '~') &&
      element.parentNode &&
      typeof element.parentNode.querySelectorAll === 'function'
        ? element.parentNode
        : root;

    const matches = queryAllWithSelf(queryRoot, element, parsed.selector);
    if (matches.length === 0) return [];
    if (multiple) return matches;

    return parsed.preferLast
      ? [matches[matches.length - 1]]
      : [matches[0]];
  }

  return [];
}

/**
 * Resolves a single step of a `$.*` / `$$.*` traversal chain starting from `el`.
 *
 * @param {Element} el
 * @param {{ name: string, arg: string | null }} step
 * @param {Document | ShadowRoot | Element | DocumentFragment} root
 * @param {boolean} stepMultiple
 * @returns {Element[]}
 */
function resolveChainStep(el, step, root, stepMultiple) {
  const { name, arg } = step;

  switch (name) {
    case 'self':
      return [el];

    case 'parent': {
      if (!stepMultiple) {
        return el.parentElement ? [el.parentElement] : [];
      }
      const ancestors = [];
      let p = el.parentElement;
      while (p) {
        ancestors.push(p);
        p = p.parentElement;
      }
      return ancestors;
    }

    case 'next': {
      if (!arg) {
        if (!stepMultiple) {
          return el.nextElementSibling ? [el.nextElementSibling] : [];
        }
        const siblings = [];
        let s = el.nextElementSibling;
        while (s) {
          siblings.push(s);
          s = s.nextElementSibling;
        }
        return siblings;
      }

      const candidates = queryAllWithSelf(root, el, arg);
      const matches = [];
      for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i];
        if (candidate === el) continue;
        const pos = el.compareDocumentPosition(candidate);
        if ((pos & DOC_POS_FOLLOWING) && !(pos & DOC_POS_CONTAINED_BY)) {
          matches.push(candidate);
          if (!stepMultiple) break;
        }
      }
      return matches;
    }

    case 'prev': {
      if (!arg) {
        if (!stepMultiple) {
          return el.previousElementSibling ? [el.previousElementSibling] : [];
        }
        const siblings = [];
        let s = el.previousElementSibling;
        while (s) {
          siblings.unshift(s);
          s = s.previousElementSibling;
        }
        return siblings;
      }

      const candidates = queryAllWithSelf(root, el, arg);
      if (!stepMultiple) {
        for (let i = candidates.length - 1; i >= 0; i--) {
          const candidate = candidates[i];
          if (candidate === el) continue;
          const pos = el.compareDocumentPosition(candidate);
          if ((pos & DOC_POS_PRECEDING) && !(pos & DOC_POS_CONTAINS)) {
            return [candidate];
          }
        }
        return [];
      }

      const matches = [];
      for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i];
        if (candidate === el) continue;
        const pos = el.compareDocumentPosition(candidate);
        if ((pos & DOC_POS_PRECEDING) && !(pos & DOC_POS_CONTAINS)) {
          matches.push(candidate);
        }
      }
      return matches;
    }

    case 'closest': {
      if (!arg) return [];
      try {
        const match = el.closest(arg);
        return match ? [match] : [];
      } catch {
        return [];
      }
    }

    case 'find':
    case 'findall':
    case '$':
    case '$$': {
      if (!arg) return [];
      const findAll = stepMultiple || name === 'findall' || name === '$$';
      const scopedSel = arg.startsWith('>') ? `:scope ${arg}` : arg;
      try {
        if (findAll) {
          return Array.from(el.querySelectorAll(scopedSel));
        }
        const match = el.querySelector(scopedSel);
        return match ? [match] : [];
      } catch {
        return [];
      }
    }

    default:
      return [];
  }
}

/**
 * Resolves a parsed `$.*` / `$$.*` traversal chain relative to `element`.
 *
 * @param {Element} element
 * @param {Array<{ name: string, arg: string | null }>} steps
 * @param {object} [options]
 * @param {boolean} [options.allChain=false] - True when invoked via `$$.` (multi-match chain).
 * @param {Document | ShadowRoot | Element | DocumentFragment} [options.root]
 * @returns {Element[]}
 */
export function resolveChain(element, steps, options = {}) {
  if (!element || !Array.isArray(steps) || steps.length === 0) return [];
  const root = options.root || (typeof element.getRootNode === 'function' ? element.getRootNode() : null);
  if (!root) return [];

  const allChain = Boolean(options.allChain);
  let current = [element];

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const stepMultiple = allChain || step.name === 'findall' || step.name === '$$';
    const nextList = [];
    const seen = new Set();

    for (let j = 0; j < current.length; j++) {
      const matched = resolveChainStep(current[j], step, root, stepMultiple);
      for (let k = 0; k < matched.length; k++) {
        if (!seen.has(matched[k])) {
          seen.add(matched[k]);
          nextList.push(matched[k]);
        }
      }
    }

    current = nextList;
    if (current.length === 0) return [];
  }

  return current;
}

/**
 * Resolves an inner CSS selector expression (the text inside `$(...)` or `$$(...)`)
 * relative to `element`.
 *
 * @param {Element} element
 * @param {string} selectorExpression
 * @param {object} [options]
 * @param {boolean} [options.multiple=false] - Whether to return all matches (`$$`) or first match (`$`).
 * @param {Document | ShadowRoot | Element | DocumentFragment} [options.root]
 * @returns {Element[]}
 */
export function resolveSelector(element, selectorExpression, options = {}) {
  if (!element || typeof selectorExpression !== 'string') return [];

  const clauses = splitSelectorList(selectorExpression);
  if (clauses.length === 0) return [];

  const root = options.root || (typeof element.getRootNode === 'function' ? element.getRootNode() : null);
  if (!root) return [];

  const multiple = Boolean(options.multiple);
  const results = [];
  const seen = new Set();

  for (let i = 0; i < clauses.length; i++) {
    const parsed = parseSelectorClause(clauses[i]);
    const matched = resolveClause(element, parsed, root, multiple);

    for (let j = 0; j < matched.length; j++) {
      const target = matched[j];
      if (!seen.has(target)) {
        seen.add(target);
        results.push(target);
        if (!multiple) {
          return results;
        }
      }
    }
  }

  return results;
}

/**
 * Resolves a single target element for an inner CSS selector expression (like `$()`).
 *
 * @param {Element} element
 * @param {string} selectorExpression
 * @param {object} [options]
 * @returns {Element | null}
 */
export function resolveTarget(element, selectorExpression, options = {}) {
  const matches = resolveSelector(element, selectorExpression, { ...options, multiple: false });
  return matches[0] || null;
}

/**
 * Resolves all matching target elements for an inner CSS selector expression (like `$$()`).
 *
 * @param {Element} element
 * @param {string} selectorExpression
 * @param {object} [options]
 * @returns {Element[]}
 */
export function resolveTargets(element, selectorExpression, options = {}) {
  return resolveSelector(element, selectorExpression, { ...options, multiple: true });
}

/**
 * Resolves a complete attribute value containing `$()`, `$$()`, `$.*`, `$$.*`,
 * and/or literal static IDs into resolved target elements and IDs.
 *
 * @param {Element} element
 * @param {string} attrValue
 * @param {object} [options]
 * @param {boolean} [options.multiple=false] - Whether the host attribute accepts space-separated IDREFS.
 * @param {boolean} [options.ensureIds=true] - Whether to auto-generate missing `id` attributes on matched targets.
 * @param {Document | ShadowRoot | Element | DocumentFragment} [options.root]
 * @param {string} [options.idPrefix='sr-']
 * @returns {{ value: string | null, ids: string[], elements: Element[], tokens: Array<object> }}
 */
export function resolveAttributeValue(element, attrValue, options = {}) {
  const tokens = parseAttributeValue(attrValue);
  if (!element || tokens.length === 0) {
    return { value: null, ids: [], elements: [], tokens };
  }

  const root = options.root || (typeof element.getRootNode === 'function' ? element.getRootNode() : null);
  const multiple = Boolean(options.multiple);
  const shouldEnsureIds = options.ensureIds !== false;
  const idPrefix = options.idPrefix || DEFAULT_ID_PREFIX;

  const ids = [];
  const seenIds = new Set();
  const elements = [];
  const seenElements = new Set();

  const pushId = (id) => {
    if (id && !seenIds.has(id)) {
      seenIds.add(id);
      ids.push(id);
    }
  };

  const pushElement = (el) => {
    if (!seenElements.has(el)) {
      seenElements.add(el);
      elements.push(el);
    }
    const id = shouldEnsureIds
      ? ensureElementId(el, { root, idPrefix })
      : (el.getAttribute('id') || null);
    if (id) pushId(id);
  };

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];

    if (token.type === 'id') {
      pushId(token.value);
      if (!multiple && ids.length > 0) break;
    } else if (token.kind === 'selector') {
      const targets = token.type === 'all'
        ? resolveTargets(element, token.expression, { root })
        : resolveSelector(element, token.expression, { root, multiple: false });

      if (targets.length > 0) {
        if (!multiple) {
          pushElement(targets[0]);
          break;
        }
        for (let j = 0; j < targets.length; j++) {
          pushElement(targets[j]);
        }
      }
    } else if (token.kind === 'chain') {
      const targets = resolveChain(element, token.steps, {
        root,
        allChain: token.allChain,
      });

      if (targets.length > 0) {
        if (!multiple || token.type === 'single') {
          pushElement(targets[0]);
          if (!multiple) break;
        } else {
          for (let j = 0; j < targets.length; j++) {
            pushElement(targets[j]);
          }
        }
      }
    }
  }

  return {
    value: ids.length > 0 ? ids.join(' ') : null,
    ids,
    elements,
    tokens,
  };
}
