import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.resolve(__dirname, '../../src');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url, 'http://127.0.0.1');
        let pathname = decodeURIComponent(reqUrl.pathname);
        if (pathname === '/') pathname = '/index.html';

        const resolvedPath = path.resolve(rootDir, `.${pathname}`);
        // Prevent directory traversal outside rootDir
        if (resolvedPath !== rootDir && !resolvedPath.startsWith(rootDir + path.sep)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }

        const data = await fs.readFile(resolvedPath);
        const ext = path.extname(resolvedPath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    });

    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}` });
    });
  });
}

describe('selectorrefs End-to-End Browser Tests (Puppeteer + WebDriver BiDi)', () => {
  let serverInfo;
  let browser;
  let page;
  const pageErrors = [];

  before(async () => {
    serverInfo = await startStaticServer(SRC_DIR);
    browser = await puppeteer.launch({
      protocol: 'webDriverBiDi',
      headless: true,
    });
    page = await browser.newPage();
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await page.goto(serverInfo.url, { waitUntil: 'networkidle0' });
  });

  after(async () => {
    if (browser) {
      await browser.close();
    }
    if (serverInfo?.server) {
      await new Promise((resolve) => serverInfo.server.close(resolve));
    }
  });

  it('loads the documentation and demo page with zero uncaught page errors', () => {
    assert.deepEqual(pageErrors, []);
  });

  it('resolves `<label for="$(+ input)">` and focuses the input on label click', async () => {
    const info = await page.evaluate(() => {
      const form = document.getElementById('overview-form');
      const label = form.querySelector('.field-group label');
      const input = label.nextElementSibling;
      return {
        labelFor: label.getAttribute('for'),
        inputId: input.getAttribute('id'),
        controlMatches: label.control === input,
      };
    });

    assert.ok(info.labelFor && info.labelFor.startsWith('sr-'));
    assert.equal(info.labelFor, info.inputId);
    assert.equal(info.controlMatches, true);

    await page.click('#overview-form .field-group label');
    const focusedName = await page.evaluate(() => document.activeElement?.getAttribute('name'));
    assert.equal(focusedName, 'firstname');
  });

  it('resolves all core `$()`, `$$()`, `$.*`, `$$.*`, and chained expressions', async () => {
    const results = await page.evaluate(async () => {
      const container = document.createElement('div');
      container.id = 'test-wrap';
      const table = document.createElement('table');
      table.id = 'test-table';
      const tbody = document.createElement('tbody');
      tbody.id = 'test-tbody';

      const r1 = document.createElement('tr');
      r1.id = 'test-foo';
      const r2 = document.createElement('tr');
      r2.id = 'test-row-2';
      const r3 = document.createElement('tr');
      r3.id = 'test-row-3';
      const r3Cell = document.createElement('td');
      r3Cell.id = 'test-row-3-td';
      r3.appendChild(r3Cell);
      const r4 = document.createElement('tr');
      r4.id = 'test-row-4';
      const r5 = document.createElement('tr');
      r5.id = 'test-row-5';

      tbody.append(r1, r2, r3, r4, r5);
      table.appendChild(tbody);
      container.appendChild(table);
      document.body.appendChild(container);

      const cases = [
        ['$(#test-foo)', 'test-foo'],
        ['$( #test-foo )', 'test-foo'],
        ['$($0)', 'test-row-3'],
        ['$.self', 'test-row-3'],
        ['$.parent', 'test-tbody'],
        ['$.next', 'test-row-4'],
        ['$(+ *)', 'test-row-4'],
        ['$.next(tr)', 'test-row-4'],
        ['$(~ tr)', 'test-row-4'],
        ['$.prev', 'test-row-2'],
        ['$.previous', 'test-row-2'],
        ['$(:has(+ $0))', 'test-row-2'],
        ['$.prev(tr)', 'test-row-2'],
        ['$.previous(tr)', 'test-row-2'],
        ['$(tr:has(~ $0))', 'test-row-2'],
        ['$.closest(table)', 'test-table'],
        ['$.find(td)', 'test-row-3-td'],
        ['$.next.next', 'test-row-5'],
        ['$.prev.prev', 'test-foo'],
        ['$.closest(table).find(tr)', 'test-foo'],
        ['$$(~ tr)', 'test-row-4 test-row-5'],
        ['$$.next(tr)', 'test-row-4 test-row-5'],
        ['$$.next', 'test-row-4 test-row-5'],
        ['$$(tr:has(~ $0))', 'test-foo test-row-2'],
        ['$$.prev', 'test-foo test-row-2'],
        ['$$.closest(tbody).find(tr)', 'test-foo test-row-2 test-row-3 test-row-4 test-row-5'],
        ['$.closest(tbody).findAll(tr)', 'test-foo test-row-2 test-row-3 test-row-4 test-row-5'],
        ['test-foo $.next(tr)', 'test-foo test-row-4'],
      ];

      const actual = [];
      for (const [expr, expected] of cases) {
        r3.setAttribute('aria-controls', expr);
        await Promise.resolve();
        await Promise.resolve();
        actual.push({
          expr,
          expected,
          actualVal: r3.getAttribute('aria-controls'),
        });
      }

      container.remove();
      return actual;
    });

    for (const row of results) {
      assert.equal(
        row.actualVal,
        row.expected,
        `Expression "${row.expr}" resolved to "${row.actualVal}", expected "${row.expected}"`
      );
    }
  });

  it('distinguishes sibling-only `$(~ tr)` from document-order `$.next(tr)` and excludes descendants/ancestors', async () => {
    const result = await page.evaluate(async () => {
      const container = document.createElement('div');

      const wrap1 = document.createElement('div');
      const label = document.createElement('label');
      label.setAttribute('for', '$.next(input)');
      const nestedSpan = document.createElement('span');
      nestedSpan.textContent = 'Name';
      label.appendChild(nestedSpan);
      wrap1.appendChild(label);

      const wrap2 = document.createElement('div');
      const input = document.createElement('input');
      input.id = 'wrapped-target-input';
      wrap2.appendChild(input);

      // `$.prev(div)` on a child excludes its own ancestor divs
      const prevDiv = document.createElement('div');
      prevDiv.id = 'actual-prev-div';
      const parentDiv = document.createElement('div');
      parentDiv.id = 'ancestor-div';
      const innerBtn = document.createElement('button');
      innerBtn.type = 'button';
      innerBtn.setAttribute('aria-controls', '$.prev(div)');
      parentDiv.appendChild(innerBtn);

      container.append(wrap1, wrap2, prevDiv, parentDiv);
      document.body.appendChild(container);

      await Promise.resolve();
      await Promise.resolve();

      const out = {
        wrappedLabelFor: label.getAttribute('for'),
        innerBtnControls: innerBtn.getAttribute('aria-controls'),
      };

      container.remove();
      return out;
    });

    assert.equal(result.wrappedLabelFor, 'wrapped-target-input');
    assert.equal(result.innerBtnControls, 'actual-prev-div');
  });

  it('resolves `popovertarget="$.next"` and toggles native `[popover]` elements', async () => {
    const beforeState = await page.evaluate(() => {
      const btn = document.querySelector('#popovers-demo-stage button');
      const popover = btn.nextElementSibling;
      return {
        popovertarget: btn.getAttribute('popovertarget'),
        popoverId: popover.getAttribute('id'),
        isOpen: popover.matches(':popover-open'),
      };
    });

    assert.ok(beforeState.popovertarget && beforeState.popovertarget.startsWith('sr-'));
    assert.equal(beforeState.popovertarget, beforeState.popoverId);
    assert.equal(beforeState.isOpen, false);

    await page.click('#popovers-demo-stage button');
    const afterOpen = await page.evaluate(() => {
      return document.querySelector('#popovers-demo-stage button').nextElementSibling.matches(':popover-open');
    });
    assert.equal(afterOpen, true);

    await page.click('#popovers-demo-stage button');
    const afterClose = await page.evaluate(() => {
      return document.querySelector('#popovers-demo-stage button').nextElementSibling.matches(':popover-open');
    });
    assert.equal(afterClose, false);
  });

  it('resolves `commandfor="$.next(dialog)"` and `commandfor="$.closest(dialog)"` and opens/closes `<dialog>`', async () => {
    const wiring = await page.evaluate(() => {
      const openBtn = document.querySelector('#invokers-demo-stage button[command="show-modal"]');
      const dialog = openBtn.nextElementSibling;
      const closeBtn = dialog.querySelector('button[command="close"]');
      return {
        openCommandfor: openBtn.getAttribute('commandfor'),
        closeCommandfor: closeBtn.getAttribute('commandfor'),
        dialogId: dialog.getAttribute('id'),
        isOpen: dialog.open,
      };
    });

    assert.ok(wiring.dialogId && wiring.dialogId.startsWith('sr-'));
    assert.equal(wiring.openCommandfor, wiring.dialogId);
    assert.equal(wiring.closeCommandfor, wiring.dialogId);
    assert.equal(wiring.isOpen, false);

    await page.click('#invokers-demo-stage button[command="show-modal"]');
    const isOpenAfterClick = await page.evaluate(() => {
      return document.querySelector('#invokers-demo-stage dialog').open;
    });
    assert.equal(isOpenAfterClick, true);

    await page.click('#invokers-demo-stage dialog button[command="close"]');
    const isOpenAfterClose = await page.evaluate(() => {
      return document.querySelector('#invokers-demo-stage dialog').open;
    });
    assert.equal(isOpenAfterClose, false);
  });

  it('supports chained multi-match `$$.closest(form).find(...)`, mixed ARIA IDREFS, and single-IDREF fallback chains', async () => {
    const state = await page.evaluate(() => {
      // 1. Comma-separated fallback on <label>
      const fieldGroups = document.querySelectorAll('#example-forms-demo .field-group');
      const selectLabel = fieldGroups[0].querySelector('label');
      const selectEl = selectLabel.nextElementSibling;

      // 2. Chained `$.closest(.field-group).find(input)` + `list="$.next(datalist)"`
      const browserLabel = fieldGroups[1].querySelector('label');
      const listInput = fieldGroups[1].querySelector('input[name="browser"]');
      const datalistEl = listInput.nextElementSibling;

      // 3. Chained multi-target `<output for="$$.closest(form).find(input[type=range])">`
      const calcForm = document.getElementById('calc-demo-form');
      const ranges = Array.from(calcForm.querySelectorAll('input[type="range"]'));
      const output = calcForm.querySelector('output');

      // 4. Multi-target ARIA `aria-labelledby="$.self $.prev(p)"`
      const firstAriaRow = document.querySelector('#aria-demo-stage .aria-demo-row');
      const ariaP = firstAriaRow.querySelector('p');
      const ariaBtn = firstAriaRow.querySelector('button');

      // 5. Mixed static + `$()` + `$$()`
      const ariaInput = document.querySelector('#aria-demo-stage input[name="username"]');
      const hint = document.querySelector('#aria-demo-stage .field-group .field-hint');
      const note = document.querySelector('#aria-demo-stage .field-group .field-note');

      return {
        selectLabelFor: selectLabel.getAttribute('for'),
        selectId: selectEl.id,
        browserLabelFor: browserLabel.getAttribute('for'),
        listInputId: listInput.id,
        listAttr: listInput.getAttribute('list'),
        datalistId: datalistEl.id,
        outputFor: output.getAttribute('for'),
        expectedOutputFor: ranges.map((r) => r.id).join(' '),
        ariaLabelledby: ariaBtn.getAttribute('aria-labelledby'),
        expectedAriaLabelledby: `${ariaBtn.id} ${ariaP.id}`,
        ariaDescribedby: ariaInput.getAttribute('aria-describedby'),
        expectedAriaDescribedby: `global-username-rule ${hint.id} ${note.id}`,
      };
    });

    assert.equal(state.selectLabelFor, state.selectId);
    assert.equal(state.browserLabelFor, state.listInputId);
    assert.equal(state.listAttr, state.datalistId);
    assert.equal(state.outputFor, state.expectedOutputFor);
    assert.equal(state.ariaLabelledby, state.expectedAriaLabelledby);
    assert.equal(state.ariaDescribedby, state.expectedAriaDescribedby);
  });

  it('resolves table row `$()`, `$$()`, and `$.*` selectors accurately on `#example-tables-demo`', async () => {
    const rows = await page.evaluate(() => {
      const trs = Array.from(document.querySelectorAll('#example-tables-demo tbody tr'));
      return trs.map((tr) => {
        const ids = (tr.getAttribute('aria-controls') || '').split(/\s+/).filter(Boolean);
        const targetLabels = ids.map((id) => document.getElementById(id)?.dataset.rowLabel || null);
        return {
          row: tr.dataset.rowLabel,
          targets: targetLabels,
        };
      });
    });

    assert.deepEqual(rows, [
      { row: 'Row 1', targets: ['Row 2'] },
      { row: 'Row 2', targets: ['Row 3', 'Row 4'] },
      { row: 'Row 3', targets: ['Row 2'] },
      { row: 'Row 4', targets: ['Row 3'] },
    ]);
  });

  it('reacts to DOM appends, insertions, target ID renames, manual static overrides, and target removal/re-addition', async () => {
    await page.click('#btn-dynamic-append');
    const afterAppend = await page.evaluate(() => {
      const pairs = document.querySelectorAll('#dynamic-dom-stage .dynamic-pair');
      const last = pairs[pairs.length - 1];
      const label = last.querySelector('label');
      const input = last.querySelector('input');
      return {
        pairCount: pairs.length,
        labelFor: label.getAttribute('for'),
        inputId: input.id,
      };
    });
    assert.equal(afterAppend.pairCount, 2);
    assert.ok(afterAppend.labelFor);
    assert.equal(afterAppend.labelFor, afterAppend.inputId);

    const beforeInsertId = await page.evaluate(() => {
      return document.querySelector('#dynamic-dom-stage .dynamic-pair label').getAttribute('for');
    });
    await page.click('#btn-dynamic-insert');
    const afterInsert = await page.evaluate(() => {
      const firstPair = document.querySelector('#dynamic-dom-stage .dynamic-pair');
      const label = firstPair.querySelector('label');
      const nextInput = label.nextElementSibling;
      return {
        labelFor: label.getAttribute('for'),
        nextInputId: nextInput.id,
      };
    });
    assert.notEqual(afterInsert.labelFor, beforeInsertId);
    assert.equal(afterInsert.labelFor, afterInsert.nextInputId);

    await page.click('#btn-dynamic-rename');
    const afterRename = await page.evaluate(() => {
      const label = document.querySelector('#dynamic-dom-stage .dynamic-pair label');
      return {
        labelFor: label.getAttribute('for'),
        inputId: label.nextElementSibling.id,
      };
    });
    assert.equal(afterRename.inputId, 'custom-field-1');
    assert.equal(afterRename.labelFor, 'custom-field-1');

    await page.click('#btn-dynamic-static');
    const afterStatic = await page.evaluate(async () => {
      const firstPair = document.querySelector('#dynamic-dom-stage .dynamic-pair');
      const label = firstPair.querySelector('label');
      const input = firstPair.querySelector('input');
      input.id = 'changed-while-static';
      await Promise.resolve();
      await Promise.resolve();
      return label.getAttribute('for');
    });
    assert.equal(afterStatic, 'manual-static-id');

    await page.click('#btn-dynamic-static');
    const afterRestore = await page.evaluate(() => {
      const label = document.querySelector('#dynamic-dom-stage .dynamic-pair label');
      return label.getAttribute('for');
    });
    assert.equal(afterRestore, 'changed-while-static');
  });

  it('leaves plain static IDs and React 18 `:r0:` IDs untouched, preserves existing IDs, and handles invalid selectors safely', async () => {
    const result = await page.evaluate(async () => {
      const wrap = document.createElement('div');

      const reactLabel = document.createElement('label');
      reactLabel.setAttribute('for', ':r0:');
      const reactInput = document.createElement('input');
      reactInput.id = ':r0:';

      const searchLabel = document.createElement('label');
      searchLabel.setAttribute('for', 'search');
      const searchInput = document.createElement('input');
      searchInput.id = 'search';

      const preservedLabel = document.createElement('label');
      preservedLabel.setAttribute('for', '$.next');
      const preservedInput = document.createElement('input');
      preservedInput.id = 'preserved-existing-id';

      const invalidLabel = document.createElement('label');
      invalidLabel.setAttribute('for', '$([[[invalid)');

      const ephemeralWrap = document.createElement('div');
      const ephemeralLabel = document.createElement('label');
      ephemeralLabel.setAttribute('for', '$.next(input)');
      const ephemeralInput = document.createElement('input');
      ephemeralWrap.append(ephemeralLabel, ephemeralInput);

      wrap.append(
        reactLabel,
        reactInput,
        searchLabel,
        searchInput,
        preservedLabel,
        preservedInput,
        invalidLabel,
        ephemeralWrap
      );
      document.body.appendChild(wrap);

      await Promise.resolve();
      await Promise.resolve();

      const beforeRemoveFor = ephemeralLabel.getAttribute('for');
      ephemeralInput.remove();
      await Promise.resolve();
      await Promise.resolve();
      const afterRemoveHasFor = ephemeralLabel.hasAttribute('for');

      const readdedInput = document.createElement('input');
      readdedInput.id = 'readded-input';
      ephemeralWrap.appendChild(readdedInput);
      await Promise.resolve();
      await Promise.resolve();
      const afterReaddFor = ephemeralLabel.getAttribute('for');

      const out = {
        reactFor: reactLabel.getAttribute('for'),
        searchFor: searchLabel.getAttribute('for'),
        preservedFor: preservedLabel.getAttribute('for'),
        preservedId: preservedInput.id,
        invalidHasFor: invalidLabel.hasAttribute('for'),
        beforeRemoveFor,
        afterRemoveHasFor,
        afterReaddFor,
      };

      wrap.remove();
      return out;
    });

    assert.equal(result.reactFor, ':r0:');
    assert.equal(result.searchFor, 'search');
    assert.equal(result.preservedFor, 'preserved-existing-id');
    assert.equal(result.preservedId, 'preserved-existing-id');
    assert.equal(result.invalidHasFor, false);
    assert.ok(result.beforeRemoveFor && result.beforeRemoveFor.startsWith('sr-'));
    assert.equal(result.afterRemoveHasFor, false);
    assert.equal(result.afterReaddFor, 'readded-input');
  });

  it('resolves `$()` cleanly inside Shadow DOM via `observe(shadowRoot)`', async () => {
    const shadowInfo = await page.evaluate(() => {
      const host = document.querySelector('shadow-selectorrefs-demo');
      const label = host.shadowRoot.querySelector('label');
      const input = host.shadowRoot.querySelector('input');
      return {
        labelFor: label.getAttribute('for'),
        inputId: input.getAttribute('id'),
        controlMatches: label.control === input,
        leakedToLightDom: Boolean(document.getElementById(input.id)),
      };
    });

    assert.ok(shadowInfo.labelFor && shadowInfo.labelFor.startsWith('shadow-sr-'));
    assert.equal(shadowInfo.labelFor, shadowInfo.inputId);
    assert.equal(shadowInfo.controlMatches, true);
    assert.equal(shadowInfo.leakedToLightDom, false);
  });

  it('updates the Interactive Selector Playground for `$()`, `$$()`, `$.*`, and `$$.*` presets', async () => {
    await page.click('#playground button[data-selector="$.next.next"]');
    const chainState = await page.evaluate(() => {
      const source = document.getElementById('playground-source-row');
      const row5 = source.nextElementSibling.nextElementSibling;
      return {
        inputVal: document.getElementById('playground-selector-input').value,
        sourceControls: source.getAttribute('aria-controls'),
        row5Id: row5.id,
        isMatched: row5.classList.contains('is-matched'),
      };
    });
    assert.equal(chainState.inputVal, '$.next.next');
    assert.equal(chainState.sourceControls, chainState.row5Id);
    assert.equal(chainState.isMatched, true);

    await page.click('#playground button[data-selector="$$.next"]');
    const allNextState = await page.evaluate(() => {
      const source = document.getElementById('playground-source-row');
      const r4 = source.nextElementSibling;
      const r5 = r4.nextElementSibling;
      return {
        sourceControls: source.getAttribute('aria-controls'),
        expected: `${r4.id} ${r5.id}`,
        matchedCount: document.querySelectorAll('#playground-stage .is-matched').length,
      };
    });
    assert.equal(allNextState.sourceControls, allNextState.expected);
    assert.equal(allNextState.matchedCount, 2);
  });
});
