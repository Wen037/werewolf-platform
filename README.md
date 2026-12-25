# 坡の狼人杀 · Werewolf SG

线下面杀用的电子法官：不用真人当法官，手机来发牌、主持、计票。6 到 18 人，每人一部手机，中英双语，免费，不用下载。

An automatic judge for in-person Werewolf games. Phones deal the roles, lead the night and count the votes, so everyone gets to play. 6 to 18 players, Chinese and English, free, nothing to install.

🔗 [werewolf.sg](https://werewolf.sg)（主页 / home） · [judge.werewolf.sg](https://judge.werewolf.sg)（开房 / play）

## 能做什么

- **法官**：录好的中英文语音，夜里有背景音乐；桌上可以放一块大屏
- **板子**：17 副预设板子，也可以自己选人数、狼人和神职
- **玩法**：普通、金宝宝（每人两张牌）、谍影重重（只知道下家的身份）
- **身份保密**：身份只由服务器发给本人的手机，按住才看得到
- **断线重连**：刷新、锁屏、换手机，都能回到原来的座位
- **退回上一步**：白天点错了，房主可以退回重来
- **新手引导**：该点的地方会闪光，可以关掉
- **复盘**：得分、MVP、每晚每天的记录，可以导出
- **测试模式**：一个人也能试玩整局，其他座位由模拟玩家坐
- **留言板**：约局、聊天、报告问题

## 目录

| 位置 | 内容 |
| --- | --- |
| [`judge/`](judge/) | 现在的网站，主页、对局和留言板都在这里。规则、设计和上线说明见 [`judge/README.md`](judge/README.md) |
| [`judge/engine/`](judge/engine/) | 结算引擎：角色、技能、胜负 |
| `client/`、`server/` | 旧的约局网站，2026 年 12 月停用。代码留着，怎么恢复见 [`judge/README.md`](judge/README.md#旧网站) |
| `docs/old-site/` | 旧网站的文档 |

## 在电脑上运行

需要 Node.js 22.18 以上。

```bash
git clone https://github.com/Wen037/werewolf-platform.git
cd werewolf-platform/judge
npm install
npm run dev
```

打开终端里显示的网址。测试用 `npm test` 和 `npm run test:e2e`。

## 用到的技术

React、TypeScript、Vite、Tailwind CSS；服务器是 Cloudflare Workers，每个房间一个 Durable Object，账号和复盘存在 D1。推到 `main` 后，GitHub Actions 测试通过就自动上线。

## License

Apache License 2.0，见 [LICENSE](LICENSE)。
