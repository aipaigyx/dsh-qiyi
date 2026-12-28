# assets 说明

这个目录里**只随仓库分发可再分发的部分**：

| 路径 | 是什么 | 授权 |
|---|---|---|
| `lib/pixi.min.js` | pixi.js 7.4.3 | MIT |
| `lib/cubism4.min.js` | pixi-live2d-display 的 Cubism 4 绑定 | MIT |

下面这些**没有放进仓库**，需要本地自备（按各自授权自行获取，不要提交到公开仓库）：

| 路径（放进来后） | 是什么 | 说明 |
|---|---|---|
| `lib/live2dcubismcore.min.js` | Live2D Cubism Core 运行时 | Live2D 专有授权，禁止再分发 |
| `live2d/PurpleBird/` | Live2D 模型（`PurpleBird.model3.json`、`.moc3`、贴图、表情、动作、物理） | 模型有各自的授权，只能本地自用 |

放好之后「身体」浮层（右下角 Live2D 形象）才能加载；不放也不影响记忆、人格、面板、工具等其他功能，只是身体浮层会停在加载失败状态。

想换成别的模型：改 `body.js` 里的模型路径 `live2d/PurpleBird/PurpleBird.model3.json`，表情名对得上 `body.js` 里的 `表情表` 即可。