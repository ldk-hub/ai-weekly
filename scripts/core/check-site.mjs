// Use the local preview by default. Pass --deployed for the public GitHub Pages build.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const deployed = process.argv.includes('--deployed');
const base = deployed ? 'https://ldk-hub.github.io/ai-weekly'
  : 'http://127.0.0.1:' + Number(process.env.PREVIEW_PORT || 4173);
const out = process.env.CHECK_DIR || '.tmp/site-check';
const cycles = Number(process.env.SITE_CHECK_CYCLES || 5);
assert(Number.isSafeInteger(cycles) && cycles > 0, 'SITE_CHECK_CYCLES must be a positive integer');
mkdirSync(out, { recursive: true });
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await chromium.launch({ executablePath: existsSync(chrome) ? chrome : undefined });
const pages = {
  briefing: '#bf-tool-list a, #bf-tool-list button',
  index: '.pl-card',
  news: '.news-card',
  social: '.social-card',
  starboard: '.sb-card',
  benchmarks: '.bm-rrow',
  admin: '#adm-demo-btn',
};
const results = [];
const failures = [];

async function snapshot(session) {
  await session.send('HeapProfiler.collectGarbage');
  const { metrics } = await session.send('Performance.getMetrics');
  const m = Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
  return { heapKiB: Math.round(m.JSHeapUsedSize / 1024), nodes: m.Nodes,
    listeners: m.JSEventListeners, layouts: m.LayoutCount };
}

// Time the synchronous handler and its layout flush, independently of web fonts and avatar servers.
async function measure(page, session, name) {
  const switchTabs = () => page.evaluate(async (name) => {
    const selectors = name === 'news' ? '[data-signal]' : '[role=tab]';
    const times = [];
    for (const group of document.querySelectorAll('main [role=tablist], #signal-chip-bar')) {
      const choices = [...group.querySelectorAll(selectors)].map(el => {
        if (el.id) return '#' + el.id;
        for (const key of ['data-tab', 'data-f', 'data-signal']) {
          if (el.hasAttribute(key)) return 'button[' + key + '="' + CSS.escape(el.getAttribute(key)) + '"]';
        }
      });
      if (!choices.length) continue;
      for (const selector of [...choices.slice(1), choices[0]]) {
        const button = document.querySelector(selector);
        if (!button) throw Error('Missing control ' + selector);
        const start = performance.now();
        button.click();
        void document.body.offsetHeight;
        times.push(performance.now() - start);
        await new Promise(requestAnimationFrame);
      }
    }
    return times;
  }, name);
  await switchTabs();
  await page.waitForTimeout(850);
  const before = await snapshot(session);
  const times = [];
  const checkpoints = [];
  for (let i = 1; i <= cycles; i++) {
    times.push(...await switchTabs());
    if (i % 10 === 0 || i === cycles) {
      await page.waitForTimeout(850);
      checkpoints.push({ cycle: i, ...await snapshot(session) });
    }
  }
  const after = checkpoints.at(-1);
  assert(times.length > 0);
  times.sort((a, b) => a - b);
  return { before, checkpoints, after, samples: times.length, medianMs: +times[Math.floor(times.length / 2)].toFixed(1),
    p95Ms: +times[Math.floor(times.length * .95)].toFixed(1) };
}

async function checkDetails(page, name) {
  if (name === 'news' || name === 'social') {
    const search = page.locator('#' + name + '-search');
    const cards = page.locator(pages[name]);
    const initial = await cards.count();
    assert(initial > 0, 'feed starts with results');
    await search.fill('ai-weekly-no-results-0712');
    await page.waitForFunction(selector => !document.querySelector(selector), pages[name]);
    await search.press('Escape');
    await cards.first().waitFor();
    assert.equal(await search.inputValue(), '');
    assert.equal(await cards.count(), initial, 'clearing search restores the filtered feed');
  }
  const save = { index: '[data-plugin-bookmark]', news: '[data-action=bookmark]', social: '[data-save-social]' }[name];
  if (save) {
    const button = page.locator(save).first();
    for (const expected of ['true', 'false']) {
      await button.click();
      assert.equal(await button.getAttribute('aria-pressed'), expected, 'bookmark toggle');
    }
  }
  if (name === 'news') {
    const latest = await page.locator('.news-card').evaluateAll(cards => cards.map(card => card.id));
    await page.click('#archive-btn');
    await page.locator('#archive-menu button:not([data-source=latest])').first().click();
    await page.waitForSelector('#archive-menu .is-active:not([data-source=latest])', { state: 'attached' });
    assert(await page.locator('.news-card').count() > 0, 'archive contains news');
    await page.click('#archive-btn');
    await page.click('#archive-menu [data-source=latest]');
    await page.waitForSelector('#archive-menu .is-active[data-source=latest]', { state: 'attached' });
    assert.deepEqual(await page.locator('.news-card').evaluateAll(cards => cards.map(card => card.id)), latest);
  }
  if (name === 'social') {
    const date = await page.locator('#date-filter option').nth(2).getAttribute('value');
    await page.selectOption('#date-filter', date);
    await page.waitForFunction(day => {
      const cards = [...document.querySelectorAll('.social-card')];
      return cards.length > 0 && cards.every(card => card.dataset.date === day);
    }, date);
    await page.selectOption('#date-filter', 'all');
    await page.waitForFunction(() => new Set([...document.querySelectorAll('.social-card')]
      .map(card => card.dataset.date)).size > 1);
  }
  const trigger = { index: '.pl-card-title-btn', briefing: '#bf-open-saved', starboard: '.sb-repo-btn',
    benchmarks: '#bm-sources-btn' }[name];
  if (trigger) {
    const button = page.locator(trigger).first();
    await button.focus();
    await button.press('Enter');
    const panel = page.locator('[role=dialog]:visible');
    await panel.waitFor();
    await page.keyboard.press('Shift+Tab');
    assert(await panel.evaluate(el => el.contains(document.activeElement)), 'dialog focus');
    await page.keyboard.press('Escape');
    assert(await button.evaluate(el => el === document.activeElement), 'restore focus');
    assert.equal(await page.locator('#aw-modal-body > *, #aw-drawer-body > *').count(), 0);
  }
  if (name === 'benchmarks') {
    await page.click('#tab-bench');
    await page.click('[data-bm-toggle-table]');
    await page.waitForSelector('#bm-bench-table tbody tr');
    await page.click('[data-sort=price]');
    await page.click('#tab-share');
    assert.equal(await page.locator('[role=tabpanel]').count(), 1);
    await page.click('#tab-compare');
    await page.locator('[data-bm-preset]').first().click();
    assert(await page.isVisible('#bm2-cmp-bars'));
    await page.click('#tab-bench');
    assert(await page.isVisible('#bm-bench-table'));
  }
  if (name !== 'news') {
    const list = page.locator('main [role=tablist]').first();
    await list.locator('[role=tab]').first().press('ArrowRight');
    assert(await list.locator('[role=tab]').nth(1).evaluate(el =>
      el.getAttribute('aria-selected') === 'true' && document.activeElement === el), 'tab keyboard navigation');
  }
}

async function check(name, width) {
  const mobile = width <= 900;
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 900 },
    hasTouch: mobile, isMobile: mobile });
  const page = await context.newPage();
  page.setDefaultTimeout(deployed ? 15000 : 5000);
  const result = { name, width, errors: [] };
  const requests = [];
  results.push(result);
  const session = await context.newCDPSession(page);
  await session.send('Performance.enable');
  // Keep analytics, third-party assets and authenticated services out of the run.
  await page.route('**/*', route => {
    const req = route.request();
    return req.method() === 'GET' && req.url().startsWith(base + '/') ? route.continue() : route.abort();
  });
  page.on('pageerror', e => result.errors.push(e.message));
  page.on('response', r => {
    if (r.url().endsWith('.json')) requests.push(r.url());
    if (r.status() >= 400) result.errors.push(r.status() + ' ' + r.url());
  });
  const checkWidth = async () => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert(overflow <= 0, 'horizontal overflow ' + overflow);
  };
  const shot = theme => page.screenshot({ path: out + '/' + name + '-' + width + '-' + theme + '.png' });
  try {
    const path = deployed ? (name === 'index' ? '' : name) : name + '.html';
    await page.goto(base + '/' + path, { waitUntil: 'domcontentloaded' });
    await page.locator(pages[name]).first().waitFor();
    await page.waitForTimeout(850);
    await shot('initial');
    await checkWidth();
    if (name === 'admin') {
      await page.click('#adm-demo-btn');
      await page.waitForSelector('#adm-kpi-grid > *');
      await checkWidth();
      await shot('demo');
      await page.click('#adm-exit-demo-btn');
      await page.waitForSelector('#adm-connect-gate');
    } else {
      assert.deepEqual(await page.locator('.aw-nav a').allTextContents().then(items => items.map(s => s.trim())),
        ['브리핑', '인기 플러그인', 'AI 뉴스', '소셜 피드', '스타보드', '점유율·성능']);
      assert.equal(await page.locator('.aw-nav [aria-current=page]').count(), 1);
      if (width === 1440 && !deployed) {
        result.performance = await measure(page, session, name);
        const { before, after } = result.performance;
        // Each complete cycle returns to the same view. Heap size and timings vary by host.
        assert(after.nodes <= before.nodes, 'DOM nodes increased after tab cycles');
        assert(after.listeners <= before.listeners, 'listeners increased after tab cycles');
      }
      assert(await page.locator('.aw-nav').evaluate(nav => nav.scrollWidth <= nav.clientWidth + 1),
        'navigation labels overlap');
      const theme = await page.getAttribute('html', 'data-theme');
      if (mobile) {
        await page.click('#aw-mobile-nav-btn');
        assert.equal(await page.locator('.aw-mobile-nav-link:visible').count(), 6);
        assert(await page.isVisible('#aw-mobile-drawer #aw-season-btn'));
        await shot('menu');
        await page.click('#aw-mobile-theme-toggle');
        await page.keyboard.press('Escape');
        assert.equal(await page.getAttribute('#aw-mobile-nav-btn', 'aria-expanded'), 'false');
      } else await page.click('#theme-toggle');
      assert.notEqual(await page.getAttribute('html', 'data-theme'), theme);
      await page.keyboard.press('Control+k');
      await page.fill('#aw-cmdk-input', '브리핑');
      await page.waitForSelector('#aw-cmdk-list [aria-selected=true]');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      assert(await page.evaluate(() => document.activeElement.id === 'aw-cmdk-input'));
      await page.keyboard.press('Escape');
      await page.waitForSelector('#aw-cmdk[aria-hidden=true]', { state: 'attached' });
      const selector = name === 'news' ? 'button[data-signal]' : 'main [role=tab]';
      const buttons = page.locator(selector);
      result.tabs = await buttons.count();
      assert(result.tabs > 0);
      for (let i = 0; i < result.tabs; i++) {
        const button = buttons.nth(i);
        await button.click();
        assert.equal(await button.getAttribute(name === 'news' ? 'aria-pressed' : 'aria-selected'), 'true');
        await checkWidth();
      }
      if (name === 'news') {
        await buttons.first().click();
        for (const value of await page.locator('#news-source-select option').evaluateAll(opts => opts.map(o => o.value))) {
          await page.selectOption('#news-source-select', value);
          assert.equal(await page.inputValue('#news-source-select'), value);
        }
        await page.selectOption('#news-source-select', 'all');
      }
      if (name === 'social') await buttons.first().click();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(650);
      await shot('switched');
      if (width === 1440 || width === 390) await checkDetails(page, name);
      assert.equal(requests.length, new Set(requests).size, 'duplicate JSON request');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForFunction(() => document.querySelector('#aw-season-canvas')?.width === 0);
      await checkWidth();
    }
    assert.deepEqual(result.errors, []);
  } catch (err) {
    result.error = err.message;
    failures.push(name + ' ' + width + ' ' + err.message);
  } finally {
    await context.close();
    console.log(JSON.stringify(result));
  }
}

try {
  for (const width of [1440, 390, 320, 768]) {
    for (const name of Object.keys(pages)) await check(name, width);
  }
} finally {
  writeFileSync(out + '/report.json', JSON.stringify(results, null, 2));
  await browser.close();
}
assert.equal(failures.length, 0, failures.join('\n'));
