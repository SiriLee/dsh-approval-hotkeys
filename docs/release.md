# dsh-approval-hotkeys 发布流程

## 首次发布（手动，一次性）

Trusted Publisher 必须**包已存在**才能配置，因此首个版本走本地发布：

```sh
npm login
npm publish --access public
```

- 若提示 `EOTP`：按 CLI 给出的浏览器认证链接完成认证，或用 authenticator 的 6 位码 `npm publish --otp=<code>` 重试。
- 首个版本无 provenance（本地路径），合规；后续 CI 发布自动带 provenance。

## 配置 Trusted Publisher（npmjs.com，一次性）

`https://www.npmjs.com/package/dsh-approval-hotkeys` → 包右上角 **settings** →
**Trusted Publisher**：

| 字段 | 值 |
| --- | --- |
| Provider | GitHub Actions |
| Organization or user | SiriLee |
| Repository | dsh-approval-hotkeys |
| Workflow filename | `publish.yml` |
| Environment | 留空 |
| Allowed actions | `npm publish` |

## 后续发布（CI 自动）

```sh
npm version patch
git push origin main --tags
```

`publish.yml` 触发：Node 24 + npm≥11.5.1 校验 → typecheck/test/build/verify →
tag/版本一致性 → 幂等守卫 → `npm publish --provenance --access public --tag <dist_tag>` →
GitHub Release（自动生成 notes；仅发到 `latest` 时才标 `--latest`）。

`dist_tag` 来自手动触发的输入；不填时按版本推导（预发布取标识符如 `rc`，稳定版取
`latest`）。

## 版本声明策略

本包**不声明 DSH 适配范围**：`package.json` 中没有 `engines.dsh`，也没有任何
`@deepseek-ai/dsh-*` peer 依赖。DSH 的准入规则是：既没有 `engines.dsh`、也没有
`@deepseek-ai/dsh*` peer 范围时，插件在任何宿主版本上默认准入。因此发布不再需要为
某一条 DSH 线选择 `next` 等 dist-tag；`verify-host` 会检查这两类声明保持缺席。

实际验证版本只记录在 README 与本地 NOTES 中，不构成对其它版本的承诺。插件只依赖
面板 DOM 锚点、按钮顺序，以及可选的 `uiSession` / `sessions` 懒读取；宿主布局或
服务变化由使用者自行承担。
