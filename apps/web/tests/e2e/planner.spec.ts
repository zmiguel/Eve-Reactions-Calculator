import { SEED_PILOT_TWO, devLogin, expect, freshContext, gotoHydrated, test } from './fixtures';

test('planner: adding a target shows the plan', async ({ page }) => {
	await gotoHydrated(page, '/planner');
	await expect(page.locator('[data-results]')).toHaveCount(0);

	await page.getByRole('button', { name: '+ Add target' }).click();
	await expect(page.getByRole('list', { name: 'Targets' }).getByRole('listitem')).toHaveCount(1);

	const results = page.locator('[data-results]');
	await expect(results.getByRole('heading', { name: 'Reactions to run' })).toBeVisible();
	await expect(results.locator('[data-plan-reaction]').first()).toBeVisible();
	await expect(results.getByText('Shopping list per cycle', { exact: true })).toBeVisible();
	await expect(results.getByRole('button', { name: 'Copy multibuy' }).first()).toBeVisible();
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
		await otherPage.getByRole('button', { name }).click();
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
