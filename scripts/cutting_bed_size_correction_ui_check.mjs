import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const [buildDir, fixturePath, outputDir, stage] = process.argv.slice(2);
const backend = new URL(process.env.ESUPPLY_BACKEND_BASE_URL);
const token = process.env.ESUPPLY_BEARER_TOKEN;
assert.ok(['127.0.0.1', 'localhost'].includes(backend.hostname) && token);
assert.ok(['before', 'after', 'stale', 'inactive'].includes(stage));
const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
const app = 'http://esupply-bed.test';
const tenantId = process.env.ESUPPLY_TENANT_ID ?? '1';
const editPath = `/api/v1/workshop/cutting/sheets/${fixture.workOrderId}/beds/update`;
const errors = [];
const consoleErrors = [];
const failures = [];
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1050 } });
const requestHeaders = { Authorization: `Bearer ${token}`, 'X-Tenant-Id': tenantId };

page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('response', (response) => {
  const url = new URL(response.url());
  if (url.pathname.startsWith('/api/') && response.status() >= 400) {
    failures.push([url.pathname, response.status()]);
  }
});

await page.route(`${app}/**`, async (route) => {
  const url = new URL(route.request().url());
  if (url.pathname.startsWith('/api/')) {
    const response = await route.fetch({
      url: new URL(url.pathname + url.search, backend).href,
      headers: { ...route.request().headers(), ...requestHeaders },
    });
    return route.fulfill({ response });
  }
  const asset = path.resolve(buildDir, `.${url.pathname}`);
  const file = fs.existsSync(asset) && fs.statSync(asset).isFile()
    ? asset : path.join(buildDir, 'index.html');
  return route.fulfill({ path: file });
});

try {
  await page.goto(`${app}/piecework/cutting/pending?keyword=${fixture.orderNumber}`);
  await page.getByTestId(`cutting-task-detail-${fixture.orderNumber}`).click();
  const detail = page.locator('.ant-modal:visible').filter({ hasText: fixture.orderNumber }).first();
  await detail.getByRole('button', { name: '修改床次' }).click();
  const editor = page.locator('.ant-modal:visible').filter({ hasText: `修改床次 - ${fixture.bedNumber}` });
  const matrix = editor.locator('.factory-editable-matrix-table');
  const black = matrix.getByRole('row').filter({ hasText: '黑色' });
  const headers = await matrix.getByRole('columnheader').allTextContents();
  const size = (label) => black.getByRole('cell').nth(headers.indexOf(label)).locator('input');
  const material = editor.locator('.ant-table-row').filter({ hasText: fixture.plannedName });
  const used = material.getByPlaceholder('填写用量');
  await used.waitFor();
  const expectText = async (locator, value) => {
    await locator.waitFor();
    assert.equal(await locator.inputValue(), value);
  };
  if (stage !== 'before') {
    assert.match(await used.inputValue(), /^0(?:\.0+)?$/);
    assert.match(await material.textContent(), /紫色/);
  }
  if (stage === 'stale') {
    const detailResponse = await page.request.get(new URL(
      `/api/v1/workshop/cutting/sheets/${fixture.workOrderId}?tenantId=${tenantId}`, backend,
    ).href, { headers: requestHeaders });
    assert.ok(detailResponse.ok());
    const saved = (await detailResponse.json()).bedRecords.find((bed) => bed.bedId === fixture.bedId);
    const change = await page.request.post(new URL(`${editPath}?tenantId=${tenantId}`, backend).href, {
      headers: requestHeaders,
      data: {
        requestId: 'cutting-size-ui-stale-' + Date.now(),
        bedId: saved.bedId, bedNumber: saved.bedNumber, cuttingPieceRate: saved.cuttingPieceRate,
        items: saved.items, materialUsages: saved.fabricUsages,
      },
    });
    assert.ok(change.ok(), await change.text());
  } else if (stage === 'inactive') {
    const materials = await page.request.get(new URL(
      `/api/v1/materials?tenantId=${tenantId}&keyword=${fixture.savedUsage.materialCode}`, backend,
    ).href, { headers: requestHeaders });
    assert.ok(materials.ok(), await materials.text());
    const previous = (await materials.json()).items.find(({ id }) => id === fixture.fabricId);
    const updated = await page.request.post(new URL(
      `/api/v1/materials/${fixture.fabricId}/update?tenantId=${tenantId}`, backend,
    ).href, { headers: requestHeaders, data: {
      ...previous,
      tenantId: Number(tenantId),
      minimumSpecifications: previous.minimumSpecifications.map((spec) => (
        spec.id === fixture.savedUsage.materialMinimumSpecificationId ? { ...spec, active: false } : spec
      )),
    } });
    assert.ok(updated.ok(), await updated.text());
  } else {
    await expectText(size('160'), '312');
    await size('160').fill('');
    await size('150').fill('312');
  }
  await expectText(size('170'), '312');
  if (stage === 'before') await used.fill('0');
  const responsePromise = page.waitForResponse((response) => new URL(response.url()).pathname === editPath);
  await editor.getByRole('button', { name: '保存并调整库存' }).click();
  const response = await responsePromise;
  const submitted = response.request().postDataJSON();
  const usage = submitted.materialUsages[0];
  assert.deepEqual(submitted.items.map(({ size, quantity }) => [size, quantity]).sort(),
    [['150', 312], ['170', 312]]);
  if (stage === 'before') {
    assert.equal(usage.usageVersion, undefined);
    assert.equal(response.status(), 409, await response.text());
    await page.getByText('床次实际出库物料已调整', { exact: false }).first().waitFor();
  } else {
    assert.equal(usage.usageVersion, stage === 'after' ? 0 : stage === 'stale' ? 1 : 2);
    assert.equal(usage.materialMinimumSpecificationId, fixture.savedUsage.materialMinimumSpecificationId);
    assert.equal(usage.sourceInventoryBalanceId, fixture.savedUsage.sourceInventoryBalanceId);
    assert.equal(usage.actualFabricQty, 0);
    if (stage === 'stale') {
      assert.equal(response.status(), 409, await response.text());
      await editor.getByText('本次修改未保存', { exact: true }).waitFor();
      await editor.getByText(/请关闭后重新打开/).waitFor();
      assert.equal(await page.getByText(/traceId/).count(), 0);
    } else if (stage === 'inactive') {
      assert.equal(response.status(), 400, await response.text());
      await editor.getByText('本次修改未保存', { exact: true }).waitFor();
      const description = editor.getByText(/规格「紫色」已停用，请重新选择启用的规格/);
      await description.waitFor();
      assert.ok((await description.textContent()).includes(fixture.plannedName));
      assert.equal(await page.getByText(/traceId/).count(), 0);
    } else {
      assert.equal(response.status(), 200, await response.text());
      await editor.waitFor({ state: 'hidden' });
      await detail.getByRole('button', { name: '修改床次' }).click();
      await expectText(size('150'), '312');
      await expectText(size('160'), '');
      await expectText(size('170'), '312');
    }
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(failures, stage === 'after' ? [] : [[editPath, stage === 'inactive' ? 400 : 409]]);
  const expectedStatus = stage === 'inactive' ? 400 : 409;
  const expectedConsoleErrors = stage === 'after'
    ? [] : [`Failed to load resource: the server responded with a status of ${expectedStatus}`];
  if (stage === 'before') {
    expectedConsoleErrors.push('API Error: 409 床次实际出库物料已调整', 'failed to record cutting bed data');
  }
  assert.deepEqual(consoleErrors.filter((text) => (
    !expectedConsoleErrors.some((prefix) => text.startsWith(prefix))
  )), []);
  fs.mkdirSync(outputDir, { recursive: true });
  await page.screenshot({
    path: path.join(outputDir, `bed-size-${stage}.png`),
    fullPage: true,
    animations: 'disabled',
  });
  console.log(JSON.stringify({ stage, status: response.status(), actualQty: usage.actualFabricQty,
    version: usage.usageVersion, submitted: submitted.items, errors, failures }));
} finally {
  await browser.close();
}
