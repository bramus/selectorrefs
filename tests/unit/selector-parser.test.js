import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ATTRIBUTES,
  MULTI_IDREFS_ATTRIBUTES,
  isMultiTargetAttribute,
  parseAttributeValue,
  hasSelectorRef,
  splitSelectorList,
  containsSelfToken,
  replaceSelfToken,
  hasSubjectSelfHas,
  parseSelectorClause,
} from '../../src/js/selectorrefs/utils/selector-parser.js';

describe('selectorrefs selector-parser unit tests', () => {
  describe('DEFAULT_ATTRIBUTES and isMultiTargetAttribute()', () => {
    it('includes all standard HTML and ARIA IDREF/IDREFS attributes', () => {
      for (const attr of [
        'for',
        'popovertarget',
        'commandfor',
        'interestfor',
        'list',
        'form',
        'anchor',
        'headers',
        'aria-labelledby',
        'aria-describedby',
        'aria-controls',
        'aria-owns',
        'aria-details',
        'aria-flowto',
        'aria-activedescendant',
        'aria-errormessage',
      ]) {
        assert.ok(DEFAULT_ATTRIBUTES.includes(attr), `Expected DEFAULT_ATTRIBUTES to include "${attr}"`);
      }
    });

    it('identifies standard IDREFS attributes and <output for>', () => {
      for (const attr of MULTI_IDREFS_ATTRIBUTES) {
        assert.equal(isMultiTargetAttribute(attr), true);
      }
      assert.equal(isMultiTargetAttribute('for', 'output'), true);
      assert.equal(isMultiTargetAttribute('for', 'OUTPUT'), true);
      assert.equal(isMultiTargetAttribute('for', 'label'), false);
      assert.equal(isMultiTargetAttribute('popovertarget', 'button'), false);
      assert.equal(isMultiTargetAttribute('commandfor', 'button'), false);
      assert.equal(isMultiTargetAttribute('aria-activedescendant', 'input'), false);
    });
  });

  describe('parseAttributeValue() and hasSelectorRef()', () => {
    it('parses single `$()` and multi `$$()` CSS selector refs including nested parens and trimmed spaces', () => {
      assert.deepEqual(parseAttributeValue('$(+ input)'), [
        { type: 'single', kind: 'selector', expression: '+ input', raw: '$(+ input)' },
      ]);
      // Leading/trailing whitespace inside `$(...)` is insignificant (no descendant footgun)
      assert.deepEqual(parseAttributeValue('$( #foo )'), [
        { type: 'single', kind: 'selector', expression: '#foo', raw: '$( #foo )' },
      ]);
      assert.deepEqual(parseAttributeValue('$(tr:has(~ $0):not(.skip))'), [
        {
          type: 'single',
          kind: 'selector',
          expression: 'tr:has(~ $0):not(.skip)',
          raw: '$(tr:has(~ $0):not(.skip))',
        },
      ]);
      assert.deepEqual(parseAttributeValue('$$(form:has($0) input[type=range])'), [
        {
          type: 'all',
          kind: 'selector',
          expression: 'form:has($0) input[type=range]',
          raw: '$$(form:has($0) input[type=range])',
        },
      ]);
      assert.equal(hasSelectorRef('$(+ input)'), true);
      assert.equal(hasSelectorRef('$$(form:has($0) input)'), true);
    });

    it('parses `$.*` and `$$.*` traversal helpers and chained expressions', () => {
      assert.deepEqual(parseAttributeValue('$.next'), [
        {
          type: 'single',
          kind: 'chain',
          allChain: false,
          steps: [{ name: 'next', arg: null }],
          raw: '$.next',
        },
      ]);
      assert.deepEqual(parseAttributeValue('$.prev(tr)'), [
        {
          type: 'single',
          kind: 'chain',
          allChain: false,
          steps: [{ name: 'prev', arg: 'tr' }],
          raw: '$.prev(tr)',
        },
      ]);
      assert.deepEqual(parseAttributeValue('$.previous(tr)'), [
        {
          type: 'single',
          kind: 'chain',
          allChain: false,
          steps: [{ name: 'prev', arg: 'tr' }],
          raw: '$.previous(tr)',
        },
      ]);
      assert.deepEqual(parseAttributeValue('$.closest(.field).find(input[name="a.b"])'), [
        {
          type: 'single',
          kind: 'chain',
          allChain: false,
          steps: [
            { name: 'closest', arg: '.field' },
            { name: 'find', arg: 'input[name="a.b"]' },
          ],
          raw: '$.closest(.field).find(input[name="a.b"])',
        },
      ]);
      assert.deepEqual(parseAttributeValue('$$.closest(form).find(input[type=range])'), [
        {
          type: 'all',
          kind: 'chain',
          allChain: true,
          steps: [
            { name: 'closest', arg: 'form' },
            { name: 'find', arg: 'input[type=range]' },
          ],
          raw: '$$.closest(form).find(input[type=range])',
        },
      ]);
      assert.deepEqual(parseAttributeValue('$.closest(form).findAll(input)'), [
        {
          type: 'all',
          kind: 'chain',
          allChain: false,
          steps: [
            { name: 'closest', arg: 'form' },
            { name: 'findall', arg: 'input' },
          ],
          raw: '$.closest(form).findAll(input)',
        },
      ]);
      assert.equal(hasSelectorRef('$.next'), true);
      assert.equal(hasSelectorRef('$$.find(input)'), true);
    });

    it('parses multiple tokens mixing static IDs, `$()`, `$$()`, `$.*`, and `$$.*`', () => {
      assert.deepEqual(
        parseAttributeValue('global-hint $.closest(.field).find(.hint) $$(~ .field-note)'),
        [
          { type: 'id', value: 'global-hint', raw: 'global-hint' },
          {
            type: 'single',
            kind: 'chain',
            allChain: false,
            steps: [
              { name: 'closest', arg: '.field' },
              { name: 'find', arg: '.hint' },
            ],
            raw: '$.closest(.field).find(.hint)',
          },
          { type: 'all', kind: 'selector', expression: '~ .field-note', raw: '$$(~ .field-note)' },
        ]
      );
      assert.deepEqual(parseAttributeValue('$.self $.prev(p)'), [
        { type: 'single', kind: 'chain', allChain: false, steps: [{ name: 'self', arg: null }], raw: '$.self' },
        { type: 'single', kind: 'chain', allChain: false, steps: [{ name: 'prev', arg: 'p' }], raw: '$.prev(p)' },
      ]);
    });

    it('respects parentheses inside quoted attribute selectors', () => {
      assert.deepEqual(parseAttributeValue('$(input[title="a)b"])'), [
        {
          type: 'single',
          kind: 'selector',
          expression: 'input[title="a)b"]',
          raw: '$(input[title="a)b"])',
        },
      ]);
    });

    it('treats plain static IDs and React 18 useId() IDs (`:r0:`) as plain IDs', () => {
      assert.deepEqual(parseAttributeValue('search'), [
        { type: 'id', value: 'search', raw: 'search' },
      ]);
      assert.deepEqual(parseAttributeValue(':r0: :r1:'), [
        { type: 'id', value: ':r0:', raw: ':r0:' },
        { type: 'id', value: ':r1:', raw: ':r1:' },
      ]);
      assert.equal(hasSelectorRef('search'), false);
      assert.equal(hasSelectorRef(':r0:'), false);
      assert.equal(hasSelectorRef(''), false);
    });

    it('handles invalid chain steps and unclosed parentheses gracefully', () => {
      assert.deepEqual(parseAttributeValue('$(+ input'), [
        { type: 'invalid', raw: '$(+ input' },
      ]);
      assert.equal(parseAttributeValue('$.closest')[0].type, 'invalid');
      assert.equal(parseAttributeValue('$.find')[0].type, 'invalid');
      assert.equal(parseAttributeValue('$.self(foo)')[0].type, 'invalid');
      assert.equal(parseAttributeValue('$.unknown')[0].type, 'invalid');
      assert.equal(hasSelectorRef('$(+ input'), false);
      assert.equal(hasSelectorRef('$.unknown'), false);
    });
  });

  describe('splitSelectorList()', () => {
    it('splits top-level comma-separated selectors and trims clauses', () => {
      assert.deepEqual(splitSelectorList('+ input, + select, + textarea'), [
        '+ input',
        '+ select',
        '+ textarea',
      ]);
    });

    it('does not split commas inside parentheses, brackets, quotes, or escapes', () => {
      assert.deepEqual(
        splitSelectorList(':is(input, select), [data-list="a, b"], tr:has(~ $0, + $0)'),
        [':is(input, select)', '[data-list="a, b"]', 'tr:has(~ $0, + $0)']
      );
    });
  });

  describe('containsSelfToken() and replaceSelfToken()', () => {
    it('detects and replaces unquoted `$0` tokens', () => {
      assert.equal(containsSelfToken('$0'), true);
      assert.equal(containsSelfToken(':has(+ $0)'), true);
      assert.equal(containsSelfToken('tr:has(~ $0)'), true);
      assert.equal(replaceSelfToken(':has(+ $0)', '[data-self="1"]'), ':has(+ [data-self="1"])');
    });

    it('ignores `$0` inside quotes, escapes, or longer identifiers', () => {
      assert.equal(containsSelfToken('input[value="$0"]'), false);
      assert.equal(containsSelfToken("input[value='$0']"), false);
      assert.equal(containsSelfToken('\\$0'), false);
      assert.equal(containsSelfToken('$01'), false);
      assert.equal(containsSelfToken('$0-bar'), false);
    });
  });

  describe('hasSubjectSelfHas()', () => {
    it('returns true when the subject compound selector contains `:has(...$0...)`', () => {
      assert.equal(hasSubjectSelfHas(':has(+ $0)'), true);
      assert.equal(hasSubjectSelfHas('tr:has(~ $0)'), true);
      assert.equal(hasSubjectSelfHas('table > tbody > tr:has(~ $0):not(.skip)'), true);
      assert.equal(hasSubjectSelfHas('div:has($0)'), true);
    });

    it('returns false when `:has($0)` is not on the subject or is nested in `:not()`', () => {
      assert.equal(hasSubjectSelfHas('form:has($0) input'), false);
      assert.equal(hasSubjectSelfHas('tr:has(~ $0) td'), false);
      assert.equal(hasSubjectSelfHas('$0 ~ tr'), false);
      assert.equal(hasSubjectSelfHas('div:not(:has(~ $0))'), false);
    });
  });

  describe('parseSelectorClause()', () => {
    it('treats `$()` clauses as pure CSS selectors (with `$0` and leading combinators only)', () => {
      assert.deepEqual(parseSelectorClause('$0'), { type: 'self', raw: '$0' });

      const plusStar = parseSelectorClause('+ *');
      assert.equal(plusStar.type, 'css');
      assert.equal(plusStar.leadingCombinator, '+');
      assert.equal(plusStar.selector, '$0 + *');

      const tildeTr = parseSelectorClause('~ tr');
      assert.equal(tildeTr.type, 'css');
      assert.equal(tildeTr.leadingCombinator, '~');
      assert.equal(tildeTr.selector, '$0 ~ tr');

      const childSpan = parseSelectorClause('> span');
      assert.equal(childSpan.type, 'css');
      assert.equal(childSpan.leadingCombinator, '>');
      assert.equal(childSpan.selector, '$0 > span');

      const prevTrHas = parseSelectorClause('tr:has(~ $0)');
      assert.equal(prevTrHas.type, 'css');
      assert.equal(prevTrHas.hasSelf, true);
      assert.equal(prevTrHas.preferLast, true);

      // No keyword collisions inside `$()` — plain words remain CSS selectors
      const plainNext = parseSelectorClause('next');
      assert.equal(plainNext.type, 'css');
      assert.equal(plainNext.selector, 'next');
    });
  });
});
