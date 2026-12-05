# 设计契约一致性报告

- 设计契约：`design/design-contract.json`（由三份设计 HTML 自动解析）
- 应用实测：hig ← `e2e/skins-hig.json`；fluent ← `e2e/skins-fluent.json`；material ← `e2e/skins-material.json`（E2E 无头浏览器 computed style）
- 结果：**45 项通过 / 0 项不一致**
- 生成：`npm run design:parity` · 2026-12-05 10:55（本地时间，脚本产物；未重跑即过期）

| 皮肤 | 项目 | 设计稿令牌 | 设计值 | 应用实测 | 结果 |
| --- | --- | --- | --- | --- | --- |
| hig | 标题栏 | --titlebar-h | 47 | 47 | ✅ |
| hig | 命令条 | --command-h | 54 | 54 | ✅ |
| hig | 路径条 | --scope-h | 41 | 41 | ✅ |
| hig | 列表头 | --list-head-h | 44 | 44 | ✅ |
| hig | 表头 | --thead-h | 31 | 31 | ✅ |
| hig | 数据行 | --row-h | 42 | 42 | ✅ |
| hig | 规则链宽 | --rules-w | 312 | 312 | ✅ |
| hig | 左轨宽 | --rail-w | 0 | 0 | ✅ |
| hig | 检查器总高 | --inspector-h | 164 | 164 | ✅ |
| fluent | 标题栏 | --titlebar-h | 38 | 38 | ✅ |
| fluent | 命令条 | --command-h | 53 | 53 | ✅ |
| fluent | 路径条 | --scope-h | 39 | 39 | ✅ |
| fluent | 列表头 | --list-head-h | 44 | 44 | ✅ |
| fluent | 表头 | --thead-h | 31 | 31 | ✅ |
| fluent | 数据行 | --row-h | 39 | 39 | ✅ |
| fluent | 规则链宽 | --rules-w | 320 | 320 | ✅ |
| fluent | 左轨宽 | --rail-w | 54 | 54 | ✅ |
| fluent | 检查器总高 | --inspector-h | 164 | 164 | ✅ |
| material | 标题栏 | --titlebar-h | 56 | 56 | ✅ |
| material | 命令条 | --command-h | 58 | 58 | ✅ |
| material | 路径条 | --scope-h | 38 | 38 | ✅ |
| material | 列表头 | --list-head-h | 44 | 44 | ✅ |
| material | 表头 | --thead-h | 34 | 34 | ✅ |
| material | 数据行 | --row-h | 47 | 47 | ✅ |
| material | 规则链宽 | --rules-w | 306 | 306 | ✅ |
| material | 左轨宽 | --rail-w | 54 | 54 | ✅ |
| material | 检查器总高 | --inspector-h | 170 | 170 | ✅ |
| hig | 弹窗圆角 | --dialog-r | 10px | 10px | ✅ |
| hig | 弹窗底色 | --dialog-bg | #f6f6f6 | rgb(246, 246, 246) | ✅ |
| hig | 弹窗头部底色 | --dialog-head-bg | #f6f6f6 | rgb(246, 246, 246) | ✅ |
| hig | 弹窗阴影 | --dialog-shadow | 0 38px 90px rgba(0,0,0,.25), 0 0 2px rgba(0,0,0,.05), 0 0 1px rgba(0,0,0,.60) | rgba(0, 0, 0, 0.25) 0px 38px 90px 0px, rgba(0, 0, 0, 0.05) 0px 0px 2px 0px, rgba(0, 0, 0, 0.6) 0px 0px 1px 0px | ✅ |
| fluent | 弹窗圆角 | --dialog-r | 8px | 8px | ✅ |
| fluent | 弹窗底色 | --dialog-bg | #ffffff | rgb(255, 255, 255) | ✅ |
| fluent | 弹窗头部底色 | --dialog-head-bg | #ffffff | rgb(255, 255, 255) | ✅ |
| fluent | 弹窗阴影 | --dialog-shadow | 0 32px 64px rgba(0,0,0,.24), 0 0 8px rgba(0,0,0,.20) | rgba(0, 0, 0, 0.24) 0px 32px 64px 0px, rgba(0, 0, 0, 0.2) 0px 0px 8px 0px | ✅ |
| material | 弹窗圆角 | --dialog-r | 28px | 28px | ✅ |
| material | 弹窗底色 | --dialog-bg | #ece6f0 | rgb(236, 230, 240) | ✅ |
| material | 弹窗头部底色 | --dialog-head-bg | #ece6f0 | rgb(236, 230, 240) | ✅ |
| material | 弹窗阴影 | --dialog-shadow | 0 4px 8px 3px rgba(0,0,0,.15), 0 1px 3px rgba(0,0,0,.30) | rgba(0, 0, 0, 0.15) 0px 4px 8px 3px, rgba(0, 0, 0, 0.3) 0px 1px 3px 0px | ✅ |
| material | 工作区底色 | color | rgb(254, 247, 255) | rgb(254, 247, 255) | ✅ |
| material | 文件列表外框透明 | color | rgba(0, 0, 0, 0) | rgba(0, 0, 0, 0) | ✅ |
| material | 文件列表表体白卡 | color | rgb(255, 255, 255) | rgb(255, 255, 255) | ✅ |
| material | 列表标题条白卡 | color | rgb(255, 255, 255) | rgb(255, 255, 255) | ✅ |
| material | 规则链白卡 | color | rgb(255, 255, 255) | rgb(255, 255, 255) | ✅ |
| material | 表体下圆角 | color | 20px | 20px | ✅ |
