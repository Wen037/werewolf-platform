import { expect, test, type Page } from '@playwright/test';
import type { Comment, PostPage } from '../../shared/posts.ts';

const post = { id: 1, name: '阿坤', avatar: 'a', category: 'chat', title: '同守同救算奶死吗？', body: '桌上吵了十分钟。', likes: 2, liked: false, comments: 0, at: 0, mine: false, canDelete: false };

/** The real server needs a database and Google, so this answers in its place. */
async function server(page: Page, { signedIn = true } = {}) {
  const comments: Comment[] = [];
  const sent: unknown[] = [];
  await page.route('**/api/me', (r) => r.fulfill({ json: { signIn: true, account: signedIn ? { name: '小满', avatar: 'b' } : null } }));
  await page.route('**/api/my-games', (r) => r.fulfill({ json: [] }));
  await page.route(/\/api\/posts/, async (r) => {
    const { pathname } = new URL(r.request().url());
    const body = r.request().postDataJSON();
    if (body) sent.push(body);
    if (pathname.endsWith('/comments')) {
      comments.push({ id: 5 + comments.length, name: '小满', avatar: 'b', body: body.body, likes: 0, liked: false, at: Date.now(), mine: true, canDelete: true, op: false, played: null, floor: 2, top: body.replyTo === null, to: null });
      return r.fulfill({ json: { id: 5 } });
    }
    if (pathname.endsWith('/like')) return r.fulfill({ status: 429, json: { error: 'tooFast' } });
    if (pathname === '/api/posts') return r.fulfill({ json: body ? { id: 2 } : { posts: [post], more: false } });
    return r.fulfill({ json: { post: { ...post, game: null, played: null }, comments } as PostPage });
  });
  return sent;
}

test('writes a post and a reply', async ({ page }) => {
  const sent = await server(page);
  await page.goto('/');
  await page.getByRole('link', { name: '留言板' }).click();
  await page.getByRole('button', { name: '我要发帖' }).click();
  await page.getByRole('button', { name: '发帖', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('先写标题再发');
  await page.getByLabel('标题').fill('新帖');
  await page.getByRole('button', { name: '发帖', exact: true }).click();
  await expect(page.getByText('已发出 ✓')).toBeVisible();

  await page.getByRole('link', { name: post.title }).click();
  await page.getByLabel('写留言').fill('也这么判');
  await page.getByRole('button', { name: '留言', exact: true }).click();
  await expect(page.getByRole('article')).toContainText('也这么判');
  expect(sent).toEqual([{ category: 'chat', title: '新帖', body: '', game: null }, { body: '也这么判', replyTo: null }]);
});

test('the writer of a post answers inside a floor, and removes someone else’s floor', async ({ page }) => {
  await server(page);
  const said = { id: 5, name: '阿坤', avatar: 'a', body: '约在哪？', likes: 0, liked: false, at: 0, mine: false, canDelete: true, op: false, played: null, floor: 2, top: true, to: null };
  let comments: Comment[] = [said, { ...said, id: 6, body: '不去了', floor: 4 }];
  const sent: unknown[] = [];
  await page.route('**/api/posts/1', (r) => r.fulfill({ json: { post: { ...post, mine: true, canDelete: true, game: null, played: null }, comments } as PostPage }));
  await page.route('**/api/posts/1/comments', (r) => {
    sent.push(r.request().postDataJSON());
    comments = [said, { ...said, id: 7, name: '小满', body: '老地方', op: true, mine: true, top: false }, comments[1]!];
    return r.fulfill({ json: { id: 7 } });
  });
  await page.route('**/api/comments/6', (r) => {
    comments = comments.filter((c) => c.id !== 6);
    return r.fulfill({ json: {} });
  });
  await page.goto('/board/1');
  const floor = page.getByRole('article', { name: '2 楼' });
  await floor.getByRole('button', { name: '回复' }).click();
  await floor.getByLabel('回复 阿坤').fill('老地方');
  await floor.getByRole('button', { name: '留言', exact: true }).click();
  await expect(floor.getByRole('listitem')).toContainText('老地方');
  await expect(floor.getByRole('textbox')).toHaveCount(0);
  expect(sent).toEqual([{ body: '老地方', replyTo: 5 }]);

  await page.getByRole('article', { name: '4 楼' }).getByRole('button', { name: '删除' }).click();
  await expect(page.getByRole('dialog')).toContainText('删除 4 楼？');
  await page.getByRole('dialog').getByRole('button', { name: '删除' }).click();
  await expect(page.getByText('已删除 ✓')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(1);

  await page.getByRole('link', { name: '我要发帖' }).click();
  await expect(page.getByLabel('标题')).toBeVisible();
});

test('keeps an unsent post through a reload, and starts with the game it came from', async ({ page }) => {
  const sent = await server(page);
  await page.route('**/api/my-games', (r) => r.fulfill({ json: [{ id: 'g1', code: '123456', board: 'x', endedAt: 0 }] }));
  await page.goto('/board?game=g1');
  await page.getByLabel('标题').fill('没发完');
  await page.reload();
  await expect(page.getByLabel('标题')).toHaveValue('没发完');
  await expect(page.getByRole('combobox')).toHaveValue('g1');
  await page.getByRole('button', { name: '发帖', exact: true }).click();
  await expect(page.getByText('已发出 ✓')).toBeVisible();
  expect(sent).toEqual([{ category: 'chat', title: '没发完', body: '', game: 'g1' }]);
  await page.reload();
  await expect(page.getByRole('button', { name: '我要发帖' })).toBeVisible();
  await expect(page.getByLabel('标题')).toHaveCount(0);
});

test('goes back to the same place in a long list', async ({ page }) => {
  await server(page);
  await page.route(/\/api\/posts(\?.*)?$/, (r) => {
    const first = r.request().url().includes('after=') ? 80 : 100;
    return r.fulfill({ json: { posts: Array.from({ length: 20 }, (_, i) => ({ ...post, id: first - i, title: `第 ${first - i} 帖` })), more: true } });
  });
  await page.goto('/board');
  await page.getByRole('button', { name: '看更多' }).click();
  await page.getByRole('link', { name: '第 65 帖' }).click();
  await expect(page.getByRole('heading', { name: post.title })).toBeInViewport();
  await page.goBack();
  await expect(page.getByRole('link', { name: '第 65 帖' })).toBeInViewport();
});

test('says so when it cannot tell who is signed in', async ({ page }) => {
  await server(page);
  await page.route('**/api/me', (r) => r.abort());
  await page.goto('/board');
  await page.getByRole('button', { name: '我要发帖' }).click();
  await expect(page.getByRole('alert')).toContainText('连不上');
  await page.unroute('**/api/me');
  await page.route('**/api/me', (r) => r.fulfill({ json: { signIn: true, account: { name: '小满', avatar: 'b' } } }));
  await page.getByRole('button', { name: '再试一次' }).click();
  await expect(page.getByLabel('标题')).toBeVisible();
});

test('a bug report starts from its own category', async ({ page }) => {
  const sent = await server(page);
  await page.goto('/board');
  await expect(page.getByRole('group', { name: '分类' }).getByRole('button')).toHaveText(['全部', '约狼', '闲聊', 'Bug 反馈']);
  await page.getByRole('button', { name: 'Bug 反馈' }).click();
  await page.getByRole('button', { name: '我要发帖' }).click();
  await expect(page.getByPlaceholder(/在哪一页/)).toBeVisible();
  await page.getByLabel('标题').fill('按钮没反应');
  await page.getByRole('button', { name: '发帖', exact: true }).click();
  await expect(page.getByText('已发出 ✓')).toBeVisible();
  expect(sent).toEqual([{ category: 'bug', title: '按钮没反应', body: '', game: null }]);
});

test('takes a like back and says why when the server refuses it', async ({ page }) => {
  await server(page);
  await page.goto('/board');
  await page.getByRole('button', { name: '赞 2' }).click();
  await expect(page.getByText('发得太快了')).toBeVisible();
  await expect(page.getByRole('button', { name: '赞 2' })).toBeVisible();
});

test('is read-only without a sign-in', async ({ page }) => {
  await server(page, { signedIn: false });
  await page.goto('/board');
  await page.getByRole('button', { name: '我要发帖' }).click();
  await expect(page.getByText('发帖、留言和点赞要登录')).toBeVisible();
  await page.goto('/board/1');
  await expect(page.getByRole('link', { name: '登录或注册' })).toHaveAttribute('href', /to=.*%2Fboard%2F1/);
  await expect(page.getByLabel('写留言')).toHaveCount(0);
});
