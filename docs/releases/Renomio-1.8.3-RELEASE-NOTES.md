# Renomio 1.8.3

1.8.0～1.8.2 量的全是开关和「几选一」，可规则编辑器里还有一类控件从没进过尺子：**下拉框**。

全站 13 个下拉，设置窗 5 个由 `Drawer` 自动命名、文本页 2 个被 `<label>` 包着，剩下 5 个在规则编辑器的 `Field` 里。`Field` 只渲染一个裸 `<label>`，既不 `htmlFor` 也不包裹控件；下拉框又没有 placeholder 可退，读屏念出来是「组合框，NFC」，用户听不出这是「分组依据」还是「写回变量」。编号规则更糟：8 个控件里 6 个完全没有名字。

## 本版修正

- **字段标签与控件关联（A-83）**。`RuleEditor.tsx` 的 `Field` 给标签补 `id`，新增 `FieldIdContext` 与递归注入 `injectFieldIds()`：原生 `select` / `input` / `textarea` 直接补 `aria-labelledby`（已有 `aria-label` / `aria-labelledby` 的不覆盖），自绘的 `TextInput` / `NumberInput` 从 context 认领。`FieldLabelContext` 的值类型不动，`Seg` 的组名照旧。
- **一处改动覆盖 5 个下拉 + 编号编辑区全部 8 个控件**：编码转换的「转换方式」、中文内码的「内码方式」、按元数据取名的「字段」、编号的「计数分组」「序号写入变量」，以及「始于 / 增量 / 位数 / 补位字符 / 编号表达式 / 排除列表」。
- **E2E 补 5 条同族判据**，共用 `fieldNameScan()`：控件名字只认 `aria-label` / `aria-labelledby` / `el.labels`，**placeholder 只算弱名、不算合格**——「能念出半个词」从此不再骗过读数。

本版无视觉变化：布局、颜色、间距一字未动，只多了读屏才用得上的属性。

## 已知边界

- 真机读数的规则编辑器现场仍是「替换规则 ＋ 四种规则各一条」：编辑区同时只开一张，脚本改为逐条加、逐条点开读。
- NVDA / 讲述人**实听**仍未做：本版证据是 DOM 属性 + 真机 UIA 读数 + E2E，三者都不等于「真的听了一遍」。
- 各对话框（设置内的确认、更新、批量执行）里 `Edit` 的名字仍未逐条取。
- UIA 读数只在 MS-7B18 单机做过，Windows 10 未复验。

## 验收

- 判据先行（1.8.2 源码 + 同一份 E2E）：**666 通过 / 4 失败**——编码转换 `encoding-mode`、中文内码 `codepage-mode`、元数据 `meta-field` 三个下拉 `name=""`；编号规则 8 个控件里 6 个完全无名、2 个只靠 placeholder；同轮文本页那条见绿（判据不是恒红）。
- 真机 UIA 读数（本版本地 exe，MS-7B18）：**118 个开关 + 82 个字段，无名 0、同名 0**；五个下拉分别念出 `计数分组` / `序号写入变量` / `字段` / `转换方式` / `内码方式`。
- 三皮肤 E2E：hig / fluent / material 各 **670 通过 / 0 失败**（1.8.2 基线 665，新增 5 条判据）。
- 静态与单元：`test:css` 0 孤儿、`tokens:check` 69 令牌一致、`test:i18n` 29/0、`test:plans` 20/0、`test:planrun` 28/0、`test:preview` 65/0、`test:del` 98/0、`design:parity` 45/0、`test:contrast` 12 套配色 × 2 基调全过；`npx tsc --noEmit` 无输出。

## 产物

待 CI 出包后回填（tag `v1.8.3`）。