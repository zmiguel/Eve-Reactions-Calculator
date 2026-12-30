import { SEED_PILOT_TWO, devLogin, expect, freshContext, gotoHydrated, test } from './fixtures';

test('planner: adding a target shows the plan', async ({ page }) => {
	await gotoHydrated(page, '/planner');
	await expect(page.locator('[data-results]')).toHaveCount(0);

	await page.getByRole('button', { name: '+ Add target' }).click();
	await expect(page.getByRole('list', { name: 'Targets' }).getByRole('listitem')).toHaveCount(1);

	const results = page.locator('[data-results]');
	await expect(results.getByRole('heading', { name: 'Reactions to run' })).toBeVisible();
	await expect(results.locator('[data-plan-reaction]').first()).toBeVisible();
	await expect(results.getByRole('heading', { name: 'Shopping list per cycle' })).toBeVisible();
	await expect(results.getByRole('button', { name: 'Copy multibuy' }).first()).toBeVisible();
});

test('planner: a slot of many jobs shows all of them, and a focused list never scrolls the page', async ({
	page
}) => {
	await page.addInitScript(() => {
		const targets = [46205, 46206, 46207, 46209].map((blueprintTypeId) => ({
			blueprintTypeId,
			lines: 1,
			quantity: 20_000
		}));
		const state = {
			v: 1,
			slots: 60,
			cycleDays: null,
			targets,
			buy: [],
			stockText: '',
			formulasText: '',
			slotSharing: 'always'
		};
		localStorage.setItem('planner:plans:v1', JSON.stringify([{ id: 'p1', name: 'Plan 1', state }]));
	});
	await page.setViewportSize({ width: 1440, height: 700 });
	await gotoHydrated(page, '/planner');
	const slots = page.locator('[data-shared-slots]');
	await expect(slots).toBeVisible();
	const fit = await slots.locator('ol').evaluate((list) => {
		const end = list.getBoundingClientRect().right;
		const steps = [...list.querySelectorAll('li')].map((li) => [...li.querySelectorAll('[data-step]')]);
		return {
			most: Math.max(...steps.map((s) => s.length)),
			cut: steps.flat().filter((s) => s.getBoundingClientRect().right > end).length,
			page: document.documentElement.scrollWidth - window.innerWidth
		};
	});
	expect(fit.most).toBeGreaterThan(3);
	expect(fit.cut).toBe(0);
	expect(fit.page).toBeLessThanOrEqual(0);

	// The browser gives the button its focus back when the window does: that must not move the page.
	const list = page.getByRole('button', { name: 'Several cycles' });
	await list.click();
	await slots.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
	const before = await page.evaluate(() => window.scrollY);
	expect(before).toBeGreaterThan(0);
	await list.evaluate((el: HTMLElement) => {
		el.blur();
		el.focus({ preventScroll: true });
	});
	await page.waitForTimeout(200);
	expect(await page.evaluate(() => window.scrollY)).toBe(before);
});

test('planner: an anonymous visitor has no My inventory switch', async ({ page }) => {
	await gotoHydrated(page, '/planner');
	// The pasted lists are the only stock source (their fields sit in collapsed sections).
	await expect(page.getByLabel('Stock', { exact: true })).toBeAttached();
	await expect(page.getByLabel('Owned formulas', { exact: true })).toBeAttached();
	await expect(page.getByRole('button', { name: 'My inventory' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Pasted lists' })).toHaveCount(0);
	await expect(page.locator('[data-inventory-summary]')).toHaveCount(0);
});

test('planner: a plan saved to the account opens in another browser', async ({ page, browser, baseURL }) => {
	await devLogin(page, SEED_PILOT_TWO, '/planner');
	const status = page.locator('[data-plan-status]');
	// A name no earlier run used: the e2e server may be reused.
	const name = `Fuel ${Date.now()}`;
	await page.getByRole('button', { name: '+ New plan' }).click();
	await page.getByLabel('Plan name').fill(name);
	await page.getByLabel('Slots', { exact: true }).fill('33');
	await page.getByLabel('Slots', { exact: true }).blur();
	await expect(status).toHaveText('Saved in this browser');
	await page.getByRole('button', { name: 'Save to account' }).click();
	await expect(status).toHaveText('Saved to your account');

	const other = await freshContext(browser, baseURL);
	try {
		const otherPage = await other.newPage();
		await devLogin(otherPage, SEED_PILOT_TWO, '/planner');
		// The account's only plan is open; next to plans an earlier run left behind it is one of a switch.
		await expect(otherPage.getByRole('group', { name: 'Open plan' })).toContainText(name);
		const choice = otherPage.getByRole('button', { name });
		if (await choice.isVisible()) await choice.click();
		await expect(otherPage.getByLabel('Slots', { exact: true })).toHaveValue('33');
		await otherPage.getByLabel('Slots', { exact: true }).fill('44');
		await otherPage.getByLabel('Slots', { exact: true }).blur();
		await expect(otherPage.locator('[data-plan-status]')).toHaveText('Saved to your account');
	} finally {
		await other.close();
	}

	// The first browser still shows the older version: its edit must not replace the other one's.
	await page.getByLabel('Slots', { exact: true }).fill('55');
	await page.getByLabel('Slots', { exact: true }).blur();
	await expect(page.locator('[data-plan-conflict]')).toBeVisible();
	await page.getByRole('button', { name: 'Use the saved version' }).click();
	await expect(page.getByLabel('Slots', { exact: true })).toHaveValue('44');

	page.on('dialog', (dialog) => dialog.accept());
	await page.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(page.getByRole('button', { name })).toHaveCount(0);
	await page.reload();
	await expect(page.getByRole('button', { name })).toHaveCount(0);
});
