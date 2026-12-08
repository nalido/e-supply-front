import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const baseUrl = process.env.ESUPPLY_FRONT_BASE_URL ?? 'http://127.0.0.1:5189';
const output = process.env.ESUPPLY_SCREENSHOT_DIR;
const token = process.env.ESUPPLY_BEARER_TOKEN;
const tenantId = process.env.ESUPPLY_TENANT_ID ?? '1';
assert(output && token && process.env.ESUPPLY_FIXTURE_ORDERS, '需要本地验收环境和订单样例');
const fixture = JSON.parse(process.env.ESUPPLY_FIXTURE_ORDERS);
await mkdir(output, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const page = await context.newPage();
const errors = [];
const failedRequests = [];
const checks = [];
let delayedCards;
const observePage = async (target) => {
  await target.clock.setFixedTime(new Date('2026-12-08T12:00:00+08:00'));
  target.on('console', (entry) => { if (entry.type() === 'error') errors.push(entry.text()); });
  target.on('pageerror', (error) => errors.push(error.message));
  target.on('requestfailed', (request) => {
    if (request.url().includes('/api/')) failedRequests.push(request.url());
  });
  target.on('response', (response) => {
    if (response.url().includes('/api/') && response.status() >= 400) {
      failedRequests.push(`${response.status()} ${response.url()}`);
    }
  });
  await target.route(`${baseUrl}/api/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/production-orders/cards'
        && delayedCards && url.searchParams.get('orderNo') === delayedCards.orderNo) {
      await delayedCards.releaseSignal;
    }
    await route.continue({
      headers: { ...route.request().headers(), authorization: `Bearer ${token}`, 'x-tenant-id': tenantId },
    });
  });
  await target.addInitScript(() => localStorage.setItem('factory-orders-view-mode', 'card'));
};
await observePage(page);

const ordersUrl = (view, predicate, target = page) => target.waitForResponse((response) => {
  const url = new URL(response.url());
  return url.pathname === `/api/v1/production-orders/${view}` && predicate(url.searchParams);
});
const filterButton = page.getByRole('button', { name: '筛选', exact: true });
const drawer = page.getByRole('dialog', { name: '筛选工厂订单' });
const screenshot = (name) => page.screenshot({ path: path.join(output, name), animations: 'disabled' });

try {
  await page.goto(`${baseUrl}/orders/factory?keyword=${fixture.prefix}&status=all`, { waitUntil: 'domcontentloaded' });
  const firstCard = page.locator('.factory-order-card-shell').filter({ hasText: fixture.first });
  const blankCard = page.locator('.factory-order-card-shell').filter({ hasText: fixture.blank });
  await firstCard.locator('.factory-order-card-remarks').getByText(fixture.remark).waitFor();
  await blankCard.waitFor();
  assert.equal(await blankCard.locator('.factory-order-card-remarks').count(), 0);
  checks.push('卡片直接显示订单备注，空备注卡片不占行');
  await screenshot('01-订单卡片备注.png');

  await filterButton.click();
  await drawer.waitFor();
  for (const label of [
    '订单号', '款号', '款名', '跟单员', '客户', '加工厂', '生产阶段', '备注',
    '订单状态', '物料状态', '下单日期', '预计交货日期', '下单数量', '生产进度',
  ]) {
    assert.equal(await drawer.getByText(label, { exact: true }).count(), 1, `缺少筛选项 ${label}`);
  }
  checks.push('筛选面板覆盖所有可筛选的业务列');
  await drawer.getByPlaceholder('输入备注').fill('浅粉');
  await drawer.getByPlaceholder('输入款名').fill('棒球服');
  await drawer.getByRole('spinbutton', { name: '最少下单数量' }).fill('500');
  const date = drawer.locator('.ant-form-item').filter({ has: page.getByText('下单日期', { exact: true }) });
  const start = date.locator('input').nth(0);
  const end = date.locator('input').nth(1);
  await start.fill('2026-12-03');
  await start.press('Tab');
  await end.fill('2026-12-03');
  await end.press('Tab');
  await drawer.getByText('筛选工厂订单', { exact: true }).click();
  await page.locator('.ant-picker-dropdown:visible').waitFor({ state: 'hidden' });
  await screenshot('02-多条件筛选.png');

  const isFiltered = (params) => params.get('remarks') === '浅粉'
    && params.get('styleName') === '棒球服' && params.get('quantityMin') === '500'
    && params.get('startPlaced') === '2026-12-03' && params.get('endPlaced') === '2026-12-03'
    && params.get('page') === '0';
  const cardsResponse = ordersUrl('cards', isFiltered);
  const tableResponse = ordersUrl('table', isFiltered);
  await drawer.getByRole('button', { name: '应用筛选' }).click();
  for (const response of [await cardsResponse, await tableResponse]) {
    const payload = await response.json();
    assert.equal(payload.total, 1);
    assert.equal(payload.list[0].code ?? payload.list[0].orderCode, fixture.first);
  }
  await drawer.waitFor({ state: 'hidden' });
  await firstCard.waitFor();
  assert.equal(await page.locator('.factory-order-card-shell').count(), 1);
  checks.push('请求发送日期、数量、款名和备注组合条件，卡片与表格均返回唯一正确订单');

  await page.setViewportSize({ width: 2000, height: 1080 });
  await page.getByText('列表', { exact: true }).click();
  const row = page.getByRole('row').filter({ hasText: fixture.first });
  await row.getByText(fixture.remark, { exact: true }).waitFor();
  await row.getByText('2026-12-03', { exact: true }).waitFor();
  assert.equal(await page.locator('.ant-table-tbody tr[data-row-key]').count(), 1);
  checks.push('切换表格仍应用同一组筛选，且显示下单日期和原备注');
  await screenshot('03-表格筛选结果.png');

  await row.getByRole('checkbox').check();
  const exportResponse = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/production-orders/export') && response.request().method() === 'POST');
  await page.getByRole('button', { name: /导出所选/ }).click();
  const selectedExport = await exportResponse;
  assert.equal(selectedExport.ok(), true);
  const exportBody = selectedExport.request().postDataJSON();
  assert.deepEqual(exportBody.orderIds, [fixture.firstId]);
  assert.equal(exportBody.criteria.remarks, '浅粉');
  assert.equal(exportBody.criteria.startPlaced, '2026-12-03');
  assert.equal((await selectedExport.json()).exported, 1);
  checks.push('导出所选同时保留勾选订单和筛选条件');

  await filterButton.click();
  assert.equal(await drawer.getByPlaceholder('输入备注').inputValue(), '浅粉');
  assert.equal(await drawer.getByRole('spinbutton', { name: '最少下单数量' }).inputValue(), '500');
  assert.equal(await start.inputValue(), '2026-12-03');
  const resetResponse = ordersUrl('table', (params) => params.get('keyword') === fixture.prefix
    && !params.has('remarks') && !params.has('startPlaced') && !params.has('quantityMin'));
  await drawer.getByRole('button', { name: '清除筛选' }).click();
  await filterButton.click();
  assert.equal(await drawer.getByPlaceholder('输入备注').inputValue(), '');
  assert.equal(await start.inputValue(), '');
  assert.equal(await drawer.getByRole('spinbutton', { name: '最少下单数量' }).inputValue(), '');
  assert.equal((await (await resetResponse).json()).total, 4);
  checks.push('清除后立即重开无旧条件，并恢复全部样例订单');

  const statusField = drawer.locator('.ant-form-item').filter({ has: page.getByText('订单状态', { exact: true }) });
  await statusField.getByRole('combobox').click();
  await page.locator('.ant-select-item-option').getByText('草稿', { exact: true }).click();
  const draftResponse = ordersUrl('table', (params) => (params.get('status[]') ?? params.get('status')) === 'DRAFT');
  await drawer.getByRole('button', { name: '应用筛选' }).click();
  assert.equal((await (await draftResponse).json()).list[0].orderCode, fixture.blank);
  await page.getByRole('row').filter({ hasText: fixture.blank }).waitFor();
  assert.equal(await page.locator('.ant-table-tbody tr[data-row-key]').count(), 1);
  checks.push('精确订单状态由后端处理，草稿筛选只返回草稿订单');

  await filterButton.click();
  const statusClear = ordersUrl('table', (params) => params.get('keyword') === fixture.prefix);
  await drawer.getByRole('button', { name: '清除筛选' }).click();
  const restored = await (await statusClear).json();
  assert.equal(restored.total, 4);
  assert.ok(restored.list.some((item) => item.orderCode === fixture.cancelled),
    '选择草稿再清除后应恢复原来全部视图中的已取消订单');
  checks.push('清除精确状态后恢复工具栏原有范围');

  await filterButton.click();
  await drawer.getByRole('spinbutton', { name: '最少下单数量' }).fill('50');
  await drawer.getByRole('spinbutton', { name: '最多下单数量' }).fill('10');
  await drawer.getByRole('button', { name: '应用筛选' }).click();
  await drawer.getByText('最多件数不能小于最少件数', { exact: true }).waitFor();
  assert.equal(await page.locator('.ant-table-tbody tr[data-row-key]').count(), 4);
  await drawer.locator('.ant-drawer-close').click();
  checks.push('倒置数量范围给出校验提示并保持原结果');

  await filterButton.click();
  await drawer.getByPlaceholder('输入备注').fill('不会命中的备注');
  const hasNoResults = ordersUrl('table', (params) => params.get('remarks') === '不会命中的备注');
  await drawer.getByRole('button', { name: '应用筛选' }).click();
  assert.equal((await (await hasNoResults).json()).total, 0);
  await page.getByText('未找到匹配的工厂订单', { exact: true }).waitFor();
  await filterButton.click();
  const restoreFromEmpty = ordersUrl('table', (params) => params.get('keyword') === fixture.prefix && !params.has('remarks'));
  await drawer.getByRole('button', { name: '清除筛选' }).click();
  assert.equal((await (await restoreFromEmpty).json()).total, 4);
  checks.push('无结果时提示明确，清除后恢复数据');

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await observePage(mobile);
  await mobile.goto(`${baseUrl}/orders/factory?keyword=${fixture.prefix}&status=all`, { waitUntil: 'domcontentloaded' });
  await mobile.getByRole('button', { name: '筛选', exact: true }).tap();
  const mobileDrawer = mobile.getByRole('dialog', { name: '筛选工厂订单' });
  const mobileDates = mobileDrawer.locator('.ant-form-item').filter({ has: mobile.getByText('下单日期', { exact: true }) });
  const mobileStart = mobileDates.getByPlaceholder('开始日期');
  const mobileEnd = mobileDates.getByPlaceholder('结束日期');
  const popup = mobile.locator('.ant-picker-dropdown:visible');
  const calendar = popup.locator('.ant-picker-panel-container');
  for (const field of [mobileStart, mobileEnd]) {
    await field.tap();
    const day = calendar.getByTitle('2026-12-03', { exact: true });
    await day.waitFor();
    await popup.evaluate((element) =>
      Promise.allSettled(element.getAnimations({ subtree: true }).map((animation) => animation.finished)));
    const bounds = await calendar.boundingBox();
    const viewport = mobile.viewportSize();
    assert.equal(await mobile.evaluate(() => innerWidth), viewport.width);
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= viewport.width + 1
      && bounds.y >= 0 && bounds.y + bounds.height <= viewport.height + 1,
    `手机日期弹窗超出屏幕边界 ${JSON.stringify(bounds)}`);
    if (field === mobileStart) {
      await mobile.screenshot({ path: path.join(output, '04-手机日期筛选.png') });
    }
    await day.tap();
    await calendar.waitFor({ state: 'hidden' });
  }
  assert.equal(await mobileStart.inputValue(), '2026-12-03');
  assert.equal(await mobileEnd.inputValue(), '2026-12-03');
  const mobileResponse = ordersUrl('cards', (params) =>
    params.get('startPlaced') === '2026-12-03' && params.get('endPlaced') === '2026-12-03', mobile);
  await mobileDrawer.getByRole('button', { name: '应用筛选' }).tap();
  const mobileOrders = await (await mobileResponse).json();
  assert.deepEqual(mobileOrders.list.map((item) => item.code), [fixture.first]);
  checks.push('触屏模式下两侧日历完整可见，可点选日期并筛出对应订单');
  await mobile.close();

  await page.setViewportSize({ width: 1600, height: 960 });
  await page.goto(`${baseUrl}/orders/factory?keyword=${fixture.pagingPrefix}&status=all`, { waitUntil: 'domcontentloaded' });
  await page.locator('.ant-pagination-item-2').waitFor();
  const secondPage = ordersUrl('cards', (params) => params.get('page') === '1');
  await page.locator('.ant-pagination-item-2').click();
  assert.equal((await (await secondPage).json()).total, 12);
  await page.locator('.factory-order-card-shell').filter({ hasText: fixture.earliest }).waitFor();
  await filterButton.click();
  await drawer.getByPlaceholder('输入订单号').fill(fixture.earliest);
  const filteredFromPageTwo = ordersUrl('cards', (params) => params.get('orderNo') === fixture.earliest);
  await drawer.getByRole('button', { name: '应用筛选' }).click();
  const firstFiltered = await filteredFromPageTwo;
  assert.equal(new URL(firstFiltered.url()).searchParams.get('page'), '0');
  assert.equal((await firstFiltered.json()).total, 1);
  await page.locator('.factory-order-card-shell').filter({ hasText: fixture.earliest }).waitFor();
  const refreshed = ordersUrl('cards', (params) => params.get('orderNo') === fixture.earliest);
  await page.getByRole('button', { name: /刷新/ }).click();
  assert.equal((await (await refreshed).json()).total, 1);
  checks.push('第 2 页应用筛选自动回第 1 页，刷新保留条件');

  let releaseOldRequest;
  delayedCards = {
    orderNo: fixture.secondEarliest,
    releaseSignal: new Promise((resolve) => { releaseOldRequest = resolve; }),
  };
  const applyOrderNo = async (orderNo) => {
    await filterButton.click();
    await drawer.getByPlaceholder('输入订单号').fill(orderNo);
    await drawer.getByRole('button', { name: '应用筛选' }).click();
    await drawer.waitFor({ state: 'hidden' });
  };
  const oldRequest = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.pathname === '/api/v1/production-orders/cards'
      && url.searchParams.get('orderNo') === fixture.secondEarliest;
  });
  try {
    await applyOrderNo(fixture.secondEarliest);
    await oldRequest;
    const newerResponse = ordersUrl('cards', (params) => params.get('orderNo') === fixture.latest);
    await applyOrderNo(fixture.latest);
    assert.equal((await (await newerResponse).json()).list[0].code, fixture.latest);
    const latestCard = page.locator('.factory-order-card-shell').filter({ hasText: fixture.latest });
    await latestCard.waitFor();
    const olderResponse = ordersUrl('cards', (params) => params.get('orderNo') === fixture.secondEarliest);
    releaseOldRequest();
    assert.equal((await (await olderResponse).json()).list[0].code, fixture.secondEarliest);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await latestCard.count(), 1);
    assert.equal(await page.locator('.factory-order-card-shell').filter({ hasText: fixture.secondEarliest }).count(), 0);
    checks.push('连续改筛选时，后到的旧响应不能覆盖最新结果');
  } finally {
    releaseOldRequest();
    delayedCards = undefined;
  }

  assert.deepEqual(errors, [], '浏览器控制台或页面错误');
  assert.deepEqual(failedRequests, [], '失败的接口请求');
  await writeFile(path.join(output, 'ui-result.json'), JSON.stringify({ checks, errors, failedRequests }, null, 2));
  console.log(`PASS 浏览器 ${checks.length} 项，控制台和接口错误均为 0`);
} catch (error) {
  await screenshot('ui-failure.png');
  await writeFile(path.join(output, 'ui-failure.json'), JSON.stringify({
    error: String(error), checks, errors, failedRequests, url: page.url(),
    body: (await page.locator('body').innerText()).slice(0, 3500),
  }, null, 2));
  throw error;
} finally {
  await browser.close();
}
