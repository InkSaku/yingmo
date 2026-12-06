# 续火花前端临时交接

接手目标是把 `/tools/spark` 原型接到已迁移的后端。读者和作者沿用映墨登录，每位用户可绑定一个抖音号，给选中的好友安排问候并查看本人投递结果。原型使用示例数据。接手使用当前工作区，跨设备时使用包含续火花后端和迁移的代码版本，另带本项目 `qa-output/spark-handoff.zip` 中的设计资料。 [项目决定](DECISIONS.md#d-068-恢复续火花为登录后的独立工具2026-11-29) · [后端接口](FEATURE-MAP.md#7-续火花d-068)

## 原型和素材

- 打开原型，在页尾切换首次连接、待检查、检查中、计划暂停、待核对和登录过期。可演示确认账号、保存好友和计划、发送确认以及回执已读。 [可点击原型](../qa-output/spark-prototype/index.html)
- 桌面同时展开工作台两栏，手机先呈现计划再列好友。 [桌面浅色](../qa-output/spark-prototype/workbench-light.png) · [桌面深色](../qa-output/spark-prototype/workbench-dark.png) · [手机浅色](../qa-output/spark-prototype/mobile-light.png) · [手机深色](../qa-output/spark-prototype/mobile-dark.png)
- 连接抖音分为等待扫码和确认账号。手机把二维码放大后置于底部弹层。计划编辑用独立抽屉，执行记录保留任务进度和取消入口。 [首次连接](../qa-output/spark-prototype/first-connect.png) · [手机扫码](../qa-output/spark-prototype/scan-mobile-dark.png) · [确认账号](../qa-output/spark-prototype/confirm-binding.png) · [计划抽屉](../qa-output/spark-prototype/plan-drawer.png) · [检查中](../qa-output/spark-prototype/check-progress.png)
- 粗墨插画用一根火柴表现发送问候，火苗的轮廓同时是一枚对话气泡，亮蓝留在点燃处。正式页采用此稿时，把图片存入 `web/src/assets/` 再引用。 [插画 PNG](../qa-output/spark-prototype/assets/spark-illustration.png) · [生成提示词](../qa-output/spark-prototype/illustration-prompt.txt)

## 界面与组件

首屏把今日确认送达数、已选好友和下次发送时间放在同一视野。桌面使用约 5:3 的好友名单和发送计划双栏，手机保留同一信息顺序中的优先级，把计划和主行动移到名单上方。首次使用时，主行动变为扫码连接，右栏给出连接、选择好友、设置计划和模拟检查的顺序。

页头使用返航印、回执未读、账号和主题按钮。名单以发丝线分行，同行显示选择、昵称、火花天数和今日结果。确认送达盖印，待核对用细框，普通状态用文字。计划区用大字号时间和一条问候摘要，展开后再编辑模板与发送参数。活跃任务的进度和取消放在执行记录。 [组件对照板](../qa-output/spark-prototype/components.png) · [待核对样例](../qa-output/spark-prototype/mobile-uncertain.png)

使用 Paper Story 的暖纸和宋体层级，复用 `tokens.css`、`ink-cut.css`、`InkArrow`、`StudioInkMark` 与 `ExtraControls` 的弹窗基元。每个状态只保留一个蓝偏影主行动。深色控件保留暖纸面和柔白外廓。手机上的搜索、分段和动作区保留至少 40 px 的点击区。 [组件样式](../web/src/styles/ink-cut.css) · [项目视觉规范](../.agents/skills/ink-cut-ui/SKILL.md)

## 接入顺序

1. 在 `ReaderAccess` 下注册 `/tools/spark`，并把它加入 `reading-return.js` 的站内回跳白名单。按 `api/ → data/ → pages/ 和 ui/` 分层，复用现有登录刷新。账号变化时取消旧请求并清掉原账号的二维码预览。 [路由守卫](../web/src/app/auth/RouteGuards.jsx) · [登录回跳](../web/src/app/auth/reading-return.js) · [请求客户端](../web/src/api/client.js)
2. 先用工作台状态接通绑定。等待扫码读鉴权 PNG，`awaiting_confirmation` 展示后端返回的昵称或抖音号，确认后显示自动同步任务。联调时补齐官方二次验证和后台离线状态。现有客户端的 `responseType: "image"` 可返回 Blob，验证交互还要透出修订、输入序号和待处理响应头。关闭、换码或换账号时释放 Blob URL。备用入口支持下载本机脚本、上传登录态和解绑。 [绑定接口](FEATURE-MAP.md#7-续火花d-068)
3. 同步、采集或手动添加好友后保存选人，再编辑发送时间、问候模板、每周采集和高级设置。用 `validation_ready` 和 `config.auto_run_enabled` 切换模拟检查、开启计划、暂停与恢复。模拟检查读取 `jobs[].result.progress`。手动发送先展示 `pending_send` 提供的候选，确认后提交任务，网络重试沿用同一 `request_id`。时间统一按 `Asia/Shanghai` 显示。 [工作台响应](../api/app/spark/service.py) · [时间格式](../web/src/data/feedFormat.js)
4. 投递结果按服务端回执展示。`contacts[].delivered_today` 为真时盖送达印。有明确对象的 `unknown` 事件标待核对，只有任务级结果时提示核对整条任务。工作台数字以服务端确认送达数为准。回执用独立接口读取未读、翻页并标记已读。 [任务结果与通知](FEATURE-MAP.md#7-续火花d-068)

## 验收与清理

- 用两个映墨账号验证登录回跳、绑定和资源隔离。走通绑定、同步、保存好友和计划、模拟检查、启停、确认发送、取消、重连及回执。后台离线、扫码过期和发送待核对各测一次。实时扫码和试投递使用授权测试账号，worker 启动见项目说明。 [本地启动](../README.md#续火花本地-worker)
- 用 `1440×900` 与 `390×844` 核对浅深色、扫码、计划抽屉和操作最多的状态。检查无横向滚动、键盘焦点、Esc 关闭后回焦与减少动态，再跑 `pytest` 和 `npm run check`。现有原型已通过截图和示例交互检查。
- 验收后把路线图的原型三问与临时入口收成一条验收记录，删除这份交接稿和便携包。正式页用到的插画存入应用资源目录后，就可以一并清理原型目录。 [当前切片](ROADMAP.md#续火花d-068)
