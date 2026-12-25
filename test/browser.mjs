import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { fixture } from './helpers.mjs'
import { addresses, project } from '../server/app.mjs'

const f = await fixture(true)
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
})
const reports = path.join(project, '.tmp', 'ui')
fs.mkdirSync(reports, { recursive: true })
const pages = [],
  errors = []
const url = addresses(f.server.address().port)[0]?.url || f.url
async function start(mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 800 },
    locale: 'zh-CN',
    isMobile: mobile,
    hasTouch: mobile,
  })
  pages.push(page)
  page.setDefaultTimeout(5800)
  page.on('pageerror', (e) => {
    console.error(e.message)
    errors.push(e.message)
  })
  page.on('console', (msg) => {
    if (
      msg.type() === 'error' &&
      !msg.text().includes('ERR_INTERNET_DISCONNECTED') &&
      !msg.text().includes('ERR_FAILED')
    )
      errors.push(msg.text())
  })
  await page.goto(mobile ? url : f.url)
  await page.locator('.machine').waitFor()
  return page
}
const modal = (p) => p.locator('.overlay:visible').last()
const button = (p, name) => p.getByRole('button', { name, exact: true })
const click = (p, name) => button(p, name).click()
const inBox = (p, name) => click(modal(p), name)
async function close(p) {
  await inBox(p, '关闭')
}
const expectText = async (p, t) => p.getByText(t, { exact: true }).first().waitFor()
const file = (name = '蓝色.jpg') => ({ name, mimeType: 'image/jpeg', buffer: f.jpeg })
async function snapshot(p, n) {
  await p.waitForTimeout(220)
  const rootWidth = await p.evaluate(() => [
    document.documentElement.clientWidth,
    document.documentElement.scrollWidth,
  ])
  assert.equal(rootWidth[1], rootWidth[0], 'horizontal overflow in ' + n)
  await p.screenshot({ path: path.join(reports, n + '.png'), fullPage: true })
}
async function home(p) {
  await p.locator('.overlay').first().waitFor({ state: 'detached' })
}
async function addImages(p, items) {
  await modal(p).locator('input[type=file]').setInputFiles(items)
  await modal(p).locator('.tile').first().waitFor()
  await modal(p).locator('.upload-item progress').first().waitFor({ state: 'detached' })
}
try {
  const pc = await start(false)
  await snapshot(pc, 'empty-pc')
  await click(pc, '手机访问')
  await modal(pc).locator('.qr-large').waitFor()
  assert.ok(
    await modal(pc)
      .locator('.qr-large')
      .evaluate((img) => img.naturalWidth > 0)
  )
  await close(pc)
  await click(pc, '登记人物')
  await pc.locator('[name=cn]').fill('星野')
  await pc.getByPlaceholder('以后可以用别名搜索').fill('小星、雨天')
  await inBox(pc, '添加平台')
  await pc.getByLabel('平台', { exact: true }).fill('微博')
  await pc.getByLabel('账号', { exact: true }).fill('rain123')
  await pc.getByLabel('主页链接').fill('https://example.com/hello')
  await inBox(pc, '确认登记')
  await home(pc)
  assert.equal((await f.request('library')).people[0].socials[0].account, 'rain123')
  await click(pc, '设置封面')
  await pc.locator('input[type=file]').setInputFiles(file('封面.jpg'))
  await modal(pc).locator('.tile').waitFor()
  await pc.locator('input[type=range]').first().fill('1.5')
  await inBox(pc, '保存封面')
  await home(pc)
  assert.equal((await f.request('library')).shots.length, 0)
  assert.equal((await f.request('library')).people[0].crop.zoom, 1.5)
  await click(pc, '封面')
  await inBox(pc, '移除独立封面')
  await inBox(pc, '移入回收站')
  await modal(pc).locator('.tile').waitFor({ state: 'detached' })
  await close(pc)
  await click(pc, '管理图鉴')
  await modal(pc).locator('.menu-row').filter({ hasText: '回收站' }).click()
  await inBox(pc, '恢复')
  await expectText(modal(pc), '回收站为空')
  await close(pc)
  await close(pc)
  console.log('✓ 空库、QR、人物、别名、社交信息、封面与裁切')
  await click(pc, '场次')
  await inBox(pc, '新建场次')
  await pc.locator('#event-form input').first().fill('红枫 D1')
  await pc.locator('input[type=date]').fill('2026-09-12')
  await pc.getByPlaceholder('城市、场馆或外拍地点').fill('上海')
  await inBox(pc, '保存场次')
  await modal(pc).locator('.event-row').first().click()
  await inBox(pc, '在此场次录入')
  await modal(pc).locator('.picker-grid .person-row').first().click()
  await addImages(pc, [file('海边.jpg'), file('相遇.jpg')])
  await pc.locator('input[list=work-suggestions]').fill('春天')
  await pc.locator('input[list=role-suggestions]').fill('月光')
  await inBox(pc, '保存并继续')
  await modal(pc).locator('.picker-grid .person-row').first().waitFor()
  assert.match(await pc.locator('[aria-label=选择场次] option:checked').textContent(), /红枫 D1/)
  await inBox(pc, '先待整理')
  await pc.getByLabel('临时名称').fill('同场浅蓝')
  await addImages(pc, file('浅蓝.jpg'))
  await inBox(pc, '保存')
  await expectText(modal(pc), '同场浅蓝')
  await modal(pc).locator('.person-row').filter({ hasText: '同场浅蓝' }).click()
  await inBox(pc, '编辑 / 转正')
  await inBox(pc, '转为正式档案')
  await pc.locator('[name=cn]').fill('青枝')
  await inBox(pc, '确认转正')
  await expectText(modal(pc), '青枝')
  await pc.reload()
  await pc.locator('.machine').waitFor()
  const d = await f.request('library')
  assert.deepEqual(
    d.people.map((p) => p.num),
    [1, 2]
  )
  assert.equal(d.events.length, 1)
  assert.equal(d.shots.length, 2)
  console.log('✓ 场次、连续录入、多图、临时档案转正')
  const mobile = await start(true)
  await snapshot(mobile, 'mobile')
  await click(mobile, '录入')
  await modal(mobile).locator('.picker-grid .person-row').filter({ hasText: '星野' }).click()
  await mobile.locator('input[type=date]').fill('2026-10-03')
  await mobile.locator('input[list=role-suggestions]').fill('红叶')
  await mobile.route('**/api/upload/**', async (route) => {
    if (decodeURIComponent(route.request().url()).includes('失败.jpg')) await route.abort('failed')
    else await route.continue()
  })
  await addImages(mobile, [file('第二次.jpg'), file('失败.jpg')])
  await expectText(modal(mobile), '重试')
  const partial = await f.request('library')
  assert.equal(partial.drafts.length, 1)
  assert.equal(partial.media.filter((m) => !!m.draftId).length, 1)
  await mobile.unroute('**/api/upload/**')
  await mobile.reload()
  await mobile.locator('.hardware-btn').filter({ hasText: '草稿' }).click()
  await modal(mobile).locator('.person-row').first().click()
  assert.equal(await mobile.locator('input[list=role-suggestions]').inputValue(), '红叶')
  await modal(mobile).locator('.missing-item').filter({ hasText: '失败.jpg' }).waitFor()
  await addImages(mobile, file('失败.jpg'))
  await mobile.locator('.record-dialog .tile').nth(1).waitFor()
  await snapshot(mobile, 'mobile-record')
  await inBox(mobile, '保存')
  await close(mobile)
  await home(mobile)
  assert.equal((await f.request('library')).drafts.length, 0)
  assert.equal((await f.request('library')).shots.length, 3)
  await click(mobile, 'NO.001 星野')
  await mobile.waitForFunction(() => history.state?.coserPanel)
  await mobile.goBack()
  await home(mobile)
  await click(mobile, 'NO.001 星野')
  await expectText(modal(mobile), '2 次集邮 · 4 个文件')
  await inBox(mobile, '照片墙')
  await modal(mobile).locator('.tile').first().click()
  await inBox(mobile, '下一个文件')
  await inBox(mobile, '下一个文件')
  await expectText(modal(mobile), '3 / 4')
  await snapshot(mobile, 'mobile-gallery')
  await inBox(mobile, '关闭看图')
  await inBox(mobile, '时间线')
  await snapshot(mobile, 'mobile-detail')
  await inBox(mobile, '返回')
  await mobile.getByLabel('搜索图鉴').fill('青枝')
  await click(mobile, 'NO.002 青枝')
  await modal(mobile).locator('.moment .tile').first().click()
  await inBox(mobile, '移除当前文件')
  await expectText(modal(mobile), '同时移除这条拍摄记录？')
  await inBox(mobile, '移入回收站')
  await expectText(modal(mobile), '还没有拍摄记录')
  await inBox(mobile, '返回')
  assert.equal(await mobile.getByLabel('搜索图鉴').inputValue(), '青枝')
  await click(mobile, '管理图鉴')
  await modal(mobile).locator('.menu-row').filter({ hasText: '回收站' }).click()
  await inBox(mobile, '恢复')
  await expectText(modal(mobile), '回收站为空')
  await close(mobile)
  await close(mobile)
  await click(mobile, '管理图鉴')
  if (url !== f.url) assert.equal(await modal(mobile).getByText('备份与恢复').count(), 0)
  await close(mobile)
  console.log('✓ 手机局域网上传、模拟中断、恢复草稿、照片墙跨记录、只在本机提供备份')
  await pc.reload()
  await pc.locator('.machine').waitFor()
  for (const term of ['001', '1', '小星', 'rain123', '春天', '月光', '红枫', '上海']) {
    await pc.getByLabel('搜索图鉴').fill(term)
    assert.equal(await pc.locator('.pick-card').count(), term === '上海' || term === '红枫' ? 2 : 1)
  }
  await pc.getByLabel('搜索图鉴').fill('月光')
  await pc.locator('.match-link').click()
  await expectText(pc.locator('.highlight'), '春天 · 月光')
  await pc.locator('.moment.highlight .tile').last().click()
  await inBox(pc, '移除当前文件')
  await inBox(pc, '移入回收站')
  await expectText(modal(pc), '3 / 3')
  await inBox(pc, '关闭看图')
  await inBox(pc, '返回')
  await click(pc, '管理图鉴')
  await modal(pc).locator('.menu-row').filter({ hasText: '回收站' }).click()
  await inBox(pc, '恢复')
  await expectText(modal(pc), '回收站为空')
  await close(pc)
  await close(pc)
  console.log('✓ 多字段检索、定位命中记录、文件删除与还原')
  await click(pc, '清除搜索')
  await click(pc, 'NO.002 青枝')
  await click(pc, '人物档案')
  await inBox(pc, '合并')
  await modal(pc).locator('button.person-row').first().click()
  await modal(pc).locator('button.person-row').filter({ hasText: '星野' }).click()
  await inBox(pc, '合并档案')
  await inBox(pc, '确认合并')
  await expectText(modal(pc), '3 次集邮 · 5 个文件')
  await snapshot(pc, 'detail-pc')
  await inBox(pc, '返回')
  assert.equal((await f.request('library')).people[0].num, 1)
  await click(pc, '管理图鉴')
  await modal(pc).locator('.menu-row').filter({ hasText: '备份与恢复' }).click()
  await inBox(pc, '创建完整备份')
  await modal(pc).getByText('完整备份已生成', { exact: false }).waitFor()
  await inBox(pc, '校验')
  await modal(pc).getByText('校验通过', { exact: false }).waitFor()
  await inBox(pc, '恢复')
  await inBox(pc, '恢复并切换')
  await home(pc)
  const stale = await fetch(url + '/api/person', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-coser': '1', 'x-coser-library': 'main' },
    body: JSON.stringify({ cn: '旧库请求' }),
  })
  assert.equal(stale.status, 409)
  console.log('✓ 自选合并目标、备份、校验与恢复')
  for (const [w, h] of [
    [320, 640],
    [375, 667],
    [768, 1024],
    [845, 720],
    [1024, 768],
    [1920, 1080],
  ]) {
    await pc.setViewportSize({ width: w, height: h })
    await snapshot(pc, 'size-' + w)
  }
  assert.deepEqual(errors, [])
  console.log('✓ 视口宽度 320 / 375 / 390 / 768 / 845 / 1024 / 1366 / 1920，无横向溢出')
} catch (e) {
  for (const [i, p] of pages.entries())
    if (!p.isClosed()) {
      await p.screenshot({ path: path.join(reports, 'error-' + i + '.png') })
      console.log('Page', i, (await p.locator('body').innerText()).slice(-500))
    }
  console.log(errors)
  throw e
} finally {
  await browser.close()
  await f.close()
}
