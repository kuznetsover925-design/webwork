'use strict';

// Run with Node.js, Playwright and Google Chrome: node tests/browser.cjs
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { chromium } = require('playwright');

const width = Number(process.env.WIDTH) || 1340;
const cases = [];
function test(name, check, path = '', javaScriptEnabled = true) {
  cases.push({ name, check, path, javaScriptEnabled });
}

// Never access the real clipboard, coordinates, or system notification center.
function mocks() {
  const mock = window.mock = { copies: [], geo: 0, permission: 'granted', shown: 0, queued: 0 };
  const override = (object, key, value) => {
    Object.defineProperty(object, key, { configurable: true, value });
  };
  override(navigator, 'clipboard', {
    async writeText(text) {
      if (mock.blockCopy) throw new DOMException('Denied', 'NotAllowedError');
      if (mock.defer) await new Promise(resolve => { mock.finish = resolve; });
      mock.copies.push(text);
    }
  });
  override(navigator, 'geolocation', {
    getCurrentPosition(success, fail) {
      queueMicrotask(() => {
        if (mock.geo) fail({ code: mock.geo });
        else success({ coords: { latitude: 12.345671, longitude: -45.678912 } });
      });
    }
  });
  override(window, 'Notification', class extends EventTarget {
    static permission = 'default';
    static async requestPermission() { return this.permission = mock.permission; }
    constructor() {
      super();
      if (mock.mobile) throw new TypeError('Service worker required');
      mock.shown++;
      queueMicrotask(() => this.dispatchEvent(new Event('show')));
    }
  });
  const worker = { active: true, async showNotification() { mock.queued++; } };
  override(navigator, 'serviceWorker', { register: async () => worker, ready: Promise.resolve(worker) });
  override(navigator, 'permissions', { query: async () => new EventTarget() });
}

test('video, audio, pause, mute, zero volume and mutual exclusion', async (page, $) => {
  const waitPlaying = kind => page.waitForFunction(k => {
    const root = document.querySelector('[data-player=' + k + ']');
    const el = root.querySelector(k);
    return !el.paused && el.currentTime > .015 && root.classList.contains('is-playing');
  }, kind);
  await $('.cover-play').click();
  await waitPlaying('video');
  assert.ok(await $('.cover-play').isHidden());
  assert.ok(await $('video').evaluate(v => v.controls && v.duration > 38 && !v.error));
  await $('[data-player=audio] [data-play]').click();
  await waitPlaying('audio');
  await page.waitForFunction(() => {
    const progress = document.querySelector('.waveform').style.getPropertyValue('--played');
    return parseFloat(progress) > 0;
  });
  assert.ok(await $('video').evaluate(v => v.paused));
  await $('[data-player=video] [data-play]').click();
  await waitPlaying('video');
  assert.ok(await $('[data-player=audio] audio').evaluate(v => v.paused));
  for (const kind of ['video', 'audio']) {
    const group = $('[data-player=' + kind + ']');
    const media = group.locator(kind);
    if (kind === 'audio') {
      await group.locator('[data-play]').click();
      await waitPlaying(kind);
    }
    await group.locator('[data-pause]').click();
    assert.ok(await media.evaluate(v => v.paused));
    const mute = group.locator('[data-mute]');
    await mute.click();
    assert.ok(await media.evaluate(v => v.muted));
    await mute.click();
    assert.ok(await media.evaluate(v => !v.muted));
    await media.evaluate(v => v.volume = 0);
    await mute.filter({ hasText: /Unmute/i }).waitFor();
    await mute.click();
    assert.ok(await media.evaluate(v => v.volume > 0 && !v.muted));
  }
  assert.match(await $('#signal-log').innerText(), /Аудіо/);
  assert.match(await $('#signal-log').innerText(), /Відео/);
});

test('captions, transcript, keyboard navigation and native seek', async (page, $) => {
  await $('video').evaluate(video => { video.textTracks[0].mode = 'showing'; });
  await page.waitForFunction(() => document.querySelector('video').textTracks[0].cues?.length >= 5);
  await $('.cover-play').press('Enter');
  await page.waitForFunction(() => !document.querySelector('video').paused);
  await $('video').evaluate(video => { video.currentTime = 23; });
  await page.waitForFunction(() => {
    const track = document.querySelector('video').textTracks[0];
    return track.activeCues[0]?.text.includes('JavaScript');
  });
  await $('video').evaluate(video => video.pause());
  await page.waitForFunction(() => !document.querySelector('[data-player=video]').classList.contains('is-playing'));
  await $('.transcript summary').press('Enter');
  assert.ok(await $('.transcript ol').isVisible());
  await $('.transcript summary').press('Enter');
  assert.ok(await $('.transcript ol').isHidden());
});

test('clipboard, permission errors, sound opt-in', async (page, $) => {
  const field = $('#copy-text');
  const copy = $('#copy-text-button');
  await field.fill('');
  await copy.click();
  assert.match(await $('#copy-status').innerText(), /введ|текст/i);
  assert.equal(await page.evaluate(() => mock.copies.length), 0);
  await field.fill('mock text only');
  await page.evaluate(() => mock.blockCopy = true);
  await copy.click();
  assert.match(await $('#copy-status').innerText(), /не |заблок|відхил/i);
  assert.equal(await $('#signal-log li').count(), 0);
  await page.evaluate(() => mock.blockCopy = false);
  assert.equal(await $('#sound-toggle').getAttribute('aria-pressed'), 'false');
  await $('#sound-toggle').click();
  await copy.click();
  assert.deepEqual(await page.evaluate(() => mock.copies), ['mock text only']);
  assert.match(await $('#copy-status').innerText(), /скопійовано/i);
  await page.waitForFunction(() => document.getElementById('interface-cue').currentTime > 0);
  await $('#sound-toggle').click();
  assert.equal(await $('#sound-toggle').getAttribute('aria-pressed'), 'false');
  assert.equal(await $('#signal-log li').count(), 1);
  assert.doesNotMatch(await $('#signal-log').innerText(), /mock text only/);
});

test('slow clipboard cannot falsely confirm a newer value', async (page, $) => {
  await page.evaluate(() => mock.defer = true);
  await $('#copy-text').fill('old');
  await $('#copy-text-button').click();
  await page.waitForFunction(() => !!mock.finish);
  const changed = await $('#copy-text').isEditable();
  if (changed) await $('#copy-text').fill('new');
  await page.evaluate(() => mock.finish());
  await page.waitForFunction(() => !document.querySelector('#copy-text-button:is(:disabled, [aria-disabled=true])'));
  assert.deepEqual(await page.evaluate(() => mock.copies), ['old']);
  if (changed) assert.doesNotMatch(await $('#copy-status').innerText(), /^Текст скопійовано\.?$/i);
  assert.ok(await $('#copy-text').isEditable());
});

test('mocked location success, denial, unavailable, timeout', async (page, $) => {
  for (const [code, response] of [
    [0, /12[,.]34567.+-45[,.]67891/],
    [1, /заборон|відмов|дозвіл/i],
    [2, /не вдалося|недоступ/i],
    [3, /час|очікування/i],
  ]) {
    await page.evaluate(n => mock.geo = n, code);
    await $('#geo-button').click();
    assert.match(await $('#geo-status').innerText(), response);
    assert.ok(await $('#geo-button').isEnabled());
    assert.doesNotMatch(await $('#signal-log').innerText(), /34567|67891/);
  }
});

test('mocked notifications dismissal, denial, grant, service worker', async (page, $) => {
  for (const [permission, response] of [
    ['default', /закрито|не надано/i],
    ['denied', /дозволь|налаштуван/i],
    ['granted', /підтвердив|показано/i],
  ]) {
    await page.evaluate(value => {
      Notification.permission = 'default';
      mock.permission = value;
    }, permission);
    await $('#notify-button').click();
    assert.match(await $('#notify-status').innerText(), response);
    assert.ok(await $('#notify-button').isEnabled());
  }
  assert.equal(await page.evaluate(() => mock.shown), 1);
  await page.evaluate(() => mock.mobile = true);
  await $('#notify-button').click();
  assert.equal(await page.evaluate(() => mock.queued), 1);
  assert.match(await $('#notify-status').innerText(), /передано/i);
});

test('journal shows only the latest four actions, clears and resumes', async (page, $) => {
  const entries = $('#signal-log li');
  assert.ok(await $('#clear-log').isDisabled());
  assert.ok(await $('#log-empty').isVisible());
  await $('#notify-button').click();
  await $('#geo-button').click();
  await $('#copy-text-button').click();
  await page.evaluate(() => mock.geo = 1);
  await $('#geo-button').click();
  await $('#copy-text-button').click();
  assert.equal(await entries.count(), 4);
  const labels = await entries.allTextContents();
  const patterns = [/скопійовано/i, /геолокац/i, /скопійовано/i, /координат/i];
  patterns.forEach((pattern, i) => assert.match(labels[i], pattern));
  assert.ok(await $('#log-empty').isHidden());
  await $('#clear-log').click();
  assert.equal(await entries.count(), 0);
  assert.ok(await $('#log-empty').isVisible());
  assert.ok(await $('#clear-log').isDisabled());
  await $('#copy-text-button').click();
  assert.equal(await entries.count(), 1);
});

test('lesson tabs show the matching code and pressed state', async (page, $) => {
  for (const [layer, example] of [
    ['html', /<button\b[^>]*id=["']sample-action["'][^>]*>\s*Викликати\s*<\/button>/],
    ['css', /#sample-action:active\s*\{/],
    ['js', /#sample-action[\s\S]*addEventListener\(\s*["']click["']/],
  ]) {
    const tab = $('button[data-step=' + layer + ']');
    await tab.click();
    assert.equal(await $('.switches [aria-pressed=true]').count(), 1);
    assert.equal(await tab.getAttribute('aria-pressed'), 'true');
    assert.match(await $('#lesson-code').innerText(), example);
    assert.equal(await $('#lesson-code button').count(), 0);
  }
});

test('lift demo, cancellation, seven to one, reset and reduced motion', async (page, $) => {
  const step = k => $('button[data-step=' + k + ']').click();
  const call = () => $('#sample-action').click();
  for (const layer of ['html', 'css']) {
    await step(layer);
    await call();
    assert.equal(await $('#lift-floor').innerText(), '7');
  }
  await step('js');
  await call();
  await $('#sample.moving').waitFor();
  await step('css');
  assert.equal(await $('#lift-floor').innerText(), '7');
  await step('js');
  await call();
  await $('#sample.arrived').waitFor();
  assert.equal(await $('#lift-floor').innerText(), '1');
  assert.equal(await $('#signal-log li').count(), 1);
  await call();
  assert.equal(await $('#lift-floor').innerText(), '7');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await call();
  assert.equal(await $('#lift-floor').innerText(), '1');
  assert.equal(await $('#signal-log li').count(), 2);
});

test('one click validates all fields even while leaving an invalid password', async (page, $) => {
  await $('#password').fill('x');
  assert.ok(await $('#password:focus').count());
  await $('#submit-form').click();
  assert.equal(await $('form [aria-invalid=true]').count(), 4);
  assert.ok(await $('#name:focus').count());
  assert.match(await $('#form-status').innerText(), /перевір/i);
}, 'register.html');

test('empty form, error focus and corrected fields revalidate', async (page, $) => {
  await $('#submit-form').click();
  assert.equal(await $('form [aria-invalid=true]').count(), 4);
  assert.ok(await $('#name:focus').count());
  for (const [id, good, bad] of [
    ['name', 'Тест', ' x '],
    ['email', 'test@example.test', 'foo@bar'],
    ['password', '12345678', '1234567'],
  ]) {
    const field = $('#' + id);
    await field.fill(good);
    assert.notEqual(await field.getAttribute('aria-invalid'), 'true');
    assert.equal(await $('#' + id + '-feedback').innerText(), '');
    await field.fill(bad);
    assert.equal(await field.getAttribute('aria-invalid'), 'true', id);
    assert.ok((await $('#' + id + '-feedback').innerText()).length > 0);
  }
}, 'register.html');

test('reject malformed email on submit', async (page, $) => {
  for (const mail of ['a..b@bar.com', 'foo@bar.com.1', 'a@b', '.foo@example.org', 'foo.@example.org']) {
    await $('#name').fill('Тест');
    await $('#email').fill(mail);
    await $('#password').fill('12345678');
    await $('#country').selectOption({ index: 1 });
    await $('#submit-form').click();
    assert.equal(await $('#email').getAttribute('aria-invalid'), 'true', mail);
    assert.ok(await $('#email:focus').count());
  }
}, 'register.html');

test('mascot, password visibility, success, reset, no form submission', async (page, $) => {
  const requests = [];
  page.on('request', request => {
    if (['document', 'xhr', 'fetch'].includes(request.resourceType()) || request.method() !== 'GET') {
      requests.push(request.url());
    }
  });
  await $('#name').fill('Тест');
  assert.equal(await $('#pixel').getAttribute('data-mood'), 'watch');
  await $('#email').fill('demo+alias@example.test');
  await $('#country').selectOption({ index: 1 });
  await $('#password').fill('test-pass');
  assert.equal(await $('#pixel').getAttribute('data-private'), 'true');
  await $('#toggle-password').click();
  assert.equal(await $('#password').getAttribute('type'), 'text');
  assert.equal(await $('#pixel').getAttribute('data-private'), 'true');
  await $('#submit-form').click();
  assert.match(await $('#form-status').innerText(), /перевірено|очищено/i);
  assert.equal(await $('#pixel').getAttribute('data-mood'), 'success');
  assert.equal(await $('#password').getAttribute('type'), 'password');
  for (const id of ['name', 'email', 'password', 'country']) {
    assert.equal(await $('#' + id).inputValue(), '');
  }
  assert.equal(await $('form [aria-invalid]').count(), 0);
  assert.deepEqual(requests, []);
}, 'register.html');

test('no JavaScript: native players, transcript and form help', async (page, $) => {
  assert.ok(await $('noscript p').isVisible());
  assert.ok(await $('video[controls]').isVisible());
  assert.ok(await $('audio[controls]').isVisible());
  assert.equal(await $('button:visible:enabled').count(), 0);
  await $('.transcript summary').click();
  assert.ok(await $('.transcript ol').isVisible());
  await $('.nav-form').click();
  await page.waitForURL('**/register.html');
  assert.ok(await $('noscript p').isVisible());
  assert.ok(await $('#submit-form').isDisabled());
  assert.ok(await $('#toggle-password').isDisabled());
}, '', false);

test('mobile mascot stays above its caption and the form', async (page, $) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => document.fonts.ready);
  for (const w of [320, 390, 768]) {
    await page.setViewportSize({ width: w, height: 860 });
    for (const field of ['#name', '#password']) {
      await $(field).focus();
      const pet = await $('#pixel').boundingBox();
      const caption = await $('#pet-line').boundingBox();
      const form = await $('.form-panel').boundingBox();
      assert.ok(pet.y + pet.height <= caption.y + 1, 'overlapping mascot at ' + w);
      assert.ok(caption.y + caption.height <= form.y + 1, 'overlapping caption at ' + w);
    }
  }
}, 'register.html');

test('no horizontal overflow on either page', async page => {
  for (const path of ['index.html', 'register.html']) {
    if (path === 'register.html') await page.goto(new URL(path, page.url()).href);
    for (const w of new Set([width, 320, 375, 390, 590, 768, 820, 1024, 1440])) {
      await page.setViewportSize({ width: w, height: 860 });
      const actual = await page.evaluate(async () => {
        await document.fonts.ready;
        return document.documentElement.scrollWidth;
      });
      assert.ok(actual <= w, path + ' ' + actual + 'px at viewport ' + w + 'px');
    }
  }
});

async function runTests(site) {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
  let failed = 0;
  try {
    for (const { name, check, path, javaScriptEnabled } of cases) {
      const page = await browser.newPage({
        viewport: { width, height: 860 },
        serviceWorkers: 'block',
        javaScriptEnabled,
      });
      const errors = [];
      page.setDefaultTimeout(8000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('response', response => {
        if (response.status() >= 400) errors.push(response.status() + ' ' + response.url());
      });
      try {
        if (javaScriptEnabled) await page.addInitScript(mocks);
        await page.goto(new URL(path, site).href);
        await check(page, sel => page.locator(sel));
        assert.deepEqual(errors, []);
        console.log('PASS', name);
      } catch (error) {
        failed++;
        console.error('FAIL', name, error, errors);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
  console.log(cases.length - failed + '/' + cases.length + ' passed at ' + width + 'px');
  if (failed) process.exitCode = 1;
}

async function main() {
  // The launcher prints its loopback URL after binding an available port.
  const server = spawn(process.execPath, [require.resolve('../launch.cjs'), '--no-open'], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const stop = () => server.kill();
  process.once('exit', stop);
  try {
    const output = createInterface({ input: server.stdout });
    for await (const site of output) return await runTests(site);
    throw new Error('The local server stopped before printing its URL.');
  } finally {
    stop();
    process.off('exit', stop);
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
