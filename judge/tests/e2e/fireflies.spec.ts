import { expect, test } from '@playwright/test';

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`the fireflies move, with reduced motion: ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    for (const path of ['/', '/welcome']) {
      await page.goto(path);
      const places = () => page.locator('.firefly').evaluateAll((all) => all.map((e) => e.getBoundingClientRect().x));
      const before = await places();
      expect(before).toHaveLength(20);
      await expect.poll(async () => (await places()).filter((x, i) => Math.abs(x - before[i]!) > 5).length).toBeGreaterThan(5);
    }
  });
}
