# FanLoot

[![Greasy Fork](https://img.shields.io/greasyfork/v/601998?label=Greasy%20Fork&style=for-the-badge&logo=greasyfork&logoColor=white&color=c90000)](https://greasyfork.org/zh-CN/scripts/601998-fanloot-%E5%85%A8%E8%83%BD%E8%B5%9E%E5%8A%A9%E5%B9%B3%E5%8F%B0%E4%B8%8B%E8%BD%BD%E5%99%A8)
[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/pngfanjjobjjaacbgmdffbpbhhhpmpab?label=Chrome&style=for-the-badge&logo=google-chrome&logoColor=white&color=4285F4)](https://chromewebstore.google.com/detail/pngfanjjobjjaacbgmdffbpbhhhpmpab?utm_source=item-share-cp)
[![Microsoft Edge Add-ons](https://img.shields.io/chrome-web-store/v/pngfanjjobjjaacbgmdffbpbhhhpmpab?label=Microsoft%20Edge&style=for-the-badge&logo=data:image/svg%2Bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjcwIDcwIDg1MCA4NTAiPjxwYXRoIGZpbGw9IiNmZmZmZmYiIGQ9Ik03OTIgMTg3Qzg3MCAyNjAgOTE3IDMzMSA5MTYgNDUyQzkxNCA1NzIgODI4IDYyMyA3NzEgNjM2QzcxNSA2NDkgNjA5IDY0MyA1NzEgNTg2QzU5NiA1NjQgNjA3IDUyNSA2MDkgNDg3QzYwOCA0MDYgNTU2IDMxMyA0MzIgMjgxQzQwNiAyNzQgMzcxIDI2OCAzMzQgMjY4QzI4MSAyNjggMjUwIDI3NyAyMDggMjkzQzE1NyAzMTUgMTExIDM1NSA4MiA0MjJDOTcgMzM4IDEzOCAyNTkgMjAwIDE5N0MyODAgMTE3IDM4OCA3MiA1MDEgNzJDNjA5IDcyIDcxMyAxMTMgNzkyIDE4N000MjcgMzAwQzUxMiAzMjIgNTU5IDM3MyA1NzggNDI3QzU1NiA0MDUgNTI4IDM5MyA0OTkgMzkzQzQ3OCAzOTMgNDU3IDM5OSA0MzkgNDExQzM5MyA0MjkgMzU2IDQ2NCAzMzAgNTAzQzMwMiA1NDcgMjg5IDU5NiAyODcgNjM5QzI4NiA3MDQgMjkzIDc1OSAzNDMgODE4QzM3OCA4NjEgNDM2IDg5OSA1MjkgOTI0QzUyMCA5MjUgNTExIDkyNSA1MDEgOTI1QzM4OCA5MjUgMjgwIDg4MCAyMDAgODAwQzEyNCA3MjUgNzUgNjMxIDc1IDUxN0M3NyA0MzMgMTUxIDMzOSAyMTYgMzExQzI1NCAyOTQgMjk2IDI4OCAzMzQgMjg4QzM3MCAyODggNDAzIDI5NCA0MjcgMzAwTTM4OSA1MDRDMzkwIDYxNCA1MDUgNzA1IDU4MCA3MjdDNzA4IDc2NiA3NTEgNzM3IDgzNCA3MTJDODQ1IDcwOSA4NTIgNzAzIDg2MiA3MTBDODY1IDcxMyA4NjQgNzE4IDg2MyA3MjRDODAwIDgyNSA2ODUgOTIwIDU4NiA5MTdDNTIwIDkxNyA0MDIgODYyIDM1OCA4MDZDMzE1IDc1MCAzMDggNjg5IDMwNyA2MzlDMzA3IDYwMSAzMjEgNTU0IDM0NyA1MTRDMzYxIDQ5MyAzNzkgNDczIDM5OSA0NTdDMzkyIDQ3MiAzODkgNDg3IDM4OSA1MDQiLz48L3N2Zz4=&color=38c6a0)](https://microsoftedge.microsoft.com/addons/detail/fgndinbbbeacfipjpkkbimjphjaljhbg)
[![GitHub Repo stars](https://img.shields.io/github/stars/McGuffinCN/FanLoot?label=GitHub&style=for-the-badge&logo=github&logoColor=white&color=181717)](https://github.com/McGuffinCN/FanLoot)

批量下载 **Fantia / pixivFANBOX / Patreon / Pawchive** 作者投稿中的图片、视频、音频、附件与正文网盘链接。

适合想把已订阅、已解锁内容整理到本地的用户：先筛选再下载，支持自定义文件夹与文件名。

> 只能下载你当前账号已经解锁的内容。未解锁内容会被跳过并单独计数。

## 支持站点

| 站点 | 可用页面 |
| --- | --- |
| Fantia | 作者主页、投稿页 |
| pixivFANBOX | 作者主页、投稿页 |
| Patreon | 作者主页、投稿页、合集页 |
| Pawchive | 作者页、投稿页 |

请在对应网站打开面板后再操作。Fantia、Fanbox、Patreon、Pawchive **不能互相跨站代抓**。

## 功能

- 批量抓取作者全部投稿，或只处理当前投稿
- 按投稿日期筛选（跟随系统时区），并提供近 30 天 / 近 90 天 / 今年等快捷选项
- 按标题关键词包含 / 排除筛选
- 按订阅方案筛选（Fantia / Fanbox / Patreon）
- 按合集筛选（Patreon，含“未合集”）
- 下载阶段按文件类型筛选：图片、视频、音频、附件、封面、正文、链接
- 自定义保存路径与文件名规则，可用 `/` 建文件夹
- 命名实时预览（ASCII 文件树）
- 使用 `{.zip}/` 在命名规则中直接创建压缩包，并可按任意渲染后的路径分组
- 并发下载、暂停、停止、失败重试
- 跳过已下载文件（按投稿 ID + 文件 ID 记录）
- 复制当前筛选结果的直链与预计保存路径
- 尽量提取正文 / 卡片中的网盘链接；Fanbox 与 Pawchive 的 iframely 卡片会尝试还原真实地址

### 让文件夹结构生效

若希望按自定义规则分文件夹保存，请到 Tampermonkey 设置：

1. 打开 **下载 BETA**
2. 下载模式选择 **浏览器 API**
3. 若视频 / 压缩包提示白名单限制，在「白名单扩展名」中加入对应扩展名，或使用 `/.*/`

同时建议关闭浏览器「下载前询问每个文件的保存位置」，避免每个文件都弹另存为对话框。

## 使用流程

1. 打开作者主页或投稿页，点开 FanLoot 面板
2. 在「① 抓取筛选」填写目标链接，设置日期、关键词、方案、合集
3. 点击「开始抓取」，完成后会自动进入「② 文件名与下载」
4. 在下载标签选择文件类型，调整文件名规则与并发数，点击「开始下载」

### 文件名变量

可用变量包括：

`{user}` `{date}` `{title}` `{post_id}` `{index}` `{name}` `{plan}` `{price}` `{type}` `{fanclub}` `{fanclub_id}` `{year}` `{month}` `{day}` `{time}` `{content_title}` `{content_id}` `{page}` `{tags}` `{ext}` `{.zip}/`

默认示例：

```text
{user}/{date} {title}/{index}_{name}
```

未手动写入 `{ext}` 时，脚本会自动补上扩展名。保存路径相对于浏览器默认下载目录。

在规则中使用 `{.zip}/` 可创建压缩包：标记前的路径决定压缩包名称，标记后的路径决定包内文件路径。渲染结果相同的路径会进入同一个压缩包，例如：

```text
{user}/{year}{month}{.zip}/{date} {title}/{index}_{name}
```

会按作者和月份分别生成压缩包。命名预览会使用 ASCII 文件树显示文件夹、压缩包和包内文件的关系。

使用 `{.zip}/` 时，可在「ZIP 密码（可选）」输入密码：留空生成普通 ZIP，填写后本次下载生成的所有 ZIP 都使用同一个密码进行 AES-256 加密。密码不写入设置或诊断日志。加密保护文件内容，不隐藏包内文件名；建议用 7-Zip 解压，部分系统自带工具不支持 AES ZIP。加密会增加本地打包时间，但不会压缩文件。

`{date}` 的格式可自定义，例如 `YYYY-MM-DD`、`YYYYMMDD`、`YYYY-MM-DD_HH-mm`。

## 注意事项

- 本脚本用于整理你已有权访问的内容；请遵守各平台服务条款与当地法律
- Fantia / Fanbox / Patreon 的下载链接通常有时效，失败较多时请重新抓取
- Pawchive 多为站点直链，一般更稳定
- 部分内容只有在线播放、没有下载地址时，会在结果中单独提示
- 作品很多时，建议将请求间隔设为 **600ms 以上**，降低被限流概率
- 导出链接后请尽快使用；直链可能过期，且 Fantia / Fanbox / Patreon 通常仍需保持登录状态

### 如何提供排错日志

遇到问题后，先在当前页面复现，再打开 FanLoot 面板的「更多」导出日志，并附上复现步骤和预期结果。请在刷新或关闭页面前导出。公开反馈建议选择 **导出脱敏日志**；如果维护者需要核对具体设置，再检查并私下分享 **完整日志**。

日志记录 FanLoot 版本、运行方式、站点，以及最近 100 条诊断事件。任务 ID 串起各次抓取和下载，手动重试会指向原任务。最近一次失败的开始设置、错误和结束结果（如已结束）会单独保留，即使原事件已被轮换丢弃。下载事件会记录下载历史排除了多少文件，并列出每次下载前 300 个 ZIP 的成员计数（含未列出的组数）。日志能帮助复现设置和操作，但不会重放账号权限或站点响应。

**完整日志**会明文保留目标链接（含查询参数）、包含和排除关键词、文件命名规则、日期和筛选项等，导出前会提示确认。**脱敏日志**省略这些可识别的输入和筛选值，保留任务时间、计数和错误码。两种日志都不会自动上传，发送前请先检查内容。

## 更新日志 / Changelog

### v1.7.7（相较于 v1.5.2）

#### 中文

- 新增基于 `{.zip}/` 的命名规则压缩功能：不需要单独选择下载方式，规则中包含 `{.zip}/` 即可生成压缩包；渲染后的压缩包路径相同的文件会自动归入同一个包，支持按帖子、按月、按年或全部打包。
- 压缩包内文件保留命名规则和目录结构，自动补充扩展名；命名预览改为 ASCII 文件树。
- 链接改为按投稿分别保存 TXT 文件，并遵循文件名规则，也可参与文件类型筛选和压缩。
- 将文件类型筛选移至下载标签；抓取完成后自动切换到文件名与下载标签。
- 增加抓取进度、文件下载进度、压缩包内文件数进度和下载速度显示。
- 优化大文件 ZIP 生成和扩展二进制传输，降低浏览器冻结风险；修复扩展 ZIP 下载消息序列化失败。
- 增加 GitHub 项目链接、版本号显示、双语界面文案和更清晰的命名提示。
- 支持 Fantia、pixivFANBOX、Patreon、Pawchive 的现有抓取、筛选、历史记录、暂停、停止和失败重试流程。

#### English

- Added rule-driven ZIP creation with `{.zip}/`: no separate download-mode selector is required. A rule containing `{.zip}/` creates archives, and files with the same rendered archive path are grouped together, supporting per-post, monthly, yearly, or all-in-one archives.
- Preserved filename rules and folder structure inside ZIP files, with automatic extension completion and ASCII file-tree previews.
- Cloud links are now saved as separate TXT files per post, following the filename rule and participating in type filtering and archiving.
- Moved file-type filtering to the download tab and automatically switches to the filename/download tab after crawling.
- Added crawl progress, per-file download progress, archive file-count progress, and download-speed indicators.
- Improved large-file ZIP generation and extension binary transfer to reduce browser freezes; fixed extension ZIP message serialization failures.
- Added the GitHub project link, visible version number, bilingual UI text, and clearer naming guidance.
- Preserved the existing crawl, filtering, history, pause, stop, and retry workflows for Fantia, pixivFANBOX, Patreon, and Pawchive.

## 反馈

如果你遇到某个作者页抓不到、某类文件漏下、或命名规则不符合预期，欢迎在脚本页面留言，尽量附上：

- 站点名称
- 页面类型（作者主页 / 投稿页 / 合集页）
- 大致复现步骤
- 面板日志中的关键报错
