# 狼人杀法官网页

线下面杀用的电子法官。手机加入房间、入座，大屏放在桌子中间。中英双语。

现在做好的是第一段：开房、加入、入座、断线重连、大屏同步。发身份、夜里流程、投票、计分、账号和留言板还没有做。

## 在电脑上运行

需要 Node.js 22.18 以上。

```bash
cd judge
npm install
npm run dev
```

打开终端里显示的网址。要用手机试，运行 `npm run dev -- --host`，手机和电脑连同一个 Wi-Fi，打开显示的 Network 网址。

| 命令 | 用途 |
| --- | --- |
| `npm test` | 房间规则的测试 |
| `npm run test:e2e` | 用浏览器模拟 12 台手机和一块大屏；第一次先运行 `npx playwright install chromium` |
| `npm run build` | 检查类型并打包 |

## 结构

| 位置 | 内容 |
| --- | --- |
| `src/` | 网页（React、Vite、Tailwind），文字都在 `i18n.tsx` |
| `worker/index.ts` | 接口入口（Cloudflare Workers） |
| `worker/room.ts` | 一个房间一个 Durable Object：连接、密码、保存、12 小时没人用就清掉 |
| `worker/room-state.ts` | 房间规则，以及每台设备能看到什么（`viewFor`） |
| `shared/` | 前后端共用的消息格式和板子资料 |
| `cloudflare.config.ts` | Cloudflare 设置和网址 |

身份保密由服务器保证：浏览器只会收到 `viewFor` 给它的内容。以后加身份和技能，也要从这里过。

## 上线

推到 `main` 后，GitHub Actions 会先测试，再部署到 judge.werewolf.sg。仓库要先有两个 Secrets：`CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID`。没有的话只测试，不部署。

## 图片

仓库是公开的，用 Apache 2.0。只有确定可以公开分发的图片和字体才放进来。
