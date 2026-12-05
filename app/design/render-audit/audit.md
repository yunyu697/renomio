# Renomio 设计渲染核对

- 结果：**通过（几何 ≤2px，行卡宽度按可视区，规则卡高度随规则数）**
- 生成：`npm run design:render` · 2026-12-05 11:49（本地时间，脚本产物；未重跑即过期）
- 基准：设计 HTML 在同一浏览器、同一视口渲染后的实际矩形与底色

| 皮肤 | 元素 | 应用（x,y w×h 底色 圆角） | 设计稿 |
|---|---|---|---|
| hig | title | 0,0 1500x47 rgba(248, 248, 250, 0.86) r=0px | 1,1 1498x47 rgba(248, 248, 250, 0.86) r=0px |
| hig | command | 0,47 1500x54 rgba(248, 248, 250, 0.9) r=0px | 1,48 1498x54 rgba(248, 248, 250, 0.9) r=0px |
| hig | scope | 0,101 1500x41 rgb(245, 245, 247) r=0px | 1,102 1498x41 rgb(245, 245, 247) r=0px |
| hig | main | 8,150 1145x652 rgb(255, 255, 255) r=14px | 1,143 1151x666 rgba(0, 0, 0, 0) r=0px |
| hig | listHead | 9,151 1143x44 rgba(0, 0, 0, 0) r=0px | 9,151 1143x44 rgba(0, 0, 0, 0) r=0px |
| hig | table | 9,195 1143x442 rgba(0, 0, 0, 0) r=0px | 9,195 1143x442 rgba(0, 0, 0, 0) r=0px |
| hig | thead | 9,195 1143x31 rgb(255, 255, 255) r=0px | 9,195 1143x31 rgba(0, 0, 0, 0) r=0px |
| hig | row | 17,226 1127x42 rgb(237, 241, 255) r=8px | 17,226 1119x42 rgba(0, 0, 0, 0) r=8px |
| hig | rules | 1180,150 312x142 rgb(248, 248, 250) r=14px | 1179,151 312x328 rgb(248, 248, 250) r=14px |
| hig | inspector | 9,637 1143x164 rgb(251, 251, 253) r=0px | 9,637 1143x164 rgb(251, 251, 253) r=0px |
| hig | actionbar | 0,810 1500x52 rgba(248, 248, 250, 0.93) r=0px | 1,809 1498x52 rgba(248, 248, 250, 0.93) r=0px |
| fluent | title | 0,0 1500x38 rgb(243, 243, 243) r=0px | 1,1 1498x38 rgb(243, 243, 243) r=0px |
| fluent | command | 0,38 1500x53 rgb(251, 251, 251) r=0px | 1,39 1498x53 rgb(251, 251, 251) r=0px |
| fluent | scope | 0,91 1500x39 rgb(247, 247, 247) r=0px | 1,92 1498x39 rgb(247, 247, 247) r=0px |
| fluent | main | 54,130 1126x680 rgb(255, 255, 255) r=0px | 55,131 1126x678 rgba(0, 0, 0, 0) r=0px |
| fluent | listHead | 54,130 1126x44 rgb(255, 255, 255) r=0px | 55,131 1126x44 rgba(0, 0, 0, 0) r=0px |
| fluent | table | 54,174 1126x472 rgba(0, 0, 0, 0) r=0px | 55,175 1126x470 rgba(0, 0, 0, 0) r=0px |
| fluent | thead | 54,174 1126x31 rgba(0, 0, 0, 0) r=0px | 55,175 1126x31 rgba(0, 0, 0, 0) r=0px |
| fluent | row | 63,205 1108x39 rgb(237, 241, 255) r=4px | 63,206 1102x39 rgba(0, 0, 0, 0) r=4px |
| fluent | rules | 1180,130 320x680 rgb(250, 250, 250) r=0px | 1179,131 320x326 rgb(250, 250, 250) r=0px |
| fluent | inspector | 54,646 1126x164 rgb(255, 255, 255) r=0px | 55,645 1126x164 rgb(255, 255, 255) r=0px |
| fluent | actionbar | 0,810 1500x52 rgb(243, 243, 243) r=0px | 1,809 1498x52 rgb(243, 243, 243) r=0px |
| material | title | 0,0 1500x56 rgb(254, 247, 255) r=0px | 1,1 1498x56 rgb(254, 247, 255) r=0px |
| material | command | 0,56 1500x58 rgb(254, 247, 255) r=0px | 1,57 1498x58 rgb(254, 247, 255) r=0px |
| material | scope | 14,114 1472x38 rgb(247, 242, 250) r=999px | 15,115 1470x38 rgb(247, 242, 250) r=999px |
| material | main | 70,152 1076x658 rgba(0, 0, 0, 0) r=0px | 71,153 1074x656 rgba(0, 0, 0, 0) r=0px |
| material | listHead | 86,168 1060x44 rgb(255, 255, 255) r=20px | 85,167 1060x44 rgb(255, 255, 255) r=20px |
| material | table | 86,212 1060x402 rgb(255, 255, 255) r=0px | 85,211 1060x404 rgb(255, 255, 255) r=0px |
| material | thead | 86,212 1060x34 rgb(255, 255, 255) r=0px | 85,211 1060x34 rgba(0, 0, 0, 0) r=0px |
| material | row | 95,252 1042x47 rgb(237, 241, 255) r=13px | 94,250 1034x47 rgba(0, 0, 0, 0) r=13px |
| material | rules | 1178,168 306x140 rgb(255, 255, 255) r=22px | 1179,167 306x324 rgb(255, 255, 255) r=22px |
| material | inspector | 86,624 1060x170 rgb(255, 255, 255) r=20px | 85,625 1060x170 rgb(255, 255, 255) r=20px |
| material | actionbar | 0,810 1500x52 rgb(254, 247, 255) r=0px | 1,809 1498x52 rgb(254, 247, 255) r=0px |

## 未达标项

- 无