# 狼人杀法官网页

线下面杀用的电子法官。手机加入房间、入座，大屏放在桌子中间。中英双语。

现在做好的是：开房、加入、入座、断线重连、大屏同步、15 个板子的发身份和第一夜、法官声音。天亮后的流程（竞选警长、投票、计分）、账号和留言板还没有做。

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
| `npm test` | 房间、发身份和夜里保密的测试 |
| `npm run test:engine` | 结算引擎自己的测试，要几分钟，换新版引擎后才需要跑 |
| `npm run test:e2e` | 用浏览器模拟 12 台手机和一块大屏；第一次先运行 `npx playwright install chromium` |
| `npm run build` | 检查类型并打包 |

## 结构

| 位置 | 内容 |
| --- | --- |
| `src/` | 网页（React、Vite、Tailwind），文字都在 `i18n.tsx` |
| `worker/index.ts` | 接口入口（Cloudflare Workers） |
| `worker/room.ts` | 一个房间一个 Durable Object：连接、密码、保存、12 小时没人用就清掉 |
| `worker/room-state.ts` | 房间规则，以及每台设备能看到什么（`viewFor`） |
| `worker/game.ts` | 一局的流程和计时：看身份、天黑、每个角色行动、天亮 |
| `worker/night.ts` | 轮到谁行动、他能看到什么；引擎和网页之间只在这里转换 |
| `engine/` | 结算引擎 v0.10，胜负和技能规则都在这里 |
| `shared/` | 前后端共用的消息格式、板子资料、夜里每个阶段的名字和秒数（`steps.ts`） |
| `cloudflare.config.ts` | Cloudflare 设置和网址 |

身份保密由服务器保证：浏览器只会收到 `viewFor` 给它的内容。以后加身份和技能，也要从这里过。夜里所有手机的画面布局一样，每个阶段都走满时间，只有自己画面变了的手机才会收到消息。

## 换新版引擎

`engine/` 是从结算引擎原样复制过来的，不要在这里改规则。换新版时，用新的 `src` 和 `tests` 整个替换，再跑 `npm run test:engine` 和 `npm test`。如果新版改了板子或加了夜里的阶段，`npm test` 会指出 `shared/` 里哪里要跟着改。

## 主页和对局是两个网址，一个服务

`werewolf.sg` 是主页（`src/pages/WelcomePage.tsx`，上线前可以在 `/welcome` 看），`judge.werewolf.sg` 是开房和对局。登录一次，两边都有效。

## Google 登录

加了 `GOOGLE_CLIENT_ID` 和 `GOOGLE_CLIENT_SECRET` 这两个 GitHub Secrets 后，下一次部署就会打开登录，开房要先登录，加入不用。没有时登录关闭，谁都能开房。Google 后台的回调网址填 `https://judge.werewolf.sg/api/auth/google/callback`。只向 Google 要名字，不要 email。

## 上线

推到 `main` 后，GitHub Actions 会先测试，再部署到 judge.werewolf.sg。仓库要先有两个 Secrets：`CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID`。没有的话只测试，不部署。

## 图片

`public/art/` 是项目作者自己设计的立绘和背景，只放压缩后的图。角色和图片的对应在 `src/art.ts`，没有图的角色只显示文字。头像由 DiceBear Pixel Art（CC0）在浏览器里画出来。
