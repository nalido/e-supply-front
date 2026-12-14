import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const backend = process.env.ESUPPLY_BASE_URL;
const tokenFile = process.env.ESUPPLY_TOKEN_FILE;
if (backend) {
  const address = new URL(backend);
  assert(address.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(address.hostname),
    'Business writes in this test require a loopback HTTP backend');
  assert(tokenFile, 'Set ESUPPLY_TOKEN_FILE for the local backend');
}
const tenant = process.env.ESUPPLY_TENANT_ID || '1';
const screenshots = process.env.ESUPPLY_SCREENSHOTS;
const marker = `PST-UI-${Date.now()}`;
const uploadedKeys = [];
const business = {};
const requests = [];
const failedResponses = [];
let fault;
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+XoPsWQAAAABJRU5ErkJggg==', 'base64');
const files = (stem, length = 1) => Array.from({ length }, (_, index) => ({ name: `${stem}-${index}.png`, type: 'image/png' }));

const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    loader: 'tsx',
    contents: `
      import React, { useState } from 'react';
      import { createRoot } from 'react-dom/client';
      import ImageUploader from './src/components/upload/ImageUploader';
      import SampleOrderFormModal from './src/components/sample/SampleOrderFormModal';
      import { tenantStore } from './src/stores/tenant';
      tenantStore.setTenantId(${JSON.stringify(tenant)});
      const query = new URLSearchParams(location.search);
      function Workbench() {
        const [single, setSingle] = useState<string>();
        const [multi, setMulti] = useState<string[]>(['/preview.png?initial']);
        return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 280px)', gap: 30, padding: 24 }}>
          <section id="single"><ImageUploader module="styles" accept="image/png" maxSizeMB={1} value={single} onChange={setSingle} /></section>
          <section id="multi"><ImageUploader module="sale-products" multiple maxCount={4} compact maxVisibleCount={2} value={multi} onChange={value => setMulti(value || [])} /></section>
          <section id="disabled"><ImageUploader module="materials" disabled /></section>
          <input aria-label="普通文本" />
          <button onClick={() => setSingle('/preview.png?external')}>重设图片</button>
        </div>;
      }
      const close = () => {};
      const sample = query.get('sample');
      const node = sample === null ? <Workbench /> :
        <SampleOrderFormModal visible mode={sample ? 'edit' : 'create'} orderId={sample || undefined} onCancel={close} onOk={close} />;
      createRoot(document.getElementById('root')).render(node);
    `,
  },
  bundle: true, write: false, outfile: 'sample-paste-test.js',
  define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
  jsx: 'automatic',
});
const browserFile = bundle.outputFiles.find(file => file.path.endsWith('.js'));
const styleFile = bundle.outputFiles.find(file => file.path.endsWith('.css'));

async function api(path, { method = 'GET', json } = {}) {
  const url = new URL(path, backend);
  url.searchParams.set('tenantId', tenant);
  const response = await fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${(await readFile(tokenFile, 'utf8')).trim()}`,
      'x-tenant-id': tenant,
      'content-type': 'application/json',
    },
    body: json ? JSON.stringify(json) : undefined,
  });
  assert(response.ok, `${method} ${url.pathname} returned ${response.status}: ${await response.clone().text()}`);
  const content = await response.text();
  return content ? JSON.parse(content) : undefined;
}

function send(res, status, type, content) {
  res.writeHead(status, { 'content-type': type });
  res.end(content);
}
function json(res, status, value) {
  send(res, status, 'application/json', JSON.stringify(value));
}
async function serve(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/') {
    send(res, 200, 'text/html', '<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="/preview.png"><link rel="stylesheet" href="/test.css"></head><body><div id="root"></div><script src="/test.js"></script></body></html>');
    return;
  }
  if (url.pathname === '/test.js') return send(res, 200, 'text/javascript', browserFile.contents);
  if (url.pathname === '/test.css') return send(res, 200, 'text/css', styleFile.contents);
  if (url.pathname === '/preview.png') return send(res, 200, 'image/png', pixel);
  if (!url.pathname.startsWith('/api/')) return send(res, 404, 'text/plain', 'Not found');

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const storage = url.pathname === '/api/v1/storage/files';
  const multipart = body.toString('latin1');
  const module = storage && multipart.match(/name="module"\r\n\r\n([^\r\n]+)/)?.[1];
  const name = storage && multipart.match(/filename="([^"]+)"/)?.[1];
  const record = { path: url.pathname, method: req.method, module, name };
  requests.push(record);

  if (storage && !req.headers.referer?.includes('sample=')) {
    if (fault?.name === name) {
      const thisFault = fault;
      await thisFault.wait;
      if (thisFault.fail) return json(res, 503, { message: 'Test upload failure' });
    }
    return json(res, 200, { url: '/preview.png?' + name, fileName: name });
  }

  const headers = {
    authorization: `Bearer ${(await readFile(tokenFile, 'utf8')).trim()}`,
    'x-tenant-id': tenant,
  };
  if (req.headers['content-type']) headers['content-type'] = req.headers['content-type'];
  const response = await fetch(new URL(req.url, backend), {
    method: req.method,
    headers,
    body: ['POST', 'PUT'].includes(req.method) ? body : undefined,
  });
  if (!response.ok) {
    failedResponses.push([req.method, url.pathname, response.status, (await response.clone().text()).slice(0, 350)]);
  } else if (req.method === 'POST') {
    if (storage) uploadedKeys.push((await response.clone().json()).objectKey);
    if (url.pathname === '/api/v1/styles') business.style = (await response.clone().json()).id;
    if (url.pathname === '/api/v1/sample-orders') business.sample = (await response.clone().json()).id;
  }
  send(res, response.status, response.headers.get('content-type') || 'text/plain', Buffer.from(await response.arrayBuffer()));
}

const server = createServer((req, res) => {
  serve(req, res).catch(error => json(res, 500, { message: error.message }));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
page.setDefaultTimeout(5000);
const pageErrors = [];
page.on('pageerror', error => pageErrors.push(error.message));

async function paste(target, images = [], text = '') {
  await target.focus();
  return page.evaluate(async ({ entries, imageBytes, clipboardText }) => {
    const data = new DataTransfer();
    if (clipboardText) data.setData('text/plain', clipboardText);
    for (const image of entries) {
      let dataPart;
      if (image.size) {
        dataPart = new Uint8Array(image.size);
      } else if (image.type === 'image/png') {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 120;
        const context = canvas.getContext('2d');
        context.fillStyle = '#3461bb';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = '#fff';
        context.font = '14px sans-serif';
        context.fillText(image.name.replace(/-0\.png$/, ''), 8, 65);
        dataPart = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      } else {
        dataPart = new Uint8Array(imageBytes);
      }
      data.items.add(new File([dataPart], image.name, { type: image.type }));
    }
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data });
    document.activeElement.dispatchEvent(event);
    return event.defaultPrevented;
  }, { entries: images, imageBytes: Array.from(pixel), clipboardText: text });
}

const pics = target => target.locator('.ant-upload-list-item-done img');
const group = region => page.locator(region).getByRole('group', { name: '图片上传区，支持粘贴' });
const lastUpload = () => requests.filter(item => item.module).at(-1);
const uploads = () => requests.filter(item => item.module).length;
async function waitUntil(fn) {
  for (let tries = 0; tries < 80; tries += 1) {
    const result = await fn();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.fail('Timed out waiting for condition');
}
async function snapshot(name) {
  if (!screenshots) return;
  await mkdir(screenshots, { recursive: true });
  await page.screenshot({ path: resolve(screenshots, name + '.png') });
}

try {
  await page.goto(base);
  const single = group('#single');
  const multi = group('#multi');
  const disabled = group('#disabled');
  assert.equal(await disabled.getAttribute('tabindex'), null);
  assert.equal(await paste(page.getByRole('textbox', { name: '普通文本' }), files('outside'), '正常文字'), false);
  assert.equal(await paste(single, [], '普通文字'), false);
  assert.equal(uploads(), 0);

  assert.equal(await paste(single, files('single')), true);
  await pics(single).first().waitFor();
  assert.equal(lastUpload().module, 'styles');
  assert.equal(await pics(multi).first().getAttribute('src'), '/preview.png?initial');

  const initial = await pics(single).first().getAttribute('src');
  await paste(single, [{ name: 'big.png', type: 'image/png', size: 1024 * 1024 + 1 }]);
  await page.getByText('文件大小不能超过 1MB').waitFor();
  await paste(single, [{ name: 'jpeg.jpg', type: 'image/jpeg' }]);
  await page.getByText('请选择支持的图片格式').waitFor();
  assert.equal(uploads(), 1);

  let releaseFault;
  fault = { name: 'failed-0.png', fail: true, wait: new Promise(resolve => { releaseFault = resolve; }) };
  await paste(single, files('failed'));
  await single.getByRole('status').waitFor();
  await waitUntil(() => uploads() === 2);
  await paste(single, files('during'));
  assert.equal(uploads(), 2);
  releaseFault();
  await page.getByText('上传图片失败，请稍后再试').waitFor();
  await single.getByRole('status').waitFor({ state: 'hidden' });
  assert.equal(await pics(single).first().getAttribute('src'), initial);

  await paste(single, files('replacement'));
  await waitUntil(async () => (await pics(single).first().getAttribute('src')).includes('replacement'));
  const preview = single.getByRole('button', { name: '查看大图' });
  await preview.focus();
  await preview.press('Enter');
  await page.locator('.ant-image-preview-img').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.ant-image-preview-img').waitFor({ state: 'hidden' });
  const remove = single.getByRole('button', { name: '删除图片' });
  await remove.focus();
  await remove.press('Enter');
  await pics(single).first().waitFor({ state: 'detached' });
  const input = single.locator('input[type=file]');
  await input.setInputFiles({ name: 'chooser.png', mimeType: 'image/png', buffer: pixel });
  await pics(single).first().waitFor();
  assert.equal(lastUpload().name, 'chooser.png');

  await paste(multi, files('batch', 2));
  await multi.getByRole('button', { name: '+2' }).click();
  const gallery = page.getByRole('group', { name: '相册上传区，支持粘贴' });
  await gallery.waitFor();
  await paste(gallery, files('gallery', 2));
  await waitUntil(async () => await pics(gallery).count() === 4);
  assert.deepEqual(await pics(gallery).evaluateAll(images => images.map(image => image.getAttribute('src'))),
    ['/preview.png?initial', '/preview.png?batch-0.png', '/preview.png?batch-1.png', '/preview.png?gallery-0.png']);
  const full = uploads();
  await paste(gallery, files('over-limit'));
  assert.equal(uploads(), full);
  await snapshot('02-gallery-paste-limit');
  await page.keyboard.press('Escape');
  await gallery.waitFor({ state: 'hidden' });

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 48;
    const context = canvas.getContext('2d');
    context.fillStyle = '#466bd3';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const image = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]);
  });
  await single.focus();
  const beforeNativePaste = uploads();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+v' : 'Control+v');
  await waitUntil(() => uploads() === beforeNativePaste + 1);
  assert.equal(lastUpload().module, 'styles');

  await single.getByRole('status').waitFor({ state: 'hidden' });
  let releaseStaleUpload;
  fault = { name: 'stale-0.png', fail: false, wait: new Promise(resolve => { releaseStaleUpload = resolve; }) };
  await paste(single, files('stale'));
  await single.getByRole('status').waitFor();
  await page.getByRole('button', { name: '重设图片' }).click();
  const externallySetImage = single.locator('img[src="/preview.png?external"]');
  await externallySetImage.waitFor();
  releaseStaleUpload();
  await single.getByRole('status').waitFor({ state: 'hidden' });
  assert.equal(await externallySetImage.count(), 1);
  assert.equal(await single.locator('img[src="/preview.png?stale-0.png"]').count(), 0);

  console.log('PASS: native clipboard shortcut, scoped targets, validation, concurrency, stale response, failure, retry, preview, remove, chooser, order and gallery limits.');

  if (backend && tokenFile) {
    const meta = await api('/api/v1/sample-orders/meta');
    const template = await api('/api/v1/sample-follow-templates', { method: 'POST', json: {
      tenantId: Number(tenant), name: marker, isDefault: false, sequenceNo: 9999,
      nodes: [{ id: 1, sequenceNo: 1, sortOrder: 1, nodeName: '确认', fieldType: 'boolean', duration: 0 }],
    } });
    business.template = template.id;
    assert(meta.units.includes('件'));
    await page.goto(base + '/?sample=');
    await page.locator('.ant-spin-spinning').waitFor({ state: 'hidden' });
    await page.getByPlaceholder('请输入款号').fill(marker);
    await page.getByPlaceholder('请输入款名').fill('样板粘贴图片浏览器验收');
    await page.locator('#orderNo').fill(marker);
    await page.locator('#unit').click();
    await page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option').getByText('件', { exact: true }).click();
    await page.locator('#followTemplateId').fill(marker);
    await page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option').getByText(marker, { exact: true }).click();

    const field = name => page.locator('.ant-form-item').filter({ has: page.locator('label').getByText(name, { exact: true }) }).getByRole('combobox');
    const addTag = async (name, value) => {
      const tagInput = field(name);
      await tagInput.click();
      await tagInput.fill(value);
      await tagInput.press('Enter');
    };
    const row = name => page.locator('table tbody tr').filter({ has: page.getByRole('cell', { name, exact: true }) });
    await page.getByRole('switch').click();
    for (const color of ['藏青', 'constructor', '__proto__', 'toString']) await addTag('颜色', color);
    await addTag('尺码', 'M');
    await addTag('尺码', '__proto__');
    const specRows = page.locator('table tbody tr');
    assert.equal(await specRows.count(), 4);
    await addTag('颜色', '临时色');
    await row('临时色').waitFor();
    const tempColor = page.locator('.ant-select-selection-item').filter({ hasText: '临时色' });
    await tempColor.locator('.ant-select-selection-item-remove').click();
    await row('临时色').waitFor({ state: 'detached' });
    assert.equal(await specRows.count(), 4);
    for (const [index, color] of ['藏青', 'constructor', '__proto__', 'toString'].entries()) {
      const inputs = row(color).getByRole('spinbutton');
      await inputs.first().fill(String(index + 2));
      await inputs.last().fill(String(index + 3));
    }

    const color = name => page.locator('.sample-order-color-item').filter({ hasText: name }).getByRole('group');
    const uploadIn = async (target, name) => {
      const [result, handled] = await Promise.all([
        page.waitForResponse(resp => resp.url().includes('/api/v1/storage/files') && resp.status() === 200),
        paste(target, files(name)),
      ]);
      assert.equal(handled, true);
      const response = await result.json();
      assert.equal(lastUpload().module, 'sample-orders');
      return response.url;
    };
    const attachment = page.getByRole('group', { name: '附加图片，支持粘贴' });
    const main = page.locator('.sample-order-cover-item').getByRole('group');
    const size = page.locator('.sample-order-form-section').filter({ has: page.locator('.ant-divider-inner-text').getByText('尺寸表', { exact: true }) }).getByRole('group').last();
    const mainUrl = await uploadIn(main, 'sample-main');
    const colorUrl = await uploadIn(color('constructor'), 'sample-color');
    assert.equal(await pics(color('__proto__')).count(), 0);
    const sizeUrl = await uploadIn(size, 'sample-size');
    const attachmentUrl = await uploadIn(attachment, 'sample-attachments');
    await page.getByText('已添加 1 张图片').waitFor();
    await waitUntil(() => pics(color('constructor')).first().evaluate(image => image.complete && image.naturalWidth === 160));
    await row('constructor').scrollIntoViewIfNeeded();
    await snapshot('01-sample-color-rows');
    const [create] = await Promise.all([
      page.waitForResponse(resp => resp.url().endsWith('/api/v1/sample-orders') && resp.request().method() === 'POST'),
      page.getByRole('button', { name: /^确\s*定$/ }).click(),
    ]);
    assert.equal(create.status(), 201, JSON.stringify(failedResponses));
    let detail = await api('/api/v1/sample-orders/' + business.sample);
    assert.equal(detail.quantity, 32);
    assert.equal(detail.skus.find(sku => sku.color === '__proto__' && sku.size === '__proto__').quantity, 5);
    assert.deepEqual(detail.colorImages.map(image => [image.color, image.url]), [['constructor', colorUrl]]);
    assert.equal(detail.sizeChartImageUrl, sizeUrl);
    assert.deepEqual(detail.attachments.map(item => [item.url, item.isMain]), [[mainUrl, true], [attachmentUrl, false]]);

    const linkedStyle = await api('/api/v1/styles/' + business.style + '/update', { method: 'POST', json: {
      tenantId: Number(tenant), styleNo: marker, styleName: '样板粘贴图片浏览器验收', status: 'ACTIVE',
      defaultUnit: '件', coverImageUrl: mainUrl, remarks: '已有款式备注',
      variants: [{ color: '独立款式色', size: 'XL', barcode: '3750074510015', attributes: { testMarker: marker } }],
    } });
    const linkedVariant = linkedStyle.variants[0];
    assert(linkedVariant?.id);

    await page.goto(base + '/?sample=' + business.sample);
    await row('constructor').first().waitFor();
    await pics(color('constructor')).first().waitFor();
    assert.equal(await pics(color('constructor')).first().getAttribute('src'), colorUrl);
    assert.equal(await pics(size).first().getAttribute('src'), sizeUrl);
    await row('constructor').getByRole('spinbutton').first().fill('8');
    const [update] = await Promise.all([
      page.waitForResponse(resp => resp.url().endsWith('/sample-orders/' + business.sample + '/update')),
      page.getByRole('button', { name: /^保\s*存$/ }).click(),
    ]);
    assert.equal(update.status(), 200, JSON.stringify(failedResponses));
    detail = await api('/api/v1/sample-orders/' + business.sample);
    assert.equal(detail.quantity, 37);
    assert.equal(detail.colorImages[0].url, colorUrl);
    assert.equal(detail.sizeChartImageUrl, sizeUrl);
    const styleAfter = await api('/api/v1/styles/' + business.style);
    assert.equal(styleAfter.remarks, '已有款式备注');
    assert.equal(styleAfter.variants.length, 1);
    for (const key of ['id', 'color', 'size', 'barcode']) {
      assert.equal(styleAfter.variants[0][key], linkedVariant[key]);
    }
    assert.equal(styleAfter.variants[0].attributes.testMarker, marker);
    assert.deepEqual(failedResponses, []);
    console.log('PASS: real sample create, edit and readback, 4 color names, 2 sizes, 4 upload zones, quantity, photo ownership and preserved linked SKU.');
  }
  assert.deepEqual(pageErrors, []);
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
  if (backend && tokenFile) {
    if (business.sample) {
      await api(`/api/v1/sample-orders/${business.sample}/status/update`, { method: 'POST', json: { status: 'CANCELLED' } });
      await api(`/api/v1/sample-orders/${business.sample}/delete`, { method: 'POST' });
    }
    if (business.style) await api(`/api/v1/styles/${business.style}/delete`, { method: 'POST' });
    if (business.template) await api(`/api/v1/sample-follow-templates/${business.template}/delete`, { method: 'POST' });
    for (const key of uploadedKeys) {
      await api('/api/v1/storage/files?objectKey=' + encodeURIComponent(key), { method: 'DELETE' });
    }
    console.log(`Cleaned ${uploadedKeys.length} browser-uploaded test images and all created business records.`);
  }
}
