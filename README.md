![栖忆 dsh-qiyi 封面](assets/banner.png)

# 栖忆 · 小薇的记忆与性格（dsh-qiyi）

给 DSH / Harness 的陪伴插件：四层长期记忆（章节 / 事实 / 习惯 / 碎片）+ 8 维会随相处慢慢演化的人格 + 陪伴待办 / 天气 / 主动关怀，可选 Live2D 身体浮层。

- 项目名：栖忆（Qiyi）· 角色名：小薇
- 作者：星萌Y小郭酱
- 版本：1.0.0
- 运行要求：Node >= 22，dsh >= 0.2.1-rc.2

详细功能说明见 [docs/DETAIL.md](docs/DETAIL.md)，这里只放最常用的几件事。

## 它做什么

- **长期记忆**：每轮对话结束自动蒸馏成章节，并提取事实、习惯、碎片；下次对话前把记忆注入 system prompt，上下文压缩后也还记得。
- **8 维人格**：温暖度（锁定）、耐心、幽默感、技术导向、创造性、谨慎度、共情、好奇心，随聊天缓慢变化，每 10 次向基线回归。
- **工具**：`qiyi_recall` / `qiyi_remember` / `qiyi_status` / `qiyi_todo` / `qiyi_weather`。
- **侧栏面板**：概览 / 星图 / 时间轴 / 章节 / 事实 / 习惯 / 演化七个页签。
- **身体**：页面右下角的 Live2D 浮层，表情和动作由人格、关系、最近情绪驱动（资源需自备，见下）。
- **档案**：记忆同步导出成人类可读的 Markdown 档案（`~/.dsh/qiyi/档案/`）。

## 安装

把整个文件夹放进 DSH 的插件目录（或按你们的插件安装方式加载），重载后侧栏出现「小薇」。

数据落在 `$DSH_HOME/qiyi/qiyi.db`（默认 `~/.dsh/qiyi/qiyi.db`）。从旧名字 `xiaowei` 升级的话，`~/.dsh/xiaowei` 里的旧数据会在首次启动时自动复制到新目录（旧目录保留不动）。

## 关于 Live2D 资源

Live2D Cubism Core 运行时和示例模型属于专有授权，**不随本仓库分发**。想启用「身体」浮层，按 [assets/README.md](assets/README.md) 自己放入 `assets/lib/live2dcubismcore.min.js` 和 `assets/live2d/PurpleBird/`；不放也能正常用其他功能。

## 自测

```bash
node tests/store.test.mjs
node tests/apply.test.mjs
node tests/archive.test.mjs
node tests/body.test.mjs
node tests/companion.test.mjs
node tests/graph.test.mjs
node tests/timeline.test.mjs
```

测试用临时 `DSH_HOME`，不会碰你的真实数据库。

## 授权

本仓库代码采用 **PolyForm Noncommercial License 1.0.0**（全文见 [LICENSE](LICENSE)）：

- 允许：个人学习、研究、实验、爱好项目、非营利组织与教育机构等**非商业用途**的使用、修改和再分发（需保留本许可证与版权声明）。
- 不允许：任何商业用途。想商用请通过 **B 站私信**联系作者「星萌Y小郭酱」单独授权（B 站主页：<https://space.bilibili.com/12644772>）。
- 注意：因为限制商用，它属于「源代码可用（source-available）」许可，不是 OSI 认可的开源许可。

## 第三方组件

- [pixi.js](https://pixijs.com/) 7.4.3 — MIT
- pixi-live2d-display（Cubism 4 绑定）— MIT
- Live2D Cubism Core — Live2D 专有授权（不随仓库分发）
