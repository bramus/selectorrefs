# selectorrefs

> Use CSS selectors (`$()` / `$$()`) and chainable relative traversal helpers (`$.next`, `$.prev`, `$.closest()`, `$.find()`) directly inside standard HTML & ARIA IDREF attributes — no manual `id`s or new HTML attributes required.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

HTML attributes like `for`, `popovertarget`, `commandfor`, `list`, `form`, `headers`, and `aria-describedby` require static **IDREFs**—forcing you to invent unique `id` attributes on every target element:

```html
<!-- Without selectorrefs: requires inventing and wiring up a unique id -->
<label for="firstname-input">First Name:</label>
<input type="text" id="firstname-input" name="firstname">

<!-- With selectorrefs: target the input directly inside `for` -->
<label for="$(+ input)">First Name:</label>
<input type="text" name="firstname">
```

**selectorrefs** separates pure CSS selectors (`$()` / `$$()`) from chainable DOM traversal helpers (`$.*` / `$$.*`), auto-generates collision-free `id`s on targets that don't have one (preserving any existing `id`), and keeps everything in sync via `MutationObserver`.

---

## How It Works

<p align="center">
  <img src="assets/selectorrefs-flow.svg" alt="How selectorrefs resolves $(), $$(), $.*, and $$.* expressions inside HTML IDREF attributes" width="100%">
</p>

- **`$(...)` / `$$(...)` — Pure CSS Selectors**: Single match (`$()`) or all matches (`$$()`), supporting standard selectors (`$(#foo)`), leading combinators (`$(+ input)`, `$(~ tr)`, `$(> span)`), `$0` self-references (`$($0)`, `$(:has(+ $0))`, `$(tr:has(~ $0))`), and comma fallback chains (`$(+ input, + select)`).
- **`$.*` / `$$.*` — Traversal Helpers & Chaining**: Clean dot-notation helpers (`$.next`, `$.next(sel)`, `$.prev`, `$.prev(sel)`, `$.closest(sel)`, `$.find(sel)`, `$.parent`, `$.self`) with multi-match `$$.*` (or `.findAll()`) and chaining (`$.closest(.field).find(input)`, `$$.closest(form).find(input)`).
- **Mix Static IDs & Selector Refs**: In multi-IDREF attributes, freely combine literal IDs, `$()`, `$$()`, `$.*`, and `$$.*`, e.g. `aria-describedby="global-hint $(+ .field-hint) $$(~ .field-note)"`.

---

## Features

- **Zero New HTML Attributes**: Works directly inside standard `for`, `popovertarget`, `commandfor`, `interestfor`, `list`, `form`, `anchor`, `headers`, and `aria-*` attributes (plus optional `extraAttributes`).
- **Backwards Compatible**: Static IDs—including tag-name IDs (`for="search"`) and React 18 `useId()` IDs (`for=":r0:"`)—are never touched.
- **Zero Grammar Collision**: CSS selectors live cleanly inside `$()` / `$$()` without mixing custom keywords into CSS tag grammar; relative DOM traversal lives cleanly on `$.*` / `$$.*`.
- **Chainable Traversal**: Compose steps naturally—`$.closest(.field).find(input)`, `$.closest(tr).next(tr)`, `$.next.next`, `$$.closest(form).find(input[type=range])`.
- **Reactive `MutationObserver` + `WeakMap` Templates**: Remembers authored templates so DOM additions, insertions, removals, and target `id` renames stay synchronized—while gracefully yielding if code manually sets a static ID.
- **Shadow DOM Ready**: Scopes resolution to `element.getRootNode()` and exports `observe(shadowRoot)` for Web Components.
- **Zero Dependencies**: Vanilla ES module with no runtime dependencies.

---

## Quick Start

### 1. Installation

Install via npm:

```bash
npm install selectorrefs
```

Import in your JavaScript bundle (auto-observes `document`):

```javascript
import 'selectorrefs';
```

Or load directly via CDN:

```html
<script type="module" src="https://esm.sh/selectorrefs"></script>
```

### 2. Basic Usage

```html
<!-- Form labels without manual IDs -->
<label for="$(+ input)">First Name:</label>
<input type="text" name="firstname">

<input type="checkbox" name="subscribe">
<label for="$.prev(input)">Subscribe to newsletter</label>

<!-- Popovers without manual IDs -->
<button type="button" popovertarget="$.next">Toggle Menu</button>
<div popover>Popover content</div>

<!-- Invoker Commands & Modal Dialogs without manual IDs -->
<button type="button" commandfor="$.next(dialog)" command="show-modal">Open Dialog</button>
<dialog>
  <p>Hello from a zero-ID dialog!</p>
  <button type="button" commandfor="$.closest(dialog)" command="close">Close</button>
</dialog>

<!-- Chained multi-target <output> -->
<form>
  <input type="range" name="a">
  <input type="range" name="b">
  <output for="$$.closest(form).find(input[type=range])"></output>
</form>

<!-- ARIA relationships combining $.self, $.prev(), $(), $$(), and static IDs -->
<p>Billing Address</p>
<button type="button" aria-labelledby="$.self $.prev(p)">Edit</button>
<input type="text" aria-describedby="global-rule $(+ .hint) $$(~ .note)">
```

---

## Syntax Reference

### CSS Selector Refs (`$()` & `$$()`)

| Expression | Resolves To |
|---|---|
| `$(#foo)` | The element with `id="foo"` (or any standard CSS selector) |
| `$($0)` | Self (the element carrying the attribute) |
| `$(+ *)` / `$(+ input)` | Immediate next sibling element (or matching `input`) |
| `$(~ tr)` | Next following sibling `<tr>` element (`$0 ~ tr`) |
| `$(> span)` | First direct child `<span>` element (`:scope > span`) |
| `$(:has(+ $0))` | Immediate previous sibling element |
| `$(tr:has(~ $0))` | Closest preceding sibling `<tr>` element |
| `$(+ input, + select)` | Fallback chain — resolves to the first matching selector |
| `$$(<selector>)` | All matching elements joined as space-separated IDs (multi-IDREF attributes) |

### Traversal Helpers & Chaining (`$.*` & `$$.*`)

| Expression | Resolves To |
|---|---|
| `$.self` | Self (the element carrying the attribute) |
| `$.parent` / `$$.parent` | Parent element (`el.parentElement`) / all ancestor elements |
| `$.next` / `$$.next` | Immediate next sibling (`el.nextElementSibling`) / all following siblings |
| `$.next(tr)` / `$$.next(tr)` | Next / all following `<tr>` elements in document order (excluding descendants) |
| `$.prev` / `$$.prev` | Immediate previous sibling (`el.previousElementSibling`) / all preceding siblings |
| `$.prev(tr)` / `$$.prev(tr)` | Closest preceding / all preceding `<tr>` elements in document order (excluding ancestors) |
| `$.closest(dialog)` | Nearest matching ancestor or self (`el.closest('dialog')`) |
| `$.find(input)` / `$$.find(input)` | First descendant (`el.querySelector`) / all descendants (`el.querySelectorAll`) |
| `$.closest(.field).find(input)` | Chained traversal (also supports `.findAll()`, `$.next.next`, `$.parent.next`, etc.) |
| `$$.closest(form).find(input)` | Multi-match chain — collects all matching inputs inside the closest `<form>` |

> **Sibling vs. Document-Order Traversal:** CSS sibling combinators (`$(~ tr)`, `$(tr:has(~ $0))`) operate on siblings sharing the same parent. `$.next(sel)` and `$.prev(sel)` scan forward or backward in document order across the root, allowing targets to cross wrapper containers.

---

## Supported Attributes

| Attribute | Cardinality |
|---|---|
| `for` (on `<label>`, etc.) | Single IDREF |
| `for` (on `<output>`) | Space-separated IDREFS |
| `popovertarget` | Single IDREF |
| `commandfor` | Single IDREF |
| `interestfor` | Single IDREF |
| `list` | Single IDREF |
| `form` | Single IDREF |
| `anchor` | Single IDREF |
| `aria-activedescendant`, `aria-errormessage` | Single IDREF |
| `aria-labelledby`, `aria-describedby` | Space-separated IDREFS |
| `aria-controls`, `aria-owns`, `aria-details`, `aria-flowto` | Space-separated IDREFS |
| `headers` | Space-separated IDREFS |

Need to support custom attributes? Pass `extraAttributes` to `observe(document, { extraAttributes: ['data-target'] })`.

---

## Shadow DOM Usage

When imported, `selectorrefs` automatically observes `document`. To activate it inside a Web Component's Shadow Root, call `observe(this.shadowRoot)`:

```javascript
import { observe } from 'selectorrefs';

class MyField extends HTMLElement {
  connectedCallback() {
    this._srObserver = observe(this.shadowRoot, { idPrefix: 'field-' });
  }

  disconnectedCallback() {
    this._srObserver?.disconnect();
  }
}
```

---

## JavaScript API

```javascript
import {
  observe,
  update,
  applyToElement,
  getSelectorRef,
  getSelectorRefs,
  resolveAttributeValue,
  resolveTarget,
  resolveTargets,
  resolveChain,
  parseAttributeValue,
  parseSelectorClause,
  defaultObserver,
} from 'selectorrefs';
```

- **`observe(root = document, { idPrefix = 'sr-', attributes?, extraAttributes? })`**: Starts a `SelectorRefsObserver` on `root` (`Document`, `ShadowRoot`, or `Element`) and performs an immediate sync.
- **`update(root = document, options?)`**: Synchronously scans and resolves all `$()`, `$$()`, `$.*`, and `$$.*` expressions within `root`.
- **`applyToElement(element, options?)`**: Resolves and applies all selector reference attributes on a single element.
- **`getSelectorRef(element, attrName)` / `getSelectorRefs(element)`**: Retrieves the stored original template(s) for an element.
- **`resolveAttributeValue(element, value, options?)`**: Evaluates a full attribute value (including mixed static IDs, `$()`, `$$()`, `$.*`, `$$.*`) and returns `{ value, ids, elements, tokens }`.
- **`resolveTarget(el, expr)` / `resolveTargets(el, expr)` / `resolveChain(el, steps)`**: Programmatically resolve a CSS selector expression or parsed `$.*` chain.
- **`parseAttributeValue(value)` / `parseSelectorClause(clause)`**: Pure parser utilities for tokenizing attribute values and parsing selector clauses.
- **`defaultObserver`**: The active `SelectorRefsObserver` instance watching `document`.

---

## Building & Testing from Source

```bash
# Install dev dependencies (Puppeteer for E2E tests)
npm install

# Run unit and E2E tests
npm test

# Build ./dist package
npm run build

# Start local documentation & demo server
npm start
```

---

## License

[MIT](LICENSE) © [Bramus Van Damme](https://www.bram.us/)
