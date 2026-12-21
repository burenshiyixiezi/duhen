# 读痕

> 随手记录读过的每一本书，按日、周、月、年度回看阅读足迹，筛选后一键导出 Excel。

一个**纯前端、无后端、无第三方依赖**的读书记录工具。仓库里包含两个版本：

- **网页版**（根目录）：打开链接就能用，数据存在浏览器本地，可直接部署到 GitHub Pages；
- **微信小程序版**（`miniprogram/`）：内容与网页版一致，用微信开发者工具导入即可运行。

![读痕网页版 · 统计页（暖纸 / 浅粉 / 浅绿 / 浅蓝）](docs/screenshots/stats-paper.png)

| 记录页 | 浅粉 · 甜蜜 | 浅绿 · 古风 | 浅蓝 · 手账 |
| --- | --- | --- | --- |
| ![记录页](docs/screenshots/record-paper.png) | ![浅粉](docs/screenshots/stats-pink.png) | ![浅绿](docs/screenshots/stats-green.png) | ![浅蓝](docs/screenshots/stats-blue.png) |

## 功能

- **记录**：书名、类型（同人文 / 小说）、性向（BG / BL / GL / GB / 无 CP）、进度（完结读完 / 完结弃文 / 连载追更 / 连载弃文）、评价（神文 / 推荐 / 一般 / 差评 / 极差）、有话要说（随输入自动增高，上限 1000 字并实时计数）、记录日期。
- **统计**：日 / 周 / 月 / 年度四种视图，前后翻页与「回到今天」；顶部汇总总记录、已读完、追更中、已弃；可按状态筛选；点击任意一条卡片可回到记录页编辑或删除。
- **导出 Excel**：按当前周期与筛选结果生成 `.xlsx`（序号、书名、类型、性向、进度、评价、有话要说、记录日期），首行冻结、列宽预设、长评论自动换行；**纯 JS 生成，不依赖任何表格库**，点击即下载。
- **我的**：设置头像（选图后自动裁成方形缩略图）与昵称，只保存在本机；可导出全部记录、清空全部记录。
- **四套配色主题**：右上角四个色点切换，选择会被记住
  - 暖纸 · 原味
  - 浅粉 · 甜蜜（波点底、爱心、奶油大圆角、粉色渐变按钮）
  - 浅绿 · 古风（宋体标题、双线内框、朱红「读书」印章、竹节纹底）
  - 浅蓝 · 手账（方格纸底、和纸胶带、贴纸卡片、荧光笔标题）

## 快速开始（网页版）

网页版使用原生 ES Module，需要通过 HTTP 访问（直接双击 `index.html` 会被浏览器拦截模块加载）。

```bash
# 在仓库根目录任选一种
python -m http.server 8000
# 或者：VS Code 安装 Live Server 插件 → 右键 index.html → Open with Live Server
```

然后打开 <http://localhost:8000/>。不需要 `npm install`，没有任何构建步骤。

### 部署到 GitHub Pages

仓库自带工作流 `.github/workflows/pages.yml`：推送到 `main` 后会自动把网页版发布到 GitHub Pages。

1. 在 GitHub 仓库页面进入 **Settings → Pages**；
2. **Source** 选择 **GitHub Actions**；
3. 推一次代码（或手动运行一次 `Deploy to GitHub Pages` 工作流）；
4. 完成后访问 `https://<你的用户名>.github.io/<仓库名>/`。

也可以不用 Actions：在 **Settings → Pages** 选择 **Deploy from a branch** → `main` / `/(root)` 即可（根目录的 `index.html` 就是入口）。

## 使用说明

- **记录**：填好字段点「保存记录」；点统计页的任意卡片回到记录页即可修改或删除。
- **统计**：切换日 / 周 / 月 / 年度，用 `‹` `›` 翻页，「回到今天」跳回当前周期；状态筛选与周期可以组合使用。
- **导出**：统计页的「导出 Excel」导出当前周期与筛选下的记录；「我的 → 导出全部记录 Excel」导出所有记录。
- **数据备份**：数据只存在当前浏览器里。换设备、换浏览器或清除站点数据前，请先导出 Excel 或保留好本机数据。

## 目录结构

```
.
├─ index.html              网页版入口（单页：记录 / 统计 / 我的）
├─ style.css               样式与四套主题（CSS 变量 + 各主题的风格化覆写）
├─ js/
│  ├─ date.js              日期区间与翻页（日 / 周 / 月 / 年，周一起始）
│  ├─ reading.js           字段选项、筛选排序、汇总、导出列
│  ├─ store.js             本地存储（localStorage）读写
│  ├─ xlsx.js              纯 JS 生成 xlsx（ZIP + OpenXML）
│  ├─ export.js            生成并触发下载
│  └─ app.js               页面交互与渲染
├─ tests.html              浏览器内逻辑测试（45 项断言）
├─ assets/icon.png         站点图标
├─ site.webmanifest        PWA 清单（可添加到主屏幕）
├─ docs/screenshots/       README 截图
├─ miniprogram/            微信小程序版（原生 WXML / WXSS / JS，本地存储）
├─ project.config.json     微信开发者工具项目配置（appid 为 touristappid）
├─ design/                 小程序上架素材（头像、简介）
└─ .github/workflows/      GitHub Pages 自动部署
```

## 数据与隐私

- 阅读记录保存在 `localStorage` 的 `duhen.records.v1`，个人资料（昵称、头像缩略图）保存在 `duhen.profile.v1`，主题偏好保存在 `duhen.theme.v1`。
- 头像选图后用 Canvas 裁成 256×256 的 JPEG 缩略图再保存，不会保存原图。
- **不发起任何网络请求**，没有账号、没有埋点、没有第三方脚本。
- 数据只在当前浏览器：**更换设备或清除浏览器数据会丢失**。

## 测试

启动本地服务器后打开 <http://localhost:8000/tests.html>，页面会直接显示每组断言的结果（当前 45/45 通过）：

- 日 / 周 / 月 / 年区间（含跨月周、跨年周、闰年 2 月、平年 2 月）
- 前后翻页（31 号翻到 2 月 28 日、闰日翻年等）
- 日期校验与格式化
- 筛选、排序（日期倒序、同日 id 倒序）、汇总
- 展示字段与导出列

## 微信小程序版

- 安装[微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)，选择「导入项目」，目录选本仓库根目录（`project.config.json` 所在位置）。
- AppID 可直接使用测试号（预填 `touristappid`），无需 `npm install`。
- 数据同样保存在本机：记录 `duhen.records.v1`、资料 `duhen.profile.v1`，头像文件在 `wx.env.USER_DATA_PATH`。
- 发布前请在微信公众平台填写小程序名称、头像、简介、服务类目，并在「用户隐私保护指引」中声明**头像、昵称**的用途（仅用于本机展示个人资料）。

## 分支说明

- `main`：网页版 + 小程序本地版，不含任何云服务配置或密钥，可直接公开。
- `cloud`：小程序云端版（邮箱 / 手机验证码与微信登录、云数据库按账号隔离、云存储头像），含云服务配置；**不要把该分支推到公开仓库**。

## 二次开发

- 改字段选项（类型、性向、进度、评价）：`js/reading.js` 顶部常量，页面胶囊会自动跟着变。
- 改数据字段：`js/reading.js` 的 `EXPORT_COLUMNS` / `buildExportRows`、`js/store.js` 的 `WRITABLE_FIELDS`、`js/app.js` 的表单校验。
- 加一套主题：在 `style.css` 的主题变量区加 `body.theme-xxx { --bg: … }`，再在 `index.html` 的色点区加一个按钮，并在 `js/app.js` 的 `THEMES` 中登记。
- 去掉某套主题的装饰：删除 `style.css` 末尾对应的小节即可，基础配色仍在。

## License

[MIT](LICENSE)。欢迎自由使用、修改与二次分发。

> 说明：本项目在 AI 编程助手的协助下完成，代码经人工逐项验收（逻辑测试、浏览器端到端测试与导出文件解析验证）。
