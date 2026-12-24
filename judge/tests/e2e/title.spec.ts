import { expect, test } from '@playwright/test';

test('the title on the front page turns up to the mouse, and a tap turns all of it for a moment', async ({ page }) => {
  await page.goto('/welcome');
  const title = page.getByRole('heading', { name: '天黑，请闭眼。' });
  const plain = title.locator('> span').first();
  const turned = async () => Number((await plain.getAttribute('style'))!.match(/([\d.]+)%\)/)![1]);
  const { x, y, width, height } = (await title.boundingBox())!;
  expect(await turned()).toBe(0);
  await title.dispatchEvent('pointermove', { pointerType: 'mouse', clientX: x + width / 2, clientY: y + height / 2 });
  expect(await turned()).toBeCloseTo(50, 0);
  await title.dispatchEvent('pointerout', { pointerType: 'mouse', bubbles: true });
  await expect.poll(turned).toBe(0);
  await title.dispatchEvent('pointerup', { pointerType: 'touch' });
  await expect.poll(turned).toBe(100);
  await expect.poll(turned).toBe(0);
});
