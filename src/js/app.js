/**
 * `selectorrefs` Demo & Documentation Controller
 * Zero innerHTML usage — all dynamic DOM updates use safe DOM APIs.
 */

import {
  defaultObserver,
  observe,
  parseAttributeValue,
  parseSelectorClause,
  resolveAttributeValue,
  getSelectorRef,
  SELF_MARKER_ATTR,
} from './selectorrefs/index.js';

/**
 * Formats an Element's opening tag (including its attributes) for live DOM inspection.
 *
 * @param {Element} el
 * @returns {string}
 */
function formatOpeningTag(el) {
  const tag = el.localName;
  const attrs = Array.from(el.attributes)
    .filter((a) => a.name !== SELF_MARKER_ATTR)
    .map((a) => (a.value === '' ? a.name : `${a.name}="${a.value}"`));
  return attrs.length ? `<${tag} ${attrs.join(' ')}>` : `<${tag}>`;
}

/**
 * Formats a list of matching elements inside a container as readable markup lines.
 *
 * @param {Element} container
 * @param {string} selector
 * @returns {string}
 */
function formatSnapshot(container, selector) {
  const nodes = Array.from(container.querySelectorAll(selector));
  return nodes.map((el) => formatOpeningTag(el)).join('\n');
}

/**
 * Custom element demonstrating Shadow DOM usage of `observe(this.shadowRoot)`.
 */
class ShadowSelectorRefsDemo extends HTMLElement {
  constructor() {
    super();
    this._root = this.attachShadow({ mode: 'open' });
    this._observer = null;
  }

  connectedCallback() {
    this._root.replaceChildren();

    const style = document.createElement('style');
    style.textContent = `
      :host {
        display: block;
        border: 1px solid #cbd5e1;
        border-radius: 8px;
        padding: 1rem;
        background: #ffffff;
        font-family: system-ui, -apple-system, sans-serif;
      }
      .shadow-badge {
        display: inline-block;
        font-size: 0.72rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: #7c3aed;
        background: #f5f3ff;
        border: 1px solid #ddd6fe;
        padding: 0.15rem 0.5rem;
        border-radius: 9999px;
        margin-bottom: 0.75rem;
      }
      .row {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        flex-wrap: wrap;
      }
      label {
        font-weight: 600;
        font-size: 0.9rem;
        cursor: pointer;
      }
      input {
        font: inherit;
        font-size: 0.9rem;
        padding: 0.4rem 0.65rem;
        border: 1px solid #94a3b8;
        border-radius: 6px;
      }
      .meta {
        margin-top: 0.75rem;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 0.78rem;
        color: #475569;
        background: #f1f5f9;
        padding: 0.5rem 0.75rem;
        border-radius: 6px;
        white-space: pre;
        overflow-x: auto;
      }
    `;

    const badge = document.createElement('div');
    badge.className = 'shadow-badge';
    badge.textContent = 'Inside ShadowRoot — observe(this.shadowRoot)';

    const row = document.createElement('div');
    row.className = 'row';

    const label = document.createElement('label');
    label.setAttribute('for', '$(+ input)');
    label.textContent = 'Shadow Input Label:';

    const input = document.createElement('input');
    input.type = 'text';
    input.name = 'shadow-field';
    input.placeholder = 'Click label to focus me';

    row.append(label, input);

    const meta = document.createElement('div');
    meta.className = 'meta';

    this._root.append(style, badge, row, meta);

    // Activate `selectorrefs` inside this ShadowRoot
    this._observer = observe(this._root, { idPrefix: 'shadow-sr-' });

    meta.textContent = [
      `/* Authored: for="${this._observer.getSelectorRef(label, 'for')}" */`,
      formatOpeningTag(label),
      formatOpeningTag(input),
    ].join('\n');
  }

  disconnectedCallback() {
    this._observer?.disconnect();
    this._observer = null;
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('shadow-selectorrefs-demo')) {
  customElements.define('shadow-selectorrefs-demo', ShadowSelectorRefsDemo);
}

export class SelectorRefsDemoApp {
  constructor() {
    this.apiBanner = document.getElementById('api-banner');
    this.init();
  }

  init() {
    document.querySelectorAll('form.demo-no-submit').forEach((form) => {
      form.addEventListener('submit', (event) => event.preventDefault());
    });
    this._renderStatusBanner();
    this._setupOverviewInspector();
    this._setupPlayground();
    this._setupFormsDemo();
    this._setupPopoversInspector();
    this._setupInvokersDemo();
    this._setupTablesInspector();
    this._setupAriaInspector();
    this._setupDynamicDemo();
    this._setupCodeCopyButtons();
    this._setupScrollspy();
  }

  _renderStatusBanner() {
    if (!this.apiBanner) return;

    let hasSupported = false;
    try {
      document.querySelector(':has(*)');
      hasSupported = true;
    } catch {
      hasSupported = false;
    }

    const trackedCount = defaultObserver ? defaultObserver.getTrackedElements().length : 0;

    this.apiBanner.className = hasSupported ? 'api-banner supported' : 'api-banner warning';
    this.apiBanner.replaceChildren();

    const badge = document.createElement('span');
    badge.className = 'api-banner-badge';
    badge.textContent = hasSupported ? 'Active' : 'Partial';

    const msg = document.createElement('span');
    const strong = document.createElement('strong');
    strong.textContent = 'selectorrefs polyfill active: ';

    const countCode = document.createElement('code');
    countCode.textContent = String(trackedCount);

    const hasCode = document.createElement('code');
    hasCode.textContent = ':has()';

    msg.append(
      strong,
      document.createTextNode('Tracking '),
      countCode,
      document.createTextNode(
        hasSupported
          ? ' elements on this page. Native CSS '
          : ' elements on this page. CSS '
      ),
      hasCode,
      document.createTextNode(
        hasSupported
          ? ' and MutationObserver are supported — all $(), $$(), $.*, and $$.* expressions are live.'
          : ' is not supported in this browser; standard selectors and $.* / $$.* traversal chains still work.'
      )
    );

    this.apiBanner.append(badge, msg);
  }

  _setupOverviewInspector() {
    const form = document.getElementById('overview-form');
    const output = document.getElementById('overview-dom-output');
    if (!form || !output) return;

    output.textContent = formatSnapshot(form, 'label, input');
  }

  _setupPlayground() {
    const input = document.getElementById('playground-selector-input');
    const sourceRow = document.getElementById('playground-source-row');
    const stage = document.getElementById('playground-stage');
    const jsonOut = document.getElementById('playground-json');
    const domOut = document.getElementById('playground-dom');
    const presetButtons = document.querySelectorAll('#playground [data-selector]');

    if (!input || !sourceRow || !stage) return;

    const updatePlayground = (attrValue) => {
      // Clear previous highlights
      stage.querySelectorAll('.is-matched').forEach((el) => el.classList.remove('is-matched'));
      stage.querySelectorAll('.match-badge').forEach((el) => el.remove());

      // Update active preset pill
      presetButtons.forEach((btn) => {
        btn.classList.toggle('is-active', btn.getAttribute('data-selector') === attrValue.trim());
      });

      // Set live `aria-controls` (supports both single `$()` and multi `$$()`) and sync immediately
      sourceRow.setAttribute('aria-controls', attrValue);
      defaultObserver?.syncElement(sourceRow);

      const tokens = parseAttributeValue(attrValue);
      const parsedTokens = tokens.map((t) => {
        if (t.kind === 'selector') {
          return {
            mode: t.type === 'all' ? '$$()' : '$()',
            clause: parseSelectorClause(t.expression),
          };
        }
        if (t.kind === 'chain') {
          return {
            mode: t.type === 'all' ? '$$.*' : '$.*',
            steps: t.steps,
          };
        }
        return { mode: t.type, value: t.value || t.raw };
      });
      const resolved = resolveAttributeValue(sourceRow, attrValue, {
        multiple: true,
        ensureIds: false,
      });

      resolved.elements.forEach((matched) => {
        if (stage.contains(matched)) {
          matched.classList.add('is-matched');
          const badgeSlot = matched.querySelector('.badge-slot');
          if (badgeSlot) {
            const pill = document.createElement('span');
            pill.className = 'pill-badge pill-target match-badge';
            pill.textContent = matched.id ? `Matched (#${matched.id})` : 'Matched';
            badgeSlot.appendChild(pill);
          }
        }
      });

      if (jsonOut) {
        const report = {
          authored: attrValue,
          parsed: parsedTokens,
          resolvedElements: resolved.elements.map(
            (el) => `<${el.localName}${el.id ? ` id="${el.id}"` : ''}>`
          ),
          resolvedAttribute: sourceRow.hasAttribute('aria-controls')
            ? `aria-controls="${sourceRow.getAttribute('aria-controls')}"`
            : null,
        };
        jsonOut.textContent = JSON.stringify(report, null, 2);
      }

      if (domOut) {
        const lines = [
          `<!-- Source ($0) — authored: aria-controls="${attrValue}" -->`,
          formatOpeningTag(sourceRow),
          ``,
          `<!-- Resolved Target(s) -->`,
          ...(resolved.elements.length > 0
            ? resolved.elements.map((el) => formatOpeningTag(el))
            : ['<!-- (no matching element) -->']),
        ];
        domOut.textContent = lines.join('\n');
      }
    };

    input.addEventListener('input', () => {
      updatePlayground(input.value);
    });

    presetButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const sel = btn.getAttribute('data-selector') || '';
        input.value = sel;
        updatePlayground(sel);
      });
    });

    updatePlayground(input.value);
  }

  _setupFormsDemo() {
    const form = document.getElementById('example-forms-demo');
    const domOut = document.getElementById('forms-dom-output');
    const calcForm = document.getElementById('calc-demo-form');
    const calcOutput = document.getElementById('calc-dom-output');

    if (form && domOut) {
      domOut.textContent = formatSnapshot(form, 'label, input, select, datalist');
    }

    if (calcForm) {
      const rangeA = calcForm.querySelector('input[name="a"]');
      const rangeB = calcForm.querySelector('input[name="b"]');
      const outEl = calcForm.querySelector('output');

      const updateSum = () => {
        if (rangeA && rangeB && outEl) {
          outEl.value = String(Number(rangeA.value) + Number(rangeB.value));
        }
        if (calcOutput) {
          calcOutput.textContent = formatSnapshot(calcForm, 'input, output');
        }
      };

      calcForm.addEventListener('input', updateSum);
      updateSum();
    }
  }

  _setupPopoversInspector() {
    const stage = document.getElementById('popovers-demo-stage');
    const out = document.getElementById('popovers-dom-output');
    if (!stage || !out) return;

    out.textContent = formatSnapshot(stage, 'button, [popover]');
  }

  _setupInvokersDemo() {
    const stage = document.getElementById('invokers-demo-stage');
    const out = document.getElementById('invokers-dom-output');
    if (!stage || !out) return;

    out.textContent = formatSnapshot(stage, 'button, dialog, [popover]');

    // Progressive enhancement fallback when native Invoker Commands (`commandForElement`) are missing
    if (!('commandForElement' in HTMLButtonElement.prototype)) {
      stage.addEventListener('click', (event) => {
        const btn = event.target.closest('button[commandfor][command]');
        if (!btn) return;
        const targetId = btn.getAttribute('commandfor');
        const cmd = btn.getAttribute('command');
        const target = targetId ? document.getElementById(targetId) : null;
        if (!target) return;

        if (cmd === 'show-modal' && typeof target.showModal === 'function') {
          target.showModal();
        } else if (cmd === 'close' && typeof target.close === 'function') {
          target.close();
        } else if (cmd === 'toggle-popover' && typeof target.togglePopover === 'function') {
          target.togglePopover();
        }
      });
    }
  }

  _setupTablesInspector() {
    const table = document.getElementById('example-tables-demo');
    const tbody = document.getElementById('tables-inspector-body');
    if (!table || !tbody) return;

    tbody.replaceChildren();
    const rows = Array.from(table.querySelectorAll('tbody tr'));
    rows.forEach((row) => {
      const authored = getSelectorRef(row, 'aria-controls');
      if (!authored) return;

      const resolvedAttr = row.getAttribute('aria-controls');
      const targetLabels = resolvedAttr
        ? resolvedAttr
            .split(/\s+/)
            .map((id) => {
              const el = document.getElementById(id);
              return el ? (el.dataset.rowLabel || `#${id}`) : `#${id}`;
            })
            .join(', ')
        : 'No match';

      const tr = document.createElement('tr');

      const tdRow = document.createElement('td');
      const rowCode = document.createElement('code');
      rowCode.textContent = row.dataset.rowLabel || row.id;
      tdRow.appendChild(rowCode);

      const tdSel = document.createElement('td');
      const selCode = document.createElement('code');
      selCode.textContent = `aria-controls="${authored}"`;
      tdSel.appendChild(selCode);

      const tdGen = document.createElement('td');
      const genCode = document.createElement('code');
      genCode.textContent = resolvedAttr ? `aria-controls="${resolvedAttr}"` : '(none)';
      tdGen.appendChild(genCode);

      const tdTarget = document.createElement('td');
      tdTarget.textContent = targetLabels;

      tr.append(tdRow, tdSel, tdGen, tdTarget);
      tbody.appendChild(tr);
    });
  }

  _setupAriaInspector() {
    const stage = document.getElementById('aria-demo-stage');
    const out = document.getElementById('aria-dom-output');
    if (!stage || !out) return;

    out.textContent = formatSnapshot(stage, 'p, button, label, input, span');
  }

  _setupDynamicDemo() {
    const stage = document.getElementById('dynamic-dom-stage');
    const out = document.getElementById('dynamic-dom-output');
    const status = document.getElementById('dynamic-status');
    const btnAppend = document.getElementById('btn-dynamic-append');
    const btnInsert = document.getElementById('btn-dynamic-insert');
    const btnRename = document.getElementById('btn-dynamic-rename');
    const btnStatic = document.getElementById('btn-dynamic-static');

    if (!stage || !out) return;

    let fieldIndex = 1;
    let renameCount = 0;

    const refreshOutput = () => {
      queueMicrotask(() => {
        out.textContent = formatSnapshot(stage, 'label, input');
        this._renderStatusBanner();
      });
    };

    const setStatus = (text) => {
      if (status) status.textContent = text;
    };

    if (btnAppend) {
      btnAppend.addEventListener('click', () => {
        fieldIndex += 1;
        const pair = document.createElement('div');
        pair.className = 'dynamic-pair';

        const label = document.createElement('label');
        label.setAttribute('for', '$(+ input)');
        label.textContent = `Dynamic Field #${fieldIndex}:`;

        const input = document.createElement('input');
        input.type = 'text';
        input.name = `dynamic_${fieldIndex}`;
        input.placeholder = `Field #${fieldIndex}`;

        pair.append(label, input);
        stage.appendChild(pair);
        setStatus('Appended <label for="$(+ input)"> + <input> — resolved automatically via MutationObserver.');
        refreshOutput();
      });
    }

    if (btnInsert) {
      btnInsert.addEventListener('click', () => {
        const firstPair = stage.querySelector('.dynamic-pair');
        const firstLabel = firstPair?.querySelector('label');
        if (!firstPair || !firstLabel) return;

        const inserted = document.createElement('input');
        inserted.type = 'text';
        inserted.name = `inserted_${Date.now()}`;
        inserted.placeholder = 'Newly inserted!';

        firstLabel.insertAdjacentElement('afterend', inserted);
        setStatus('Inserted a new <input> right after the first <label> — `for` automatically re-targeted!');
        refreshOutput();
      });
    }

    if (btnRename) {
      btnRename.addEventListener('click', () => {
        const firstInput = stage.querySelector('.dynamic-pair input');
        if (!firstInput) return;
        renameCount += 1;
        const nextId = `custom-field-${renameCount}`;
        firstInput.id = nextId;
        setStatus(`Changed first <input> id to "${nextId}" — matching <label for> updated automatically!`);
        refreshOutput();
      });
    }

    if (btnStatic) {
      btnStatic.addEventListener('click', () => {
        const firstLabel = stage.querySelector('.dynamic-pair label');
        if (!firstLabel) return;
        const activeTemplate = getSelectorRef(firstLabel, 'for');
        if (activeTemplate) {
          firstLabel.setAttribute('for', 'manual-static-id');
          btnStatic.textContent = 'Restore `for="$(+ input)"`';
          setStatus('Set static `for="manual-static-id"` — selectorrefs stops tracking and leaves it untouched.');
        } else {
          firstLabel.setAttribute('for', '$(+ input)');
          btnStatic.textContent = 'Override with Static ID';
          setStatus('Restored `for="$(+ input)"` — selectorrefs resumed tracking and resolved the target!');
        }
        refreshOutput();
      });
    }

    refreshOutput();
  }

  _createCopyIconSvg(isCopied = false) {
    const svgNs = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNs, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '15');
    svg.setAttribute('height', '15');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    if (isCopied) {
      svg.style.color = '#16a34a';
      const polyline = document.createElementNS(svgNs, 'polyline');
      polyline.setAttribute('points', '20 6 9 17 4 12');
      svg.appendChild(polyline);
    } else {
      const rect = document.createElementNS(svgNs, 'rect');
      rect.setAttribute('x', '9');
      rect.setAttribute('y', '9');
      rect.setAttribute('width', '13');
      rect.setAttribute('height', '13');
      rect.setAttribute('rx', '2');
      rect.setAttribute('ry', '2');
      const path = document.createElementNS(svgNs, 'path');
      path.setAttribute('d', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1');
      svg.append(rect, path);
    }

    return svg;
  }

  _setupCodeCopyButtons() {
    document.querySelectorAll('.code-block').forEach((wrapper) => {
      const codeEl = wrapper.querySelector('pre code');
      if (!codeEl || wrapper.querySelector('.code-copy-btn')) return;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'code-copy-btn';
      btn.setAttribute('aria-label', 'Copy code');
      btn.setAttribute('title', 'Copy code');
      btn.appendChild(this._createCopyIconSvg(false));

      let timer = null;
      btn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(codeEl.textContent || '');
          btn.setAttribute('aria-label', 'Copied');
          btn.setAttribute('title', 'Copied');
          btn.replaceChildren(this._createCopyIconSvg(true));
          clearTimeout(timer);
          timer = setTimeout(() => {
            btn.setAttribute('aria-label', 'Copy code');
            btn.setAttribute('title', 'Copy code');
            btn.replaceChildren(this._createCopyIconSvg(false));
          }, 1800);
        } catch {
          // Clipboard API unavailable in non-secure context
        }
      });

      wrapper.appendChild(btn);
    });
  }

  _setupScrollspy() {
    if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('scroll-target-group', 'auto')) {
      return;
    }

    const navLinks = document.querySelectorAll('.sidenav-list a');
    const sections = Array.from(navLinks)
      .map((link) => {
        const href = link.getAttribute('href') || '';
        return document.getElementById(href.replace('#', ''));
      })
      .filter(Boolean);

    if (sections.length === 0 || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const id = entry.target.id;
            navLinks.forEach((link) => {
              link.classList.toggle('is-active', link.getAttribute('href') === `#${id}`);
            });
          }
        });
      },
      { rootMargin: '-20% 0px -70% 0px' }
    );

    sections.forEach((sec) => observer.observe(sec));
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => new SelectorRefsDemoApp());
  } else {
    new SelectorRefsDemoApp();
  }
}
