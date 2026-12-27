# dsh-approval-hotkeys

[![npm version](https://img.shields.io/npm/v/dsh-approval-hotkeys.svg)](https://www.npmjs.com/package/dsh-approval-hotkeys)
[![npm license](https://img.shields.io/npm/l/dsh-approval-hotkeys.svg)](https://github.com/SiriLee/dsh-approval-hotkeys/blob/main/LICENSE)

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的**审批面板快捷键**插件，
作用于**所有来源**的审批（不只编辑审批）。

> [English](README.md) | 中文

一条通用规则：**Enter 按下确认按钮（primary、最右）；Esc 按下取消按钮**——作用于每一类带按钮的交互面板。

| 面板 | Enter → 确认 | Esc → 取消 |
| --- | --- | --- |
| 审批 `[data-approval-key]` | 允许一次 | 拒绝 |
| 选择/提问 `[data-question-key]` | 提交/下一题 | 放弃整组 |
| 计划审查 `[data-plan-review-key]` | 确认执行 | 拒绝（无拒绝则去聊天） |

<p align="center">
  <img src="assets/screenshots/approval-panel.png" width="680" alt="审批面板 — Enter：允许一次，Esc：拒绝"/>
</p>

## 安装

```sh
dsh plugin --profile web add dsh-approval-hotkeys
```

重启 `dsh web`（或直接刷新页面；本插件纯浏览器端）。无需配置。

贡献者：本地 checkout 或固定 commit 安装——`dsh plugin --profile web add /path/to/dsh-approval-hotkeys` 或 `dsh plugin --profile web add github:SiriLee/dsh-approval-hotkeys#<sha>`。git 安装可能需要在 profile 的 `pnpm-workspace.yaml` 加 `allowBuilds` 条目，以便运行插件的 `prepare` 构建。

## 兼容性

本插件**不声明 DSH 版本范围**——没有 `engines.dsh`，也没有 `@deepseek-ai/dsh-*` peer 依赖。因此 DSH 默认在任何宿主版本上准入。仅验证过 `0.4.0-rc.1`；更旧或更新的宿主实际上不保证可用。

插件不 import 任何 harness 代码或 TypeScript 类型，也不声明必须的服务。它只通过 `ctx.get` 懒读取可选的 `uiSession` / `sessions` 客户端服务来限定“当前待答请求”；任一服务缺失或改名时，退回到面板 DOM 锚点（`data-approval-key`、`data-question-key`、`data-plan-review-key`）与面板内的按钮顺序。harness 布局一旦变化，插件仍可能静默失效或点错按钮。

为什么还需要本插件：harness 自带审批快捷键，但要求焦点已在面板内（`currentTarget.contains(document.activeElement)`）。本插件补的正是缺的那一半——面板在场、焦点在别处。两者不会重复触发：官方处理器在 React 根内部就 `preventDefault()` + `stopPropagation()`，而本监听器挂在它上层的 `document`，并忽略已被 preventDefault 的按键。

## 原理

- 纯浏览器插件：host 半边是空桩；全部行为是 `ctx.effect` 管理的一个 `document` `keydown` 监听器，卸载/HMR 时解绑。不注入任何服务。
- **Enter → 确认**：点击面板最后一个/primary 按钮（「允许一次」/「提交/下一题」/「确认执行」）。**Esc → 取消**：点击拒绝（第一个）、放弃（header 最后）或拒绝（面板倒数第二个；无拒绝时退化为「去聊天」）。
- 运行时能报出主视图会话的待答请求（`uiSession.pendingInteractions` + `sessions.list` 的 `retainedBy.mainView`）时，只应答那一个请求；运行时读得到但报告没有待答请求时完全不插手。运行时读不到时，才按面板类型顺序（审批、提问、计划审查）取第一个可见面板。落在 `inert` / `hidden` 子树内或被 `visibility: hidden` 隐藏的面板会跳过。
- 守卫：不拦截 `Ctrl/Meta/Alt/Shift` 组合键与连发、输入法组字（`isComposing` 或历史 `keyCode` 229）、input/textarea/select/contentEditable 内的按键、焦点在按钮上时的 Enter、以及已被其他处理器认领的事件；无面板时 Esc 不拦截。
- 带 `data-hotkey="none"` 的按钮不参与确认/取消解析，其他插件可借此注入非操作控件而不影响按位置定位。这是协作式 opt-out 契约；真正重排操作按钮或改变 harness 布局仍属破坏性变化。

## 开发

```sh
npm install
npm run typecheck   # tsc --noEmit
npm test            # vitest（DOM 派发单测）
npm run build       # esbuild：lib/index.js + lib/client.js
node scripts/verify-host.mjs   # 在 jsdom 中校验构建产物
npm run check       # 以上全部 + npm pack --dry-run
```

## 发布

首次发布需手动执行一次 `npm publish --access public`，之后由 GitHub Actions
**Trusted Publishing** 接管：推送 `v<semver>` 标签即自动带 provenance 发布。完整步骤见 [docs/release.md](docs/release.md)。

## 安全

纯浏览器端插件：host 半面为空壳，全部行为是一个文档级 keydown 监听器，点击面板上已有的按钮。无网络请求、无文件访问、不接触任何凭据。

## 许可

[MIT](LICENSE)
