# Renomio 设计渲染核对

- 结果：**通过（几何 ≤2px，行卡宽度按可视区，规则卡高度随规则数）**
- 生成：`npm run design:render` · 2026-12-25 17:10（本地时间，脚本产物；未重跑即过期）
- 基准：设计 HTML 在同一浏览器、同一视口渲染后的实际矩形与底色（先应用 `design/design-baseline.json` 里的已批准偏离）

| 皮肤 | 元素 | 应用（x,y w×h 底色 圆角） | 设计稿 |
|---|---|---|---|
| hig | title | 0,0 1500x47 rgba(248, 248, 250, 0.86) r=0px | 0,1 1500x47 rgba(248, 248, 250, 0.86) r=0px |
| hig | command | 0,47 1500x54 rgba(248, 248, 250, 0.9) r=0px | 0,48 1500x54 rgba(248, 248, 250, 0.9) r=0px |
| hig | scope | 0,101 1500x41 rgb(245, 245, 247) r=0px | 0,102 1500x41 rgb(245, 245, 247) r=0px |
| hig | main | 8,150 1160x652 rgb(255, 255, 255) r=14px | 0,143 1168x666 rgba(0, 0, 0, 0) r=0px |
| hig | listHead | 9,151 1158x44 rgba(0, 0, 0, 0) r=0px | 8,151 1160x44 rgba(0, 0, 0, 0) r=0px |
| hig | table | 9,195 1158x442 rgba(0, 0, 0, 0) r=0px | 8,195 1160x442 rgba(0, 0, 0, 0) r=0px |
| hig | thead | 9,195 1158x31 rgb(255, 255, 255) r=0px | 8,195 1160x31 rgba(0, 0, 0, 0) r=0px |
| hig | row | 17,226 1142x42 rgb(237, 241, 255) r=8px | 16,226 1136x42 rgba(0, 0, 0, 0) r=8px |
| hig | rules | 1180,150 312x142 rgb(248, 248, 250) r=14px | 1180,151 312x328 rgb(248, 248, 250) r=14px |
| hig | inspector | 9,637 1158x164 rgb(251, 251, 253) r=0px | 8,637 1160x164 rgb(251, 251, 253) r=0px |
| hig | actionbar | 0,810 1500x52 rgba(248, 248, 250, 0.93) r=0px | 0,809 1500x52 rgba(248, 248, 250, 0.93) r=0px |
| fluent | title | 0,0 1500x38 rgb(243, 243, 243) r=0px | 0,1 1500x38 rgb(243, 243, 243) r=0px |
| fluent | command | 0,38 1500x53 rgb(251, 251, 251) r=0px | 0,39 1500x53 rgb(251, 251, 251) r=0px |
| fluent | scope | 0,91 1500x39 rgb(247, 247, 247) r=0px | 0,92 1500x39 rgb(247, 247, 247) r=0px |
| fluent | main | 0,130 1176x680 rgb(255, 255, 255) r=0px | 0,131 1176x678 rgba(0, 0, 0, 0) r=0px |
| fluent | listHead | 0,130 1176x44 rgb(255, 255, 255) r=0px | 0,131 1176x44 rgba(0, 0, 0, 0) r=0px |
| fluent | table | 0,174 1176x472 rgba(0, 0, 0, 0) r=0px | 0,175 1176x470 rgba(0, 0, 0, 0) r=0px |
| fluent | thead | 0,174 1176x31 rgba(0, 0, 0, 0) r=0px | 0,175 1176x31 rgba(0, 0, 0, 0) r=0px |
| fluent | row | 9,205 1158x39 rgb(237, 241, 255) r=4px | 8,206 1152x39 rgba(0, 0, 0, 0) r=4px |
| fluent | rules | 1180,130 320x680 rgb(250, 250, 250) r=0px | 1180,131 320x326 rgb(250, 250, 250) r=0px |
| fluent | inspector | 0,646 1176x164 rgb(255, 255, 255) r=0px | 0,645 1176x164 rgb(255, 255, 255) r=0px |
| fluent | actionbar | 0,810 1500x52 rgb(243, 243, 243) r=0px | 0,809 1500x52 rgb(243, 243, 243) r=0px |
| material | title | 0,0 1500x56 rgb(254, 247, 255) r=0px | 0,1 1500x56 rgb(254, 247, 255) r=0px |
| material | command | 0,56 1500x58 rgb(254, 247, 255) r=0px | 0,57 1500x58 rgb(254, 247, 255) r=0px |
| material | scope | 14,114 1472x38 rgb(247, 242, 250) r=999px | 14,115 1472x38 rgb(247, 242, 250) r=999px |
| material | main | 0,152 1162x658 rgba(0, 0, 0, 0) r=0px | 0,153 1162x656 rgba(0, 0, 0, 0) r=0px |
| material | listHead | 16,168 1146x44 rgb(255, 255, 255) r=20px | 16,167 1146x44 rgb(255, 255, 255) r=20px |
| material | table | 16,212 1146x402 rgb(255, 255, 255) r=0px | 16,211 1146x404 rgb(255, 255, 255) r=0px |
| material | thead | 16,212 1146x34 rgb(255, 255, 255) r=0px | 16,211 1146x34 rgba(0, 0, 0, 0) r=0px |
| material | row | 25,252 1128x47 rgb(237, 241, 255) r=13px | 25,250 1120x47 rgba(0, 0, 0, 0) r=13px |
| material | rules | 1178,168 306x140 rgb(255, 255, 255) r=22px | 1178,167 306x324 rgb(255, 255, 255) r=22px |
| material | inspector | 16,624 1146x170 rgb(255, 255, 255) r=20px | 16,625 1146x170 rgb(255, 255, 255) r=20px |
| material | actionbar | 0,810 1500x52 rgb(254, 247, 255) r=0px | 0,809 1500x52 rgb(254, 247, 255) r=0px |

## 差值归因

| 皮肤 | 窗口宽（应用/设计） | 主列宽 | 规则栏宽 | 间隔槽 | 主列左内距 | 已注入偏离 |
|---|---|---|---|---|---|---|
| hig | 1500 / 1500 | 1160 / 1168 | 312 / 312 | 12 / 12 | 0px / 8px | window-chrome、gutter-hig |
| fluent | 1500 / 1500 | 1176 / 1176 | 320 / 320 | 4 / 4 | 0px / 0px | window-chrome、rail-removed、gutter-fluent |
| material | 1500 / 1500 | 1162 / 1162 | 306 / 306 | 16 / 16 | 16px / 16px | window-chrome、rail-removed、gutter-material |

## 已批准偏离（量设计稿前注入的覆盖）

| 皮肤 | id | 覆盖 | 为什么 |
|---|---|---|---|
| hig / fluent / material | window-chrome | `.app-window { border-left-width: 0 !important; border-right-width: 0 !important; }` | 设计稿把 1500×862 的画布装进一层 1px 描边的窗口框里，内容盒只有 1498；应用窗口本身没有这层描边。量布局几何时两侧要按内容盒对齐，否则每个列宽都自带 2px 系统差。（依据：1.9.6 取证：设计稿 .app-window 实测 1500 宽 / border 1px / 内容盒 1498） |
| fluent / material | rail-removed | `.workspace.has-rail { grid-template-columns: 1fr var(--rules-w) !important; } .workspace > .rail { display: none !important; }` | 左栏（快捷入口竖栏 .rail）已从产品整体删除，三皮肤都不再有左栏；Fluent / Material 的设计稿仍是 has-rail 版，网格里留着 54px / 70px 的空列。（依据：应用无 .nav 且 E2E 断言其不存在；design:parity 早已不含 --rail-w） |
| hig | gutter-hig | `.main { margin-right: 12px !important; }` | 去掉两栏之间的分界线后间隔各皮肤取半：HIG 27→12。设计稿仍是「gap 10 + 槽 7 + gap 10」的 27。（依据：f5f4783「去掉文件列表与规则链之间的分界线，间隔各皮肤取半」） |
| fluent | gutter-fluent | `.main { margin-right: 4px !important; }` | 同上：Fluent 0→4（两栏靠面层色差分隔，间隔只留 4，不画线）。设计稿仍是两栏贴合（margin-right: -2px）。（依据：f5f4783；fluent-refresh.css .pane-gutter 4px） |
| material | gutter-material | `.workspace.has-rail { grid-template-columns: 1fr 322px !important; } .main { margin-right: 16px !important; padding-left: 16px !important; padding-right: 0 !important; } .rules { margin-right: 16px !important; }` | 同上：M3 32→16（仍在 4dp 网格上），且主列与规则栏四周统一取 16（material-refresh.css `.main{padding:16px}` / `.rules{margin:16px 16px 16px 0}`）。设计稿仍是 32 槽 + 主列左内距 14 + 规则链右内距 14 的旧版式；规则栏宽 306 两侧一致，差的 322=306+16 是右边距落在网格列里。（依据：f5f4783；material-refresh.css L205 / L244） |

## 未达标项

- 无