/**
 * Core `selectorrefs` polyfill and reactive MutationObserver controller.
 * Detects `$(...)` and `$$(...)` expressions inside HTML/ARIA IDREF attributes,
 * resolves them to target elements, ensures target IDs, and keeps them synchronized.
 */

import {
  DEFAULT_ATTRIBUTES,
  isMultiTargetAttribute,
  hasSelectorRef,
} from './utils/selector-parser.js';
import {
  SELF_MARKER_ATTR,
  resolveAttributeValue,
} from './utils/resolver.js';
import {
  DEFAULT_ID_PREFIX,
  isGeneratedId,
} from './utils/id-manager.js';

const activeObservers = new WeakMap();

/**
 * Normalizes a list of observed attribute names into a lowercase Set.
 *
 * @param {Iterable<string>} [attributes]
 * @param {Iterable<string>} [extraAttributes]
 * @returns {Set<string>}
 */
function buildAttributeSet(attributes, extraAttributes) {
  const set = new Set();
  const base = attributes ? Array.from(attributes) : DEFAULT_ATTRIBUTES;
  for (let i = 0; i < base.length; i++) {
    if (typeof base[i] === 'string' && base[i].trim()) {
      set.add(base[i].trim().toLowerCase());
    }
  }
  if (extraAttributes) {
    for (const extra of extraAttributes) {
      if (typeof extra === 'string' && extra.trim()) {
        set.add(extra.trim().toLowerCase());
      }
    }
  }
  return set;
}

/**
 * Builds a single CSS selector matching any element with at least one watched
 * attribute containing `$(` or `$.` (covers `$()`, `$$()`, `$.*`, and `$$.*`).
 *
 * @param {Set<string>} attrSet
 * @returns {string}
 */
function buildCssQuery(attrSet) {
  return Array.from(attrSet)
    .flatMap((attr) => [`[${attr}*="$("]`, `[${attr}*="$."]`])
    .join(',');
}

/**
 * Checks whether `element` currently has a `$(...)` / `$$(...)` expression
 * in any of the watched attributes.
 *
 * @param {Element} element
 * @param {Set<string>} attrSet
 * @returns {boolean}
 */
function elementHasLiveSelectorRef(element, attrSet) {
  if (!element || element.nodeType !== 1) return false;
  for (const attrName of attrSet) {
    const val = element.getAttribute(attrName);
    if (val !== null && hasSelectorRef(val)) {
      return true;
    }
  }
  return false;
}

/**
 * Finds all elements inside `container` (including `container` itself if Element)
 * that currently carry a live `$(...)` / `$$(...)` expression in any watched attribute.
 *
 * @param {Node} container
 * @param {string} cssQuery
 * @param {Set<string>} attrSet
 * @returns {Element[]}
 */
function findSelectorRefElements(container, cssQuery, attrSet) {
  const results = [];
  if (!container || !cssQuery) return results;

  if (container.nodeType === 1 && elementHasLiveSelectorRef(container, attrSet)) {
    results.push(container);
  }

  if (typeof container.querySelectorAll === 'function') {
    try {
      const matched = container.querySelectorAll(cssQuery);
      for (let i = 0; i < matched.length; i++) {
        if (elementHasLiveSelectorRef(matched[i], attrSet)) {
          results.push(matched[i]);
        }
      }
    } catch {
      // Fallback should not normally happen with valid attribute names
    }
  }

  return results;
}

/**
 * Applies all `$(...)` / `$$(...)` selector references on a single element,
 * resolving target elements, ensuring IDs, and writing the resolved attribute values.
 *
 * @param {Element} element
 * @param {object} [options]
 * @param {Document | ShadowRoot | Element | DocumentFragment} [options.root]
 * @param {string} [options.idPrefix='sr-']
 * @param {Iterable<string>} [options.attributes]
 * @param {Iterable<string>} [options.extraAttributes]
 * @param {WeakMap<Element, Map<string, { template: string, lastWritten: string | null }>>} [options._templates]
 * @returns {Array<{ attrName: string, template: string, value: string | null, targets: Element[] }>}
 */
export function applyToElement(element, options = {}) {
  if (!element || element.nodeType !== 1) return [];

  const root = options.root || (typeof element.getRootNode === 'function' ? element.getRootNode() : null);
  const idPrefix = options.idPrefix || DEFAULT_ID_PREFIX;
  const attrSet = options._attrSet || buildAttributeSet(options.attributes, options.extraAttributes);
  const templatesMap = options._templates || null;
  const elTemplates = templatesMap ? (templatesMap.get(element) || new Map()) : new Map();

  // 1. Absorb any live attributes containing `$(...)` / `$$(...)`
  for (const attrName of attrSet) {
    const liveVal = element.getAttribute(attrName);
    if (liveVal !== null && hasSelectorRef(liveVal)) {
      elTemplates.set(attrName, {
        template: liveVal,
        lastWritten: null,
      });
    } else if (elTemplates.has(attrName)) {
      const entry = elTemplates.get(attrName);
      // If author manually overwrote the attribute to a static value or removed it
      if (liveVal !== entry.lastWritten) {
        elTemplates.delete(attrName);
      }
    }
  }

  const applied = [];

  // 2. Resolve each tracked selectorref template and write resolved IDREF(S)
  for (const [attrName, entry] of elTemplates.entries()) {
    const multiple = isMultiTargetAttribute(attrName, element.localName);
    const resolved = resolveAttributeValue(element, entry.template, {
      multiple,
      root,
      idPrefix,
      ensureIds: true,
    });

    entry.lastWritten = resolved.value;

    if (resolved.value !== null) {
      if (element.getAttribute(attrName) !== resolved.value) {
        element.setAttribute(attrName, resolved.value);
      }
    } else if (element.hasAttribute(attrName)) {
      element.removeAttribute(attrName);
    }

    applied.push({
      attrName,
      template: entry.template,
      value: resolved.value,
      targets: resolved.elements,
    });
  }

  if (templatesMap) {
    if (elTemplates.size > 0) {
      templatesMap.set(element, elTemplates);
    } else {
      templatesMap.delete(element);
    }
  }

  return applied;
}

/**
 * Reactive controller that observes a DOM root (`Document`, `ShadowRoot`, or `Element`)
 * and keeps all `$(...)` / `$$(...)` IDREF attributes synchronized with DOM mutations.
 */
export class SelectorRefsObserver {
  /**
   * @param {Document | ShadowRoot | Element} root
   * @param {object} [options]
   * @param {string} [options.idPrefix='sr-']
   * @param {Iterable<string>} [options.attributes]
   * @param {Iterable<string>} [options.extraAttributes]
   * @param {boolean} [options.autoStart=true]
   */
  constructor(root, options = {}) {
    this.root = root;
    this.idPrefix = options.idPrefix || DEFAULT_ID_PREFIX;
    this.attributes = buildAttributeSet(options.attributes, options.extraAttributes);
    this._cssQuery = buildCssQuery(this.attributes);
    this.trackedElements = new Set();
    this._templates = new WeakMap();
    this._scheduled = false;
    this._connected = false;
    this._observer = null;

    if (options.autoStart !== false) {
      this.connect();
    }
  }

  /**
   * Starts observing `this.root` and performs an immediate full sync.
   */
  connect() {
    if (this._connected || !this.root) return this;
    this._connected = true;

    if (typeof MutationObserver !== 'undefined') {
      this._observer = new MutationObserver((records) => {
        this._handleMutations(records);
      });
      this._observer.observe(this.root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeOldValue: true,
      });
    }

    activeObservers.set(this.root, this);
    this.update();
    return this;
  }

  /**
   * Stops observing `this.root`.
   */
  disconnect() {
    if (!this._connected) return this;
    this._connected = false;
    this._scheduled = false;

    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }

    if (activeObservers.get(this.root) === this) {
      activeObservers.delete(this.root);
    }

    return this;
  }

  /**
   * Performs a synchronous scan for any new `$(...)` / `$$(...)` elements and
   * re-synchronizes all tracked elements in `this.root`.
   */
  update() {
    if (!this.root) return this;

    const found = findSelectorRefElements(this.root, this._cssQuery, this.attributes);
    for (let i = 0; i < found.length; i++) {
      this.trackedElements.add(found[i]);
    }

    this._syncTracked();
    return this;
  }

  /**
   * Synchronizes a single element immediately.
   *
   * @param {Element} element
   */
  syncElement(element) {
    if (!element || element.nodeType !== 1) return [];

    const applied = applyToElement(element, {
      root: this.root,
      idPrefix: this.idPrefix,
      _attrSet: this.attributes,
      _templates: this._templates,
    });

    const elTemplates = this._templates.get(element);
    if (elTemplates && elTemplates.size > 0 && this._isInRoot(element)) {
      this.trackedElements.add(element);
    } else {
      this.trackedElements.delete(element);
    }

    return applied;
  }

  /**
   * Returns the original authored `$(...)` / `$$(...)` expression stored for `(element, attrName)`.
   *
   * @param {Element} element
   * @param {string} attrName
   * @returns {string | null}
   */
  getSelectorRef(element, attrName) {
    if (!element || typeof attrName !== 'string') return null;
    const lower = attrName.toLowerCase();
    const elTemplates = this._templates.get(element);
    if (elTemplates && elTemplates.has(lower)) {
      return elTemplates.get(lower).template;
    }
    const live = element.getAttribute(lower);
    return live !== null && hasSelectorRef(live) ? live : null;
  }

  /**
   * Returns all tracked selectorref entries for `element`.
   *
   * @param {Element} element
   * @returns {Array<{ attrName: string, template: string, resolvedValue: string | null }>}
   */
  getSelectorRefs(element) {
    if (!element || element.nodeType !== 1) return [];
    const elTemplates = this._templates.get(element);
    if (!elTemplates) return [];
    const out = [];
    for (const [attrName, entry] of elTemplates.entries()) {
      out.push({
        attrName,
        template: entry.template,
        resolvedValue: element.getAttribute(attrName),
      });
    }
    return out;
  }

  /**
   * Returns a snapshot array of currently tracked elements.
   *
   * @returns {Element[]}
   */
  getTrackedElements() {
    return Array.from(this.trackedElements);
  }

  _isInRoot(element) {
    if (!element || !this.root) return false;
    if (this.root.nodeType === 9) {
      return element.isConnected && element.getRootNode() === this.root;
    }
    if (this.root.nodeType === 11) {
      return element.getRootNode() === this.root;
    }
    return this.root === element || (typeof this.root.contains === 'function' && this.root.contains(element));
  }

  _syncTracked() {
    for (const el of Array.from(this.trackedElements)) {
      if (!this._isInRoot(el)) {
        this.trackedElements.delete(el);
        continue;
      }

      applyToElement(el, {
        root: this.root,
        idPrefix: this.idPrefix,
        _attrSet: this.attributes,
        _templates: this._templates,
      });

      const elTemplates = this._templates.get(el);
      if (!elTemplates || elTemplates.size === 0) {
        this.trackedElements.delete(el);
      }
    }
  }

  _scheduleSync() {
    if (this._scheduled || !this._connected) return;
    this._scheduled = true;
    queueMicrotask(() => {
      this._scheduled = false;
      if (!this._connected) return;
      this._syncTracked();
    });
  }

  _handleMutations(records) {
    let needsSync = false;

    for (let i = 0; i < records.length; i++) {
      const record = records[i];

      if (record.type === 'childList') {
        let hasElementChange = false;

        for (let j = 0; j < record.addedNodes.length; j++) {
          const node = record.addedNodes[j];
          if (node.nodeType === 1) {
            hasElementChange = true;
            const found = findSelectorRefElements(node, this._cssQuery, this.attributes);
            for (let k = 0; k < found.length; k++) {
              this.trackedElements.add(found[k]);
            }
            // Re-track elements moved in the DOM that retain WeakMap templates
            if (this._templates.has(node)) {
              this.trackedElements.add(node);
            }
            if (typeof node.querySelectorAll === 'function') {
              const descendants = node.querySelectorAll('*');
              for (let k = 0; k < descendants.length; k++) {
                if (this._templates.has(descendants[k])) {
                  this.trackedElements.add(descendants[k]);
                }
              }
            }
          }
        }

        for (let j = 0; j < record.removedNodes.length; j++) {
          const node = record.removedNodes[j];
          if (node.nodeType === 1) {
            hasElementChange = true;
          }
        }

        if (hasElementChange && this.trackedElements.size > 0) {
          needsSync = true;
        }
      } else if (record.type === 'attributes') {
        const attrName = record.attributeName ? record.attributeName.toLowerCase() : null;
        const target = record.target;

        // Always ignore our transient `$0` self-marker attribute
        if (!attrName || attrName === SELF_MARKER_ATTR || !target || target.nodeType !== 1) {
          continue;
        }

        // Watched IDREF attribute changed
        if (this.attributes.has(attrName)) {
          const currentVal = target.getAttribute(attrName);
          const elTemplates = this._templates.get(target);
          const entry = elTemplates?.get(attrName);

          if (currentVal !== null && hasSelectorRef(currentVal)) {
            const map = elTemplates || new Map();
            map.set(attrName, {
              template: currentVal,
              lastWritten: null,
            });
            this._templates.set(target, map);
            this.trackedElements.add(target);
            needsSync = true;
            continue;
          }

          // Ignore our own writes or null-removals
          if (entry && currentVal === entry.lastWritten) {
            continue;
          }

          // Author manually replaced with a static ID or removed the attribute
          if (entry && elTemplates) {
            elTemplates.delete(attrName);
            if (elTemplates.size === 0) {
              this._templates.delete(target);
              this.trackedElements.delete(target);
            }
          }
          continue;
        }

        // Ignore our own initial auto-generated `id` writes
        if (attrName === 'id') {
          const currentId = target.getAttribute('id');
          if ((record.oldValue === null || record.oldValue === '') && isGeneratedId(target, currentId)) {
            continue;
          }
          if (this.trackedElements.size > 0) {
            needsSync = true;
          }
          continue;
        }

        // Other attribute changes (class, disabled, hidden, data-*, etc.) may affect CSS selectors
        if (this.trackedElements.size > 0) {
          needsSync = true;
        }
      }
    }

    if (needsSync) {
      this._scheduleSync();
    }
  }
}

/**
 * Observes `root` for `$(...)` and `$$(...)` expressions in IDREF attributes,
 * keeping resolved IDs synchronized with DOM mutations.
 *
 * @param {Document | ShadowRoot | Element} [root=document]
 * @param {object} [options]
 * @param {string} [options.idPrefix='sr-']
 * @param {Iterable<string>} [options.attributes]
 * @param {Iterable<string>} [options.extraAttributes]
 * @returns {SelectorRefsObserver}
 */
export function observe(root = typeof document !== 'undefined' ? document : null, options = {}) {
  if (!root) {
    throw new Error('selectorrefs: cannot observe without a valid DOM root.');
  }

  const existing = activeObservers.get(root);
  if (existing) {
    existing.disconnect();
  }

  return new SelectorRefsObserver(root, { ...options, autoStart: true });
}

/**
 * Synchronously resolves all `$(...)` and `$$(...)` expressions within `root`.
 * Reuses the active observer if `root` is already being observed.
 *
 * @param {Document | ShadowRoot | Element} [root=document]
 * @param {object} [options]
 * @returns {Element[]}
 */
export function update(root = typeof document !== 'undefined' ? document : null, options = {}) {
  if (!root) return [];

  const existing = activeObservers.get(root);
  if (existing) {
    existing.update();
    return existing.getTrackedElements();
  }

  const attrSet = buildAttributeSet(options.attributes, options.extraAttributes);
  const cssQuery = buildCssQuery(attrSet);
  const elements = findSelectorRefElements(root, cssQuery, attrSet);
  for (let i = 0; i < elements.length; i++) {
    applyToElement(elements[i], {
      root,
      idPrefix: options.idPrefix || DEFAULT_ID_PREFIX,
      _attrSet: attrSet,
    });
  }
  return elements;
}

/**
 * Returns the original authored `$(...)` / `$$(...)` template for `(element, attrName)`
 * from its root's active observer (or from the live attribute if not yet resolved).
 *
 * @param {Element} element
 * @param {string} attrName
 * @returns {string | null}
 */
export function getSelectorRef(element, attrName) {
  if (!element || typeof attrName !== 'string') return null;
  const root = typeof element.getRootNode === 'function' ? element.getRootNode() : null;
  const obs = root ? activeObservers.get(root) : null;
  if (obs) {
    return obs.getSelectorRef(element, attrName);
  }
  const live = element.getAttribute(attrName);
  return live !== null && hasSelectorRef(live) ? live : null;
}

/**
 * Returns all active selectorref entries for `element` from its root's active observer.
 *
 * @param {Element} element
 * @returns {Array<{ attrName: string, template: string, resolvedValue: string | null }>}
 */
export function getSelectorRefs(element) {
  if (!element) return [];
  const root = typeof element.getRootNode === 'function' ? element.getRootNode() : null;
  const obs = root ? activeObservers.get(root) : null;
  return obs ? obs.getSelectorRefs(element) : [];
}
