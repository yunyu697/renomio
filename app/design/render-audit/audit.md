# Renomio 设计渲染核对

- 结果：**通过（几何 ≤2px，行卡宽度按可视区，规则卡高度随规则数）**
- 基准：设计 HTML 在同一浏览器、同一视口渲染后的实际矩形与底色

| 皮肤 | 元素 | 应用（x,y w×h 底色 圆角） | 设计稿 |
|---|---|---|---|
| hig | title | 0,0 1500x47 rgba(248, 248, 250, 0.86) r=0px | 1,1 1498x47 rgba(248, 248, 250, 0.86) r=0px |
| hig | command | 0,47 1500x54 rgba(248, 248, 250, 0.9) r=0px | 1,48 1498x54 rgba(248, 248, 250, 0.9) r=0px |
| hig | scope | 0,101 1500x41 rgb(245, 245, 247) r=0px | 1,102 1498x41 rgb(245, 245, 247) r=0px |
| hig | main | 8,150 1162x652 rgb(255, 255, 255) r=14px | 1,143 1168x666 rgba(0, 0, 0, 0) r=0px |
| hig | listHead | 9,151 1160x44 rgba(0, 0, 0, 0) r=0px | 9,151 1160x44 rgba(0, 0, 0, 0) r=0px |
| hig | table | 9,195 1160x442 rgba(0, 0, 0, 0) r=0px | 9,195 1160x442 rgba(0, 0, 0, 0) r=0px |
| hig | thead | 9,195 1160x31 rgba(0, 0, 0, 0) r=0px | 9,195 1160x31 rgba(0, 0, 0, 0) r=0px |
| hig | row | 17,226 1144x42 rgb(237, 241, 255) r=8px | 17,226 1136x42 rgba(0, 0, 0, 0) r=8px |
| hig | rules | 1180,150 312x142 rgb(248, 248, 250) r=14px | 1179,151 312x328 rgb(248, 248, 250) r=14px |
| hig | inspector | 9,637 1160x164 rgb(251, 251, 253) r=0px | 9,637 1160x164 rgb(251, 251, 253) r=0px |
| hig | actionbar | 0,810 1500x52 rgba(248, 248, 250, 0.93) r=0px | 1,809 1498x52 rgba(248, 248, 250, 0.93) r=0px |
| fluent | title | 0,0 1500x38 rgb(243, 243, 243) r=0px | 1,1 1498x38 rgb(243, 243, 243) r=0px |
| fluent | command | 0,38 1500x53 rgb(251, 251, 251) r=0px | 1,39 1498x53 rgb(251, 251, 251) r=0px |
| fluent | scope | 0,91 1500x39 rgb(247, 247, 247) r=0px | 1,92 1498x39 rgb(247, 247, 247) r=0px |
| fluent | main | 54,130 1116x680 rgb(255, 255, 255) r=0px | 55,131 1114x678 rgba(0, 0, 0, 0) r=0px |
| fluent | listHead | 54,130 1116x44 rgb(255, 255, 255) r=0px | 55,131 1114x44 rgba(0, 0, 0, 0) r=0px |
| fluent | table | 54,174 1116x472 rgba(0, 0, 0, 0) r=0px | 55,175 1114x470 rgba(0, 0, 0, 0) r=0px |
| fluent | thead | 54,174 1116x31 rgba(0, 0, 0, 0) r=0px | 55,175 1114x31 rgba(0, 0, 0, 0) r=0px |
| fluent | row | 63,205 1098x39 rgb(237, 241, 255) r=4px | 63,206 1090x39 rgba(0, 0, 0, 0) r=4px |
| fluent | rules | 1180,130 320x132 rgb(250, 250, 250) r=0px | 1179,131 320x326 rgb(250, 250, 250) r=0px |
| fluent | inspector | 54,646 1116x164 rgb(255, 255, 255) r=0px | 55,645 1114x164 rgb(255, 255, 255) r=0px |
| fluent | actionbar | 0,810 1500x52 rgb(243, 243, 243) r=0px | 1,809 1498x52 rgb(243, 243, 243) r=0px |
| material | title | 0,0 1500x56 rgb(254, 247, 255) r=0px | 1,1 1498x56 rgb(254, 247, 255) r=0px |
| material | command | 0,56 1500x58 rgb(254, 247, 255) r=0px | 1,57 1498x58 rgb(254, 247, 255) r=0px |
| material | scope | 14,114 1472x38 rgb(247, 242, 250) r=999px | 15,115 1470x38 rgb(247, 242, 250) r=999px |
| material | main | 0,152 1180x658 rgba(0, 0, 0, 0) r=0px | 1,153 1168x656 rgba(0, 0, 0, 0) r=0px |
| material | listHead | 15,166 1155x44 rgb(255, 255, 255) r=20px | 15,167 1154x44 rgb(255, 255, 255) r=20px |
| material | table | 15,210 1155x406 rgb(255, 255, 255) r=0px | 15,211 1154x404 rgb(255, 255, 255) r=0px |
| material | thead | 15,210 1155x34 rgb(255, 255, 255) r=0px | 15,211 1154x34 rgba(0, 0, 0, 0) r=0px |
| material | row | 24,250 1137x47 rgb(237, 241, 255) r=13px | 24,250 1128x47 rgba(0, 0, 0, 0) r=13px |
| material | rules | 1180,166 306x140 rgb(255, 255, 255) r=22px | 1179,167 306x324 rgb(255, 255, 255) r=22px |
| material | inspector | 15,626 1155x170 rgb(255, 255, 255) r=20px | 15,625 1154x170 rgb(255, 255, 255) r=20px |
| material | actionbar | 0,810 1500x52 rgb(254, 247, 255) r=0px | 1,809 1498x52 rgb(254, 247, 255) r=0px |

## 未达标项

- 无