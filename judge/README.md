# 狼人杀法官网页

线下面杀用的电子法官。手机加入房间、入座，大屏放在桌子中间。中英双语。

现在做好的是：开房、加入、入座、断线重连、大屏同步、15 个板子和自定义板子、法官声音。留言板也做好了，要开了登录才能发帖。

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
| `src/feedback.tsx` | 所有画面共用的操作反馈：提交中、已确定、已取消。按钮样式在 `index.css`，要先问一次的事用 `ui.tsx` 的 `Confirm` |
| `worker/index.ts` | 接口入口（Cloudflare Workers） |
| `worker/room.ts` | 一个房间一个 Durable Object：连接、密码、保存、开房 3 小时后解散，正在打的局先打完；没开局又没人连着的房间 15 分钟就解散 |
| `src/useRoom.ts` | 手机和大屏的连接：自动重连、确认、补发 |
| `worker/room-state.ts` | 房间规则，以及每台设备能看到什么（`viewFor`） |
| `worker/game.ts` | 一局的流程和计时：看身份、天黑、每个角色行动、天亮 |
| `worker/night.ts` | 轮到谁行动、他能看到什么；引擎和网页之间只在这里转换 |
| `worker/test-room.ts` | 测试房间：模拟玩家、切换座位、跳到下一步 |
| `engine/` | 结算引擎 v0.13，胜负和技能规则都在这里 |
| `shared/` | 前后端共用的消息格式、板子资料、夜里每个阶段的名字和秒数（`steps.ts`） |
| `scripts/voice/`、`public/voice/` | 法官的录音和录音脚本 |
| `cloudflare.config.ts` | Cloudflare 设置和网址 |

身份保密由服务器保证：浏览器只会收到 `viewFor` 给它的内容。以后加身份和技能，也要从这里过。夜里所有手机的座位位置一样，中间是圆钟、提示和技能。「确定」在最下面一排座位之间，要不要放由这一步决定，所以要么每台手机都有，要么都没有。例外是用户要求的：狼人打的字留在狼人自己手机中间直到天亮，打字框只有能打字的人有，被转化的提示在天亮后、上警前用小字显示 10 秒，以后和带刀的提示一样只在按住看身份时出现。必须用的技能没人选、由系统随机代选时（`worker/chance.ts`），天亮后同一个 10 秒里只告诉操作者本人；有这种角色的板子每次都留这 10 秒，不管有没有随机过，觉醒石像鬼当夜就能看到。操作后的图标只出现在本人手机上，到阶段结束就收起，每个阶段都走满时间，只有自己画面变了的手机才会收到消息。

## 法官的录音

法官说的话都提前录好，放在 `public/voice/`，每台设备听到的声音一样。中文是 Kokoro v1.1-zh 的 `zm_033`，英文是 Kokoro v1.0 的 `bm_george`，两个模型都是 Apache 2.0 授权。

- 号码不同的句子会切开录，一段最多一个号码，播放时再接起来（`src/voice-clips.ts`）。文件名由文字算出来，所以改了台词不会放出旧录音。
- `src/speaker.ts` 负责播放。没有录音、或者 3 秒没下载好，就用设备自带的朗读声音。
- 白天念完一句，放声音的设备就告诉服务器（`said`）：公布的消息马上翻页，倒数从这时开始，中间不空等。没有声音时照 `worker/game.ts` 里的固定时长走。
- `scripts/voice/lines.ts` 列出法官会说的每一句。加了新的阶段或公布的事，类型检查会提醒在这里补上。

改了台词以后要补录，否则 `npm test` 不通过。想晚点一起录，就先把整句写进 `scripts/voice/pending.ts`，这句暂时用设备自带的声音念，录好后从名单里删掉。不录也要跑下面第一行，它会删掉没用的旧录音。补录：

```bash
node scripts/voice/list.mjs > missing.json   # 列出缺的，删掉没用的
python scripts/voice/record.py missing.json <模型文件夹>
```

要下载的模型和要装的东西写在 `record.py` 开头。每句会换几种念法，留下两套语音识别都听得最清楚的一次。录完会列出可能念得不清楚的句子，请听一遍。

一副板子有两个预言家时，法官念「预言家 2 号，请睁眼」，号码单独录，前后停一下，念得慢一点、响一点。

## 防捣乱

- **开房**：每个网络每分钟最多 10 间，在 `cloudflare.config.ts`。房号只有 9000 个，不限的话会被占光。没人用的房间 15 分钟后收回房号，在 `worker/lifetime.ts`。
- **密码**：每个网络每分钟最多错 10 次，在 `worker/room.ts`。
- **连接**：连上房间不用密码，所以不表明身份的连接最多留 20 个，多了就断开最早的，不会把玩家挤在外面。
- **名额**：一个房间最多 40 人。满了再有人来，就请走最早的旁观者，先请不在线的；房主和有座位的人不会被挤掉。
- **同一个人**：最多同时开 4 个网页，再开就断开最旧的，否则一个人就能占满连接，别人掉线后回不来。
- **踢到观战**：开局前，房主点有人的座位，可以把那个人移到观战，20 秒后才能再坐下（`shared/protocol.ts` 的 `BENCH_SECONDS`）。由服务器计时，刷新没有用；离开再加入，靠登录账号或同一个名字认出来，没登录又换了名字就认不出。模拟玩家被踢就直接离开房间。
- **旁观**：没有座位的人只收到公开信息，也不能当法官的声音，否则能让一局提早往下走。
- **消息**：一条连接 10 秒内最多发 60 条消息，超过就断开。消息也算进 Cloudflare 每天的免费额度，后台的规则看不到它们。
- **每个网络的请求数**：不在代码里，在 Cloudflare 后台的 Security rules 里设（免费版只有一条限速规则）。它在 Worker 之前拦，拦下的不会进到 Worker。门槛要放得下 12 个人共用一个 Wi-Fi。
- **技能**：玩家发来的技能名不能是引擎的流程操作（例如 `next`），否则谁都能跳过一个阶段。

安全响应头在 `public/_headers`，只对部署后的网页有效，`npm run dev` 看不到；用 `npm run build` 加 `npx vite preview` 可以在本地试。以后网页要加载别的网站的脚本、字体或图片，要先加进那里的 `Content-Security-Policy`，否则浏览器会拦下。Cloudflare 会自己在网页里加访问统计脚本（Web Analytics），所以那里也放行了它的两个地址。

发现漏洞的人从 `/.well-known/security.txt` 找到联系邮箱，内容在 `worker/security-txt.ts`。到期日总是从当天往后算 180 天，不会过期；邮箱不用了要记得改。

## 断线重连

- **回来**：每台设备的凭证存在浏览器里，刷新、重开网页都回到原座位。亮屏、切回网页或网络恢复时马上重连。
- **补发**：每次操作都带编号和当时的阶段（`GameView.at`）。服务器没确认的，重连后再发一次。同一编号只算一次；阶段已经过去就作废，手机提示「没有算上」，已经结算的不会改。
- **离线**：设备 25 秒没有动静就算离线。夜里谁都看不到离线状态，否则轮到谁才亮屏，就等于亮了身份。离线不影响倒计时，也不会判 DQ。
- **声音断了**：夜里当前阶段照常走满，然后停下来等声音。任何一台手机都可以改放声音，或者选择不等。停不停只看声音，跟玩家无关。
- **换手机**：新手机加入后申请原来的座位，房主当面确认；房主换手机由两位玩家确认。名字可以随便写，所以确认时会写明两边是不是同一个登录账号。旧手机还连着时不能换，夜里不处理。换好后旧手机失效。
- **重新部署**：房间存在 Durable Object 里，对局会接着走。给房间加字段时尽量用可选字段；升 `STATE_VERSION` 会关掉所有正在玩的房间。

## 测试模式

主页点「测试模式」，或打开 `/test`，一个人就能试玩：

- 空位由模拟玩家（Bot）坐满，身份随机发，也可以随时重新发。
- 上面一排写着每个座位的身份，点谁就看到谁的手机，并替他操作。金色边框是正在行动的人。
- 结果按测试者点的操作结算。他用一只狼投票，其他狼跟着投；没人投刀时，这一步结束后模拟狼队才随机刀一人；狼队都出局后，单独行动的狼也一样。其他会影响生死的技能，模拟玩家不用，只会随机查验、模仿，或用规则要求必须用的技能。
- 白天模拟玩家随机上警、投票；测试者投过票的那一轮，他们跟着投。
- 顶部的「记录」列出每个技能是测试者点的还是模拟的。
- 「下一步」不用等倒计时；「开大屏」会在新标签页打开大屏。

是不是测试房间，只在开房时由服务器决定，以后改不了。测试房间里只有房主能看到所有身份，别人不能作为玩家加入；普通房间会拒绝所有测试操作。流程有改动时，要在 `worker/test-room.ts` 里补上模拟玩家怎么做。

## 自定义板子

选板子时第一个就是「自定义板子」：6 到 18 人，自己选几个狼、什么狼、什么神，剩下的都是平民。

- 板子的内容就写在它的 id 里，例如 `custom:wolf3-seer1-villager4`，所以房间、复盘和数据库不用多存东西。读写都在 `shared/boards.ts`，交给引擎前在 `worker/board.ts` 转换。
- 不能玩的搭配（`boardProblem`）页面会说原因，服务器也会拒绝。
- 没写的规则由引擎按人数决定，例如女巫能不能自救。
- `tests/custom-boards.ts` 配出一批板子，每个角色都至少出现一次，测试会把它们从头打到尾。
- 可以选的角色来自 `roles.json`，加了新角色就会出现在这里。

## 板子说明

选板子时每副右上角、等人时画面下面，都有「板子说明」：板子介绍、怎么赢、每个角色的技能和细节。文字在 `src/guide-text.ts`，以 `engine/` 的实际规则为准，引擎改了规则要跟着改。只跟某个角色同场才有用的句子，写上那个角色，别的板子就不会出现。

## 换新版引擎

`engine/` 是从结算引擎原样复制过来的，不要在这里改规则。换新版时，用新的 `src` 和 `tests` 整个替换，再跑 `npm run test:engine` 和 `npm test`。如果新版改了板子或加了夜里的阶段，`npm test` 会指出 `shared/` 里哪里要跟着改。

## 主页和对局是两个网址，一个服务

`werewolf.sg` 是主页（`src/pages/WelcomePage.tsx`，上线前可以在 `/welcome` 看），`judge.werewolf.sg` 是开房和对局。登录一次，两边都有效。

## 旧网站

旧网站（`client/` 和 `server/`）2026 年 12 月停用，代码、数据库和图片都保留。要恢复：

1. 主页：删掉 `cloudflare.config.ts` 里的 `triggers` 再部署，并在 Cloudflare 后台确认 Worker `werewolf-judge` 的两条路由 `werewolf.sg/*`、`www.werewolf.sg/*` 已经没有了。这两个域名仍然绑在 Cloudflare Pages 项目 `werewolf-platform` 上，路由一去掉就回到旧主页。DNS 没有改过。
2. 后端：在 GitHub Actions 运行「Old site」，选 `start`，它会重新部署 Fly.io 的 `werewolf-sg-api`（新加坡，1 台，512 MB）。密钥还留在 Fly.io 上。

## 夜里的背景音乐

在放法官声音的那台设备上，天黑响、天亮淡出，全程不停，免得安静下来听出谁在动。法官说话时降到一半。

在「法官声音」里选用哪一首，也可以用自己的文件。自带的在 `public/music/`，都是 CC0，不要求署名：

- `vampire.mp3`（默认）：TAD，[Vampire's Piano](https://opengameart.org/content/vampires-piano)
- `tension.mp3`：Loyalty Freak Music，[Tension](https://opengameart.org/content/tension)
- `forest.mp3`：The Cynic Project，[Dark Forest Theme](https://opengameart.org/content/dark-forest-theme)
- `carol.mp3`：Bobjt，[Carol of Bells - Sinister](https://opengameart.org/content/carol-of-bells-sinister)

自己的文件只存在那台设备的浏览器里（IndexedDB），不上传，也不发给别的玩家。`src/music-file.ts` 去掉头尾的空白、把头尾接成循环、把音量调到差不多大，`src/music.ts` 负责播放。仓库里只放有公开使用授权的音乐。

## 数据库

账号、对局记录和留言板都存在 Cloudflare D1 的 `werewolf-judge` 里，表在 `migrations/`。部署时先自动建库、补上新的表，再更新网页；已经上线的文件不要改，要改表就加一个新文件。进行中的房间不进数据库，存在各自的 Durable Object 里。

在自己电脑上试登录，先随便定一个 UUID 当 `D1_ID`，跑 `npx cf d1 migrations apply $D1_ID --local`，再带着 `D1_ID` 和两个 Google 密钥跑 `npm run dev`。

## 留言板

`/board` 是列表，`/board/:id` 是帖子，接口在 `worker/posts.ts`，读写数据库在 `worker/post-store.ts`。谁都能看，发帖、留言、点赞要登录。

- **楼层**：帖子是 1 楼，每条留言往下排一楼，楼里可以互相回复。删掉的楼号不再用。
- **删除**：自己删自己的，贴主还能删自己帖子里别人的楼和回复，管理员能删任何人的。删一楼，楼里的回复一起删，`deleted_at` 相同。只是不再显示，数据还在，把 `deleted_at` 改回空就能恢复。
- **管理员**：把 `accounts.is_admin` 改成 1。只有管理员能改玩家的名字，点自己的头像，再点「管理玩家」（`/players`）。禁言：把 `banned_at` 填上时间。
- **管理员记录**：管理员改名、删别人的帖子或楼，还有每次登录，都记在 `admin_actions`（谁、什么时候、对谁，改名还有旧名字）。满一年的记录，在有人登录时删掉（`worker/account-store.ts` 的 `ADMIN_ACTION_DAYS`）。管理员新登录时，会发邮件到这个账号自己的邮箱。查最近的：`SELECT * FROM admin_actions ORDER BY id DESC LIMIT 50`。
- **附上对局**：只能附自己打过的局，附上后谁都能看那局的复盘。
- **对局中也能发**：靠大家自觉不漏身份。以前拦人用的 `players_in_game` 表已经没有代码在用。
- **限制**：每人每小时 10 帖、每分钟 6 条留言，每帖最多 500 条留言。

## 导出复盘

复盘页下面可以导出 txt 版和网页版，用当时选的语言。文件在浏览器里做（`src/review-file.ts`、`src/SaveReview.tsx`），服务器不参与。网页版是一个 HTML 文件，头像都在里面，没有网络也能打开；玩家的名字是自己填的，写进去之前都要经过 `esc`。微信自带的浏览器不能保存文件，所以在微信里只提示用浏览器打开。

## 登录

登录页是 `/sign-in`，有两种方式，哪种的密钥先加进 GitHub Secrets，下一次部署就先开哪种。只有留言板发帖、留言和点赞要登录，开房、测试模式、加入和看复盘都不用。两种都没有时，留言板只能看。

- **Google**：`GOOGLE_CLIENT_ID` 和 `GOOGLE_CLIENT_SECRET`。Google 后台的回调网址填 `https://judge.werewolf.sg/api/auth/google/callback`。
- **邮箱**：`RESEND_API_KEY`。用 [Resend](https://resend.com) 发信，要先在那里验证 `werewolf.sg` 这个域名，发件人是 `login@werewolf.sg`。免费版每天 100 封。
- **人机验证**（可选）：`TURNSTILE_SITE_KEY` 和 `TURNSTILE_SECRET_KEY`，在 Cloudflare 后台的 Turnstile 里建，网域填 `werewolf.sg`。两个都有时，要登录码先过人机验证（`worker/human.ts`），验证服务连不上就不发，Google 登录不受影响。

邮箱登录不用密码：填邮箱，收 6 位登录码，第一次用就自动注册。登录码 10 分钟内有效，只能在当初填邮箱的浏览器里用，错 5 次作废。同一个邮箱每 60 秒只能发一次（`shared/protocol.ts` 的 `CODE_WAIT_SECONDS`），服务器会挡，按钮也会倒数。每个邮箱和每个网络每小时、每天能发多少次，在 `worker/email-codes.ts` 的 `LIMITS`。全站一天的总数在同一个文件的 `SITE_DAY`：到 40 封发邮件提醒管理员（每天最多一次），到 60 封不再发给没注册过的邮箱，到 90 封全部停。

**名字**在注册时取一次，记在 `accounts.named`，之后自己不能改，头像可以。登录的人开房、加入都用账号的名字。点自己的头像可以退出登录，或者「退出所有设备」。登录管 90 天，管理员只管 7 天（`worker/account-store.ts`）。

**同一个邮箱两种方式都用，是同一个账号。** 只有 Google 能担保的地址（Gmail 和 Google Workspace）才会合并。用别的邮箱注册的 Google 账号，会和邮箱登录分成两个账号，因为那个地址可能已经换了主人。邮箱不会显示给任何人。

**头像**：用 Google 登录的默认用 Google 头像，邮箱注册的随机给一张角色图（不拿邮箱去别的网站查头像），保存过资料以后再登录不会盖掉自己选的。都可以换成角色图、自己上传的图或随机像素脸。头像在代码里是一小段文字（`shared/avatar.ts`），不存网址。上传的图先在浏览器里打开，人自己拖动、放大缩小（70% 到 130%），圆框里的部分裁成 256×256 的 JPEG（`src/crop.ts`、`src/PictureCrop.tsx`），原图多大都可以，再存进 D1 的 `pictures` 表，每个账号每天最多 10 张。没登录的人可以选角色图，不能上传。

## 上线

推到 `main` 后，GitHub Actions 会先测试，再部署到 judge.werewolf.sg 和 werewolf.sg。仓库要先有两个 Secrets：`CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID`。没有的话只测试，不部署。

外部代码的几条规矩：GitHub Actions 写死完整的 commit 编号，不写 `@v4`，因为标签能被改指向别的代码；打包那一步只知道每个密钥有没有，拿不到内容；`.npmrc` 让 npm（11 以上）只装发布满 7 天的版本，急着装安全修复就加 `--min-release-age=0`。

## 图片

`public/art/` 是项目作者自己设计的立绘和背景，只放压缩后的图。角色和图片的对应在 `src/art.ts`，没有图的角色只显示文字。头像由 DiceBear Pixel Art（CC0）在浏览器里画出来。
