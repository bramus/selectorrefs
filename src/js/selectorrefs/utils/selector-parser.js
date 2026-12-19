/**
 * Selector parser, attribute value tokenizer (`$()`, `$$()`, `$.*`, `$$.*`),
 * and IDREF metadata for `selectorrefs`. Pure, DOM-independent logic.
 */

export const SINGLE_IDREF_ATTRIBUTES = Object.freeze([
  'for',
  'popovertarget',
  'commandfor',
  'interestfor',
  'list',
  'form',
  'anchor',
  'aria-activedescendant',
  'aria-errormessage',
]);

export const MULTI_IDREFS_ATTRIBUTES = new Set([
  'aria-labelledby',
  'aria-describedby',
  'aria-controls',
  'aria-owns',
  'aria-details',
  'aria-flowto',
  'headers',
]);

export const DEFAULT_ATTRIBUTES = Object.freeze([
  ...new Set([...SINGLE_IDREF_ATTRIBUTES, ...MULTI_IDREFS_ATTRIBUTES]),
]);

const VALID_CHAIN_STEPS = new Set([
  'self',
  'parent',
  'next',
  'prev',
  'previous',
  'closest',
  'find',
  'findall',
  '$',
  '$$',
]);

const ARG_REQUIRED_STEPS = new Set(['closest', 'find', 'findall', '$', '$$']);
const NO_ARG_STEPS = new Set(['self', 'parent']);
const MULTI_STEPS = new Set(['findall', '$$']);

const LEADING_COMBINATOR_RE = /^([+~>])\s*([\s\S]+)$/;
const IDENT_CONTINUATION_RE = /[a-zA-Z0-9_-]/;
const STEP_NAME_CHAR_RE = /[a-zA-Z0-9_$]/;

/**
 * Determines whether a target attribute accepts a space-separated list of IDREFs
 * (IDREFS) rather than a single IDREF.
 *
 * @param {string} attrName
 * @param {string} [tagName='']
 * @returns {boolean}
 */
export function isMultiTargetAttribute(attrName, tagName = '') {
  if (typeof attrName !== 'string' || !attrName) return false;
  const lowerAttr = attrName.toLowerCase();
  if (MULTI_IDREFS_ATTRIBUTES.has(lowerAttr)) return true;
  if (lowerAttr === 'for' && String(tagName).toLowerCase() === 'output') {
    return true;
  }
  return false;
}

/**
 * Scans forward from immediately after an opening `(` to its matching `)`,
 * respecting quoted strings and backslash escapes.
 *
 * @param {string} str
 * @param {number} startIndex - Index of the character right after `(`
 * @returns {number} Index right after the matching `)`, or -1 if unclosed
 */
function scanBalancedParens(str, startIndex) {
  const len = str.length;
  let j = startIndex;
  let parenDepth = 1;
  let quote = null;
  let escaped = false;

  while (j < len && parenDepth > 0) {
    const ch = str[j];
    if (escaped) {
      escaped = false;
      j++;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      j++;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      j++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      j++;
      continue;
    }
    if (ch === '(') parenDepth++;
    else if (ch === ')') parenDepth--;
    j++;
  }

  return parenDepth === 0 ? j : -1;
}

/**
 * Tokenizes an IDREF/IDREFS attribute value into static ID tokens,
 * CSS selector refs (`$(...)`, `$$(...)`), and traversal chains (`$.*`, `$$.*`).
 *
 * Examples:
 * - `"$(+ input)"` -> `[{ type: 'single', kind: 'selector', expression: '+ input', raw: '$(+ input)' }]`
 * - `"$.next"` -> `[{ type: 'single', kind: 'chain', steps: [{ name: 'next', arg: null }], raw: '$.next' }]`
 * - `"$.closest(.field).find(input)"` -> single chain with 2 steps
 * - `"$$.find(input)"` -> multi chain with 1 step
 * - `"global-hint $.closest(.field).find(.hint) $$(~ .note)"` -> `id`, `single` chain, `all` selector
 *
 * @param {string} value
 * @returns {Array<object>}
 */
export function parseAttributeValue(value) {
  if (typeof value !== 'string') return [];
  const len = value.length;
  const tokens = [];
  let i = 0;

  while (i < len) {
    // Skip ASCII whitespace
    while (i < len && /\s/.test(value[i])) i++;
    if (i >= len) break;

    // 1. CSS selector ref: `$$(` or `$(`
    const isAllSelector = value[i] === '$' && value[i + 1] === '$' && value[i + 2] === '(';
    const isSingleSelector = !isAllSelector && value[i] === '$' && value[i + 1] === '(';

    if (isAllSelector || isSingleSelector) {
      const start = i;
      const prefixLen = isAllSelector ? 3 : 2;
      const endIndex = scanBalancedParens(value, start + prefixLen);

      if (endIndex !== -1) {
        const raw = value.slice(start, endIndex);
        const expression = value.slice(start + prefixLen, endIndex - 1).trim();
        tokens.push({
          type: isAllSelector ? 'all' : 'single',
          kind: 'selector',
          expression,
          raw,
        });
        i = endIndex;
      } else {
        tokens.push({
          type: 'invalid',
          raw: value.slice(start),
        });
        break;
      }
      continue;
    }

    // 2. Traversal chain ref: `$$.` or `$.`
    const isAllChain = value[i] === '$' && value[i + 1] === '$' && value[i + 2] === '.';
    const isSingleChain = !isAllChain && value[i] === '$' && value[i + 1] === '.';

    if (isAllChain || isSingleChain) {
      const start = i;
      let j = start + (isAllChain ? 2 : 1); // points at first `.`
      const steps = [];
      let valid = true;

      while (j < len && value[j] === '.') {
        j++; // consume '.'
        const nameStart = j;
        while (j < len && STEP_NAME_CHAR_RE.test(value[j])) j++;
        const rawName = value.slice(nameStart, j);
        const name = rawName.toLowerCase();

        if (!name || !VALID_CHAIN_STEPS.has(name)) {
          valid = false;
          break;
        }

        let arg = null;
        if (j < len && value[j] === '(') {
          const endIndex = scanBalancedParens(value, j + 1);
          if (endIndex === -1) {
            valid = false;
            j = len;
            break;
          }
          arg = value.slice(j + 1, endIndex - 1).trim();
          j = endIndex;

          if (NO_ARG_STEPS.has(name) || !arg) {
            valid = false;
            break;
          }
        } else if (ARG_REQUIRED_STEPS.has(name)) {
          valid = false;
          break;
        }

        steps.push({
          name: name === 'previous' ? 'prev' : name,
          arg,
        });
      }

      // Ensure chain ends cleanly at whitespace or end-of-string
      if (!valid || steps.length === 0 || (j < len && !/\s/.test(value[j]))) {
        while (j < len && !/\s/.test(value[j])) j++;
        tokens.push({
          type: 'invalid',
          raw: value.slice(start, j),
        });
        i = j;
      } else {
        const hasMultiStep = isAllChain || steps.some((s) => MULTI_STEPS.has(s.name));
        tokens.push({
          type: hasMultiStep ? 'all' : 'single',
          kind: 'chain',
          allChain: isAllChain,
          steps,
          raw: value.slice(start, j),
        });
        i = j;
      }
      continue;
    }

    // 3. Plain static ID token (runs until whitespace)
    const start = i;
    while (i < len && !/\s/.test(value[i])) i++;
    const raw = value.slice(start, i);
    tokens.push({
      type: 'id',
      value: raw,
      raw,
    });
  }

  return tokens;
}

/**
 * Returns true if `value` contains at least one valid `$()`, `$$()`, `$.*`, or `$$.*` reference.
 *
 * @param {string | null | undefined} value
 * @returns {boolean}
 */
export function hasSelectorRef(value) {
  if (typeof value !== 'string' || (!value.includes('$(') && !value.includes('$.'))) {
    return false;
  }
  const tokens = parseAttributeValue(value);
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type === 'single' || tokens[i].type === 'all') {
      return true;
    }
  }
  return false;
}

/**
 * Splits a comma-separated selector list while respecting parentheses,
 * attribute brackets, quoted strings, and escape sequences.
 *
 * @param {string} value
 * @returns {string[]}
 */
export function splitSelectorList(value) {
  if (typeof value !== 'string') return [];
  const trimmed = value.trim();
  if (!trimmed) return [];

  const parts = [];
  let current = '';
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote = null;
  let escaped = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];

    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }

    if (ch === '\\') {
      current += ch;
      escaped = true;
      continue;
    }

    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }

    if (ch === '(') {
      parenDepth++;
      current += ch;
      continue;
    }

    if (ch === ')') {
      if (parenDepth > 0) parenDepth--;
      current += ch;
      continue;
    }

    if (ch === '[') {
      bracketDepth++;
      current += ch;
      continue;
    }

    if (ch === ']') {
      if (bracketDepth > 0) bracketDepth--;
      current += ch;
      continue;
    }

    if (ch === ',' && parenDepth === 0 && bracketDepth === 0) {
      const piece = current.trim();
      if (piece) parts.push(piece);
      current = '';
      continue;
    }

    current += ch;
  }

  const last = current.trim();
  if (last) parts.push(last);
  return parts;
}

/**
 * Checks whether a selector string contains an unquoted, unescaped `$0` token.
 *
 * @param {string} selector
 * @returns {boolean}
 */
export function containsSelfToken(selector) {
  if (typeof selector !== 'string' || !selector.includes('$0')) return false;

  let quote = null;
  let escaped = false;

  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];

    if (escaped) {
      escaped = false;
      continue;
    }

    if (ch === '\\') {
      escaped = true;
      continue;
    }

    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }

    if (ch === '$' && selector[i + 1] === '0') {
      const nextChar = selector[i + 2];
      if (!nextChar || !IDENT_CONTINUATION_RE.test(nextChar)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Replaces every unquoted, unescaped `$0` token in a CSS selector with `replacement`.
 *
 * @param {string} selector
 * @param {string} replacement
 * @returns {string}
 */
export function replaceSelfToken(selector, replacement) {
  if (typeof selector !== 'string' || !selector.includes('$0')) return selector;

  let out = '';
  let quote = null;
  let escaped = false;

  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];

    if (escaped) {
      out += ch;
      escaped = false;
      continue;
    }

    if (ch === '\\') {
      out += ch;
      escaped = true;
      continue;
    }

    if (quote) {
      out += ch;
      if (ch === quote) quote = null;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      continue;
    }

    if (ch === '$' && selector[i + 1] === '0') {
      const nextChar = selector[i + 2];
      if (!nextChar || !IDENT_CONTINUATION_RE.test(nextChar)) {
        out += replacement;
        i++; // skip '0'
        continue;
      }
    }

    out += ch;
  }

  return out;
}

/**
 * Extracts the subject (last top-level compound selector) from a complex CSS selector.
 *
 * @param {string} selector
 * @returns {string}
 */
function getSubjectCompoundSelector(selector) {
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote = null;
  let escaped = false;
  let lastCombinatorEnd = 0;

  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];

    if (escaped) {
      escaped = false;
      continue;
    }

    if (ch === '\\') {
      escaped = true;
      continue;
    }

    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }

    if (ch === '(') {
      parenDepth++;
      continue;
    }

    if (ch === ')') {
      if (parenDepth > 0) parenDepth--;
      continue;
    }

    if (ch === '[') {
      bracketDepth++;
      continue;
    }

    if (ch === ']') {
      if (bracketDepth > 0) bracketDepth--;
      continue;
    }

    if (
      parenDepth === 0 &&
      bracketDepth === 0 &&
      (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f' || ch === '>' || ch === '+' || ch === '~')
    ) {
      lastCombinatorEnd = i + 1;
    }
  }

  return selector.slice(lastCombinatorEnd).trim();
}

/**
 * Determines whether the subject compound selector contains a top-level `:has(...)`
 * pseudo-class whose argument references `$0` (e.g. `tr:has(~ $0)`, `:has(+ $0)`, `div:has($0)`).
 * When true, elements matching in document order precede or contain `$0`, so the
 * nearest match to `$0` is the last element in document order.
 *
 * @param {string} selector
 * @returns {boolean}
 */
export function hasSubjectSelfHas(selector) {
  if (!containsSelfToken(selector)) return false;

  const subject = getSubjectCompoundSelector(selector);
  if (!subject || !containsSelfToken(subject)) return false;

  let parenDepth = 0;
  let bracketDepth = 0;
  let quote = null;
  let escaped = false;

  for (let i = 0; i < subject.length; i++) {
    const ch = subject[i];

    if (escaped) {
      escaped = false;
      continue;
    }

    if (ch === '\\') {
      escaped = true;
      continue;
    }

    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }

    if (ch === '[') {
      bracketDepth++;
      continue;
    }

    if (ch === ']') {
      if (bracketDepth > 0) bracketDepth--;
      continue;
    }

    if (
      parenDepth === 0 &&
      bracketDepth === 0 &&
      subject.slice(i, i + 5).toLowerCase() === ':has('
    ) {
      let depth = 1;
      let innerQuote = null;
      let innerEscaped = false;
      let j = i + 5;
      for (; j < subject.length && depth > 0; j++) {
        const c = subject[j];
        if (innerEscaped) {
          innerEscaped = false;
          continue;
        }
        if (c === '\\') {
          innerEscaped = true;
          continue;
        }
        if (innerQuote) {
          if (c === innerQuote) innerQuote = null;
          continue;
        }
        if (c === '"' || c === "'") {
          innerQuote = c;
          continue;
        }
        if (c === '(') depth++;
        else if (c === ')') depth--;
      }

      const inner = subject.slice(i + 5, depth === 0 ? j - 1 : j);
      if (containsSelfToken(inner)) {
        return true;
      }
      i = j - 1;
      continue;
    }

    if (ch === '(') {
      parenDepth++;
    } else if (ch === ')' && parenDepth > 0) {
      parenDepth--;
    }
  }

  return false;
}

/**
 * Parses a single trimmed CSS selector clause (from inside `$(...)` or `$$(...)`)
 * into a structured descriptor.
 *
 * Supported forms:
 * - `$0` -> self
 * - `+ <selector>` / `~ <selector>` / `> <selector>` -> combinator-relative CSS selector (normalized with `$0`)
 * - Any standard CSS selector (optionally containing `$0`, e.g. `#foo`, `:has(+ $0)`, `tr:has(~ $0)`)
 *
 * @param {string} rawClause
 * @returns {object | null}
 */
export function parseSelectorClause(rawClause) {
  if (typeof rawClause !== 'string') return null;
  const clause = rawClause.trim();
  if (!clause) return null;

  if (clause === '$0') {
    return {
      type: 'self',
      raw: clause,
    };
  }

  const combMatch = clause.match(LEADING_COMBINATOR_RE);
  if (combMatch) {
    const leadingCombinator = combMatch[1];
    const rest = combMatch[2].trim();
    if (!rest) {
      return {
        type: 'invalid',
        raw: clause,
      };
    }
    const normalized = `$0 ${leadingCombinator} ${rest}`;
    return {
      type: 'css',
      selector: normalized,
      rawRest: rest,
      hasSelf: true,
      hasExtraSelf: containsSelfToken(rest),
      leadingCombinator,
      preferLast: hasSubjectSelfHas(normalized),
      raw: clause,
    };
  }

  const hasSelf = containsSelfToken(clause);
  return {
    type: 'css',
    selector: clause,
    rawRest: null,
    hasSelf,
    hasExtraSelf: hasSelf,
    leadingCombinator: null,
    preferLast: hasSelf && hasSubjectSelfHas(clause),
    raw: clause,
  };
}
