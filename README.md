# 游戏厅 · Game Arcade

微信小程序「游戏厅」——**24 款小游戏**，横屏运行，纯前端 + 云开发排行榜。无第三方游戏引擎，全部玩法用原生 JavaScript 手写。

> 玩法、计分公式、排行规则都写在 [`docs/`](./docs/README.md) 里，数值以当前代码为准。

## 游戏一览

| 益智 / 解谜 | 消除 / 落块 | 动作 / 射击 | 对弈 / 其他 |
| --- | --- | --- | --- |
| 扫雷、迷宫、推箱子、数独、数字华容道、管道工 | 俄罗斯方块、宝石方块、三消、连连看、泡泡龙 | 星际射击、打砖块、贪吃蛇、跑酷、跳一跳、水果切切、脉冲节拍、弹弓攻城 | 黑白棋、五子棋、星港塔防、数字合成、符文对决 |

24 个游戏全部有独立说明文档：`docs/<game>.md`，索引见 [`docs/README.md`](./docs/README.md)。

## 技术要点

- **纯逻辑引擎与渲染分离**：每个游戏一个 `utils/<game>.js` 引擎，不依赖 `wx.*`、不持有计时器，可单独在 Node 里跑测试；页面只负责把状态画出来、把输入传回去。
- **统一页面骨架**：`pages/arcade/arcade.wxss` 提供难度页 / 对局页 / 结算弹窗的通用样式，各游戏只覆盖主题色，24 个游戏 75 个页面视觉一致。
- **两套通用排行榜**：`utils/scoreRank.js`（分数降序 + 副维度 / 关卡 / 连击 / 层数）与 `utils/arcadeRank.js`（用时升序 + 步数），走云开发数据库，断网自动降级成本机榜。
- **难度页到对局页零配置**：`utils/arcade.js` 是唯一的游戏注册表，难度页与榜页都从它读名字、模式、配色。

## 目录结构

```
app.js / app.json / app.wxss    小程序入口与页面注册（75 个页面）
pages/home/                     首页游戏列表（24 张卡片 + 预览图案）
pages/arcade/                   难度页 / 榜页的共享骨架与工厂
pages/<game>/                   index（难度页）/ game（对局页）/ rank（榜单页）
utils/<game>.js                 每个游戏的纯逻辑引擎
utils/arcade.js                 游戏注册表（名字、模式、配色、入口路径）
utils/scoreRank.js              分数榜通用模块
utils/arcadeRank.js             用时榜通用模块
docs/                           每个游戏一份说明 + 索引
```

## 本地运行

1. 微信开发者工具 → 导入项目 → 选择本目录
2. `project.config.json` 里的 `appid` 换成你自己的小程序 AppID
3. 编译即可；排行榜需要云开发环境，未开通时自动降级为本机榜

## 云端集合

排行榜用云开发数据库，每个榜单模块一张表，需在控制台手动新建，权限「所有用户可读，仅创建者可读写」：

```
bubble_rank  runner_rank  sokoban_rank  match3_rank  shooter_rank
slice_rank   td_rank      pulse_rank    sling_rank   rune_rank
minesweeper_rank  maze_rank  linklink_rank  sudoku_rank  gomoku_rank  pipes_rank
```

俄罗斯方块、宝石方块、贪吃蛇各有自己的榜单模块与集合。
