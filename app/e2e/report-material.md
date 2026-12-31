# 无头浏览器 E2E 报告

- 生成时间：2027-01-01 02:12（UTC+08:00）
- 触发：`E2E_UI=material npm run test:e2e`（脚本产物；未重跑即过期）
- 运行方式：无头浏览器 + mock Tauri 后端（未启动 GUI 窗口）；独立皮肤会话：material
- 浏览器：`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`
- 视口：1440×900（默认） / 1100×640@1.5x（最小尺寸）
- 结果：**699 通过 / 0 失败**
- 截图目录：`app/e2e/screenshots/ui-material/`（已加入 `.gitignore`，仅本机保留，不随仓库分发）

## UI 层断言（DOM / 可见性 / 截图）

| 结果 | 断言 |
| --- | --- |
| ✅ 通过 | 启动首帧使用 material 皮肤（material） |
| ✅ 通过 | 首屏为浅色主题（{"theme":"light","bodyBg":"rgb(254, 247, 255)","panelBg":"rgb(254, 247, 255)"}） |
| ✅ 通过 | 首屏加载（桌面模式 + mock 后端） |
| ✅ 通过 | 初始列表为空 |
| ✅ 通过 | 首次启动：规则链固定在右侧（占分栏、右缘提示不再出现）（{"pane":true,"paneW":306,"pressed":"true","bg":"rgb(237, 241, 255)","color":"rgb(37, 67, 201)","edgeHint":false,"innerWidth":1440}） |
| ✅ 通过 | 命令条「规则链」以按下态示人：aria-pressed=true，底色与文字色都区别于普通命令按钮（{"pressed":"true","own":"rgb(237, 241, 255)\|rgb(37, 67, 201)","ghostBg":"rgba(0, 0, 0, 0)\|rgb(52, 64, 85)"}） |
| ✅ 通过 | 首次上手：空列表按 1→2→3 给三步（添加 → 加规则 → 两次应用），并带「不再提示」（{"steps":3,"nums":["1","2","3"],"dismiss":true,"text":"1把要改名的文件加进来也可以直接把资源管理器里的文件拖进窗口2加一条规则替换 / 大小写 / 编号，在右侧规则链里加，新名实时预览3点两次「应用更名」点一次确认、再点一次执行；改错"}） |
| ✅ 通过 | 底栏「下一步」在空列表时指向添加文件（下一步：添加文件或文件夹，也可以直接拖进来） |
| ✅ 通过 | 「不再提示」即时收起并持久化（关掉后不再打扰）（{"steps":false,"dismiss":false,"saved":true}） |
| ✅ 通过 | 「含隐藏文件」开关默认开启（true） |
| ✅ 通过 | 窄窗（1000px）扫描选项三个标签仍可见（{"rows":3,"visible":3,"texts":["遍历","目录","隐藏"],"overflow":-14,"h":38,"width":1000}） |
| ✅ 通过 | 窄窗（1000px）路径条不溢出、不折行（{"rows":3,"visible":3,"texts":["遍历","目录","隐藏"],"overflow":-14,"h":38,"width":1000}） |
| ✅ 通过 | 添加文件 → 列表出现 4 行 |
| ✅ 通过 | 「下一步」在有文件但没规则时指向加规则（下一步：在右侧加一条规则，列表会实时预览新名） |
| ✅ 通过 | 宽窗「清空列表」按钮保留文字标签（不只图标）（{"text":"清空","width":64}） |
| ✅ 通过 | 列表行文字完整可读：名称、副行、位置都不被裁切（{"count":12,"clipped":[],"rowKeys":0}） |
| ✅ 通过 | 行尾不再悬浮快捷键提示，不遮挡状态列（0） |
| ✅ 通过 | 选中行高亮覆盖整行（无横向溢出，最后一列也在底色内）（{"selected":true,"tableClient":1052,"tableScroll":1052,"rowClient":1052,"rowScroll":1052,"rowRight":1068,"lastRight":1056,"bg":"rgb(237, 241, 255)"}） |
| ✅ 通过 | 表头与行逐列共用同一网格（7 列左右边缘偏差 ≤0.5px）（max=0 [{"col":"?","dLeft":0,"dWidth":0},{"col":"name","dLeft":0,"dWidth":0},{"col":"newName","dLeft":0,"dWidth":0},{"col":"status","dLeft":0,"dWidth":0},{"col":"location","dLeft":0,"dWidth":0},{"col":"size","dLeft":0,"dWidth":0},{"col":"modified","dLeft":0,"dWidth":0}]） |
| ✅ 通过 | 状态列：表头文字与行内徽标左缘对齐（偏差 ≤1px）（textL=665.44 chipL=665.44 Δ=0.00） |
| ✅ 通过 | 默认列序：原名 → 新名 → 执行状态 相邻（首屏三段因果连读）（name,newName,status,location,size,modified） |
| ✅ 通过 | 规则卡拖拽换序进行态：源行与落点行都有可见标记，落点底色区别常态（A-45）（{"cards":2,"dragOver":"true","dragging":"true","marked":true,"sourceMarked":true,"idleBg":"rgb(247, 242, 250)","targetBg":"rgb(237, 241, 255)","changed":true}） |
| ✅ 通过 | 规则卡拖拽：指针从卡面移进卡内子元素（dragleave 冒泡）落点不丢（A-49）（{"before":"true","after":"true"}） |
| ✅ 通过 | 规则卡拖拽：落点等于被拖卡自身时不显示落点高亮，源卡进行态保留（A-50）（{"self":null,"others":[null],"dragging":"true"}） |
| ✅ 通过 | 规则卡拖拽：指针落在两卡之间的缝隙里仍有落点（归到最近的一张卡）（A-51）（{"gapY":333,"over":[1],"count":1}） |
| ✅ 通过 | 规则卡键盘换序后有位置播报（第 2 位）（A-53）（{"cardsK0":["rmybvnqi81","rmybvnqj72"],"cardsK1":["rmybvnqj72","rmybvnqi81"],"toastMoved":["替换 已移动到第 2 位"]}） |
| ✅ 通过 | 规则卡已是第一项时 Alt+↑ 给出「到底」提示且顺序不变（A-54）（{"cardsEdgeBefore":["rmybvnqj72","rmybvnqi81"],"cardsEdgeAfter":["rmybvnqj72","rmybvnqi81"],"toastEdge":["已经是第 1 项，无法再上移"]}） |
| ✅ 通过 | 规则卡把键盘换序写进 aria-keyshortcuts 与手柄提示（A-55）（{"shortcut":"Enter Space Alt+ArrowUp Alt+ArrowDown","dragTitle":"拖动排序（也可以按 Alt+↑ / Alt+↓ 换序）"}） |
| ✅ 通过 | 规则卡把位置写进 aria-label（第 N 项 / 共 M 项），换序后随重排更新（A-56）（[{"label":"替换 · “” → “” · 第 1 项 / 共 2 项","posinset":null,"setsize":null},{"label":"替换 · “” → “” · 第 2 项 / 共 2 项","posinset":null,"setsize":null}]） |
| ✅ 通过 | 替换规则「查找 / 替换为」输入框顶边与宽度对齐（≤1px）（{"topA":293.5,"topB":293.5,"wA":132,"wB":132}） |
| ✅ 通过 | 规则编辑 → 原名/新名实时预览 |
| ✅ 通过 | 「下一步」在出现可执行行时指向「应用更名」（下一步：点「应用更名」，再点一次确认（3 项）） |
| ✅ 通过 | 预览高亮不外扩：不盖住相邻字符（背景 = 自身文本框，无 box-shadow 伪内边距）（{"ok":true,"count":3,"samples":[{"text":"旅行_","shadow":"none","inkInside":true,"leftGap":null,"rightGap":0},{"text":"旅行_","shadow":"none","inkInside":true,"leftGap":null,"rightGap":0},{"text":"旅行_","shadow":"none","inkInside":true,"leftGap":null,"rightGap":0}]}） |
| ✅ 通过 | 规则输入的前置空格在预览里照样占位（不塌成零宽）（{"ok":true,"spaceWidth":3.31,"whiteSpace":"pre","text":" "}） |
| ✅ 通过 | 首尾空白用描边块标出：不插字符、块的宽度与那个空格一致（{"ok":true,"count":3,"lead":3,"trail":0,"text":" ","spaceWidth":3.31,"boxWidth":3.31,"background":"color(srgb 0.0745098 0.101961 0.14902 / 0.09)","ring":"color(srgb 0.0745098 0.101961 0.14902 / 0.62) 0px 0px 0px 1px inset","hint":" 结尾有 1 个空格","rowHasAttribute":true}） |
| ✅ 通过 | 规则输入框下方同时给出「开头有空格」的文字提示（" 结尾有 1 个空格"） |
| ✅ 通过 | 冲突行显示明确状态（不静默覆盖）（["可执行","可执行","冲突","未变更"]） |
| ✅ 通过 | 冲突时底栏不把同一个数字说两遍（chip 报数，next-step 只讲下一步）（{"next":"下一步：先解决冲突，原因看预览里那一行","chip":"1 处冲突待处理","nextNums":[],"chipNums":["1"]}） |
| ✅ 通过 | 规则链排序（拖动后顺序变化）（case → replace） |
| ✅ 通过 | 规则链排序（下移恢复）（replace → case） |
| ✅ 通过 | 列头排序只改变显示顺序（首行变为 logo.png）（PNGlogo.png86 KB · 设计logo.png未变更D:\e2e\设计86 KB2025-01-04 09:） |
| ✅ 通过 | 规则报错带「去修规则」入口（不是一段死文字）（{"text":"表达式必须包含 <#>去修规则","tag":"BUTTON","go":"去修规则"}） |
| ✅ 通过 | 点「去修规则」→ 展开并聚焦出问题的那条规则（{"expanded":true,"inRule":true,"flash":true}） |
| ✅ 通过 | 规则卡折叠态就写明配置摘要（不必逐张展开才对得上号）（[{"text":"“旧照片 ” → “旅行_”","title":"“旧照片 ” → “旅行_”","visible":true},{"text":"全部小写","title":"全部小写","visible":true}]） |
| ✅ 通过 | 输入筛选条件即显示命中数（无需失焦或回车）（{"text":"命中 0 / 4","bad":true,"rows":4}） |
| ✅ 通过 | 零命中不擅自清空列表（先给数字，再让用户决定）（4 vs 4） |
| ✅ 通过 | 会剔除条目时给出「移除 N 项」显式入口，并标出会被剔掉的数量（{"exists":true,"text":"移除 1 项","title":"按当前条件把这些行从列表移除（只动列表，不动磁盘）","pending":true,"rows":4,"count":"命中 3 / 4"}） |
| ✅ 通过 | 失焦不再静默移除条目（行数、命中数原样留着）（{"afterBlur":{"rows":4,"btn":true,"count":"命中 3 / 4","active":"BODY"},"rowsBefore":4,"countBefore":"命中 3 / 4"}） |
| ✅ 通过 | 点「移除 N 项」才真的按条件收窄列表，入口随即消失（{"afterPrune":{"rows":3,"btn":false,"pending":false},"rowsBefore":4}） |
| ✅ 通过 | 筛选只是收窄列表：重新添加即恢复全部条目（磁盘文件没动）（4 vs 4） |
| ✅ 通过 | 位置列悬停标题即完整路径（含文件名，不是截断的目录）（{"full":"D:\\e2e\\设计\\logo.png","title":"D:\\e2e\\设计\\logo.png","hasBtn":true,"aria":"在资源管理器中显示","opacity":"0","x":829,"y":276}） |
| ✅ 通过 | 位置列带「在资源管理器中显示」入口，静止时不占视线（{"full":"D:\\e2e\\设计\\logo.png","title":"D:\\e2e\\设计\\logo.png","hasBtn":true,"aria":"在资源管理器中显示","opacity":"0","x":829,"y":276}） |
| ✅ 通过 | 悬停那一行，位置入口浮出且可点（{"opacity":"1","pe":"auto","w":16}） |
| ✅ 通过 | 点位置入口确实调后端打开所在目录（0→1） |
| ✅ 通过 | 应用更名第一次点击只上膛（出现确认按钮与提示，且不弹预览）（{"hint":"再次点击即改名 3 个文件，其中 1 处冲突按当前策略处理","cancel":true,"dialog":false,"label":"确认更名 3 项","preview":false,"commitIds":["action-apply-cancel","action-apply-confirm"],"total":3}） |
| ✅ 通过 | 上膛时「取消」顶替「预览」槽位，底栏仍是 3 个按钮不左右跳（{"hint":"再次点击即改名 3 个文件，其中 1 处冲突按当前策略处理","cancel":true,"dialog":false,"label":"确认更名 3 项","preview":false,"commitIds":["action-apply-cancel","action-apply-confirm"],"total":3}） |
| ✅ 通过 | 确认按钮写明将改名的数量（确认更名 3 项） |
| ✅ 通过 | 「下一步」在上膛态不再复读「再点一次」，改讲 6 秒自动退回（已进入确认态：6 秒内不点就自动退回） |
| ✅ 通过 | 底栏「下一步」整句不被裁切（内容宽度 ≤ 可视宽度）（{"scroll":218,"client":218,"text":"已进入确认态：6 秒内不点就自动退回"}） |
| ✅ 通过 | Esc 撤销确认态，回到普通「应用更名」 |
| ✅ 通过 | 底栏按「历史 / 提交」聚簇，两组之间有分隔线（{"groups":[{"label":"历史","ids":["action-undo"]},{"label":"提交","ids":["action-preview","action-apply"]}],"sep":true,"total":3}） |
| ✅ 通过 | 底栏按钮总数收敛为 3（撤销 / 预览 / 应用）（3） |
| ✅ 通过 | 预览弹窗打开 |
| ✅ 通过 | A-31 弹层打开时背后工作区/工具条/底栏全部 inert，标题栏保持可交互，弹层内部不受影响（{"titlebar":false,"toolbar":true,"workspace":true,"actionbar":true,"toast":false,"inner":false}） |
| ✅ 通过 | A-28 弹层打开后焦点被送进最上层弹层（{"layers":1,"inLayer":true,"tag":"BUTTON","testid":"preview-next"}） |
| ✅ 通过 | A-28 弹层内连按 8 次 Tab，焦点仍锁在层内（不逃到背后界面）（{"layers":1,"inLayer":true,"tag":"BUTTON","testid":""}） |
| ✅ 通过 | A-28 预览弹层按 Esc 可关闭 |
| ✅ 通过 | A-28 关闭弹层后焦点回到打开它的按钮（action-preview） |
| ✅ 通过 | A-31 弹层关闭后 inert 全部撤销（{"titlebar":false,"toolbar":false,"workspace":false,"actionbar":false,"toast":false,"inner":null}） |
| ✅ 通过 | A-32 焦点环令牌 --ds-color-focus-ring 已定义（"rgba(103, 80, 164, .62)"） |
| ✅ 通过 | A-32 键盘 Tab 到的每个控件都有可见焦点环，且颜色等于设计令牌（{"n":11,"token":"rgba(103, 80, 164, .62)","noRing":[]}） |
| ✅ 通过 | A-33 强制色（Windows 高对比度）模拟已生效（true） |
| ✅ 通过 | A-33 强制色下开关开/关两态可辨，且滑块与轨道可分（{"on":{"bg":"rgb(255, 255, 255)","fg":"rgb(0, 0, 0)","outline":2,"outlineColor":"rgb(55, 0, 110)","border":0,"borderColor":"rgb(0, 0, 0)","shadow":false},"off":{"bg":"rgb(255, 255, 255)","fg":"rgb(0, 0, 0)","outline":1,"outlineColor":"rgb(0, 0, 0)","border":0,"borderColor":"rgb(0, 0, 0)","shadow":false},"onKnob":"rgb(0, 0, 0)","offKnob":"rgb(0, 0, 0)"}） |
| ✅ 通过 | A-34 强制色下列表选中行与普通行可辨（{"sel":{"bg":"rgb(255, 255, 255)","fg":"rgb(0, 0, 0)","outline":2,"outlineColor":"rgb(55, 0, 110)","border":0,"borderColor":"rgb(0, 0, 0)","shadow":false},"unsel":{"bg":"rgb(255, 255, 255)","fg":"rgb(0, 0, 0)","outline":0,"outlineColor":"rgb(0, 0, 0)","border":0,"borderColor":"rgb(0, 0, 0)","shadow":false},"selBefore":4,"selAfter":3,"diag":{"cbCount":4,"cbAria":"true","cbTag":"SPAN.checkbox on","rowCls":"trow selected  unchanged ","rowHtml":"<span class=\"checkbox on\" role=\"checkbox\" aria-checked=\"true\" aria-label=\"勾选 logo.png\"><svg width=\"10\" height=\"10\" viewBox=\"2 2 20 20\" fill=\"none\" stroke=\"curre"}}） |
| ✅ 通过 | A-35 强制色下设置分类当前项与其它项可辨（{"on":{"bg":"rgb(55, 0, 110)","fg":"rgb(255, 255, 255)","outline":0,"outlineColor":"rgb(255, 255, 255)","border":0,"borderColor":"rgb(0, 0, 0)","shadow":false},"off":{"bg":"rgb(255, 255, 255)","fg":"rgb(0, 0, 0)","outline":0,"outlineColor":"rgb(0, 0, 0)","border":0,"borderColor":"rgb(0, 0, 0)","shadow":false}}） |
| ✅ 通过 | A-36 强制色下段控与单选组的选中项可辨（{"segOn":{"bg":"rgb(55, 0, 110)","fg":"rgb(255, 255, 255)","outline":0,"outlineColor":"rgb(255, 255, 255)","border":0,"borderColor":"rgb(255, 255, 255)","shadow":false},"segOff":{"bg":"rgb(255, 255, 255)","fg":"rgb(0, 0, 0)","outline":0,"outlineColor":"rgb(0, 0, 0)","border":0,"borderColor":"rgb(0, 0, 0)","shadow":false},"radOnKnob":{"bg":"rgb(0, 0, 0)","fg":"rgb(0, 0, 0)","outline":0,"outlineColor":"rgb(0, 0, 0)","border":0,"borderColor":"rgb(0, 0, 0)","shadow":false},"radOff":{"bg":"rgba(255, 255, 255, 0)","fg":"rgb(0, 0, 0)","outline":0,"outlineColor":"rgb(0, 0, 0)","border":1,"borderColor":"rgb(0, 0, 0)","shadow":false}}） |
| ✅ 通过 | A-37 强制色下配色方案选中卡可辨（{"on":{"bg":"rgb(255, 255, 255)","fg":"rgb(0, 0, 0)","outline":2,"outlineColor":"rgb(55, 0, 110)","border":1,"borderColor":"rgb(0, 0, 0)","shadow":false},"off":{"bg":"rgb(255, 255, 255)","fg":"rgb(0, 0, 0)","outline":0,"outlineColor":"rgb(0, 0, 0)","border":1,"borderColor":"rgb(0, 0, 0)","shadow":false}}） |
| ✅ 通过 | A-38 强制色下表头与首行有分界（{"thead":{"bg":"rgb(255, 255, 255)","fg":"rgb(0, 0, 0)","outline":0,"outlineColor":"rgb(0, 0, 0)","border":1,"borderColor":"rgb(0, 0, 0)","shadow":false},"row":{"bg":"rgb(255, 255, 255)","fg":"rgb(0, 0, 0)","outline":2,"outlineColor":"rgb(55, 0, 110)","border":0,"borderColor":"rgb(0, 0, 0)","shadow":false}}） |
| ✅ 通过 | A-33 强制色模拟已撤销（后续用例回到常规配色）（false） |
| ✅ 通过 | 冲突策略切换（自动加后缀） |
| ✅ 通过 | 冲突策略切回（跳过） |
| ✅ 通过 | A-69 进度条自报数值（role=progressbar + min/max/now + 文字口径 + 名字）（{"busy":"true","hasDialog":true,"liveRole":"status","liveAria":"polite","liveAtomic":"true","liveText":"阶段 B · 落到目标 1/3","barRole":"progressbar","barMin":"0","barMax":"3","barNow":"1","barText":"阶段 B · 落到目标 1/3","barLabel":"执行中…","name":"旅行_001.jpg","count":"1/3","cancel":true,"barWidth":"0.63"}） |
| ✅ 通过 | A-70 进度落在常驻原子播报区，只念阶段与计数、不复读文件名（{"busy":"true","hasDialog":true,"liveRole":"status","liveAria":"polite","liveAtomic":"true","liveText":"阶段 B · 落到目标 1/3","barRole":"progressbar","barMin":"0","barMax":"3","barNow":"1","barText":"阶段 B · 落到目标 1/3","barLabel":"执行中…","name":"旅行_001.jpg","count":"1/3","cancel":true,"barWidth":"0.63"}） |
| ✅ 通过 | A-71 执行中预览弹窗标 aria-busy=true（读屏知道内容在刷新）（4 帧 / {"busy":"true","hasDialog":true,"liveRole":"status","liveAria":"polite","liveAtomic":"true","liveText":"阶段 B · 落到目标 1/3","barRole":"progressbar","barMin":"0","barMax":"3","barNow":"1","barText":"阶段 B · 落到目标 1/3","barLabel":"执行中…","name":"旅行_001.jpg","count":"1/3","cancel":true,"barWidth":"0.63"}） |
| ✅ 通过 | A-71 反证：执行结束后 busy 不再为 true、播报区不留「执行中」旧话（{"busy":"no-dialog","liveText":"","bar":false,"lastBusy":"no-dialog","frames":4}） |
| ✅ 通过 | 批次执行进度：进度条随批次推进变化（已处理/总数 · 当前文件名 · 可取消）（ui={"count":"0/3","phase":"准备批次日志","current":"—","cancel":true,"barWidth":"0"} events=8 distinct=8） |
| ✅ 通过 | 应用 → 2 个完成 + 1 个冲突跳过（未改名文件不参与）（{"total":3,"done":2,"skipped":1,"failed":0}） |
| ✅ 通过 | 冲突文件保持原名 |
| ✅ 通过 | 撤销 → 4 个原名全部恢复（["旧照片 001.jpg","旧照片 002.jpg","旧照片 003.jpg","logo.png"]） |
| ✅ 通过 | 历史面板：批次展示时间 / 条目数 / 成功失败数 / 策略（策略写成中文，不漏内部枚举，A-23）（2027-01-01 02:08 · 更名D:\e2e\旅行 · 2/3 成功 · 1 跳过 · 0 失败策略 跳过冲突行名字已回到执行前，这一批没有可再撤销的内容已撤销） |
| ✅ 通过 | 历史面板：撤销态只在徽章上说一次「已撤销」，另有一句说清后果而不是复述（A-24）（{"undoable":"0","state":"策略 跳过冲突行","chip":"已撤销","reason":"名字已回到执行前，这一批没有可再撤销的内容","text":"2027-01-01 02:08 · 更名D:\\e2e\\旅行 · 2/3 成功 · 1 跳过 · 0 失败策略 跳过冲突行名字已回到执行前） |
| ✅ 通过 | 历史面板：新批次显示「可撤销」（{"undoable":"1","id":"mock-batch-2"}） |
| ✅ 通过 | 历史面板：面板撤销后徽章变「已撤销」，行内不再重复一遍状态（原因说后果，A-24）（{"undoable":"0","state":"策略 跳过冲突行","chip":"已撤销","reason":"名字已回到执行前，这一批没有可再撤销的内容"}） |
| ✅ 通过 | 历史面板：较新批次可撤销时，「撤销到此」可用（多级撤销）（{"index":1,"undoable":"1","disabled":false}） |
| ✅ 通过 | 历史面板：多级撤销后两条批次都变为「已撤销」（[{"undoable":"0","chip":"已撤销"},{"undoable":"0","chip":"已撤销"}]） |
| ✅ 通过 | 设置改为居中弹窗：固定 980×600、不可缩放、左侧 6 类导航 + 右侧滚动内容（{"width":980,"height":600,"tokenWidth":"980px","tokenHeight":"600px","tokenHeader":"62px","centeredX":0,"centeredY":0,"resize":"none","navWidth":220,"mainOverflow":"auto","navCount":6,"active":"appearance","dialogTestId":"settings-dialog","navRadius":"16px","navLeftGap":22,"navTopGap":22,"sectionTopGap":22,"contentRightGap":22,"navMainBottomGap":0,"iconSame":false}） |
| ✅ 通过 | 设置打开时主窗口仍可拖动：遮罩不吃指针、挡板上沿=标题栏高度、标题栏拖动区可命中，设置仍整窗居中（{"maskPointer":"none","veilTop":56,"veilBottom":803,"titlebarH":56,"dragHit":true,"dragRegion":true,"veilBlocking":"auto","vh":803,"centeredX":0,"centeredY":0}） |
| ✅ 通过 | 设置只能由关闭按钮关闭：点焦点外、点弹窗内、按 Esc 都不关（关闭只在右上角按钮）（{"afterVeil":true,"afterDialog":true,"afterEsc":true}） |
| ✅ 通过 | M3 设置左栏是圆角容器，且与右侧内容同顶、同底、左右外边距一致（{"width":980,"height":600,"tokenWidth":"980px","tokenHeight":"600px","tokenHeader":"62px","centeredX":0,"centeredY":0,"resize":"none","navWidth":220,"mainOverflow":"auto","navCount":6,"active":"appearance","dialogTestId":"settings-dialog","navRadius":"16px","navLeftGap":22,"navTopGap":22,"sectionTopGap":22,"contentRightGap":22,"navMainBottomGap":0,"iconSame":false}） |
| ✅ 通过 | 主界面「操作记录」与「快照」使用不同图标（{"iconSame":false}） |
| ✅ 通过 | 设置分类导航可切换：命名安全面板显示且外观面板隐藏（{"active":"names","visible":true,"appearanceHidden":true}） |
| ✅ 通过 | 设置分类支持键盘：↓ 从命名安全移到用户变量并同步焦点（{"active":"vars","focused":"vars","visible":true}） |
| ✅ 通过 | 设置页每个开关都念得出名字：role=switch 的 aria-labelledby 都指向非空标题（A-75）（{"pages":"appearance:1 names:7 vars:0 data:0 updates:1 system:1","switches":5,"selects":5,"unnamedSwitch":[],"unnamedSelect":[],"noHintWired":[],"polluted":0}） |
| ✅ 通过 | 设置页每个下拉都念得出名字与说明：select 的 aria-labelledby 非空、有说明行时 aria-describedby 也非空（A-76）（{"pages":"appearance:1 names:7 vars:0 data:0 updates:1 system:1","switches":5,"selects":5,"unnamedSwitch":[],"unnamedSelect":[],"noHintWired":[],"polluted":0}） |
| ✅ 通过 | 命名只落在控件上：option / 标题 / 说明节点自身不带 aria-labelledby，且六页都有样本（A-77）（{"pages":"appearance:1 names:7 vars:0 data:0 updates:1 system:1","switches":5,"selects":5,"unnamedSwitch":[],"unnamedSelect":[],"noHintWired":[],"polluted":0}） |
| ✅ 通过 | 主界面的开关也念得出名字：设置窗之外的 role=switch 都有 aria-label/aria-labelledby（A-80）（{"total":10,"main":5,"settings":5,"unnamedMain":[],"sample":["遍历","目录","隐藏","替换 · “旧照片 ” → “旅行_” · 第 1 项 / 共 2 项","大小写 · 全部小写 · 第 2 项 / 共 2 项"]}） |
| ✅ 通过 | 规则卡内的启用开关按位置区分：名字带「第几项」且互不相同（A-81）（{"cards":2,"rows":[{"i":1,"label":"替换 · “旧照片 ” → “旅行_” · 第 1 项 / 共 2 项","hasPos":true},{"i":2,"label":"大小写 · 全部小写 · 第 2 项 / 共 2 项","hasPos":true}],"missingPos":[],"duplicate":[],"distinct":2}） |
| ✅ 通过 | 分段单选组念得出组名与当前项：radiogroup + radio/aria-checked，组内恰一个选中、恰一个 Tab 位（A-82）（{"count":3,"bad":[],"names":["界面风格","主题","配色方案"]}） |
| ✅ 通过 | 单选组内按 → 焦点与取值同步移动（A-82）（{"segFocused":true,"arrowMoved":{"key":"dark","darkChecked":"true","theme":"dark"}}） |
| ✅ 通过 | 明暗主题切换 → data-theme=dark 且面板底色变化（{"theme":"dark","panelBg":"rgb(20, 18, 24)"}） |
| ✅ 通过 | 跟随系统主题：settings.theme=system 且系统配色变化时实时跟随（{"storedTheme":"system","sysDark":"dark","sysLight":"light"}） |
| ✅ 通过 | 六套配色各自切换：data-palette 生效且背景/表面/文字/强调/悬停/选中/边框整体更换（{"graphite":{"attr":"graphite","theme":"light","bg":"#eef1f6","panel":"#ffffff","ink":"#131a26","accent":"#2f52e0","accentOn":"#ffffff","accent2":"#0f8ba0","hover":"#f6f9ff","selected":"#eef3ff","border":"#cfd7e4"},"paper":{"attr":"paper","theme":"light","bg":"#f3efe6","panel":"#fffdf8","ink":"#241d16","accent":"#a13b2c","accentOn":"#ffffff","accent2":"#a85f2f","hover":"#fbf7ef","selected":"#f6eee3","border":"#d8cdba"},"ocean":{"attr":"ocean","theme":"light","bg":"#e8eff4","panel":"#fdfeff","ink":"#0d1c26","accent":"#0a6c8c","accentOn":"#ffffff","accent2":"#0d7f99","hover":"#f2f8fb","selected":"#eaf3f7","border":"#c6d6e0"},"moss":{"attr":"moss","theme":"light","bg":"#eff2ea","panel":"#fbfdf7","ink":"#161d13","accent":"#3f7537","accentOn":"#ffffff","accent2":"#6b9a3f","hover":"#f7faf2","selected":"#f1f6eb","border":"#cdd6c1"},"violet":{"attr":"violet","theme":"light","bg":"#f1eff7","panel":"#fffefe","ink":"#1b1526","accent":"#6d3bbf","accentOn":"#ffffff","accent2":"#a155c7","hover":"#f8f5fc","selected":"#f2ebfa","border":"#d2c7df"},"amber":{"attr":"amber","theme":"light","bg":"#f6f0e4","panel":"#fffdf7","ink":"#211a10","accent":"#955600","accentOn":"#ffffff","accent2":"#c07d12","hover":"#fdf7ea","selected":"#f9f0dc","border":"#d8c7aa"}}） |
| ✅ 通过 | 配色方案卡片显示四色色卡预览（每套 4 个色块且有色彩差异）（{"cards":6,"previews":[{"id":"graphite","chips":4,"colors":["rgb(47, 82, 224)","rgb(15, 139, 160)","rgb(238, 241, 246)","rgb(255, 255, 255)"]},{"id":"paper","chips":4,"colors":["rgb(161, 59, 44)","rgb(168, 95, 47)","rgb(243, 239, 230)","rgb(255, 253, 248)"]},{"id":"ocean","chips":4,"colors":["rgb(10, 108, 140)","rgb(13, 127, 153)","rgb(232, 239, 244)","rgb(253, 254, 255)"]},{"id":"moss","chips":4,"colors":["rgb(63, 117, 55)","rgb(107, 154, 63)","rgb(239, 242, 234)","rgb(251, 253, 247)"]},{"id":"violet","chips":4,"colors":["rgb(109, 59, 191)","rgb(161, 85, 199)","rgb(241, 239, 247)","rgb(255, 254, 254)"]},{"id":"amber","chips":4,"colors":["rgb(149, 86, 0)","rgb(192, 125, 18)","rgb(246, 240, 228)","rgb(255, 253, 247)"]}]}） |
| ✅ 通过 | 六套配色在亮/暗主题下正文与按钮文字对比度达标（正文 ≥4.5、强调按钮 ≥4.5、强调对底 ≥3）（{"light-graphite":{"ink":15.41,"accentOn":6.17,"accentBg":5.45},"light-paper":{"ink":14.5,"accentOn":6.61,"accentBg":5.76},"light-ocean":{"ink":14.93,"accentOn":5.94,"accentBg":5.11},"light-moss":{"ink":15.22,"accentOn":5.51,"accentBg":4.87},"light-violet":{"ink":15.59,"accentOn":6.93,"accentBg":6.09},"light-amber":{"ink":15.17,"accentOn":5.82,"accentBg":5.13},"dark-graphite":{"ink":16.48,"accentOn":7.39,"accentBg":7.39},"dark-paper":{"ink":15.6,"accentOn":7.25,"accentBg":7.25},"dark-ocean":{"ink":16.28,"accentOn":9.57,"accentBg":9.57},"dark-moss":{"ink":16.48,"accentOn":10.56,"accentBg":10.56},"dark-violet":{"ink":16.42,"accentOn":8.72,"accentBg":8.83},"dark-amber":{"ink":16.28,"accentOn":9.97,"accentBg":10.08}}） |
| ✅ 通过 | 弹窗角色令牌：三套皮肤的圆角/阴影/头部底色各不相同（{"hig":{"radius":"10px","shadow":"rgba(0, 0, 0, 0.25) 0px 38px 90px 0px, rgba(0, 0, 0, 0.05) 0px 0px 2px 0px, rgba(0, 0, 0, 0.6) 0px 0px 1px 0px","bg":"rgb(246, 246, 246)","headBg":"rgb(246, 246, 246)"},"fluent":{"radius":"8px","shadow":"rgba(0, 0, 0, 0.24) 0px 32px 64px 0px, rgba(0, 0, 0, 0.2) 0px 0px 8px 0px","bg":"rgb(255, 255, 255)","headBg":"rgb(255, 255, 255)"},"material":{"radius":"28px","shadow":"rgba(0, 0, 0, 0.15) 0px 4px 8px 3px, rgba(0, 0, 0, 0.3) 0px 1px 3px 0px","bg":"rgb(236, 230, 240)","headBg":"rgb(236, 230, 240)"}}） |
| ✅ 通过 | 三套界面风格（HIG / Fluent 2 / Material 3）：data-ui 生效，标题栏与卡片形状按各自规范切换（{"hig":{"attr":"hig","titleH":47,"toolbarH":54,"mainRadius":"14px","mainBg":"rgb(255, 255, 255)","workspaceBg":"rgb(238, 241, 246)","listHeadBg":"rgba(0, 0, 0, 0)","tableBg":"rgba(0, 0, 0, 0)","tableRadius":"0px","pathH":41,"listHeadH":44,"theadH":31,"theadBg":"rgb(255, 255, 255)","theadPos":"sticky","rowH":42,"rulesBg":"rgb(248, 248, 250)","pathRadius":"0px","navDisplay":"missing","navW":0,"rulesWidth":312,"rulesVar":312,"dwHeadH":44,"dwBodyH":118,"inspectorH":164,"settingsCenterY":23,"settingsH":32,"winCenters":[23,23,23],"winHeights":[30,30,30],"dialogRadius":"10px","dialogShadow":"rgba(0, 0, 0, 0.25) 0px 38px 90px 0px, rgba(0, 0, 0, 0.05) 0px 0px 2px 0px, rgba(0, 0, 0, 0.6) 0px 0px 1px 0px","dialogBg":"rgb(246, 246, 246)","dialogHeadBg":"rgb(246, 246, 246)"},"fluent":{"attr":"fluent","titleH":38,"toolbarH":53,"mainRadius":"0px","mainBg":"rgb(255, 255, 255)","workspaceBg":"rgb(255, 255, 255)","listHeadBg":"rgb(255, 255, 255)","tableBg":"rgba(0, 0, 0, 0)","tableRadius":"0px","pathH":39,"listHeadH":44,"theadH":31,"theadBg":"rgb(255, 255, 255)","theadPos":"sticky","rowH":39,"rulesBg":"rgb(250, 250, 250)","pathRadius":"0px","navDisplay":"missing","navW":0,"rulesWidth":320,"rulesVar":320,"dwHeadH":44,"dwBodyH":119,"inspectorH":164,"settingsCenterY":18.5,"settingsH":28,"winCenters":[18.5,18.5,18.5],"winHeights":[28,28,28],"dialogRadius":"8px","dialogShadow":"rgba(0, 0, 0, 0.24) 0px 32px 64px 0px, rgba(0, 0, 0, 0.2) 0px 0px 8px 0px","dialogBg":"rgb(255, 255, 255)","dialogHeadBg":"rgb(255, 255, 255)"},"material":{"attr":"material","titleH":56,"toolbarH":58,"mainRadius":"0px","mainBg":"rgba(0, 0, 0, 0)","workspaceBg":"rgb(254, 247, 255)","listHeadBg":"rgb(255, 255, 255)","tableBg":"rgb(255, 255, 255)","tableRadius":"20px","pathH":38,"listHeadH":44,"theadH":34,"theadBg":"rgb(255, 255, 255)","theadPos":"sticky","rowH":47,"rulesBg":"rgb(255, 255, 255)","pathRadius":"999px","navDisplay":"missing","navW":0,"rulesWidth":306,"rulesVar":306,"dwHeadH":44,"dwBodyH":126,"inspectorH":170,"settingsCenterY":28,"settingsH":34,"winCenters":[28,28,28],"winHeights":[34,34,34],"dialogRadius":"28px","dialogShadow":"rgba(0, 0, 0, 0.15) 0px 4px 8px 3px, rgba(0, 0, 0, 0.3) 0px 1px 3px 0px","dialogBg":"rgb(236, 230, 240)","dialogHeadBg":"rgb(236, 230, 240)"}}） |
| ✅ 通过 | M3：左栏已删除（无 .nav）、规则链宽度取 M3 规范默认 306、命令条收起低频命令（{"nav":"missing","rules":306}） |
| ✅ 通过 | M3 底色分层：文件列表卡与规则卡为白色，工作区为 #fef7ff（{"main":"rgba(0, 0, 0, 0)","table":"rgb(255, 255, 255)","tableRadius":"20px","listHead":"rgb(255, 255, 255)","rules":"rgb(255, 255, 255)","workspace":"rgb(254, 247, 255)"}） |
| ✅ 通过 | 三套皮肤的粘性表头都有不透明背板（滚动行不得从表头底下穿出）（[{"id":"hig","bg":"rgb(255, 255, 255)","pos":"sticky","alpha":1},{"id":"fluent","bg":"rgb(255, 255, 255)","pos":"sticky","alpha":1},{"id":"material","bg":"rgb(255, 255, 255)","pos":"sticky","alpha":1}]） |
| ✅ 通过 | Fluent 2 右上角最小化 / 最大化 / 关闭三键与设置按钮同高同轴（{"settings":[18.5,28],"controls":[[18.5,28],[18.5,28],[18.5,28]]}） |
| ✅ 通过 | M3 选中文件不再自动展开检查器（折叠状态由用户决定）（{"inspectorClosedBeforeSelect":true,"inspectorStayedClosed":true}） |
| ✅ 通过 | M3 属性页按设计稿：104×76 缩略图 + 概览/动作三栏，底部按钮完整可见（{"thumb":[104,76],"columns":"104px 658px 238px","barH":170}） |
| ✅ 通过 | 检查器开合不写入设置（重启统一收起，不自动展开）（undefined） |
| ✅ 通过 | 界面风格写入设置：切回 material 后 settings.uiStyle=material（material） |
| ✅ 通过 | 明暗与配色分别持久化：settings 同时记录 graphite 与 dark（{"palette":"graphite","theme":"dark"}） |
| ✅ 通过 | hig 暗色外壳：标题栏/命令条/路径条/规则栏/检查器/执行条全部为深色表面（{"titlebar":[0.0823529,0.101961,0.137255],"toolbar":[0.0823529,0.101961,0.137255],"pathbar":[29,35,49],"rules":[29,35,49],"inspector":[21,26,35],"actionbar":[0.0823529,0.101961,0.137255]}） |
| ✅ 通过 | fluent 暗色外壳：标题栏/命令条/路径条/规则栏/检查器/执行条全部为深色表面（{"titlebar":[29,35,49],"toolbar":[21,26,35],"pathbar":[29,35,49],"rules":[21,26,35],"inspector":[21,26,35],"actionbar":[29,35,49]}） |
| ✅ 通过 | material 暗色外壳：标题栏/命令条/路径条/规则栏/检查器/执行条全部为深色表面（{"titlebar":[20,18,24],"toolbar":[20,18,24],"pathbar":[43,41,48],"rules":[33,31,38],"inspector":[33,31,38],"actionbar":[20,18,24]}） |
| ✅ 通过 | 设置弹窗三套皮肤各自落地：HIG 14px / Fluent 8px / M3 28px，侧栏宽度与选中胶囊也不同（{"tokens":{"hig":{"radius":14,"navWidth":208,"navItemHeight":34,"navItemRadius":7,"sectionRadius":10,"headerHeight":56},"fluent":{"radius":8,"navWidth":212,"navItemHeight":36,"navItemRadius":4,"sectionRadius":4,"headerHeight":56},"material":{"radius":28,"navWidth":220,"navItemHeight":40,"navItemRadius":999,"sectionRadius":16,"headerHeight":62}},"actual":{"hig":{"radius":"14px","tokenRadius":"14px","tokenNavWidth":"208px","tokenHeader":"56px","tokenItemRadius":"7px","tokenItemHeight":"34px","tokenSectionRadius":"10px","navWidth":208,"itemHeight":34,"itemRadius":"7px","itemBg":"rgb(27, 36, 64)","navBg":"color(srgb 0.111216 0.134431 0.187765)","sectionRadius":"10px"},"fluent":{"radius":"8px","tokenRadius":"8px","tokenNavWidth":"212px","tokenHeader":"56px","tokenItemRadius":"4px","tokenItemHeight":"36px","tokenSectionRadius":"4px","navWidth":212,"itemHeight":36,"itemRadius":"4px","itemBg":"rgb(21, 26, 35)","navBg":"color(srgb 0.128784 0.154196 0.206902)","sectionRadius":"4px"},"material":{"radius":"28px","tokenRadius":"28px","tokenNavWidth":"220px","tokenHeader":"62px","tokenItemRadius":"999px","tokenItemHeight":"40px","tokenSectionRadius":"16px","navWidth":220,"itemHeight":40,"itemRadius":"999px","itemBg":"rgb(27, 36, 64)","navBg":"rgb(43, 41, 48)","sectionRadius":"16px"}}}） |
| ✅ 通过 | 策略面板默认值（255 / 阻止 / 阻止 / 本地化备用名 / 关）（{"max":"255","long":"block","empty":"block","fallback":"","fallbackPlaceholder":"未命名","fallbackDisabled":true,"skip":"false"}） |
| ✅ 通过 | 空名处理切到「备用名」后备用名输入框可用（false） |
| ✅ 通过 | 元数据弹窗展示图片尺寸与只读标识（只读元数据只读旧照片 001.jpg · D:\e2e\旅行\旧照片 001.jpg图片JPEG 图像尺寸1920 × 1080 px文件大小2.3 MB未发现 EXIF 信息（可能是截图、导出图或已剥离元数据）本面板仅读取展示，不会修改文） |
| ✅ 通过 | 方案导出有未保存名称时取消先确认（可返回继续编辑）（{"confirm":1,"stillOpen":true}） |
| ✅ 通过 | 方案导出 → JSON 写入（版本 + 校验） |
| ✅ 通过 | 方案 JSON 结构完整（rules 为数组）（rules=2） |
| ✅ 通过 | 方案导入 → 显示校验通过与替换冲突提示 |
| ✅ 通过 | 方案导入 → 规则链已替换（replace,case） |
| ✅ 通过 | 不兼容方案（v2）→ 明确错误且不允许导入（无法导入该文件方案版本 v2 高于当前支持的 v1，请升级应用后再导入） |
| ✅ 通过 | 「⋯」菜单经真实指针可展开且提供 CSV / Excel / HTML / TSV 四种格式（4） |
| ✅ 通过 | 「⋯」里导出项文案可读且顺序为 CSV / Excel / HTML / TSV（["CSV（逗号分隔）","Excel 工作簿（.xlsx）","HTML 表格","TSV（制表符分隔）"]） |
| ✅ 通过 | 「⋯」菜单文案不被截断（含混排长文案 Excel 工作簿 / TSV 制表符分隔）（[]） |
| ✅ 通过 | CSV 导出 → 表头 + 原名/新名/状态/错误原因（6 行） |
| ✅ 通过 | CSV 含冲突原因文本（[{"name":"logo.png","status":""},{"name":"旧照片 003.jpg","status":""},{"name":"旧照片 002.jpg","status":""},{"name":"旧照片 001.jpg","status":""}] ﻿原文件名,新文件名,状态,原因
旧照片 001.jpg,旅行_001.jpg,可执行,
旧照片 002.jpg,旅行_002.jpg,未勾选,
旧照片 003.jpg,E2E 导出冲突.txt,未勾选,
logo.png,E2E 导出冲突.txt,未勾选,
） |
| ✅ 通过 | TSV 导出 → BOM + 制表符四列表头，行数与 CSV 一致（6 行 / 原文件名	新文件名	状态	原因） |
| ✅ 通过 | HTML 导出 → 完整文档 + 转义表格 + 中文表头（1642 字符） |
| ✅ 通过 | xlsx 导出 → 合法 ZIP 头、含工作簿/工作表/中文单元格（PK制式=true · 5238 字节） |
| ✅ 通过 | 窄窗 1100×640：「⋯」菜单完整落在可视区内，不横向溢出（{"l":740,"t":207,"r":972,"b":426,"vw":1100,"vh":640,"scroll":false}） |
| ✅ 通过 | 编号「始于」可选 0（默认 1，改为 0 后预览出现 000）（start=0） |
| ✅ 通过 | 隐藏“位置”列 → 表头与行同步减少（th=6, cell=6） |
| ✅ 通过 | 列显示设置持久化（localStorage） |
| ✅ 通过 | 拖动表头调整列宽并持久化（448→488px, stored=488） |
| ✅ 通过 | 拖动列宽进行态：全窗保持 col-resize、拖动期禁选文本、被调列有进行态标记，松手后复位（A-44）（{"resizeLive":{"bodyCursor":"col-resize","userSelect":"none","marked":true,"selection":0},"resizeReset":{"bodyCursor":"auto","userSelect":"auto"}}） |
| ✅ 通过 | 列菜单有「自动列宽」按钮且文案本地化（label=自动列宽） |
| ✅ 通过 | 自动列宽写入每列宽度并夹在上下界内（{"name":160,"newName":140,"status":90,"size":62,"modified":108}） |
| ✅ 通过 | 自动列宽后 name 列真的按内容变宽（不小于最小可读宽）（160px） |
| ✅ 通过 | 双击分隔线只自适应这一列（size 落在 62..96，name 不变）（size=62, name=160） |
| ✅ 通过 | 自动列宽后表头与行仍逐列对齐（各列左边界最大 Δ ≤ 1px）（Δ=0） |
| ✅ 通过 | 重置列宽清空自定义宽度（{}） |
| ✅ 通过 | 名称列固定第一列且不可拖动（name,newName,status,location,size,modified, draggable=false） |
| ✅ 通过 | 拖动表头改变列顺序并持久化（name,newName,status,location,size,modified → name,newName,status,modified,location,size） |
| ✅ 通过 | 再次拖动可把列顺序还原（顺序与拖动前一致）（name,newName,status,location,size,modified） |
| ✅ 通过 | HIG 检查器「时间」首屏为三列固定时间，批量方式收进更多方式（{"cols":3,"fixed":true,"shift":false,"more":true}） |
| ✅ 通过 | 时间面板 → 不支持的创建时间字段禁用并标注 |
| ✅ 通过 | 时间预览 → 切到批量平移后原值 → 新值（默认平移 1 天）（2025-01-01 08:00→2025-01-02 08:00） |
| ✅ 通过 | 时间预览随偏移量实时变化（2025-01-01 08:00→2025-01-02 08:00 → 2025-01-01 08:00→2025-01-03 08:00） |
| ✅ 通过 | 时间面板：偏移量、单位、固定时间等输入都念得出字段名（A-84）（{"count":2,"bad":[]}） |
| ✅ 通过 | 随机预览 → 每个文件落在所选区间且取值不同（2020-01-06 07:19 \| 2020-01-03 02:33 \| 2020-01-09 13:58 \| 2020-01-02 21:57） |
| ✅ 通过 | 时间面板提供 EXIF 拍摄时间写入开关 |
| ✅ 通过 | 时间修改 → 逐条结果面板 + 可撤销提示（4 成功 · 0 跳过 · 0 失败批次 mock-batch-6 已写入日志，可在「操作记录」撤销撤销本次关闭） |
| ✅ 通过 | 左栏整体删除：无 .nav/.nav-item 残留，命令条「添加文件夹」之后是快照 / 方案库 / 操作历史，规则链在搜索左侧（{"navGone":true,"navRemnants":0,"recordIds":["nav-snapshot","nav-plan","nav-history"],"recordAfterAddFolder":true,"oldPages":[],"segments":["inspector-tab-attrs","inspector-tab-meta","inspector-tab-time","inspector-tab-organize","inspector-tab-exif","inspector-tab-encoding","inspector-tab-trace"],"footSettings":false,"rulesOnRight":true}） |
| ✅ 通过 | 抽屉头部七段分段齐全（属性 / 元数据 / 时间 / 归类 / EXIF / 编码 / 归因）（["inspector-tab-attrs","inspector-tab-meta","inspector-tab-time","inspector-tab-organize","inspector-tab-exif","inspector-tab-encoding","inspector-tab-trace"]） |
| ✅ 通过 | 抽屉分段 attrs → 选中态正确，抽屉贴在内容列底部（列表与规则链不被替换）（{"selected":"true","inline":true,"collapsed":"false","main":true,"rules":true,"scope":"详情"}） |
| ✅ 通过 | 抽屉分段 meta → 选中态正确，抽屉贴在内容列底部（列表与规则链不被替换）（{"selected":"true","inline":true,"collapsed":"false","main":true,"rules":true,"scope":"详情"}） |
| ✅ 通过 | 抽屉分段 time → 选中态正确，抽屉贴在内容列底部（列表与规则链不被替换）（{"selected":"true","inline":true,"collapsed":"false","main":true,"rules":true,"scope":"详情"}） |
| ✅ 通过 | 抽屉分段 organize → 选中态正确，抽屉贴在内容列底部（列表与规则链不被替换）（{"selected":"true","inline":true,"collapsed":"false","main":true,"rules":true,"scope":"详情"}） |
| ✅ 通过 | 抽屉分段 exif → 选中态正确，抽屉贴在内容列底部（列表与规则链不被替换）（{"selected":"true","inline":true,"collapsed":"false","main":true,"rules":true,"scope":"详情"}） |
| ✅ 通过 | 抽屉分段 encoding → 选中态正确，抽屉贴在内容列底部（列表与规则链不被替换）（{"selected":"true","inline":true,"collapsed":"false","main":true,"rules":true,"scope":"详情"}） |
| ✅ 通过 | 检查器页签 attrs：面板带 tabpanel 角色并回指选中页签、页签 aria-controls 指回面板、只有选中项在 Tab 序（{"tabRole":"tab","selected":"true","controls":"insp-panel-attrs","tabId":"insp-tab-attrs","panelRole":"tabpanel","panelId":"insp-panel-attrs","panelLabelled":"insp-tab-attrs","tabs":7,"zeroAt":0,"selectedAt":0}） |
| ✅ 通过 | 检查器页签 meta：面板带 tabpanel 角色并回指选中页签、页签 aria-controls 指回面板、只有选中项在 Tab 序（{"tabRole":"tab","selected":"true","controls":"insp-panel-meta","tabId":"insp-tab-meta","panelRole":"tabpanel","panelId":"insp-panel-meta","panelLabelled":"insp-tab-meta","tabs":7,"zeroAt":1,"selectedAt":1}） |
| ✅ 通过 | 检查器页签 time：面板带 tabpanel 角色并回指选中页签、页签 aria-controls 指回面板、只有选中项在 Tab 序（{"tabRole":"tab","selected":"true","controls":"insp-panel-time","tabId":"insp-tab-time","panelRole":"tabpanel","panelId":"insp-panel-time","panelLabelled":"insp-tab-time","tabs":7,"zeroAt":2,"selectedAt":2}） |
| ✅ 通过 | 检查器页签 organize：面板带 tabpanel 角色并回指选中页签、页签 aria-controls 指回面板、只有选中项在 Tab 序（{"tabRole":"tab","selected":"true","controls":"insp-panel-organize","tabId":"insp-tab-organize","panelRole":"tabpanel","panelId":"insp-panel-organize","panelLabelled":"insp-tab-organize","tabs":7,"zeroAt":3,"selectedAt":3}） |
| ✅ 通过 | 检查器页签 exif：面板带 tabpanel 角色并回指选中页签、页签 aria-controls 指回面板、只有选中项在 Tab 序（{"tabRole":"tab","selected":"true","controls":"insp-panel-exif","tabId":"insp-tab-exif","panelRole":"tabpanel","panelId":"insp-panel-exif","panelLabelled":"insp-tab-exif","tabs":7,"zeroAt":4,"selectedAt":4}） |
| ✅ 通过 | 检查器页签 encoding：面板带 tabpanel 角色并回指选中页签、页签 aria-controls 指回面板、只有选中项在 Tab 序（{"tabRole":"tab","selected":"true","controls":"insp-panel-encoding","tabId":"insp-tab-encoding","panelRole":"tabpanel","panelId":"insp-panel-encoding","panelLabelled":"insp-tab-encoding","tabs":7,"zeroAt":5,"selectedAt":5}） |
| ✅ 通过 | 检查器页签 trace：面板带 tabpanel 角色并回指选中页签、页签 aria-controls 指回面板、只有选中项在 Tab 序（{"tabRole":"tab","selected":"true","controls":"insp-panel-trace","tabId":"insp-tab-trace","panelRole":"tabpanel","panelId":"insp-panel-trace","panelLabelled":"insp-tab-trace","tabs":7,"zeroAt":6,"selectedAt":6}） |
| ✅ 通过 | 检查器页签键盘：→ / End / Home / ← 切页，焦点跟着选中项走（含首尾回绕）（{"start":{"mode":"attrs","focus":"inspector-tab-attrs"},"right":{"mode":"meta","focus":"inspector-tab-meta"},"end":{"mode":"trace","focus":"inspector-tab-trace"},"home":{"mode":"attrs","focus":"inspector-tab-attrs"},"wrap":{"mode":"trace","focus":"inspector-tab-trace"}}） |
| ✅ 通过 | 更名列表即主视图（无独立「重命名」入口）：页头标题在、页签条已彻底消失（{"main":true,"head":"重命名列表","tabs":0,"navRenameGone":true}） |
| ✅ 通过 | 记录窗与方案/快照同为居中工具窗（水平居中、720 宽、遮罩居中）（{"left":360,"right":1080,"w":720,"vw":1440,"justify":"center","radius":"28px"}） |
| ✅ 通过 | A-28 快照窗按 Esc 可关闭 |
| ✅ 通过 | A-28 方案库按 Esc 可关闭 |
| ✅ 通过 | 打开检查器 → 文件列表与规则链仍在同一屏（不整页替换工作台）（{"scope":"详情","count":4,"main":true,"rules":true,"width":1086,"mainWidth":1102,"mainContentWidth":1086,"below":true,"expanded":"true"}） |
| ✅ 通过 | 检查器头部显示「详情」，目标计数与列表勾选一致（详情 / 列表勾选 4） |
| ✅ 通过 | 检查器是压在列表下方的底部抽屉（与内容列同宽、位于表格之下，不再占右栏 320px）（{"scope":"详情","count":4,"main":true,"rules":true,"width":1086,"mainWidth":1102,"mainContentWidth":1086,"below":true,"expanded":"true"}） |
| ✅ 通过 | 抽屉可收起成一条 44px 头部（正文隐藏，不是整块消失）（{"state":"true","head":44,"body":0}） |
| ✅ 通过 | 再点一次恢复展开（data-collapsed=false 且正文回来）（false） |
| ✅ 通过 | ≤1100 窄窗：抽屉依旧在内容列底部（不降级成覆盖列表的浮层）（{"position":"static","mainWidth":1100,"inMain":true}） |
| ✅ 通过 | 1100 未固定：列表头无「规则链 N」入口、不占分栏，浮层处于收起态（{"innerWidth":1100,"toolbarEntry":false,"paneRules":false,"peek":true,"peekOpen":"false","splitter":false,"mainWidth":1100}） |
| ✅ 通过 | 1100 进热区即亮提示线：宽 2px、高 min(260, 76% 热区)、两端竖向淡出，且热区高度=文件列表高度（不含列表头/操作条）（{"armed":"true","open":"false","edgeTop":212,"edgeH":373,"edgeW":32,"tableTop":212,"tableH":373,"cueW":"2px","cueH":"260px","cueOpacity":0.92,"cueMask":"linear-gradient(rgba(0, 0, 0, 0) 0px, rgb(0, 0, 0) 24%, rgb(0, 0, 0) 76%, rgba(0, 0, 0, 0) 100%)","innerHeight":800}） |
| ✅ 通过 | 1100 贴右缘 → 浮层浮出且与文件列表卡片四边对齐（上/右/下偏差 ≤1px、圆角 20、宽 320、不挤压列表）（{"open":"true","panel":true,"rightGap":16,"topGap":16,"bottomGap":163,"panelWidth":320,"panelRadius":"20px","card":{"top":168,"right":1084,"bottom":585,"radius":"20px"},"dTop":0,"dRight":0,"dBottom":0,"pin":null,"paneRules":false,"splitter":false,"mainWidth":1100,"ui":"material","cardRightGap":16,"expectCardGap":16}） |
| ✅ 通过 | 1100 窄窗浮层内不出现「固定展开」按钮（窄窗固定无效，按钮必须一起消失）（{"pin":null}） |
| ✅ 通过 | 1100 指针停在热区不动 → 浮层保持展开（不会自己一开一合） |
| ✅ 通过 | 设置弹窗打开时右缘浮层让位（收面板、visibility:hidden、热区不进 Tab 序、弹窗在最上层）（{"present":true,"suppressed":"true","open":"false","panel":false,"visibility":"hidden","edgeTabIndex":-1,"topmost":true}） |
| ✅ 通过 | 关闭设置后右缘浮层恢复可用（suppressed=false、可见、仍保持收起）（{"suppressed":"false","visibility":"visible","open":"false"}） |
| ✅ 通过 | 1100 指针离开 → 浮层自动折叠回收起态 |
| ✅ 通过 | 1100 规则参数框获焦后指针移出浮层 → 面板不收、焦点不丢、键入照常落值（修复前会被收起并丢掉键入）（{"focusKept":{"open":"true","active":"replace-find"},"typedAfterLeave":"q"}） |
| ✅ 通过 | 1100 规则参数框失焦且指针在浮层外 → 浮层恢复自动收起（{"open":"false","active":"BODY"}） |
| ✅ 通过 | 1100 面板按钮获焦用例：焦点确实落在「添加规则」按钮上（add-rule） |
| ✅ 通过 | 1100 面板按钮获焦（非文本输入）时指针离开 → 浮层照旧自动收起（{"open":"false","active":"BODY"}） |
| ✅ 通过 | 1100 添加规则菜单收进视口（底边不出窗口），超高时菜单内部可滚（A-43）（{"inside":true,"bottom":687,"vh":800,"sh":476,"ch":476,"scrollable":false}） |
| ✅ 通过 | 1100 添加规则菜单比浮层宽：指针停在面板矩形之外、菜单之内 → 母面板与菜单都保持显示（修复前会被判失焦一起收走）（{"menuGeom":{"x":704,"y":330,"outsidePanel":true,"menuW":600,"panelW":320},"holdState":{"open":"true","menu":true}}） |
| ✅ 通过 | 1100 指针彻底离开后浮层收起，菜单随之卸载（不留孤儿浮层）（{"leavePoint":{"x":382,"y":288}}） |
| ✅ 通过 | 1100 清理临时规则后浮层重新收起，用例回到不残留状态 |
| ✅ 通过 | 1100 热区获焦 → 浮层展开，光带不被描边拆开（1px 竖线左缘 0、压住面板 1px 描边 + 44px 渐隐右端接在竖线上左缘 -44），不压内容（{"kbd":true,"open":"true","innerBorderLeft":"rgb(232, 238, 249)","innerBorderLeftWidth":"0px","lineContent":"\"\"","lineWidth":1,"lineL":0,"lineOpacity":1,"lineMask":"linear-gradient(rgba(0, 0, 0, 0) 0px, rgb(0, 0, 0) 22%, rgb(0, 0, 0) 78%, rgba(0, 0, 0, 0) 100%)","cueContent":"\"\"","cueWidth":44,"cueL":-44,"cueR":0,"cueT":20,"cueB":20,"cueOpacity":1,"cueMask":"linear-gradient(rgba(0, 0, 0, 0) 0px, rgb(0, 0, 0) 26%, rgb(0, 0, 0) 74%, rgba(0, 0, 0, 0) 100%)","panelRadius":"20px","panelH":417,"shifted":764,"ui":"material","accentRgb":"rgb(130, 155, 255)","expectRadius":20}） |
| ✅ 通过 | 1100 开合动效成对：进场 300ms / 退场 200ms，曲线取本皮肤令牌（进慢退快）（{"ui":"material","enterMs":".3s","enterEase":"cubic-bezier(.05, .7, .1, 1)","enterFadeMs":".18s","exitMs":".2s","exitEase":"cubic-bezier(.3, 0, .8, .15)","exitFadeMs":".12s","entered":true,"phase":"open","transitionProperty":"transform, opacity, box-shadow","transitionDuration":"0.3s, 0.18s, 0.12s","transitionTiming":"cubic-bezier(0.05, 0.7, 0.1, 1), cubic-bezier(0.05, 0.7, 0.1, 1), cubic-bezier(0.2, 0, 0, 1)","enterDurations":[300,180,120]}） |
| ✅ 通过 | 1100 收起先播退场再卸载：逐帧采到 6 帧中间态（向右缘位移 + 透明度下降），退场结束后元素才消失（{"midFrames":6,"last":{"t":216,"gone":true},"first":{"t":0,"phase":"closing","opacity":1,"tx":0,"pe":"none"},"frames":14}） |
| ✅ 通过 | 1100 键盘浮层按 Esc 收起，焦点回到右缘热区（{"open":"false","active":"rules-edge"}） |
| ✅ 通过 | 1440 浮层展开时可见固定按钮且处于未固定态，不占分栏（{"open":"true","paneRules":false,"pin":"false","mainWidth":1440}） |
| ✅ 通过 | 1440 点击固定 → 转常驻分栏（宽度固定为皮肤令牌、无分隔条、浮层让位、aria-pressed=true）（{"open":"none","paneRules":true,"splitter":0,"rulesWidth":306,"rulesToken":306,"dividerWidth":16,"panesWidth":1440,"pin":"true","mainWidth":1102}） |
| ✅ 通过 | 固定后收窄到 1100（窗口最小宽）→ 退回右缘浮层，面板不再标记「已固定」且不出现固定按钮（{"narrow":"true","paneRules":false,"peek":true,"open":"true","pinnedAttr":"false","pin":false}） |
| ✅ 通过 | 1440 取消固定 → 立刻回到自动折叠态（分栏消失、浮层收起、列表恢复宽度）（{"paneRules":false,"splitter":false,"open":"false","pin":null,"mainWidth":1440}） |
| ✅ 通过 | 无抽屉时提示条贴右侧边距（right ≈ 视口右缘 − space-6）（vw=1440 pillRight=1424.0 space6=16 data-drawer=0） |
| ✅ 通过 | 记录窗打开时提示条走顶部让位，与弹窗矩形不相交（overModal=1 pillBottom=46.0 dialogTop=90.6 data-drawer=0） |
| ✅ 通过 | 信息抽屉（560px）展开：提示条让位到抽屉左侧，不与之重叠（pillRight=864.0 drawerLeft=864.0 width=560 data-drawer=1） |
| ✅ 通过 | 底部检查器展开：提示条与检查器矩形不相交（pill=[1004,686,1424,724] dock=[16,736,1424,832]） |
| ✅ 通过 | 列表取消勾选一行 → 检查器计数同步减一（同一份选择源）（详情 / 列表勾选 3） |
| ✅ 通过 | HIG 检查器属性页为缩略图 + 文件概览 + 右侧动作三栏，属性写回默认收起（{"w":104,"h":76,"cols":["104px","1014px","238px"],"side":true,"sideButtons":["编辑元数据","加入整理队列"],"opsDisplay":"none"}） |
| ✅ 通过 | 归因页签接线：data-mode=trace，四个分支（列表 / 多选 / 空链 / 关闭收集）恰好出现一个（{"mode":"trace","branch":{"inspector-trace":true,"inspector-trace-multi":false,"inspector-trace-empty":false,"inspector-trace-off":false}}） |
| ✅ 通过 | 归因页签顶部说明条非空（讲清这一步在做什么）（按执行顺序列出规则链的每一步：这条规则改了什么、哪条未命中。） |
| ✅ 通过 | 归因页签正文按内容自适应（material：上限 304px，至少容纳 3 行）（{"bodyH":186,"cap":304,"steps":3}） |
| ✅ 通过 | 归因列表：计数行含「规则数 · 命中数」，且命中 + 未命中 = 步骤数（{"count":"3 条规则 · 1 条命中","hits":1,"misses":2}） |
| ✅ 通过 | 归因行几何对齐 inspector-trace.tokens.json（material：行高 36 / 圆角 12 / 字号 13）（{"mode":"trace","branch":{"inspector-trace":true,"inspector-trace-multi":false,"inspector-trace-empty":false,"inspector-trace-off":false},"onBranches":1,"note":"按执行顺序列出规则链的每一步：这条规则改了什么、哪条未命中。","count":"3 条规则 · 1 条命中","steps":3,"hits":1,"misses":2,"rowH":36,"radius":12,"font":13,"indexW":22,"indexH":22,"nameFont":13,"bodyH":186,"innerH":900}） |
| ✅ 通过 | HIG 检查器属性写回可展开，展开后仍保留只读/隐藏等批量写回控件（{"display":"block","toggle":"true","readonlyCtrl":true}） |
| ✅ 通过 | 属性写回四行都是有名有选中的单选组（A-82）（{"count":4,"bad":[],"names":["只读","隐藏","系统","存档"]}） |
| ✅ 通过 | 检查器「时间」页签复用真实批量读取，行数与勾选数一致（3 行 / 勾选 3） |
| ✅ 通过 | HIG 检查器「时间」页签为三列字段网格（{"cols":3,"fixed":true,"more":true,"fields":4}） |
| ✅ 通过 | 时间更多方式（相对/固定/随机）是有名有选中的单选组（A-82）（{"count":1,"bad":[],"names":["时间属性"]}） |
| ✅ 通过 | 检查器「元数据」页签复用真实编辑器，并说明只写入勾选的文件（只写入勾选的文件；逐字段勾选后才会保存，并保留可还原的备份。） |
| ✅ 通过 | HIG 检查器「元数据」页签默认三列三字段，其余收进更多字段（{"cols":3,"rows":3,"more":true}） |
| ✅ 通过 | HIG 检查器「元数据」更多字段可展开全部字段（{"rows":16,"expanded":"true"}） |
| ✅ 通过 | HIG 检查器「EXIF」页签为三列范围选择 + 动作区（{"cols":3,"scopes":6,"actions":true}） |
| ✅ 通过 | 检查器「归类」页签按勾选生成移动预览（3 行） |
| ✅ 通过 | HIG 检查器「归类」首屏为目标目录 + 子目录模板，整理方式收进更多方式（{"root":true,"template":true,"advanced":true,"kind":false}） |
| ✅ 通过 | HIG 检查器归类页签主按钮完整落在抽屉可视区内（{"bodyBottom":832,"panelBottom":832,"panelTop":662,"footBottom":820,"btnBottom":820,"btnTop":795}） |
| ✅ 通过 | HIG 检查器「归类」更多方式可展开五种整理方式（{"kind":true,"expanded":"true"}） |
| ✅ 通过 | 关闭检查器 → 工作台恢复，开关收起状态同步（{"gone":true,"expanded":"false","main":true}） |
| ✅ 通过 | 列表未勾选 → 检查器显示空态、保持列表勾选为 0（不再由页面自动全选）（{"selectedBefore":0,"autoPanel":{"empty":true,"scope":"详情","count":0,"selected":0,"main":true}}） |
| ✅ 通过 | 抽屉「元数据」分段复用真实编辑器，目标计数与列表勾选一致（{"fields":true,"unsupported":false,"hasApply":true,"scope":"详情","count":1}） |
| ✅ 通过 | 属性预览 → 可写 → 只读（原值 → 新值）（文件只读 / 隐藏 / 系统 / 存档（原 → 新）状态旧照片 001.jpg可写 / 可见 / 非系统 / 未存档→只读 / 可见 / 非系统 / 未存档待写入旧照片 002.jpg可写 / 可见 / 非系统 / 未存档→只读 / 可见 / 非系统 / 未存档待写入旧照片 003.jpg只读 / 可见 / 非系统 /） |
| ✅ 通过 | 属性面板提供「取反」模式（只读 / 隐藏） |
| ✅ 通过 | 取反预览 → 可写变只读、只读变可写（逐行原值→取反值）（文件只读 / 隐藏 / 系统 / 存档（原 → 新）状态旧照片 001.jpg可写 / 可见 / 非系统 / 未存档→只读 / 可见 / 非系统 / 未存档待写入旧照片 002.jpg可写 / 可见 / 非系统 / 未存档→只读 / 可见 / 非系统 / 未存档待写入旧照片 003.jpg只读 / 可见 / 非系统 /） |
| ✅ 通过 | 属性面板列出独立备份（撤销后仍在，按时间倒序）（rows=2） |
| ✅ 通过 | 属性还原 → 提示条给出还原/无需改动计数（已还原 3，无需改动 0，文件已不在 0，失败 0） |
| ✅ 通过 | 归类预览 → 正则捕获组生成目标子目录（ready=3） |
| ✅ 通过 | 归类预览 → 目标路径使用捕获组值与默认根目录（d:\e2e\归类结果\001\旧照片 001.jpg \| d:\e2e\归类结果\002\旧照片 002.jpg \| d:\e2e\归类结果\003\旧照片 003.jpg） |
| ✅ 通过 | 归类默认根目录 = 勾选文件共同父目录下的「归类结果」（d:\e2e\归类结果） |
| ✅ 通过 | 归类模板 → 默认值为 <EXT>（按扩展名归类）（<EXT>） |
| ✅ 通过 | 归类模板 <EXT>/<DATE:yyyy> → 生成两级目录（jpg / png 各带年份）（d:\e2e\归类结果\jpg\2025\旧照片 001.jpg \| d:\e2e\归类结果\jpg\2025\旧照片 002.jpg \| d:\e2e\归类结果\jpg\2025\旧照片 003.jpg \| d:\e2e\归类结果\png\2025\logo.png） |
| ✅ 通过 | 模板含哈希变量 <MD5> → 全部行 invalid 并说明原因（原位置新位置（子目录 / 文件名）状态D:\e2e\旅行\旧照片 001.jpg（无法计算）归类模板不支持哈希变量 <MD5>D:\e2e\旅行\旧照片 002.jpg（无法计算）归类模板不支持哈希变量 <MD5>D:\e2e\旅行\旧照片 003.jpg（无法计算）归类模板不支持哈希变量 <MD5>D:\e2e\设计\logo.png（无法计算）归类模板不） |
| ✅ 通过 | 模板含未知变量 → 提示「未知变量 <FOO>」（原位置新位置（子目录 / 文件名）状态D:\e2e\旅行\旧照片 001.jpg（无法计算）未知变量 <FOO>D:\e2e\旅行\旧照片 002.jpg（无法计算）未知变量 <FOO>D:\e2e\旅行\旧照片 003.jpg（无法计算）未知变量 <FOO>D:\e2e\设计\logo.png（无法计算）未知变量 <FOO>） |
| ✅ 通过 | 模板含 <#> → 出现编号口径输入，按列表顺序 3 位补齐生成目录（shown=true, ready=4, d:\e2e\归类结果\jpg\001\旧照片 001.jpg \| d:\e2e\归类结果\jpg\002\旧照片 002.jpg \| d:\e2e\归类结果\jpg\003\旧照片 003.jpg \| d:\e2e\归类结果\png\004\logo.png） |
| ✅ 通过 | 编号改起始=10、位数=2 → 目录号变 10 / 11 / 12（立即重算预览）（d:\e2e\归类结果\jpg\10\旧照片 001.jpg \| d:\e2e\归类结果\jpg\11\旧照片 002.jpg \| d:\e2e\归类结果\jpg\12\旧照片 003.jpg \| d:\e2e\归类结果\png\13\logo.png） |
| ✅ 通过 | 关闭「含隐藏文件」→ 扫描参数 includeHidden=false 且隐藏文件不进入列表（aria=false, scan=false, rows=4） |
| ✅ 通过 | 开启「含隐藏文件」→ includeHidden=true 且隐藏文件进入列表（scan=true, visible=true） |
| ✅ 通过 | 加入音乐 / Office / PDF / 文本文档后列表共 9 行（rows=9） |
| ✅ 通过 | 页签条彻底下线：list-tabs / list-tab-* / 按类型拆开的只读视图都不再渲染，列表成唯一主视图（{"tabs":0,"views":0,"head":"重命名列表","rows":9,"filters":true,"metaAction":true}） |
| ✅ 通过 | 页头标题固定在「重命名列表」，不再随页签改名（重命名列表） |
| ✅ 通过 | 归类分段直接打开真实移动面板（不再依赖页签行按钮）（true） |
| ✅ 通过 | 属性分段直接打开真实属性面板（不再依赖页签行按钮）（true） |
| ✅ 通过 | 快捷键提示默认不常驻（kbd 默认 opacity 0） |
| ✅ 通过 | `/` 聚焦搜索框 |
| ✅ 通过 | Space 取消当前行勾选（before=9 after=8） |
| ✅ 通过 | Space 再按一次回到原勾选状态（before=9 after=9） |
| ✅ 通过 | F2 打开行内改名输入框并聚焦 |
| ✅ 通过 | 主界面的文本框念得出出处：行内改名框 / 工具栏搜索框 / 路径栏保留与排除框都有名（A-84）（{"count":4,"bad":[]}） |
| ✅ 通过 | Esc 退出行内改名 |
| ✅ 通过 | 切回更名列表（rows=9） |
| ✅ 通过 | 拖放 enter → 注册监听器收到事件并显示高亮遮罩（hit=1） |
| ✅ 通过 | 拖放 over → 命中同一监听器且遮罩保持 |
| ✅ 通过 | 拖放 leave → 遮罩消失（hit=1） |
| ✅ 通过 | 规则区内部拖拽（无 Files）不误触发文件拖放遮罩（overlay=false） |
| ✅ 通过 | 拖放松手后提示拖入计数（已添加 2 个对象） |
| ✅ 通过 | 1100×640 @150% DPI 外层无横向溢出（{"innerWidth":1100,"scrollWidth":1100,"innerHeight":640,"scrollHeight":640,"actionBottom":640,"actionRight":1100,"toolbarBottom":114,"dpr":1.5,"rulesVisible":false}） |
| ✅ 通过 | 1100×640 @150% DPI 窄窗文件表格保留全部七列（不再按宽度丢列）（{"count":7,"visible":7,"labels":["名称","新名称（预览）","执行状态","位置","大小","修改时间"]}） |
| ✅ 通过 | 900 窄窗仍保留全部七列；放得下不横向滚动，放不下时可滚到最后一列（{"table":{"clientWidth":853,"scrollWidth":853,"scrollable":false},"cols":{"count":7,"visible":7}}） |
| ✅ 通过 | 1100×640 @150% DPI 操作条与工具栏未被裁切（{"innerWidth":1100,"scrollWidth":1100,"innerHeight":640,"scrollHeight":640,"actionBottom":640,"actionRight":1100,"toolbarBottom":114,"dpr":1.5,"rulesVisible":false}） |
| ✅ 通过 | 窄窗列表头保留「可执行」计数，只收掉「N 个对象」（{"text":"11 个对象·7 可执行","display":"flex","width":41.921875,"totalShown":false,"readyShown":true}） |
| ✅ 通过 | 1100×640 @150% DPI：设置弹窗水平居中、四边完整落在窗口内；矮窗高度收敛到可用高度（A-40）（{"w":980,"h":556,"left":60,"top":16,"right":1040,"bottom":572,"vw":1100,"vh":640,"cx":0,"cy":26,"dpr":1.5}） |
| ✅ 通过 | 1100×640 @150% DPI：未固定时不占分栏、无分隔条、无列表头入口，浮层收起（{"paneRules":false,"splitter":false,"peekOpen":"false","toolbarEntry":false}） |
| ✅ 通过 | 1100 贴右缘 → 浮层浮出并与文件列表卡片四边对齐，主列宽度不变、无分隔条（{"open":"true","panelWidth":320,"dTop":0,"dRight":0,"dBottom":0,"panelRadius":"20px","cardRadius":"20px","pin":false,"splitter":false,"mainWidth":1100}） |
| ✅ 通过 | 1100 窄窗浮层内不出现「固定展开」按钮（{"pin":false}） |
| ✅ 通过 | 1100 指针离开 → 浮层自动折叠 |
| ✅ 通过 | 1100×640 @150% DPI：底部抽屉不撑破页面，抽屉头部七段与内容都可读（{"innerWidth":1100,"ui":"material","scrollWidth":1100,"innerHeight":640,"tabsClient":420,"tabsScroll":420,"tabsDir":"row","tabsWrap":"nowrap","tabRect":{"x":240,"w":420},"mainW":1100,"navW":0,"panesW":1100,"panesX":0,"rules":false,"viewBottom":572,"viewHeight":126,"segItems":7,"segOverflow":false}） |
| ✅ 通过 | 1100 窄窗自动折叠后文件列表独占分栏，规则链不占宽度（{"mainW":1100,"panesW":1100,"panesX":0,"innerWidth":1100,"rules":false}） |
| ✅ 通过 | 状态筛选：点浮层外自动收起（A-86）（stillOpen=0） |
| ✅ 通过 | 状态筛选：Esc 收起并把焦点还给触发器（A-86）（{"afterEsc":0,"focusBack":true,"focusOn":"触发器"}） |
| ✅ 通过 | 列设置：点浮层外自动收起（A-86）（stillOpen=0） |
| ✅ 通过 | 列设置：Esc 收起并把焦点还给触发器（A-86）（{"afterEsc":0,"focusBack":true,"focusOn":"触发器"}） |
| ✅ 通过 | 列表头「⋯」：点浮层外自动收起（A-86）（stillOpen=0） |
| ✅ 通过 | 列表头「⋯」：Esc 收起并把焦点还给触发器（A-86）（{"afterEsc":0,"focusBack":true,"focusOn":"触发器"}） |
| ✅ 通过 | 清空列表：点浮层外自动收起（A-86）（stillOpen=0） |
| ✅ 通过 | 清空列表：Esc 收起并把焦点还给触发器（A-86）（{"afterEsc":0,"focusBack":true,"focusOn":"触发器"}） |
| ✅ 通过 | 浮层开着 + 检查器开着：一次 Esc 只收浮层，检查器不动、焦点落在触发器（A-95）（{"filterOpen":0,"inspectorOpen":1,"activeTestId":"status-filter"}） |
| ✅ 通过 | 「清空列表」先弹二次确认，文案写明只移出列表、磁盘文件不动，且弹层不越出内容列（{"text":"列表中的 11 个对象会被移出，磁盘上的文件不会被删除或修改。取消清空","rows":11,"confirmLeft":996,"mainRight":1100}） |
| ✅ 通过 | 取消清空 → 列表行数完全不变（rows=11） |
| ✅ 通过 | 确认清空 → 列表回到空态、磁盘文件数量不变、清空按钮转为禁用（{"rows":0,"files":11,"disabled":true,"tabsGone":0}） |
| ✅ 通过 | 清空后重新添加 → 列表恢复 9 行（磁盘文件确实还在）（rows=11） |
| ✅ 通过 | 列表 / 抽屉 / 拖放流程无未捕获页面异常（exceptions=0） |
| ✅ 通过 | 权限失败逐条列出（不是整批一个「失败」）（["access-denied"]） |
| ✅ 通过 | 失败清单按原因汇总（权限不足 1）（权限不足（ACL 拒绝） 1） |
| ✅ 通过 | 权限失败给出「以管理员身份重启」+ 每条「跳过该项」（relaunch=true, skip=1） |
| ✅ 通过 | UAC 取消后继续以普通权限运行（不循环弹窗）（已取消管理员授权，继续以普通权限运行。Program Files 或受限目录中的改名可能仍被拒绝；可随时在「设置」里重新） |
| ✅ 通过 | 跳过该项只移出提示、不影响其它条目 |
| ✅ 通过 | 已提权时明确提示拖放会被 UIPI 拦截并给出替代入口（已以管理员身份运行（C:\Program Files\Renomio）。Windows 的 UIPI 会拦截普通权限资源管理器发来的拖放，拖） |
| ✅ 通过 | UIPI 提示可关闭，不遮挡主界面 |
| ✅ 通过 | 首次启动提示已导入上一版本数据（含文件数与旧目录保留说明）（已导入上一版本（Rename Studio）的数据（3 个文件）。旧数据目录仍保留，可随时回退。关闭） |
| ✅ 通过 | 迁移提示关闭后不再重复弹 |
| ✅ 通过 | 设置「权限与运行」页在 Windows 上含权限区块与管理员开关 |
| ✅ 通过 | 设置提供「从旧版导入数据」手动入口 |
| ✅ 通过 | ja-JP：界面文案确实切换到目标语言（
    Renomioファイルを追加フォルダーを追加スナップショットプラン履歴ルール欄1Ctrl+Kファイルまたはフォ） |
| ✅ 通过 | ja-JP @125%：页面无横向溢出，按钮/表头/操作条无截断（{"innerWidth":1100,"scrollWidth":1100,"buttons":[],"headers":[],"actions":[],"rows":4,"selectionDy":0,"nextDy":0,"nextClipped":false,"nextEllipsis":true,"countWrapped":false,"actionbarH":52}） |
| ✅ 通过 | ja-JP @125%：底栏计数单行不断、下一步溢出必带省略号且不纵向溢出（A-39）（{"dy":0,"nextDy":0,"clipped":false,"ellipsis":true,"wrapped":false,"h":52}） |
| ✅ 通过 | ja-JP @150%：页面无横向溢出，按钮/表头/操作条无截断（{"innerWidth":1100,"scrollWidth":1100,"buttons":[],"headers":[],"actions":[],"rows":4,"selectionDy":0,"nextDy":0,"nextClipped":false,"nextEllipsis":true,"countWrapped":false,"actionbarH":52}） |
| ✅ 通过 | ja-JP @150%：底栏计数单行不断、下一步溢出必带省略号且不纵向溢出（A-39）（{"dy":0,"nextDy":0,"clipped":false,"ellipsis":true,"wrapped":false,"h":52}） |
| ✅ 通过 | es-ES：界面文案确实切换到目标语言（
    RenomioAñadir archivosAñadir carpetaInstantáneasPlanesH） |
| ✅ 通过 | es-ES @125%：页面无横向溢出，按钮/表头/操作条无截断（{"innerWidth":1100,"scrollWidth":1100,"buttons":[],"headers":[],"actions":[],"rows":4,"selectionDy":0,"nextDy":0,"nextClipped":true,"nextEllipsis":true,"countWrapped":false,"actionbarH":52}） |
| ✅ 通过 | es-ES @125%：底栏计数单行不断、下一步溢出必带省略号且不纵向溢出（A-39）（{"dy":0,"nextDy":0,"clipped":true,"ellipsis":true,"wrapped":false,"h":52}） |
| ✅ 通过 | es-ES @150%：页面无横向溢出，按钮/表头/操作条无截断（{"innerWidth":1100,"scrollWidth":1100,"buttons":[],"headers":[],"actions":[],"rows":4,"selectionDy":0,"nextDy":0,"nextClipped":true,"nextEllipsis":true,"countWrapped":false,"actionbarH":52}） |
| ✅ 通过 | es-ES @150%：底栏计数单行不断、下一步溢出必带省略号且不纵向溢出（A-39）（{"dy":0,"nextDy":0,"clipped":true,"ellipsis":true,"wrapped":false,"h":52}） |
| ✅ 通过 | en-US：界面文案确实切换到目标语言（
    RenomioAdd filesAdd folderSnapshotsPlansHistoryRules1Ct） |
| ✅ 通过 | en-US @125%：页面无横向溢出，按钮/表头/操作条无截断（{"innerWidth":1100,"scrollWidth":1100,"buttons":[],"headers":[],"actions":[],"rows":4,"selectionDy":0,"nextDy":0,"nextClipped":false,"nextEllipsis":true,"countWrapped":false,"actionbarH":52}） |
| ✅ 通过 | en-US @125%：底栏计数单行不断、下一步溢出必带省略号且不纵向溢出（A-39）（{"dy":0,"nextDy":0,"clipped":false,"ellipsis":true,"wrapped":false,"h":52}） |
| ✅ 通过 | en-US @150%：页面无横向溢出，按钮/表头/操作条无截断（{"innerWidth":1100,"scrollWidth":1100,"buttons":[],"headers":[],"actions":[],"rows":4,"selectionDy":0,"nextDy":0,"nextClipped":false,"nextEllipsis":true,"countWrapped":false,"actionbarH":52}） |
| ✅ 通过 | en-US @150%：底栏计数单行不断、下一步溢出必带省略号且不纵向溢出（A-39）（{"dy":0,"nextDy":0,"clipped":false,"ellipsis":true,"wrapped":false,"h":52}） |
| ✅ 通过 | 变量插入面板列出常用元变量（FILENAME/NAME/EXT/SUBSTR/DIFNSUBSTR/CRC32/USER1/#）（var-toggle,var-panel,var-FILENAME,var-NAME,var-EXT,var-DOTEXT,var-SUBSTR,var-DIFNSUBSTR,var-DIR,var-DATE,var-TIME,var-SIZE,var-CRC32,var-MD5,var-SHA1,var-USER0,var-USER1,var-#） |
| ✅ 通过 | 点击变量插入到表达式（<#><NAME>） |
| ✅ 通过 | 元变量与序号组合的实时预览（logo.png → logo_001.png）（PNGlogo.png86 KB · 设计logo_001.png.pngReadyD:\e2e\设计86 KB2025-01-04 09:00） |
| ✅ 通过 | 变量面板实时示例（IMG_2048_1.jpg） |
| ✅ 通过 | 规则链为单栏：无两栏网格、编辑器嵌在卡片内、同一时间只展开一条（{"display":"flex","grid":"none","details":1,"inCard":true,"cards":3,"twoColumnDetail":false}） |
| ✅ 通过 | 规则链初始顺序为 replace,number,case（replace,number,case） |
| ✅ 通过 | 拖动排序改变顺序（case,replace,number）（case,replace,number） |
| ✅ 通过 | Alt+↓ 键盘排序改变顺序（replace,case,number）（replace,case,number） |
| ✅ 通过 | 拖拽排序改变顺序（number,replace,case）（{"orderDrag":"number,replace,case","dragProbe":{"log":["dragstart@drag","dragover@rule-card","drop@rule-card","dragend@drag"],"types":["function","function"],"transfer":1}}） |
| ✅ 通过 | 拖拽后展开项仍为 case（未误触折叠）（case） |
| ✅ 通过 | 历史面板：点面板外立即收起（即使输入框尚未失焦）（panels=0） |
| ✅ 通过 | 历史面板：窗口失焦收起（panels=0） |
| ✅ 通过 | 搜索框禁用浏览器自动填充（autocomplete=off）（off） |
| ✅ 通过 | 重启后规则顺序保留（number,replace,case）（number,replace,case） |
| ✅ 通过 | 重启后展开的规则保留（case）（case） |
| ✅ 通过 | 重启后输入框不带上一次会话的内容（case.protect 已清空） |
| ✅ 通过 | 点击折叠后编辑器收起（0） |
| ✅ 通过 | 重启后折叠状态保留（仍为 0 个展开编辑器）（0） |
| ✅ 通过 | 「+」菜单新增「编码转换」，选中后打开对应编辑器（encoding） |
| ✅ 通过 | 编码规则默认 NFC（nfc） |
| ✅ 通过 | 转换方式下拉列出七种模式（nfc,nfd,nfkc,nfkd,half,full,mojibake） |
| ✅ 通过 | 编码转换编辑区：每个控件都从字段标签取名（aria-labelledby / label 包装），不靠 placeholder 兜底（A-83）（{"missing":false,"count":1,"rows":[{"at":"encoding-mode","tag":"select","name":"Conversion","from":"labelledby"}],"bad":[],"weak":[]}） |
| ✅ 通过 | 编码示例行给出转换结果（含箭头）（Sample: Résumé ＡＢＣ１２３ cafÃ© → Résumé ＡＢＣ１２３ cafÃ©） |
| ✅ 通过 | 切到「全角 → 半角」后示例的转换结果里全角字母变半角，重音与乱码样本原样（Sample: Résumé ＡＢＣ１２３ cafÃ© → Résumé ABC123 cafÃ©） |
| ✅ 通过 | 规则摘要随模式变化（编码转换 · 全角 → 半角）（Encoding · Full-width to half-width） |
| ✅ 通过 | 删除编码规则后规则链回到原来的条数（3 vs 3） |
| ✅ 通过 | 「+」菜单新增「脚本」，选中后打开对应编辑器（script） |
| ✅ 通过 | 脚本编辑器有表达式框、变量提示与实时示例（{"box":1,"hint":1,"sample":1}） |
| ✅ 通过 | 脚本规则默认表达式为 upper(name)（upper(name)） |
| ✅ 通过 | 脚本示例把样例名转成大写（PHOTO 2024）（Sample: Photo 2024 → PHOTO 2024） |
| ✅ 通过 | 脚本结果直接成为新主干，扩展名保持（{"scriptBefore":{"oldName":"旧照片 001.jpg","stem":"旧照片 001","ext":".jpg","newName":"旧照片 001.jpg"},"scriptAfter":{"oldName":"旧照片 001.jpg","stem":"旧照片 001","ext":".jpg","newName":"SCRIPT_旧照片 001.jpg"}}） |
| ✅ 通过 | 脚本写错变量 → 编辑器报错且预览回到没有这条脚本时的名字（{"scriptErr":"Unknown variable unknownVar (use name / original / ext / dir / modified / size / u0–u9)","scriptBadName":{"oldName":"旧照片 001.jpg","stem":"旧照片 001","ext":".jpg","newName":"旧照片 001.jpg"},"scriptBaseline":{"oldName":"旧照片 001.jpg","stem":"旧照片 001","ext":".jpg","newName":"旧照片 001.jpg"}}） |
| ✅ 通过 | 脚本规则摘要显示表达式（Script · upper(name)） |
| ✅ 通过 | 删除脚本规则后规则链回到原来的条数（3 vs 3） |
| ✅ 通过 | 「+」菜单新增「中文内码」，选中后打开对应编辑器（codepage） |
| ✅ 通过 | 内码下拉列出三种模式（gbk-fix,to-big5,to-gbk） |
| ✅ 通过 | 内码规则默认 GBK 乱码还原（gbk-fix） |
| ✅ 通过 | 中文内码编辑区：每个控件都从字段标签取名（aria-labelledby / label 包装），不靠 placeholder 兜底（A-83）（{"missing":false,"count":1,"rows":[{"at":"codepage-mode","tag":"select","name":"Codepage mode","from":"labelledby"}],"bad":[],"weak":[]}） |
| ✅ 通过 | 内码示例把 GBK 乱码还原成「测试」（Sample: 娴嬭瘯 → 测试） |
| ✅ 通过 | 切到「简体 → 繁体（Big5 用字）」后示例出现繁体（Sample: 简体中文测试 → 簡體中文測試） |
| ✅ 通过 | 内码规则摘要随模式变化（Codepage · Simplified → Traditional）（Codepage · Simplified → Traditional (Big5 wording)） |
| ✅ 通过 | 删除内码规则后规则链回到原来的条数（3 vs 3） |
| ✅ 通过 | 「+」菜单新增「文件名加密」，选中后打开对应编辑器（encrypt） |
| ✅ 通过 | 加解密规则默认「加密」模式（Encrypt） |
| ✅ 通过 | 口令框是 password 类型，未填口令时示例提示先输入（password / Enter a passphrase to generate the sample.） |
| ✅ 通过 | 填入口令后示例出现 rnc1- 密文（Sample: Finance 2024 Q1 → rnc1-bV08NfszSi2KWiCzPxdMD_KA-vSzVpz7h8oXyPIjl4RfQlGNpKV_EpfeEyNdBeuc） |
| ✅ 通过 | 规则链真实加密首行主干，扩展名保持（{"encryptBefore":{"oldName":"旧照片 001.jpg","ext":".jpg","newName":"rnc1-bx2Gymc0R8AtW6LxSwqhpgi3UjM4djCsZyY0VPNCFG-8MdpSQsRyRBaQsu8740KK.jpg"},"encryptAfter":{"oldName":"旧照片 001.jpg","ext":".jpg","newName":"rnc1-bx2Gymc0R8AtW6LxSwqhpgi3UjM4djCsZyY0VPNCFG-8MdpSQsRyRBaQsu8740KK.jpg"}}） |
| ✅ 通过 | 切到解密后规则摘要随模式变化（Decrypt filename · passphrase set） |
| ✅ 通过 | 删除加解密规则后规则链回到原来的条数（3 vs 3） |
| ✅ 通过 | 键位窗列出 6 条全局快捷键（含规则链）（6） |
| ✅ 通过 | 规则链快捷键默认不占键位，显示「未设置」并给出预设芯片（Not set / 4 个预设） |
| ✅ 通过 | 键位窗默认绑定与旧版一致（Ctrl+K,Ctrl+O,Ctrl+Shift+O,Ctrl+Enter,Ctrl+Z） |
| ✅ 通过 | 键位窗补「列表内快捷键」分区：Space / F2 / Delete / Alt+↑ / Alt+↓ / Enter 六条可查（A-58）（{"exists":true,"title":"List and rule cards","keys":[{"id":"ctx-key-Space","key":"Space","desc":"Select / clear the current row"},{"id":"ctx-key-F2","key":"F2","desc":"Rename the current row"},{"id":"ctx-key-Delete","key":"Delete","desc":"Remove selected items"},{"id":"ctx-key-Alt+ArrowUp","key":"Alt+↑","desc":"Move up one (reorder, focus follows)"},{"id":"ctx-key-Alt+ArrowDown","key":"Alt+↓","desc":"Move down one (reorder, focus follows)"},{"id":"ctx-key-Enter","key":"Enter","desc":"Expand / collapse the rule card"}]}） |
| ✅ 通过 | 录制 Ctrl+Shift+K 后搜索绑定即时更新（Ctrl+Shift+K） |
| ✅ 通过 | 录制冲突组合键被拒绝，并提示占用的命令（That combination is already used by "Search and focus" \| search=Search and focus \| 已存 undo=Ctrl+Z） |
| ✅ 通过 | 录制中按 Esc 只取消录制，键位窗保留（true \| undo=Ctrl+Z） |
| ✅ 通过 | 重启后自定义绑定保留（搜索 = Ctrl+Shift+K）（Ctrl+Shift+K） |
| ✅ 通过 | 自定义绑定真正生效：旧 Ctrl+K 不再命中，新 Ctrl+Shift+K 聚焦搜索（ → global-search） |
| ✅ 通过 | 恢复默认后搜索绑定回到 Ctrl+K（Ctrl+K） |
| ✅ 通过 | 恢复默认后 Ctrl+K 重新聚焦搜索（global-search） |
| ✅ 通过 | 单一布局、五种窗口规模：控件裁切 = 0（{"combos":5,"clipped":0,"samples":[]}） |
| ✅ 通过 | 所有开关滑块居中（上下等间隙、开态贴右关态贴左、滑块为正圆）（{"seen":27,"bad":0,"samples":[]}） |
| ✅ 通过 | 单一布局、五种窗口规模：横向滚动条 = 0（{"horizontal":0,"pageOverflow":0,"samples":[]}） |
| ✅ 通过 | 单一布局、五种窗口规模：控件文字截断 = 0（{"clipped":0,"horizontal":0,"truncated":0,"combos":5,"pageOverflow":0,"switchBad":0,"switchSeen":27,"samples":[]}） |
| ✅ 通过 | 分栏方向恒为左右：文件列表在左、规则链在右（{"1440-row":true,"1650-row":true,"1280-row":true,"1200-row":true,"1100-row":true}） |
| ✅ 通过 | 1100 窄窗下不翻转分区方向（仍是左右分区），且不再有 data-nav 三态（{"narrow":"true","navAttr":null,"dataView":null,"dir":"row"}） |
| ✅ 通过 | 1100 窄窗：无左栏、无图标列展开按钮，快照入口在命令条内可见（{"navGone":true,"railToggle":false,"fab":false,"snapshotVisible":true,"notice":false}） |
| ✅ 通过 | 窄窗点命令条记录入口 → 打开对应记录窗，左栏依旧不存在（{"navGone":true,"drawer":true}） |
| ✅ 通过 | 恢复宽窗后回到并排（列表在左、规则链在右）（{"narrow":"false","dir":"row"}） |
| ✅ 通过 | 布局只剩一种：列表头没有布局按钮、也没有菜单/分隔条/紧凑条，规则链固定跟在列表右侧（{"trigger":false,"menu":false,"splitter":0,"compactBar":false,"dataView":null,"dir":"row","rulesRightOfMain":true,"saved":{"view":"files-left"}}） |
| ✅ 通过 | 设置里没有布局分区，列表头也没有布局入口（布局功能已整体移除）（{"section":false,"picks":0,"switchButton":false}） |
| ✅ 通过 | 设置 › 运行环境显示数据目录来源（默认 = 每用户默认位置）（Per-user default） |
| ✅ 通过 | 非便携模式不显示便携说明，也不显示回落原因（false） |
| ✅ 通过 | 左右分栏宽度固定：hig 下无分隔条、无分界线（槽 12px）、规则栏 = 皮肤令牌 --rules-w（312px），拽分界线不改宽（{"ui":"hig","rulesW":312,"token":312,"legacyVar":"","splitters":0,"gutterW":12,"gutterLine":"none","rulesBorder":1,"rulesBorderTop":1,"rulesBorderColor":"rgb(36, 44, 58)","rulesBorderTopColor":"rgb(36, 44, 58)","gap":0,"panesW":1424,"mainW":1100,"mainRight":1108,"rulesLeft":1120,"nav":null,"afterDragW":312,"leftover":0}） |
| ✅ 通过 | 左右分栏宽度固定：fluent 下无分隔条、无分界线（槽 4px）、规则栏 = 皮肤令牌 --rules-w（320px），拽分界线不改宽（{"ui":"fluent","rulesW":320,"token":320,"legacyVar":"","splitters":0,"gutterW":4,"gutterLine":"none","rulesBorder":0,"rulesBorderTop":0,"rulesBorderColor":"rgb(232, 238, 249)","rulesBorderTopColor":"rgb(232, 238, 249)","gap":0,"panesW":1440,"mainW":1116,"mainRight":1116,"rulesLeft":1120,"nav":null,"afterDragW":320,"leftover":0}） |
| ✅ 通过 | 左右分栏宽度固定：material 下无分隔条、无分界线（槽 16px）、规则栏 = 皮肤令牌 --rules-w（306px），拽分界线不改宽（{"ui":"material","rulesW":306,"token":306,"legacyVar":"","splitters":0,"gutterW":16,"gutterLine":"none","rulesBorder":0,"rulesBorderTop":0,"rulesBorderColor":"rgb(232, 238, 249)","rulesBorderTopColor":"rgb(232, 238, 249)","gap":0,"panesW":1440,"mainW":1102,"mainRight":1102,"rulesLeft":1118,"nav":null,"afterDragW":306,"leftover":16}） |
| ✅ 通过 | 分界线不偏心：三皮肤下规则栏都紧跟在主表右侧（Fluent 贴边、M3 留 32px 槽、HIG 居中），不出现大缝（{"hig":{"ui":"hig","rulesW":312,"token":312,"legacyVar":"","splitters":0,"gutterW":12,"gutterLine":"none","rulesBorder":1,"rulesBorderTop":1,"rulesBorderColor":"rgb(36, 44, 58)","rulesBorderTopColor":"rgb(36, 44, 58)","gap":0,"panesW":1424,"mainW":1100,"mainRight":1108,"rulesLeft":1120,"nav":null,"afterDragW":312},"fluent":{"ui":"fluent","rulesW":320,"token":320,"legacyVar":"","splitters":0,"gutterW":4,"gutterLine":"none","rulesBorder":0,"rulesBorderTop":0,"rulesBorderColor":"rgb(232, 238, 249)","rulesBorderTopColor":"rgb(232, 238, 249)","gap":0,"panesW":1440,"mainW":1116,"mainRight":1116,"rulesLeft":1120,"nav":null,"afterDragW":320},"material":{"ui":"material","rulesW":306,"token":306,"legacyVar":"","splitters":0,"gutterW":16,"gutterLine":"none","rulesBorder":0,"rulesBorderTop":0,"rulesBorderColor":"rgb(232, 238, 249)","rulesBorderTopColor":"rgb(232, 238, 249)","gap":0,"panesW":1440,"mainW":1102,"mainRight":1102,"rulesLeft":1118,"nav":null,"afterDragW":306}}） |
| ✅ 通过 | 左栏已整体删除：Material 主界面不再有 16px 内缩的圆角导航容器（{"hig":null,"fluent":null,"material":null}） |
| ✅ 通过 | 侧栏固定 306px：规则卡片单列纵向排列（同一左缘、序号 1..5、无两列容器）（{"ui":"material","panelW":306,"token":306,"listW":306,"dir":"column","wrapping":"nowrap","colsAttr":null,"xs":[1128,1128,1128,1128,1128],"ys":[226,271,315,360,404],"order":[0,1,2,3,4],"nums":["1","2","3","4","5"],"types":["replace","add","delete","number","case"],"ruleCols":0}） |
| ✅ 通过 | 冲突命中：同路径包含+排除、前缀/子目录重叠（2 条独立冲突）（{"count":2,"items":["include-exclude","path-overlap"]}） |
| ✅ 通过 | 冲突命中：动作矛盾与正则等价合并为一条（同一对规则只出现一次）（{"count":1,"items":["regex-overlap,action-contradiction"],"badges":2,"rules":2,"modal":false}） |
| ✅ 通过 | 冲突不阻断保存：两条规则仍在、无阻断弹窗、两条规则就地标出（{"count":1,"items":["regex-overlap,action-contradiction"],"badges":2,"rules":2,"modal":false}） |
| ✅ 通过 | 点击冲突汇总可跳转到对应规则（展开并聚焦）（{"firstRuleId":"rmybvqggq6","jumpState":{"openId":"rmybvqggq6","detail":1,"focused":"rmybvqggq6"}}） |
| ✅ 通过 | 冲突命中：后一条被遮蔽不可达（{"items":2,"hasShadow":true}） |
| ✅ 通过 | 冲突不命中：模式不重叠且替换互不相干时不提示（{"panel":false,"items":0,"badges":0,"rules":2}） |
| ✅ 通过 | 筛选组：没填条件时执行按钮常驻但置灰（{"btn":1,"disabled":true,"rows":4}） |
| ✅ 通过 | 筛选组：填了条件后按钮出现在条件旁边，并带说明（{"btn":1,"label":"Keep matches","hint":"Remove rows that do not match the include/exclude globs above — list only, nothing on disk is touched"}） |
| ✅ 通过 | 执行筛选：一条都不匹配时列表不动并给出提示（{"rows":4,"toast":"Nothing matches the current filter (of 4); the list is unchanged"}） |
| ✅ 通过 | 执行筛选：通配符匹配全部时行数不变并给出保留数（{"rows":4,"toast":"Kept 4 of 4 items after filtering"}） |
| ✅ 通过 | 执行筛选：输入框里按 Enter 与点按钮等效（Nothing matches the current filter (of 4） |
| ✅ 通过 | 执行筛选：Esc 清空条件后按钮保留并置灰（{"value":"","btn":1,"disabled":true}） |
| ✅ 通过 | 信息抽屉：一个 info 按钮取代「更多」菜单，三个页签并列且只有一个选中（{"hasMenu":0,"hasMenuPanel":0,"infoButton":1,"settingsButton":1,"tabs":3,"labels":["Commands","Shortcuts","About"],"selected":1,"rightAligned":true,"width":560,"maskJustify":"flow-end","filterItem":0,"lang":"en-US"}） |
| ✅ 通过 | 信息抽屉：右侧贴边 560px（不是居中模态），三页签为命令 / 快捷键 / 关于（560px right=true flow-end en-US Commands/Shortcuts/About） |
| ✅ 通过 | 信息抽屉：点「关于」只切换面板，命令面板卸载（{"tab":"about","about":true,"commands":false,"selected":"true"}） |
| ✅ 通过 | 信息抽屉：方向键切页签，焦点跟到新页签且只有一个进入 Tab 序列（{"tab":"shortcuts","focused":"info-tab-shortcuts","roving":1}） |
| ✅ 通过 | 对照表：规则菜单可新增 map 规则，编辑器有表格框、大小写开关与提示（{"card":1,"table":1,"cases":1,"hint":1}） |
| ✅ 通过 | 对照表：整段旧名映射成新词，扩展名保持不变（{"mapBefore":{"oldName":"旧照片 001.jpg","stem":"旧照片 001","ext":".jpg","newName":"旧照片 001.jpg"},"mapAfter":{"oldName":"旧照片 001.jpg","stem":"旧照片 001","ext":".jpg","newName":"MAPED.jpg"}}） |
| ✅ 通过 | 对照表：条目计数按实际可解析的条数显示（2） |
| ✅ 通过 | 对照表：坏行就地报错（带行号），且该规则不参与改名（{"mapBad":{"errors":2,"text":"Line 1 has no separator (= or tab): MAP_NO_SEP_LINE0 entries recognised","newName":"旧照片 001.jpg"},"old":"旧照片 001.jpg"}） |
| ✅ 通过 | 对照表：CSV 两列导入替换表格、跳过表头行、列表按新映射即时改名（{"table":"旧照片 001=CSVED\nOTHER=X","result":"2 rows imported · header row skipped","newName":"CSVED.jpg","btn":"Import from CSV"}） |
| ✅ 通过 | 对照表：CSV 没有可用两列时不动现有表格，只给提示（{"csvBad":{"table":"旧照片 001=CSVED\nOTHER=X","result":"Nothing to import; the table was left unchanged"},"tableBeforeBad":"旧照片 001=CSVED\nOTHER=X"}） |
| ✅ 通过 | 正则开启时替换串旁给出 \1 分组引用提示（含等价写法 $1）（With regex on, \1…\9 in the replacement are group references (same as $1…$9) and \0 is the） |
| ✅ 通过 | 正则替换：替换串写 \1 时按第 1 个捕获组展开（不是字面反斜杠）（{"expanded":["旧照片 第001组.jpg","旧照片 第002组.jpg","旧照片 第003组.jpg"],"sample":["旧照片 第001组.jpg","旧照片 第002组.jpg","旧照片 第003组.jpg","logo.png"]}） |
| ✅ 通过 | 引用分组超出正则实际分组数 → 规则卡就地报错（不静默生成错名）（Replacement references \3 but the pattern has only 1 capture group(s)） |
| ✅ 通过 | \\1 表示字面反斜杠：不参与分组校验、预览里保留 \1 文本（{"err":"","sample":["旧照片 \\1.jpg","旧照片 \\1.jpg","旧照片 \\1.jpg"]}） |
| ✅ 通过 | 正则替换：替换串写 \0 时展开为整段匹配（Delphi 方言）（["旧照片 [001].jpg","旧照片 [002].jpg","旧照片 [003].jpg","logo.png"]） |
| ✅ 通过 | 只替换第 2 个匹配：替换串 \1 仍按捕获组展开（不写进字面）（[{"oldName":"旧照片 001.jpg","newName":"旧照片 0[0]1.jpg","expected":"旧照片 0[0]1.jpg"},{"oldName":"旧照片 002.jpg","newName":"旧照片 0[0]2.jpg","expected":"旧照片 0[0]2.jpg"},{"oldName":"旧照片 003.jpg","newName":"旧照片 0[0]3.jpg","expected":"旧照片 0[0]3.jpg"}]） |
| ✅ 通过 | 大小写规则提供例外词输入框，并提示 * / ? 通配与保留原大小写（{"box":true,"hint":"Comma or newline separated; * and ? wildcards allowed. Match"}） |
| ✅ 通过 | 例外词命中：upper 后 logo.png 保留原写法（其余行照旧大写）（{"protectedLogo":{"name":"logo.png","unchanged":true},"sample":["旧照片 001.jpg","旧照片 002.jpg","旧照片 003.jpg"]}） |
| ✅ 通过 | 清空例外词后同一行按 upper 变成 LOGO.png（说明保护只作用于命中的片段）（{"name":"LOGO.png","unchanged":false}） |
| ✅ 通过 | 元数据字段下拉含 27 个字段、按拍摄参数 / 图像尺寸 / 音频标签 / 字体信息 / 可执行文件 / IPTC / 文档属性 七组展示（{"count":27,"groups":["Shooting settings","Image size","Audio tags","Font info","Executable","IPTC tags","Document properties"],"values":["taken","camera","iso","aperture","shutter","focal","lens","width","height","resolution","title","artist","album","track","year","genre","composer","fontFamily","fontStyle","fontVersion","fileVersion","keywords","caption","copyright","location","company","template"],"labels":["Capture time","Camera model","ISO","Aperture","Shutter speed","Focal length","Lens","Pixel width","Pixel height","Resolution (W × H)","Audio title","Artist","Album","Track number","Year","Genre","Composer","Font family","Font style","Font version","File version","Keywords","Caption","Copyright","Location","Company","Template"],"docValues":["company","template"]}） |
| ✅ 通过 | 文档属性两字段有真实文案（不是漏翻的 o.metaCompany / o.metaTemplate）（{"docLabels":["Company","Template"],"values":["company","template"]}） |
| ✅ 通过 | 按元数据取名编辑区：每个控件都从字段标签取名（aria-labelledby / label 包装），不靠 placeholder 兜底（A-83）（{"missing":false,"count":2,"rows":[{"at":"meta-field","tag":"select","name":"Field","from":"labelledby"},{"at":"input","tag":"input","name":"Separator","from":"labelledby"}],"bad":[],"weak":[]}） |
| ✅ 通过 | 按 ISO 取值前缀取名：400「空格」旧照片 001.jpg（{"name":"400 旧照片 001.jpg","unchanged":false}） |
| ✅ 通过 | 规则摘要写明来源（EXIF + ISO），不是裸字段名（Prefix with EXIF ISO (separator “ ”)） |
| ✅ 通过 | 按镜头取值取名：RF35mm F1.8 旧照片 001.jpg（{"name":"RF35mm F1.8 旧照片 001.jpg","unchanged":false}） |
| ✅ 通过 | 按像素尺寸取值取名：5472x3648 旧照片 001.jpg（{"name":"5472x3648 旧照片 001.jpg","unchanged":false}） |
| ✅ 通过 | 切换字段前所有照片行都真的改了名（不是只改首行）（[{"name":"旧照片 001.jpg","next":"5472x3648 旧照片 001.jpg"},{"name":"旧照片 002.jpg","next":"5472x3648 旧照片 002.jpg"},{"name":"旧照片 003.jpg","next":"5472x3648 旧照片 003.jpg"}]） |
| ✅ 通过 | 按 IPTC 关键词取名：旅行-风景 旧照片 001.jpg（{"name":"旅行-风景 旧照片 001.jpg","unchanged":false}） |
| ✅ 通过 | 规则摘要写明来源（IPTC 关键词），不是裸字段名（Prefix with IPTC keywords (separator “ ”)） |
| ✅ 通过 | 文档属性字段（照片没有公司）缺失时保持原名且标记 unchanged（{"name":"旧照片 001.jpg","unchanged":true}） |
| ✅ 通过 | 文档属性规则摘要写明来源（不是漏翻的 o.metaCompany）（Prefix with OOXML document property: company (separator “ ”)） |
| ✅ 通过 | 缺失字段（照片选音频作曲）时该行保持原名且标记 unchanged（{"name":"旧照片 001.jpg","unchanged":true}） |
| ✅ 通过 | 扩展名模式分段新增「Analyze」，共 6 项（{"count":6,"labels":["Case","Replace","Add","Number","Remove","Analyze"]}） |
| ✅ 通过 | 规则编辑器里的分段单选组同样念得出组名与当前项（A-82）（{"count":2,"bad":[],"names":["Mode","Case mode"]}） |
| ✅ 通过 | 点「Analyze」后分段选中该项并给出文件头说明（{"on":5,"hint":"Reads the file header to find the real type and only fixes a wrong extension; when detection fails the name stays as is."}） |
| ✅ 通过 | 规则摘要写明按文件头纠正扩展名（Fix extension from file header） |
| ✅ 通过 | 错标 002.jpg（实为 PNG）被纠正为 .png（{"name":"旧照片 002.jpg","next":"旧照片 002.png","unchanged":false}） |
| ✅ 通过 | 扩展名本来就对（001.jpg）不动名且标记 unchanged（{"name":"旧照片 001.jpg","next":"旧照片 001.jpg","unchanged":true}） |
| ✅ 通过 | 魔数识别不出（003.jpg）保持原名，绝不猜（{"name":"旧照片 003.jpg","next":"旧照片 003.jpg","unchanged":true}） |
| ✅ 通过 | 错标 logo.png（实为 JPEG）被纠正为 .jpeg（{"name":"logo.png","next":"logo.jpeg","unchanged":false}） |
| ✅ 通过 | 切回「Case」后 Analyze 说明消失且不再纠正扩展名（{"on":0,"hint":false,"names":["旧照片 001.jpg","旧照片 002.jpg","旧照片 003.jpg","logo.png"]}） |
| ✅ 通过 | 移动规则提供定位方式（默认第一项=按位置）与插入到（默认第一项=目标之前）两处分段（{"byOptions":["Position","Markers"],"byActive":"Position","insertOptions":["Before target","After target"],"insertActive":"Before target","from":true,"markers":false}） |
| ✅ 通过 | 按位置移动：照片搬到最前 → 照片旧 001.jpg（{"name":"照片旧 001.jpg","unchanged":false}） |
| ✅ 通过 | 摘要写明起点、长度与落点（Move 2 chars … before character 1）（Move 2 chars from position 2 before character 1） |
| ✅ 通过 | 插到第 3 个字符之前 → 旧 照片001.jpg（{"name":"旧 照片001.jpg","unchanged":false}） |
| ✅ 通过 | 改成「目标之后」后同一 to=3 落点右移一位 → 旧 0照片01.jpg（{"afterSeg":["Before target","After target"],"afterActiveIndex":1,"afterAt3":{"name":"旧 0照片01.jpg","unchanged":false}}） |
| ✅ 通过 | 切到「按标记」后换成左右标记输入、按位置的起止输入隐藏（{"byMarkerSeg":["Position","Markers"],"byMarkerActive":1,"markerFields":{"left":true,"right":true,"index":false}}） |
| ✅ 通过 | 按标记移动：不包含起始标记时，旧照之后的内容 片 001 搬到开头（{"includeStartLabel":"Include start marker","includeStartOff":"false","markerMoved":{"name":"片 001旧照.jpg","unchanged":false}}） |
| ✅ 通过 | 摘要改用标记描述（「旧照」与结尾 Tail 之间的内容）（Move what sits between 旧照 and end before character 1） |
| ✅ 通过 | 标记在名字里找不到时该行保持原名并标记 unchanged（{"name":"旧照片 001.jpg","unchanged":true}） |
| ✅ 通过 | 两个标记都留空时规则卡就地报错（不静默整串搬运）（Marker mode needs at least one marker） |
| ✅ 通过 | 删除规则五个方式分两行且默认落在「修剪」：同时出现修剪字符输入与说明，按位置的输入不出现（{"options":["By position","Between markers","String","Character set","Trim ends"],"activeIndex":4,"rows":2,"trimChars":true,"trimHint":"Trims the ends only and leaves the middle alone: with no characters listed it trims whitespace (full-width spaces and tabs included), otherwise it strips the listed characters.","rangeFrom":false}） |
| ✅ 通过 | 默认修剪不动无首尾空白的名字，摘要写明剪首尾空白（{"trimOnly":{"name":"旧照片 001.jpg","unchanged":true},"trimOnlySum":"Trim leading/trailing whitespace"}） |
| ✅ 通过 | 按位置删除：第 1 个字符起删 2 个 → 片 001.jpg，且「从尾部数」说明默认不显示（{"rangeActive":0,"rangeFields":{"from":true,"count":true,"fromEnd":true,"hint":false},"rangeRow":{"name":"片 001.jpg","unchanged":false}}） |
| ✅ 通过 | 摘要写明按位置删除的起点与个数（Delete 2 chars from position 1）（Delete 2 chars from position 1） |
| ✅ 通过 | 开启「从尾部数」后出现用法说明，且倒数第 3 位为末端删 2 个（lo）→ go.png（{"fromEndOn":"true","fromEndHint":"Counting from the end, the block ends at the Nth character from the last and grows towards the start: position 1 with 4 chars removes the last 4 characters.","tailRow":{"name":"go.png","unchanged":false}}） |
| ✅ 通过 | 摘要写明「从尾部数」并点明区块末端落在倒数第几个（Delete 2 chars ending at position 3 counted from the end） |
| ✅ 通过 | 只改「删除字符数」预览即随之变化：末尾删 1/2/3 个 → log / lo / l（["log.png","lo.png","l.png"]） |
| ✅ 通过 | 倒数第 1 个起删 1 个 → log.png（只动末尾）（{"name":"log.png","unchanged":false}） |
| ✅ 通过 | 首尾之间默认两标记都含，关掉后只删中间 → 旧片 001.jpg（{"betweenFields":{"left":true,"right":true,"includeLeft":"true","includeRight":"true","count":false},"betweenInner":{"name":"旧片 001.jpg","unchanged":false}}） |
| ✅ 通过 | 重新勾上起始标记后连标记一起删 → 片 001.jpg（{"includeLeft":"true","row":{"name":"片 001.jpg","unchanged":false}}） |
| ✅ 通过 | 两个标记都留空时规则卡就地报错，且不会把名字整串删空（{"delMarkerErr":"Between mode needs at least one of the two markers","delMarkerRow":{"name":"旧照片 001.jpg","unchanged":false}}） |
| ✅ 通过 | 字符串模式有输入框与大小写开关；整串 01 只删连写 → 旧照片 0.jpg（字符集会删成 旧照片 .jpg）（{"textReachable":true,"textDrop":{"name":"旧照片 0.jpg","unchanged":false}}） |
| ✅ 通过 | 字符串输入框下有「整串匹配、不拆字符」的说明（Matched as one whole string: 09 removes only the sequence “09”, not every 0 and 9.） |
| ✅ 通过 | 规则卡摘要写明要删的整串（Delete text “01”） |
| ✅ 通过 | 字符串留空就地报错，且不会把名字整串删空（{"textEmptyErr":"Enter the text to delete","textEmptyRow":{"name":"旧照片 001.jpg","unchanged":false}}） |
| ✅ 通过 | 规则错误只渲染一处（不重复上下各一条）（{"errCount":1,"errTexts":["Enter the text to delete"]}） |
| ✅ 通过 | 字符集模式有字符输入与「只保留」开关，删数字后 → 旧照片 .jpg（{"charsetReachable":true,"charsetDrop":{"name":"旧照片 .jpg","unchanged":false}}） |
| ✅ 通过 | 打开「只保留」后 → 001.jpg（{"name":"001.jpg","unchanged":false}） |
| ✅ 通过 | 自定义修剪字符 1：末位的 1 被剪掉 → 旧照片 00.jpg，摘要写明剪掉的字符（{"trimCharsRow":{"name":"旧照片 00.jpg","unchanged":false},"trimCharsSum":"Trim leading/trailing “1”"}） |
| ✅ 通过 | 修剪说明改写为可自定义字符（不再是「只有空白」）（Trims the ends only and leaves the middle alone: with no characters listed it trims whitespace (full-width spaces and tabs included), otherwise it strips the listed characters.） |
| ✅ 通过 | 清空修剪字符后回到只剪空白 → 名字不变（{"name":"旧照片 001.jpg","unchanged":true}） |
| ✅ 通过 | 编号分组下拉同步新增字段（field:iso / field:resolution / field:composer / field:fontFamily / field:fileVersion / field:keywords / field:company）（{"groups":["Shooting settings","Image size","Audio tags","Font info","Executable","IPTC tags","Document properties"],"values":["none","parent","field:taken","field:camera","field:iso","field:aperture","field:shutter","field:focal","field:lens","field:width","field:height","field:resolution","field:title","field:artist","field:album","field:track","field:year","field:genre","field:composer","field:fontFamily","field:fontStyle","field:fontVersion","field:fileVersion","field:keywords","field:caption","field:copyright","field:location","field:company","field:template"]}） |
| ✅ 通过 | 编号规则编辑区：每个控件都从字段标签取名（aria-labelledby / label 包装），不靠 placeholder 兜底（A-83）（{"missing":false,"count":8,"rows":[{"at":"number-expression","tag":"input","name":"Number expression (<#> is the counter)","from":"labelledby"},{"at":"number-start","tag":"input","name":"Start at","from":"labelledby"},{"at":"input","tag":"input","name":"Step","from":"labelledby"},{"at":"input","tag":"input","name":"Digits","from":"labelledby"},{"at":"input","tag":"input","name":"Pad character","from":"labelledby"},{"at":"number-group","tag":"select","name":"Count grouping","from":"labelledby"},{"at":"number-write-var","tag":"select","name":"Write number to","from":"labelledby"},{"at":"number-exclude","tag":"input","name":"Exclude list","from":"labelledby"}],"bad":[],"weak":[]}） |
| ✅ 通过 | 命令列表首次打开为空态（提示先排规则链再保存）（empty=1） |
| ✅ 通过 | 命令页的命名框念得出是「命令名」（label htmlFor 关联，A-84）（{"count":1,"bad":[],"rows":[{"at":"commands-name","tag":"input","amount":0,"name":"Command name","from":"label"}]}） |
| ✅ 通过 | 保存命令：列表出现该命令，带规则数、冲突策略与运行次数（{"name":"logo 大写归档","runs":"0","policy":"skip","meta":"1 rule · Skip conflicting rows · run 0 times · Never run"}） |
| ✅ 通过 | 命令行：名称与 meta 竖排、名称不截断、meta 一行放完且与悬停全文一致（A-22）（{"hasMain":true,"nameClamped":false,"metaLines":1,"stacked":true,"metaText":"1 rule · Skip conflicting rows · run 0 times · Never run","metaTitle":"1 rule · Skip conflicting rows · run 0 times · Never run"}） |
| ✅ 通过 | 重载后不自动恢复上次文件列表（启动为空）（rows=0） |
| ✅ 通过 | 命令重载后仍在（写入本地存储，不是会话内存）（items=1） |
| ✅ 通过 | 运行命令 → 关闭命令列表并进入预览确认（不动文件）（{"dialog":false,"preview":true,"rows":1,"summary":"4 items · 0 conflicts · 0 invalid · every rename uses a temp file + atomic replace; the batch journal is persisted and undoable.","sub":"","selectedForRun":4}） |
| ✅ 通过 | 运行命令后预览列出该命令产生变化的行（{"rows":1,"selectedForRun":4,"summary":"4 items · 0 conflicts · 0 invalid · every rename uses a temp"}） |
| ✅ 通过 | 运行后该命令记一次运行（次数 1、带上次运行时间）（{"runs":"1","meta":"1 rule · Skip conflicting rows · run 1 times · 1/1, 02:11 AM"}） |
| ✅ 通过 | 删除命令 → 列表回到空态且本地存储同步清空（{"items":0,"empty":1,"stored":"[]"}） |
| ✅ 通过 | 再次重载后列表仍为空（不恢复上次列表） |
| ✅ 通过 | 右键下移前先落到单行选择（多选时该动作按设计禁用）（selected=1） |
| ✅ 通过 | 列表「下移」立即改变顺序并出现手动顺序标记（{"namesBefore":["旧照片 001.jpg","旧照片 002.jpg","旧照片 003.jpg","logo.png"],"namesAfterDown":["旧照片 002.jpg","旧照片 001.jpg","旧照片 003.jpg","logo.png"],"manualChip":1}） |
| ✅ 通过 | 手动顺序不跨启动保留（重载后列表为空） |
| ✅ 通过 | 拖拽手柄把第 1 行插入到第 3 行位置（非假排序）（{"namesReloaded":["旧照片 001.jpg","旧照片 002.jpg","旧照片 003.jpg","logo.png"],"namesDragged":["旧照片 002.jpg","旧照片 003.jpg","旧照片 001.jpg","logo.png"]}） |
| ✅ 通过 | 同一绝对路径重复添加被忽略（不产生第二条）（{"beforeDupCount":4,"afterDupCount":4,"samePathRows":1}） |
| ✅ 通过 | 文件已被外部修改（size 变化）时就地更新该条而非新增（{"sizeBefore":{"text":"2.3 MB","size":"2457600"},"sizeAfter":{"text":"3.3 MB","size":"3506176"},"updatedCount":4}） |
| ✅ 通过 | 同名不同路径保留两条并在界面标出重名（{"sameNameCount":2,"dupBadges":2}） |
| ✅ 通过 | 内容相同的不同路径进入「疑似重复」分组，未静默删除（{"dupPanelBefore":1,"dupGroups":1}） |
| ✅ 通过 | 疑似重复告示条（折叠态）：左右内缩相等且与列表头同源、盒左缘对齐标题，与列表头/表格各留 8（A-87）（{"dupCollapsed":"false","dupAlign":0,"dupPadL":14,"dupPadR":14,"dupGapHead":8,"dupGapTable":8,"gutter":"14px"}） |
| ✅ 通过 | 一键去重只移除列表中的一条，磁盘文件数不变（{"countBeforeDedupe":7,"countAfterDedupe":6,"filesOnDisk":7,"filesAfterDedupe":7}） |
| ✅ 通过 | JPEG 属性编辑：显示 IPTC-IIM 双写说明（{"shown":true,"text":"On JPEG these four IPTC Core fields go into both XMP and IPTC-IIM (APP13 8BIM): modern apps read XMP, older ones read IIM, and both stay in sync."}） |
| ✅ 通过 | 属性编辑弹窗：逐字段的文本框都念得出字段名，不靠 placeholder 兜底（A-84）（{"count":16,"bad":[]}） |
| ✅ 通过 | 属性编辑：选中字段写入并回读校验通过（{"text":"旧照片 002.jpgJPEGOKRead-back verifiedRestoreWritten: titleBackup: D:\\e2e\\旅行\\旧照片 002.jpg.1798740696385.bak","ok":true,"verified":true}） |
| ✅ 通过 | 属性编辑：重新打开可见写入后的值（{"rereadTitle":"E2E 新标题"}） |
| ✅ 通过 | 属性编辑有未保存勾选时关闭先确认（可取消返回编辑）（{"confirm":1,"cancel":1,"stillOpen":true}） |
| ✅ 通过 | 属性编辑：DOCX 字段扩到 10 个（含公司 / 经理 / 模板）（{"count":10,"company":true,"manager":true,"template":true}） |
| ✅ 通过 | 属性编辑：DOCX 公司字段预填 app.xml 值（{"docxCompanyValue":"示例科技"}） |
| ✅ 通过 | 属性编辑：PDF 保持 7 个字段（没有公司 / 经理 / 模板）（{"count":7,"company":false}） |
| ✅ 通过 | 不支持的格式不显示 IPTC-IIM 说明（避免误导）（{"heicIptcNote":0}） |
| ✅ 通过 | 不支持格式（HEIC）明确拒绝并附文件与原因（{"unsupportedShown":1,"heicResult":{"bad":true,"text":"sample.heicHEICFailedHEIC 不支持写入：HEIC/HEIF 解码能力缺失，本版本不支持Backup: No backup"}}） |
| ✅ 通过 | 批量属性编辑：只有部分文件支持的字段仍可勾选，并标出支持数（1/2）（{"badge":"1/2","level":"partial","enabled":true,"hint":"Writing 2 files: each file is judged on its own, so a field unsupported by one format is only skipped for that file","h":18,"radius":8,"font":11}） |
| ✅ 通过 | 批量属性弹层副标题给出「几个文件 + 一次写入」的信息，不是标题乘数字（A-26）（{"text":"2 files selected · write the same field set in one pass"}） |
| ✅ 通过 | 支持度徽标几何对齐 meta-batch.tokens.json（material：高 18 / 圆角 8 / 字号 11）（{"h":18,"radius":8,"font":11,"expect":{"supportHeight":18,"supportRadius":8,"supportFontSize":11,"supportPaddingX":8,"pendingFontSize":11,"pendingPaddingX":6,"resultSummaryFontSize":12,"untouchedFontSize":12,"untouchedPaddingX":16,"untouchedPaddingY":8,"pendingNoteFontSize":11,"inspectorSupportHeight":14,"inspectorSupportFontSize":10,"inspectorSupportPaddingX":4}}） |
| ✅ 通过 | 批量属性编辑：取值不一致的字段标「各不相同」并提示未填值不会写入（{"placeholder":"Varies · 2 values","pending":true,"note":"1 checked field(s) have no value and will not be written; press \"Clear\" on that row to erase them"}） |
| ✅ 通过 | 批量属性编辑：只向支持该字段的格式发请求，其余文件记入未改动（{"summary":"1 succeeded · 0 failed · 1 unchanged (2 files)","nums":"1,0,1,2","results":1,"paths":["D:\\e2e\\旅行\\旧照片 001.jpg"],"fields":["model"],"untouched":"Unchanged (1)"}） |
| ✅ 通过 | 未检查：只显示「检查更新」「打开主页」（{"phase":"idle","check":1,"action":0,"save":0,"home":1,"retry":0,"latest":0,"install":0,"size":0,"error":0}） |
| ✅ 通过 | 检查失败：只给错误说明与重试（{"phase":"error","check":0,"action":0,"save":0,"home":0,"retry":1,"latest":0,"install":0,"size":0,"error":1}） |
| ✅ 通过 | 检查更新失败当场播报（错误文本挂在 alert 活区上，且能读出整句）（{"role":null,"hostTag":"span","hostRole":"alert","hostLive":null,"text":25}） |
| ✅ 通过 | 已是最新：显示「当前已是最新版本」且无更新/仅下载（{"phase":"latest","check":1,"action":0,"save":0,"home":1,"retry":0,"latest":1,"install":0,"size":0,"error":0}） |
| ✅ 通过 | 发现新版本：出现「更新」「仅下载」并展示大小（{"phase":"available","check":1,"action":1,"save":1,"home":1,"retry":0,"latest":0,"install":0,"size":1,"error":0}） |
| ✅ 通过 | 仅下载后出现「安装」（校验通过的包）（{"phase":"available","check":1,"action":1,"save":1,"home":1,"retry":0,"latest":0,"install":1,"size":1,"error":0}） |
| ✅ 通过 | 之后显示已最新时仍保留「安装」按钮（{"phase":"latest","check":1,"action":0,"save":0,"home":1,"retry":0,"latest":1,"install":1,"size":0,"error":0}） |
| ✅ 通过 | 设置页有「设置文件」分区，导出/导入两个按钮都在（{"export":true,"import":true,"exportDisabled":false,"importDisabled":false,"exportLabel":"Export .ini","importLabel":"Choose .ini","stacked":true,"rawKeys":false,"note":"Lines starting with ; or # are comments. A failed import leaves your current settings untouched."}） |
| ✅ 通过 | 设置文件：两项分行排布且标签非空（{"export":true,"import":true,"exportDisabled":false,"importDisabled":false,"exportLabel":"Export .ini","importLabel":"Choose .ini","stacked":true,"rawKeys":false,"note":"Lines starting with ; or # are comments. A failed import leaves your current settings untouched."}） |
| ✅ 通过 | 设置文件：文案已本地化（无原始 i18n key）且附说明（{"export":true,"import":true,"exportDisabled":false,"importDisabled":false,"exportLabel":"Export .ini","importLabel":"Choose .ini","stacked":true,"rawKeys":false,"note":"Lines starting with ; or # are comments. A failed import leaves your current settings untouched."}） |
| ✅ 通过 | 导出入口给出失败提示而非假成功（命令链未接通时不许声称已导出）（{"kind":"toast warn","text":"Export failed: mock 未实现命令：settings_to_ini"}） |
| ✅ 通过 | 导出失败后按钮恢复可用（不卡在忙状态）（true） |
| ✅ 通过 | 设置打开时提示条不与设置窗相交，也不进标题栏（A-19）（{"overModal":"1","overSettings":"1","pillTop":854,"pillBottom":892,"pillLeft":540,"pillRight":900,"dlgTop":150,"dlgBottom":750,"dlgLeft":230,"dlgRight":1210,"titlebarH":56}） |
| ✅ 通过 | 最小窗 1100×640：设置窗与提示条不相交，窗完整在视口内（A-40）（{"vw":1100,"vh":640,"overlap":0,"dlg":[60,16,980,556],"pill":[370,594,360,38],"dlgInside":true,"gap":22}） |
| ✅ 通过 | 导入按钮可点击（文件选择由系统对话框承担）（true） |
| ✅ 通过 | 设置页有「系统集成」分区：状态行 + 安装/移除 + 刷新 + 桌面快捷方式都在（{"status":true,"toggle":true,"refresh":true,"shortcut":true,"toggleLabel":"Install","shortcutLabel":"Create","statusText":"Reading…","supported":"unknown","installed":"unknown","toggleDisabled":true,"shortcutDisabled":false,"sameLine":true,"note":"The menu lives under HKCU\\Software\\Classes and leaves nothing behind after removal; Explorer caches context menus, so restart it if the entry does not show up right away.","rawKeys":false,"count":7}） |
| ✅ 通过 | 系统集成：状态行与按钮同行，两个按钮标签非空（{"status":true,"toggle":true,"refresh":true,"shortcut":true,"toggleLabel":"Install","shortcutLabel":"Create","statusText":"Reading…","supported":"unknown","installed":"unknown","toggleDisabled":true,"shortcutDisabled":false,"sameLine":true,"note":"The menu lives under HKCU\\Software\\Classes and leaves nothing behind after removal; Explorer caches context menus, so restart it if the entry does not show up right away.","rawKeys":false,"count":7}） |
| ✅ 通过 | 系统集成：状态行有 supported/installed 标记且文案非空（{"status":true,"toggle":true,"refresh":true,"shortcut":true,"toggleLabel":"Install","shortcutLabel":"Create","statusText":"Reading…","supported":"unknown","installed":"unknown","toggleDisabled":true,"shortcutDisabled":false,"sameLine":true,"note":"The menu lives under HKCU\\Software\\Classes and leaves nothing behind after removal; Explorer caches context menus, so restart it if the entry does not show up right away.","rawKeys":false,"count":7}） |
| ✅ 通过 | 系统集成：状态未知（读不到 supported）时安装按钮禁用，不盲目写注册表（{"status":true,"toggle":true,"refresh":true,"shortcut":true,"toggleLabel":"Install","shortcutLabel":"Create","statusText":"Reading…","supported":"unknown","installed":"unknown","toggleDisabled":true,"shortcutDisabled":false,"sameLine":true,"note":"The menu lives under HKCU\\Software\\Classes and leaves nothing behind after removal; Explorer caches context menus, so restart it if the entry does not show up right away.","rawKeys":false,"count":7}） |
| ✅ 通过 | 系统集成：文案已本地化（无原始 i18n key）且附说明（{"status":true,"toggle":true,"refresh":true,"shortcut":true,"toggleLabel":"Install","shortcutLabel":"Create","statusText":"Reading…","supported":"unknown","installed":"unknown","toggleDisabled":true,"shortcutDisabled":false,"sameLine":true,"note":"The menu lives under HKCU\\Software\\Classes and leaves nothing behind after removal; Explorer caches context menus, so restart it if the entry does not show up right away.","rawKeys":false,"count":7}） |
| ✅ 通过 | 创建快捷方式失败时给出提示而非假成功，且按钮恢复可用（{"kind":"toast warn","text":"Could not create shortcut: mock 未实现命令：create_desktop_shortcut","enabled":true}） |
| ✅ 通过 | 设置页有「数据自检与修复」分区，检查/修复两个按钮都在（{"check":true,"fix":true,"checkLabel":"Run check","fixLabel":"Run repair","stacked":true,"rawKeys":false,"notes":0,"results":0,"noteText":""}） |
| ✅ 通过 | 自检分区：两项分行排布且标签非空（{"check":true,"fix":true,"checkLabel":"Run check","fixLabel":"Run repair","stacked":true,"rawKeys":false,"notes":0,"results":0,"noteText":""}） |
| ✅ 通过 | 自检分区：文案已本地化（无原始 i18n key）（{"check":true,"fix":true,"checkLabel":"Run check","fixLabel":"Run repair","stacked":true,"rawKeys":false,"notes":0,"results":0,"noteText":""}） |
| ✅ 通过 | 自检分区：未点击时不平白显示结果块（{"check":true,"fix":true,"checkLabel":"Run check","fixLabel":"Run repair","stacked":true,"rawKeys":false,"notes":0,"results":0,"noteText":""}） |
| ✅ 通过 | 点「开始检查」要么给出真实报告，要么明确失败；不许两者都没有（{"toast":"toast warn \| Check failed: mock 未实现命令：data_dir_check","report":null,"rawKeys":false}） |
| ✅ 通过 | 自检结果里不出现原始 i18n key（{"toast":"toast warn \| Check failed: mock 未实现命令：data_dir_check","report":null,"rawKeys":false}） |
| ✅ 通过 | 自检结束后两个按钮都恢复可用（不卡在忙状态）（true） |
| ✅ 通过 | 快照：入口真实可用且哈希复选框默认关闭（false） |
| ✅ 通过 | 快照哈希说明：短文案不截断，悬停 title 给全文（{"text":"仅记大小与时间；勾选后算 SHA-256","title":"默认只记大小与修改时间；勾选后逐条算 SHA-256，大文件更慢但能识别「同名不同内容」","cw":415,"sw":415}） |
| ✅ 通过 | 快照（仅映射）→ 记录 3 条原名/新名与大小/时间，不含哈希（{"entryCount":3,"hashed":0}） |
| ✅ 通过 | 快照列表显示「仅映射」（2027/1/1 02:11:503 条 · 仅映射导出预览还原删除） |
| ✅ 通过 | 快照条目提供「导出」入口（true） |
| ✅ 通过 | 导出快照 → 经保存对话框写出独立 JSON（{"id":"mock-snap-1","path":"D:\\e2e\\out\\plan.json","bytes":524}） |
| ✅ 通过 | 导入快照 → 列表新增并按条数提示（已导入快照：2 条） |
| ✅ 通过 | 导入的快照可继续预览还原（true） |
| ✅ 通过 | 快照：勾选后开启 SHA-256（true） |
| ✅ 通过 | 快照（含哈希）→ 3 条 SHA-256 且逐条上报进度（{"id":"mock-snap-2","hashed":3}） |
| ✅ 通过 | 快照生成 → 进度事件可取消/可观测（hash/done）（hash,done） |
| ✅ 通过 | 还原预览（未改名）→ 3 条均已在原名，不误报（将还原 0 条，跳过 3 条只改回原名；目标名已存在、文件已变化或路径非法都会跳过，绝不覆盖D:\e2e\旅行\照片_001.jpg→D:\e2e\旅行\旧照片 001.jpg文件已在原名D:\e2e\旅行\照片_002.jpg→D:\e2） |
| ✅ 通过 | 还原预览 → 3 条将还原 + 执行时校验哈希（将还原 3 条，跳过 0 条只改回原名；目标名已存在、文件已变化或路径非法都会跳过，绝不覆盖D:\e2e\旅行\照片_001.jpg→D:\e2e\旅行\旧照片 001.jpg将还原（执行时校验 SHA-256）D:\e2e\旅行\照片_0） |
| ✅ 通过 | 还原预览 → 原位置被占用时标记跳过（2 条将还原）（将还原 2 条，跳过 1 条只改回原名；目标名已存在、文件已变化或路径非法都会跳过，绝不覆盖D:\e2e\旅行\照片_001.jpg→D:\e2e\旅行\旧照片 001.jpg原位置已被占用D:\e2e\旅行\照片_002.jpg→D:\e2e\旅行\旧照片 002.jpg将还原） |
| ✅ 通过 | 还原执行 → 2 条还原、1 条跳过，批次 kind=restore 且 policy=skip（{"total":3,"done":2,"skipped":1,"failed":0}） |
| ✅ 通过 | 还原绝不覆盖：诱饵文件保持原样，冲突条目的新名文件仍在（{"decoyIntact":12345,"afterRestoreFiles":["照片_001.jpg","旧照片 002.jpg","旧照片 003.jpg","logo.png","旧照片 001.jpg"]}） |
| ✅ 通过 | 还原结果逐条说明跳过原因（还原结果：成功 2 条，跳过/失败 1 条批次 mock-batch-2还原已写入操作记录，可在「操作记录」里整批撤销D:\e2e\旅行\照片_002.jpg→D:\e2e\旅行\旧照片 002.jpg已还原D:\e2e\旅行\照片_003.jpg→D:\e2e\旅行\旧照片 003.jpg已还原D:\e2e\旅行\照） |
| ✅ 通过 | 操作记录把还原标为「快照还原」且可撤销（2027-01-01 02:11 · 快照还原D:\e2e\旅行 · 2/3 成功 · 1 跳过 · 0 失败策略 跳过冲突行 · 撤销撤销） |
| ✅ 通过 | 撤销还原 → 2 条回到新名（冲突条目不受影响）（["照片_001.jpg","照片_002.jpg","照片_003.jpg","logo.png","旧照片 001.jpg"]） |
| ✅ 通过 | 删除快照 → 列表与后端同步只剩 1 条（1） |
| ✅ 通过 | 勾选一张图片后 EXIF 入口在检查器里可用（作用于勾选文件）（1 / 1） |
| ✅ 通过 | EXIF 预览按文件列出实际存在项，并明确标注 Orientation / ICC / XMP 的处理方式（{"groups":["exif-group-0-gps","exif-group-0-camera","exif-group-0-time","exif-group-0-thumbnail"],"orientation":"Orientation=6 · 保留","icc":"ICC 保留","xmp":"XMP 保留","protect":"保护项：Orientation 方向标记保留（照片不会躺倒）；ICC 色彩配置保留（不偏色）。"}） |
| ✅ 通过 | 改变清除范围后预览失效，执行按钮回到禁用（必须先重新预览）（true） |
| ✅ 通过 | 勾选 GPS → 预览按文件列出将移除的具体项（GPSLatitude / GPSLongitude）（本次移除：GPS 定位信息（GPSLatitude=31.230400N、GPSLongitude=121.473700E）） |
| ✅ 通过 | EXIF 清除后回读：GPS 组消失，Orientation 与 ICC 保留，结果含像素比对与还原按钮（{"ok":true,"meta":"Orientation 6 → 6 · ICC 保留 · 像素 未改动","restore":true,"gpsGone":true,"groupsAfter":["camera","time","thumbnail"],"orientationAfter":6,"iccAfter":true}） |
| ✅ 通过 | EXIF 清除结果提供还原按钮，并走已有备份还原通路（meta_restore_backup）（true） |
| ✅ 通过 | 检查器「编码」在没有文本目标时显示空态并说明原因（{"empty":true,"scope":"详情","clarified":true}） |
| ✅ 通过 | 勾选一个文本文件后编码检查器按勾选文件真实探测（1） |
| ✅ 通过 | 编码检查器：源/目标编码与替换框都念得出字段名（A-84）（{"count":2,"bad":[]}） |
| ✅ 通过 | 非 UTF-8/未确认编码 → 显式提示「需手动指定源编码」且源编码下拉给出 5 种可选（{"confirmed":"未确认","warning":"编码未识别，需手动指定源编码","sourceOptions":["自动检测","UTF-8","UTF-8 with BOM","GB18030","UTF-16 LE","UTF-16 BE"]}） |
| ✅ 通过 | 文本编码检查器：每个控件都从字段标签取名（aria-labelledby / label 包装），不靠 placeholder 兜底（A-83）（{"missing":false,"count":2,"rows":[{"at":"text-source","tag":"select","name":"源编码自动检测UTF-8UTF-8 with BOMGB18030UTF-16 LEUTF-16 BE","from":"label"},{"at":"text-target","tag":"select","name":"目标编码UTF-8UTF-8 with BOMGB18030UTF-16 LEUTF-16 BE","from":"label"}],"bad":[],"weak":[]}） |
| ✅ 通过 | 源编码未确认且保持「自动」时执行被阻止并提示手动指定（不静默按 UTF-8 写）（{"hasResult":false,"toast":"源编码未确认：请在下拉框手动指定源编码"}） |
| ✅ 通过 | 文本编码结果提供「还原」按钮并走已有备份还原通路（{"restoreCallsBeforeText":1,"restoreCallsAfterText":2}） |
| ✅ 通过 | 文本页「编码 / 内容」是有名有选中的单选组（A-82）（{"count":2,"bad":[],"names":["文本操作","替换范围"]}） |
| ✅ 通过 | 内容替换未预演时执行按钮禁用，并提示先预演（{"disabled":true,"previewFirst":true}） |
| ✅ 通过 | 改动查找词后上次预演立即失效，执行按钮重新禁用（{"disabled":true,"stale":true}） |
| ✅ 通过 | 内容替换结果提供逐条「还原」并复用备份还原通路（{"restoreCallsBeforeReplace":2,"restoreCallsAfterReplace":3}） |
| ✅ 通过 | 重启保持：明暗与配色分别持久化，重载后仍为 moss + dark 且首帧底色取自该色板（{"before":{"palette":"moss","theme":"dark"},"after":{"attr":"moss","theme":"dark","bg":"#0e140f"}}） |
| ✅ 通过 | 文件行键盘换序：Alt+↓ 把当前行下移一位，焦点仍停在这一行（A-52）（{"rowIds0":["D:\\e2e\\旅行\\旧照片 001.jpg","D:\\e2e\\旅行\\旧照片 002.jpg","D:\\e2e\\旅行\\旧照片 003.jpg","D:\\e2e\\设计\\logo.png"],"rowIds1":["D:\\e2e\\旅行\\旧照片 002.jpg","D:\\e2e\\旅行\\旧照片 001.jpg","D:\\e2e\\旅行\\旧照片 003.jpg","D:\\e2e\\设计\\logo.png"],"rowFocus1":"D:\\e2e\\旅行\\旧照片 001.jpg"}） |
| ✅ 通过 | 文件行键盘换序：Alt+↑ 移回原位，顺序复原且焦点跟随（A-52）（{"rowIds2":["D:\\e2e\\旅行\\旧照片 001.jpg","D:\\e2e\\旅行\\旧照片 002.jpg","D:\\e2e\\旅行\\旧照片 003.jpg","D:\\e2e\\设计\\logo.png"],"rowFocus2":"D:\\e2e\\旅行\\旧照片 001.jpg"}） |
| ✅ 通过 | 文件行把键盘换序写进 aria-keyshortcuts（A-55b）（{"shortcut":"Space F2 Delete Alt+ArrowUp Alt+ArrowDown"}） |
| ✅ 通过 | 表格把行位置写进 aria-rowcount / aria-rowindex，换序后随重排更新（A-57）（{"rowcount":"5","headIndex":"1","idx":["2","3","4","5"],"rows":4}） |
| ✅ 通过 | 行首手柄提示写明 Alt+↑ / Alt+↓ 也能换序（A-59）（拖动行首手柄调整顺序；也可右键选择上移/下移，或按 Alt+↑ / Alt+↓ 换序。顺序随工作区保存） |
| ✅ 通过 | 列头是 columnheader、单元格是 cell，两侧数量与列头一致（A-60）（{"thRoles":["columnheader","columnheader","columnheader","columnheader","columnheader","columnheader","columnheader"],"cellRoles":["cell","cell","cell","cell","cell","cell","cell"],"thCount":7,"cellCount":7}） |
| ✅ 通过 | 表格把列位置写进 aria-colcount / aria-colindex，且随列开关变化（A-61）（{"colcount":"7","thIdx":["1","2","3","4","5","6","7"],"cellIdx":["1","2","3","4","5","6","7"],"n":7,"beforeToggle":7,"afterToggle":6}） |
| ✅ 通过 | 排序方向写进 aria-sort：未排序 none、升序 ascending、降序 descending、重置回 none（A-62）（{"sortIdle":{"name":"none","size":"none","modified":"none","location":null},"sortAsc":{"name":"ascending","size":"none","modified":"none","location":null},"sortDesc":{"name":"descending","size":"none","modified":"none","location":null},"sortReset":{"name":"none","size":"none","modified":"none","location":null},"orderBack":true}） |
| ✅ 通过 | 排序与密度是单选组：每项 menuitemradio，aria-checked 只落在选中项并跟随选择转移（A-63）（{"closedRadios":0,"open":["sort-none"],"picked":["sort-size"]}） |
| ✅ 通过 | 带子菜单的项声明 aria-haspopup=menu，展开为 true、收起为 false（A-64）（{"closed":{"h":"menu","e":"false"},"open":{"h":"menu","e":"true"}}） |
| ✅ 通过 | 菜单只声明一层 menu：.ctx-list 不重复，子菜单是带名字的 menu（A-65）（{"roles":["menuitem","menuitem","menuitem","menuitem","menuitem","menuitem","menuitem","menuitemradio","menuitemradio","menuitemradio","menuitemradio"],"radioCount":4,"checked":["sort-none"],"haspopup":"menu","expanded":"true","listMenus":0,"subRole":"menu","subNamed":true,"menuInMenu":1}） |
| ✅ 通过 | 规则错误是 live region：出现即播报（A-66）（{"errText":"查找内容为空","errRole":"alert","errLive":"","invalid":2,"descCount":2,"descResolves":true,"findInvalid":"true"}） |
| ✅ 通过 | 出错规则内的输入字段标 aria-invalid=true（A-67）（invalid=2 find=true） |
| ✅ 通过 | 错误文案被字段用 aria-describedby 引用且指到那段错误（A-68）（desc=2 resolves=true） |
| ✅ 通过 | 规则恢复合法后错误、aria-invalid、aria-describedby 一起清掉（A-67 反证）（{"err":false,"invalid":0,"desc":0}） |
| ✅ 通过 | 列头排序只改显示顺序：按名称升序显示，条目 id 与名称的对应关系不变（{"key":"name","dir":"1","sortedOk":true,"mappingKept":true,"before":[{"name":"旧照片 001.jpg","up":"D:\\e2e\\旅行\\旧照片 001.jpg"},{"name":"旧照片 002.jpg","up":"D:\\e2e\\旅行\\旧照片 002.jpg"},{"name":"旧照片 003.jpg","up":"D:\\e2e\\旅行\\旧照片 003.jpg"},{"name":"logo.png","up":"D:\\e2e\\设计\\logo.png"}],"after":[{"name":"旧照片 001.jpg","up":"D:\\e2e\\旅行\\旧照片 001.jpg"},{"name":"旧照片 002.jpg","up":"D:\\e2e\\旅行\\旧照片 002.jpg"},{"name":"旧照片 003.jpg","up":"D:\\e2e\\旅行\\旧照片 003.jpg"},{"name":"logo.png","up":"D:\\e2e\\设计\\logo.png"}]}） |
| ✅ 通过 | 「恢复手动顺序」退回真实列表顺序且不残留排序状态（{"afterReset":["旧照片 001.jpg","旧照片 002.jpg","旧照片 003.jpg","logo.png"],"namesBeforeSort":["旧照片 001.jpg","旧照片 002.jpg","旧照片 003.jpg","logo.png"],"resetSortKey":"none"}） |
| ✅ 通过 | 列表选中只改底色，不再给整行加多余的内描边（{"boxShadow":"none","outlineStyle":"none","borderWidth":"0px","danger":"rgb(240, 141, 130)","cls":"trow selected focused unchanged ","rows":4,"conflicts":0,"ruleTypes":""}） |
| ✅ 通过 | Ctrl 点击单项切换、Shift 点击按锚点范围选择，状态栏给出「已选 N 项」（{"selOne":1,"selRange":3,"selCtrl":2,"statusText":"已选 2 项"}） |
| ✅ 通过 | 点击列表空白保留选择（防误触）（{"before":2,"after":2}） |
| ✅ 通过 | 空白处按下拖动为框选：实时出现选框并命中拖过的行（{"marqueeShown":true,"selMarquee":2}） |
| ✅ 通过 | 右键点在已选中行上保留多选，菜单项只给列表语义（复制/剪切/粘贴/移出列表）（{"selBeforeMenu":2,"menuInfo":{"open":true,"ids":["open","reveal","rename","revert-name","copy","cut","paste","remove","move-up","move-down","details"],"selected":2}}） |
| ✅ 通过 | 右键菜单可键盘导航（↑↓ 高亮）并用 Esc 关闭（{"menuActive":true,"menuClosed":true}） |
| ✅ 通过 | 子菜单顶端贴被展开的那一项（不是父菜单顶端），与父菜单边线不相压（A-41）（{"dy":0,"overlapW":0,"inside":true,"items":4}） |
| ✅ 通过 | 贴右缘时子菜单向左翻、箭头同步指向左、不出视口（A-42）（{"flip":true,"arrow":"‹","subOnLeft":true,"inside":true}） |
| ✅ 通过 | 空白右键菜单给排序/显示方式；「紧凑」把行高从 44 降到 32（设计系统 row-h 阶梯）（{"blankMenu":{"open":true,"ids":["select-all","deselect","paste","sort","density","refresh","clear-list"]},"compact":{"density":"compact","h":32}}） |
| ✅ 通过 | 空白右键「清空列表」→ 打开同一确认弹层（rows=4） |
| ✅ 通过 | 右键清空取消后列表不变（rows=4） |
| ✅ 通过 | F2 就地重命名：Enter 提交后新名进入预览列并标出「已自定义」，真实文件名不变（{"badge":1,"newName":"交互重命名.txt","originalName":"旧照片 001.jpg"}） |
| ✅ 通过 | 菜单「恢复按规则命名」清掉自定义名（false） |
| ✅ 通过 | 排序状态下可拖动：插入线贴合目标行上沿、拖影与 grabbing 光标出现，落下后自动清排序并提示（{"duringDrag":{"line":true,"ghost":true,"grabbing":true,"cursor":"grabbing","lineTop":126,"lineDelta":0},"afterDrag":{"sort":"none","line":false,"toast":"已按落点插入，并恢复手动顺序","chip":false}}） |
| ✅ 通过 | 手动排序后「⋯」里的「恢复加入顺序」可点（宽高、置灰态都正常）（{"disabled":false,"text":"恢复添加顺序","w":222,"h":24,"top":247}） |
| ✅ 通过 | 恢复加入顺序生效并转为「撤销恢复」（{"manualNames":["旧照片 002.jpg","旧照片 003.jpg","旧照片 001.jpg","logo.png"],"restoredNames":["旧照片 001.jpg","旧照片 002.jpg","旧照片 003.jpg","logo.png"],"undoState":{"disabled":false,"text":"撤销恢复"}}） |
| ✅ 通过 | 撤销恢复 → 回到手动拖动后的顺序（{"backToManual":["旧照片 002.jpg","旧照片 003.jpg","旧照片 001.jpg","logo.png"],"manualNames":["旧照片 002.jpg","旧照片 003.jpg","旧照片 001.jpg","logo.png"]}） |
| ✅ 通过 | 三规范一致：hig 下拖拽插入线可见且贴合真实行边界（{"line":{"ui":"hig","line":true,"lineTop":352,"visualDelta":0,"targetTop":352,"height":2,"width":1098,"display":"block","visibility":"visible","opacity":"1","background":"rgb(143, 212, 127)"},"beforeSelection":{"ids":[0,1,2,3],"count":4},"pressedSelection":{"ids":[2],"count":1}}） |
| ✅ 通过 | 三规范一致：fluent 下拖拽插入线可见且贴合真实行边界（{"line":{"ui":"fluent","line":true,"lineTop":322,"visualDelta":0,"targetTop":322,"height":2,"width":1116,"display":"block","visibility":"visible","opacity":"1","background":"rgb(143, 212, 127)"},"beforeSelection":{"ids":[0,1,2,3],"count":4},"pressedSelection":{"ids":[2],"count":1}}） |
| ✅ 通过 | 三规范一致：material 下拖拽插入线可见且贴合真实行边界（{"line":{"ui":"material","line":true,"lineTop":393,"visualDelta":0,"targetTop":393,"height":2,"width":1086,"display":"block","visibility":"visible","opacity":"1","background":"rgb(143, 212, 127)"},"beforeSelection":{"ids":[0,1,2,3],"count":4},"pressedSelection":{"ids":[2],"count":1}}） |
| ✅ 通过 | Esc 取消拖动：不改变顺序且清掉插入线与拖拽态（{"beforeCancel":["旧照片 002.jpg","旧照片 003.jpg","旧照片 001.jpg","logo.png"],"afterCancel":["旧照片 002.jpg","旧照片 003.jpg","旧照片 001.jpg","logo.png"],"cancelClean":true}） |
| ✅ 通过 | 拖回本行位置松手是空操作：落点与被拖行重合时顺序不变（A-48）（{"selfBefore":["旧照片 002.jpg","旧照片 003.jpg","旧照片 001.jpg","logo.png"],"selfAfter":["旧照片 002.jpg","旧照片 003.jpg","旧照片 001.jpg","logo.png"]}） |
| ✅ 通过 | 行拖到表格外：插入线与拖影不再显示、松手不改顺序（A-47）（{"outDuring":{"line":false,"ghost":false,"grabbing":true,"cursor":"grabbing"},"outBefore":["旧照片 002.jpg","旧照片 003.jpg","旧照片 001.jpg","logo.png"],"outAfter":["旧照片 002.jpg","旧照片 003.jpg","旧照片 001.jpg","logo.png"]}） |
| ✅ 通过 | 列头拖拽换序：源列压暗并带进行态标记，落点列同时高亮，松手后源列复位（A-46）（{"idle":{"opacity":"1","attr":null},"during":{"opacity":"0.55","attr":"true","dropMarked":true,"marks":1},"after":{"opacity":"1","attr":null}}） |
| ✅ 通过 | 超过 200 行进入虚拟滚动后，End/Home 仍把焦点行滚进视口（不是停在已渲染窗口里）（{"bulk":{"total":304,"virtual":"1","rows":22},"afterEnd":{"total":304,"scrollTop":12782,"lastVisible":true,"focusedIdx":"303"},"afterHome":{"scrollTop":0,"firstVisible":true}}） |
| ✅ 通过 | 重启后检查器默认收起，不会自动展开（{"closedAfterReload":true}） |
| ✅ 通过 | 重启保持：界面风格持久化，重载后首帧 data-ui=material 且几何与重载前一致（{"before":"material","beforeGeom":{"attr":"material","titleH":56,"toolbarH":58,"mainRadius":"0px","mainBg":"rgba(0, 0, 0, 0)","workspaceBg":"rgb(20, 18, 24)","listHeadBg":"rgb(33, 31, 38)","tableBg":"rgb(33, 31, 38)","tableRadius":"20px","pathH":38,"listHeadH":44,"theadH":34,"theadBg":"rgb(33, 31, 38)","theadPos":"sticky","rowH":0,"rulesBg":"rgb(33, 31, 38)","pathRadius":"999px","navDisplay":"missing","navW":0,"rulesWidth":306,"rulesVar":306,"dwHeadH":0,"dwBodyH":0,"inspectorH":0,"settingsCenterY":28,"settingsH":34,"winCenters":[28,28,28],"winHeights":[34,34,34]},"after":{"attr":"material","titleH":56,"toolbarH":58,"mainRadius":"0px","mainBg":"rgba(0, 0, 0, 0)","workspaceBg":"rgb(20, 18, 24)","listHeadBg":"rgb(33, 31, 38)","tableBg":"rgb(33, 31, 38)","tableRadius":"20px","pathH":38,"listHeadH":44,"theadH":34,"theadBg":"rgb(33, 31, 38)","theadPos":"sticky","rowH":0,"rulesBg":"rgb(33, 31, 38)","pathRadius":"999px","navDisplay":"missing","navW":0,"rulesWidth":306,"rulesVar":306,"dwHeadH":0,"dwBodyH":0,"inspectorH":0,"settingsCenterY":28,"settingsH":34,"winCenters":[28,28,28],"winHeights":[34,34,34]}}） |
| ✅ 通过 | 方案库能输入方案名（受控输入未被吞）（E2E 多目录） |
| ✅ 通过 | 「跑多目录」独立成层：方案库收起、目录区给空态、没选目录前执行按钮禁用（{"plansClosed":true,"empty":"还没有选文件夹。","hasPick":true,"applyDisabled":true}） |
| ✅ 通过 | 目录行带逐条移除按钮（aria-label 指名到目录），且名字与上级目录分两段显示（{"hasBtn":true,"label":"从清单里移除「旅行」","name":"旅行","parent":"D:\\e2e","count":1}） |
| ✅ 通过 | 移除最后一条目录后回到空态、执行按钮重新禁用（不是「按钮还在但没东西可跑」）（{"count":0,"empty":"还没有选文件夹。","applyDisabled":true}） |
| ✅ 通过 | 空态禁用的主按钮降为中性面 + 中性字，不再与主色同色（A-21）（{"disabled":true,"bg":"rgb(54, 52, 59)","color":"rgb(154, 171, 150)","accent":"rgb(143, 212, 127)","opacity":"0.85"}） |
| ✅ 通过 | 预演：每个目录一行（目录 / 将改 / 跳过 / 失败 / 批次），并给出合计（{"rows":1,"cells":["旅行","7","0","0","—"],"scanned":7,"selected":7,"unchanged":0,"blocked":0,"note":"","sum":"共 1 个目录，7 条可改。","applyDisabled":false}） |
| ✅ 通过 | 预演阶段批次列留空（还没写盘），有可改条目才放开执行（{"rows":1,"cells":["旅行","7","0","0","—"],"scanned":7,"selected":7,"unchanged":0,"blocked":0,"note":"","sum":"共 1 个目录，7 条可改。","applyDisabled":false}） |
| ✅ 通过 | 预演读到的是被选目录的磁盘内容（造了 3 个文件后「将改」不为零）（7 / ["旅行","7","0","0","—"]） |
| ✅ 通过 | 跑多目录不替换主列表（预演前后行数一致）（0 → 0） |
| ✅ 通过 | 窄窗 1100×640：跑多目录弹层完整落在可视区内、结果表不横向溢出、执行入口仍可见（{"l":170,"t":161,"r":930,"b":504,"vw":1100,"vh":640,"innerScrollX":false,"docScrollW":1100,"footVisible":true}） |
| ✅ 通过 | 方案库：命名框与参数槽的输入框都念得出填什么（A-84）（{"count":2,"bad":[]}） |
| ✅ 通过 | 方案参数编辑器：只给规则实际引用的槽（USER1）出行，行内带输入框与占位提示，不横向溢出（{"rows":1,"labels":["USER1"],"onlyReferencedSlot":true,"hasInput":true,"placeholder":"未设置","insideItem":false,"editorW":544,"itemW":544,"docScrollW":1440,"vw":1440}） |
| ✅ 通过 | 参数编辑器展开时「参数」按钮进入按下态（.on + aria-expanded=true，A-18）（{"expanded":"true","on":true}） |
| ✅ 通过 | 方案参数保存后回读一致（重新打开仍是刚才的值）（{"value":"海边_"}） |
| ✅ 通过 | 收起后「参数」按钮回到常态（不留按下态，A-18）（{"expanded":"false","on":false}） |
| ✅ 通过 | 套用带参数的方案：规则里保留 <USER1> 模板（不把值焊死进规则）（{"replace":"<USER1>"}） |
| ✅ 通过 | 套用带参数的方案：USER1 的取值写进设置（设置 › 变量页可见）（{"value":"海边_"}） |
| ✅ 通过 | 一次选两个目录：加入计数按两目录之和累加（2+1=3，A-78）（{"text":"已添加 3 个对象；发现 1 组疑似重复（仅列出，未删除文件）","atomic":"true","live":"polite"}） |
| ✅ 通过 | 结果播报的 role=status 区域整句朗读：aria-atomic=true（A-79）（{"text":"已添加 3 个对象；发现 1 组疑似重复（仅列出，未删除文件）","atomic":"true","live":"polite"}） |
| ✅ 通过 | 一次加入同时有「新增」与「已存在」：一句里两个数都在，不被后写的覆盖（A-78）（{"text":"已添加 1 个对象，另有 1 项已在列表中；发现 1 组疑似重复（仅列出，未删除文件）","atomic":"true","live":"polite"}） |

## 真实文件层断言（临时文件 → 改名 → 校验 → 撤销）

> 由 `e2e/vars.mjs`、`e2e/rules-fs.mjs` 与 `e2e/policy.mjs` 在真实临时目录执行，使用真实的 TypeScript 规则引擎与 `fs` 真改真撤销；元数据取值来自真实 MP3 的 ID3 标签；策略用例同时对照 `src/runtime.ts` 的默认值。

| 结果 | 断言 |
| --- | --- |
| ✅ 通过 | 元变量真实文件验证（RESULT 93/93 passed, 0 failed） |
| ✅ 通过 | 八规则真实文件端到端（建文件→改名→校验→撤销）（RESULT 41/41 passed, 0 failed） |
| ✅ 通过 | 编号分组/排除/按路径取号 + 元变量表达式真实验证（RESULT 93/93 passed, 0 failed） |
| ✅ 通过 | 智能更名策略（默认值对照 + 真实文件截断/跳过）（RESULT policy passed=41 failed=0） |

## 配置层断言（capabilities / 静态配置）

| 结果 | 断言 |
| --- | --- |
| ✅ 通过 | capability 声明包含窗口关闭/最小化/最大化/拖拽权限（core:default, dialog:default, core:window:allow-close, core:window:allow-minimize, core:window:allow-toggle-maximize, core:window:allow-start-dragging） |

## UI 触发的 mock 后端断言

> 这些断言验证“点击路径确实调用了 Tauri 命令”，磁盘行为由内存 mock 模拟，**不是真实文件系统**。

| 结果 | 断言 |
| --- | --- |
| ✅ 通过 | 执行顺序 = 扫描顺序（列头排序不影响提交顺序）（D:\e2e\旅行\旧照片 001.jpg \| D:\e2e\旅行\旧照片 002.jpg \| D:\e2e\旅行\旧照片 003.jpg） |
| ✅ 通过 | 模拟外部移动目标文件 |
| ✅ 通过 | 外部移动目标文件 → 历史条目不可撤销并给出原因（{"undoable":"0","reason":"目标文件已不存在：D:\\e2e\\旅行\\旅行_001.jpg（可能被外部移动或删除）","chip":"不可撤销","hasUndoBtn":false}） |
| ✅ 通过 | 时间写入 → apply_time 实际平移 2 天（[172800000,172800000,172800000,172800000]） |
| ✅ 通过 | 时间修改可撤销 → mtime 回到原值（[1735689600000,1735776000000,1735862400000,1735952400000]） |
| ✅ 通过 | 属性写入 → 勾选文件全部只读（已只读项跳过） |
| ✅ 通过 | 属性撤销 → 仅原本只读的文件保持只读（readonly=1） |
| ✅ 通过 | 取反写入 → 3 个可写变只读、1 个只读变可写（readonly=3） |
| ✅ 通过 | 取反撤销 → 还原原只读属性（readonly=1） |
| ✅ 通过 | 属性写入（备份库路径）→ 勾选文件全部只读 |
| ✅ 通过 | 属性还原 → 回到该批次写入前的只读状态（1 个）（readonly=1） |
| ✅ 通过 | 移动 → 目标目录不存在时自动创建并记录 createdDirs（d:\e2e\归类结果\001 \| d:\e2e\归类结果\002 \| d:\e2e\归类结果\003） |
| ✅ 通过 | 移动后 → 3 个文件的路径更新到归类目录（d:\e2e\归类结果\001\旧照片 001.jpg \| d:\e2e\归类结果\002\旧照片 002.jpg \| d:\e2e\归类结果\003\旧照片 003.jpg \| D:\e2e\设计\logo.png） |
| ✅ 通过 | 归类移动可撤销 → 路径全部回到原位置（D:\e2e\旅行\旧照片 001.jpg \| D:\e2e\旅行\旧照片 002.jpg \| D:\e2e\旅行\旧照片 003.jpg \| D:\e2e\设计\logo.png） |
| ✅ 通过 | 三类批次均写入日志并可撤销（time / attrs / move）（move,attrs,attrs,time,,,,,） |
| ✅ 通过 | 模板移动后 → 4 个文件落入两级目录（d:\e2e\归类结果\jpg\2025\旧照片 001.jpg \| d:\e2e\归类结果\jpg\2025\旧照片 002.jpg \| d:\e2e\归类结果\jpg\2025\旧照片 003.jpg \| d:\e2e\归类结果\png\2025\logo.png） |
| ✅ 通过 | 模板归类可撤销 → 路径全部回到原位置（D:\e2e\旅行\旧照片 001.jpg \| D:\e2e\旅行\旧照片 002.jpg \| D:\e2e\旅行\旧照片 003.jpg \| D:\e2e\设计\logo.png） |
| ✅ 通过 | 拖放 drop → 调用扫描/添加路径命令，计数正确（+2）（paths=D:\e2e\新拖入\拖入 A.txt,D:\e2e\新拖入\拖入 B.txt, rows=11） |
| ✅ 通过 | 交互确实经过 Tauri 命令层（env/scan/apply/undo/时间/属性/移动/元数据/事件/写文件）（load_rule_history,env_info,plugin:event\|listen,startup_report,privilege_info,migration_info,plugin:event\|unlisten,append_log,startup_open_request,plugin:dialog\|open,scan_paths,find_duplicates,paths_exist,reveal_path,explorer_menu_state,apply_plan,list_batches,undo_batch,attr_backups,read_attrs,read_image_preview,list_snapshots,read_metadata,plugin:dialog\|save,write_text_atomic,read_text_file,write_bytes_atomic,read_times,apply_time,meta_read,meta_capabilities,save_rule_history,apply_attrs,attr_restore_backup,apply_move） |
| ✅ 通过 | 右上角窗口按钮 → 实际调用 window API（minimize / toggle_maximize / close）（minimize,toggle_maximize,close） |
| ✅ 通过 | 手动导入经 Tauri 命令层并回报导入/跳过数量（已导入 2 个文件，跳过 1 个已存在的文件（导入前已备份）。） |
| ✅ 通过 | 启用 Analyze 后真的按需调用了 sniff_extensions（1） |
| ✅ 通过 | 文本编码原地覆盖：请求携带手动源编码 GB18030、目标 UTF-8 BOM，结果含回读校验与备份还原入口（{"ok":true,"verified":true,"stats":"128 → 128 字节 · D:\\e2e\\旅行\\编码样本.txt","restore":true,"call":{"path":"D:\\e2e\\旅行\\编码样本.txt","targetEncoding":"utf8bom","sourceEncoding":"gb18030","saveAs":null,"backup":true}}） |
| ✅ 通过 | 内容替换预演：dryRun=true、命中 3 处且只占 1 个文件，预演完成前执行按钮保持禁用（{"summary":"预演：命中 3 处，将改动 1 / 1 个文件","row":"编码样本.txtGB18030 · 命中 3 → 已替换 3已写入并回读字节 128 → 128","applyDisabled":false,"call":{"paths":["D:\\e2e\\旅行\\编码样本.txt"],"find":"旧标题","replace":"新标题","sourceEncoding":"gb18030","replaceAll":true,"dryRun":true,"backup":true}}） |
| ✅ 通过 | 内容替换执行：dryRun=false、保持原编码，结果含逐文件命中/替换与备份还原入口（{"ok":true,"restore":true,"text":"替换完成：改动 1 个，失败 0 个编码样本.txtGB18030 · 命中 3 → 已替换 3已写入并回读回读校验通过还原字节 128 → 128","call":{"paths":["D:\\e2e\\旅行\\编码样本.txt"],"find":"旧标题","replace":"新标题","sourceEncoding":"gb18030","replaceAll":true,"dryRun":false,"backup":true}}） |

## 层级别说明

- **UI 层已验证**：无头浏览器渲染真实构建产物，交互事件、DOM 状态、主题、列设置、九类列表页签、拖放高亮/计数、弹窗与截图均来自真实前端代码。
- **mock 后端**：`scan_paths / apply_plan / undo_batch / read_metadata / read_metadata_batch / read_times / read_attrs / apply_time / apply_attrs / apply_move / meta_read / meta_edit / meta_restore_backup / exif_inventory / exif_clear / text_detect / text_save / text_replace / write_text_atomic / plugin:event|listen` 为内存实现，用于跑通交互路径；EXIF 与文本样本由测试显式注入（`window.__E2E__.exif` / `text`），mock 不凭空编造；真实磁盘行为另见 `src-tauri/renomio-core/tests/` 的 Rust 测试（含 `ops_fs.rs`）。
- **真机已验证（用户手工确认）**：真实窗口的右上角关闭、最小化、最大化在 Windows 真机上由用户在 2026-11-04 手工确认正常；这是人工确认，**不是本脚本的自动断言**。脚本仍只验证「点击后确实调用了 `plugin:window|*`」。
- **未验证（本脚本不覆盖）**：真实 Explorer 拖放（需用户从资源管理器实际拖入一次）、Tauri IPC 序列化、系统文件对话框、NSIS 安装器界面、macOS/Linux 平台差异。需要启动 GUI 或有头环境，按项目约定不在此处自动执行。

## 截图

- 00-empty-light.png
- 00-vars-panel.png
- 00a-onboard.png
- 01-files-added.png
- 02-preview-conflict.png
- 02b-row-fix-rule.png
- 02b-ws-mark.png
- 02c-filter-count.png
- 02d-location-hover.png
- 02e-filter-pending.png
- 03-preview-dialog.png
- 03a-apply-armed.png
- 04-policy-suffix.png
- 04b-apply-progress.png
- 05-applied.png
- 06-undone.png
- 06b-history-panel.png
- 06c-history-after-undo.png
- 06d-history-multi-undo.png
- 06e-history-blocked.png
- 07-dark-theme.png
- 07-palette-light.png
- 07-settings-dark-material.png
- 07b-dark-home.png
- 08-metadata-readonly.png
- 09-plan-export.png
- 10-plan-import.png
- 11-plan-incompatible.png
- 12-column-menu.png
- 12-more-menu.png
- 12b-more-menu-narrow.png
- 13-columns-resized.png
- 13b-rule-drop-over.png
- 13c-rule-drop-gap.png
- 14-min-1100x640-150dpi.png
- 14-min-settings-1100x640-150dpi.png
- 14-ops-time-preview.png
- 14-row-drag-outside.png
- 14-rules-single-col-material.png
- 15-min-tabs-1100x640-150dpi.png
- 15-ops-time-result.png
- 15b-inspector.png
- 15c-inspector-light.png
- 15d-inspector-attrs.png
- 15e-inspector-trace.png
- 15f-inspector-time.png
- 15f-inspector-writeback.png
- 15g-inspector-meta.png
- 15h-inspector-meta-more.png
- 15j-inspector-organize-more.png
- 15k-inspector-time-advanced.png
- 15l-inspector-exif.png
- 16-clear-list-empty.png
- 16-ops-move-preview.png
- 17-ops-move-result.png
- 17-permission-failures.png
- 18-uipi-notice.png
- 19-lang-en-US.png
- 19-lang-es-ES.png
- 19-lang-ja-JP.png
- 19-migration-notice-dismissed.png
- 20-legacy-import.png
- 21-regex-backslash-ref.png
- 21b-regex-nth-whole.png
- 22-commands-pane.png
- 23-case-protect.png
- 24-toast-drawer.png
- 25-meta-fields.png
- 25b-meta-batch.png
- 25c-meta-batch-result.png
- 26-move-position.png
- 27-move-markers.png
- 27-snapshot-created.png
- 27b-snapshot-io.png
- 28-delete-modes.png
- 28-ext-analyze.png
- 28-snapshot-preview-before.png
- 29-delete-text.png
- 29-snapshot-preview.png
- 29b-snapshot-restored.png
- 30-rules-two-state-1100.png
- 30-settings-dialog-hig.png
- 30-snapshot-undo.png
- 90-plan-run-dialog.png
- 90b-plan-run-narrow.png
- 90c-plan-run-before-apply.png
- 90d-plan-run-applied.png
- 91-plans-params.png
- 92-settings-var-slot.png
- 93-settings-toast.png
- 94-focus-ring.png
- drag-line-fluent.png
- drag-line-hig.png
- drag-line-material.png
- m3-attrs-debug.png
- settings-hig-light.png
- skin-fluent-dark.png
- skin-fluent-light.png
- skin-fluent-settings-dark.png
- skin-fluent-settings-light.png
- skin-hig-dark.png
- skin-hig-settings-dark.png
- skin-material-attrs.png
- skin-material-dark.png
- skin-material-light.png
- skin-material-settings-dark.png
- skin-material-settings-light.png

截图文件仅保存在本机 `app/e2e/screenshots/`（已忽略），仓库内不提供可点击链接；需要留存时请取 CI artifact 或本地文件。
