# COSER 图鉴维护指南

这是个人手动录入的本地图鉴。Windows 电脑运行 Node.js 24+，同一局域网的手机和电脑共用一份 SQLite 资料库。先读 [README](README.md) 和[需求与验收](docs/requirements.md)，按改动范围查对应模块。

## 从哪里改

| 位置 | 职责 |
| --- | --- |
| `启动图鉴.cmd`、`关闭图鉴.cmd` | Windows 双击入口。`server/start.mjs` 和 `stop.mjs` 负责端口检查、启动和安全退出 |
| `server/app.mjs` | Express 路由、访问限制、上传入口、静态页面。系统操作集中在 `/api/local` |
| `server/schema.sql`、`catalog.mjs`、`common.mjs` | 表结构、事务与业务规则、输入校验 |
| `server/media.mjs`、`storage.mjs` | 原件写入和缩略图，资料库切换、备份、校验和恢复 |
| `src/App.jsx`、`lib.js`、`ui.jsx` | React 入口与弹层、资料索引和搜索、请求及通用组件 |
| `src/Device.jsx`、`Details.jsx` | 双屏图鉴与手机名册、人物时间线和全屏浏览 |
| `src/Forms.jsx`、`Record.jsx`、`Tools.jsx` | 人物和场次表单、拍摄与上传、草稿和管理工具 |
| `src/*.css`、`public/` | 基础样式、图鉴外壳、面板及静态资源 |
| `test/`、`docs/` | 隔离测试、合成素材、[验证方式](docs/testing.md)与[使用指南](docs/usage.md) |

## 维护时保留的行为

- 一人一号，正式建档时发号，退出的编号不复用。未知人物暂不编号，同名只提醒，合并由用户选择保留方。
- 一条拍摄属于一个人，至少含一个照片或视频文件，同日允许多条。已集邮按有有效拍摄的正式人物去重，独立封面、草稿和待整理不计入。
- 只保存原件和缩略图，库内路径使用相对路径。删除先入回收站。更改表结构时同时检查 `PRAGMA user_version`、旧库迁移和备份恢复兼容性。
- 局域网免登录读写。停止服务、调用系统软件和备份恢复须在服务端检查本机权限。保留写入时的资料库标识和版本冲突检查。

## 开发和提交

1. 使用 `npm ci` 安装锁定依赖，`npm run build` 构建。手动调试时在 PowerShell 设 `$env:COSER_DATA = '.tmp/dev-data'` 和 `$env:COSER_HOST = '127.0.0.1'`，再运行 `npm start`。先确认 3789 端口空闲，避免 Vite 连到正在使用的个人库。
2. `npm run dev` 仅启动前端，开发代理端口见 `vite.config.js`。沿用 ESM 和 `.prettierrc.json`。保留 Windows 脚本的 CRLF 和 `server/legacy-stop.ps1` 的 UTF-8 BOM。
3. 按需运行 `npm test`、`npm run test:ui` 或 `npm run test:start`。发布前运行 `npm run check`。改交互时同时检查桌面和手机视口，功能变化同步更新 `docs/`。
4. 测试只用隔离库和合成素材。不要清理、提交或公开个人数据目录、备份、`.tmp/`、`docs/local/` 和含真实二维码或地址的截图。提交前检查 `git diff --cached --stat` 及实际文件。
