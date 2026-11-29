// ==UserScript==
// @name         FanLoot | 全能赞助平台下载器
// @namespace    https://guff.in/
// @version      1.7.15
// @description  批量下载 Fantia / pixivFANBOX / Patreon / Pawchive 作者投稿中的图片、视频、音频、附件与正文网盘链接；支持日期范围、订阅方案、合集筛选、文件类型筛选与自定义文件名规则。
// @author       McGuffin
// @match        https://fantia.jp/*
// @match        https://www.fanbox.cc/*
// @match        https://*.fanbox.cc/*
// @match        https://www.pixiv.net/fanbox/*
// @match        https://www.patreon.com/*
// @match        https://patreon.com/*
// @match        https://pawchive.pw/*
// @match        https://*.pawchive.pw/*
// @icon         https://files.seeusercontent.com/2026/11/28/eM0v/icon128.png
// @grant        GM_download
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @grant        GM_registerMenuCommand
// @grant        GM_info
// @grant        GM_xmlhttpRequest
// @connect      fantia.jp
// @connect      c.fantia.jp
// @connect      cc.fantia.jp
// @connect      fanbox.cc
// @connect      www.fanbox.cc
// @connect      api.fanbox.cc
// @connect      downloads.fanbox.cc
// @connect      pixiv.pximg.net
// @connect      patreon.com
// @connect      www.patreon.com
// @connect      pawchive.pw
// @connect      *.pawchive.pw
// @connect      iframely.net
// @connect      cdn.iframe.ly
// @connect      iframe.ly
// @connect      *
// @run-at       document-idle
// @noframes
// @license GPL-3.0-or-later
// ==/UserScript==

(function () {
  'use strict';

  const TEST_HOOK = typeof globalThis !== 'undefined' ? globalThis.__FANTIA_DL_TEST__ : undefined;
  const FANTIA_ORIGIN = 'https://fantia.jp';
  const FANBOX_WWW = 'https://www.fanbox.cc';
  const FANBOX_API = 'https://api.fanbox.cc';
  const PATREON_ORIGIN = 'https://www.patreon.com';
  const PAWCHIVE_ORIGIN = 'https://pawchive.pw';
  const SETTINGS_KEY = 'fantiaDL.settings.v1';
  const HISTORY_KEY = 'fantiaDL.history.v1';
  const FREE_PLAN_KEY = 'free';
  const PATREONS_PLAN_KEY = 'patrons';
  const COLLECTION_NONE_KEY = 'none';
  const CACHE_TTL = 20 * 60 * 1000;

  function detectUiLang() {
    const candidates = [];
    try {
      // Prefer the browser UI language for extensions; this matches Edge/Chrome display language.
      if (typeof chrome !== 'undefined' && chrome.i18n && typeof chrome.i18n.getUILanguage === 'function') {
        candidates.push(chrome.i18n.getUILanguage());
      }
    } catch (_) { /* ignore */ }
    try {
      if (typeof navigator !== 'undefined') {
        if (navigator.language) candidates.push(navigator.language);
        if (Array.isArray(navigator.languages) && navigator.languages.length) candidates.push(navigator.languages[0]);
      }
    } catch (_) { /* ignore */ }

    // Only the primary language decides UI language.
    // Scanning the full preferred-languages list would keep Chinese forever for bilingual users
    // (for example navigator.languages = ['en-US', 'zh-CN']).
    for (const raw of candidates) {
      const lang = String(raw || '').trim().toLowerCase().replace(/_/g, '-');
      if (!lang) continue;
      if (lang === 'zh' || lang.startsWith('zh-')) return 'zh';
      return 'en';
    }
    return 'zh';
  }

  const UI_LANG = detectUiLang();
  const IS_EN = UI_LANG === 'en';
  const FANLOOT_VERSION = (typeof GM_info !== 'undefined' && GM_info && GM_info.script && GM_info.script.version) || '1.7.15';
  const DIAGNOSTIC_LIMIT = 100;
  const DIAGNOSTIC_ARCHIVE_LIMIT = 300;
  const diagnosticEvents = [];
  let droppedDiagnosticEvents = 0;
  let diagnosticTaskSequence = 0;
  let latestDiagnosticFailure = null;

  const I18N = {
    zh: {
      type_image: '图片', type_video: '视频', type_audio: '音频', type_file: '附件', type_cover: '封面', type_text: '正文', type_link: '链接',
      var_user: '作者名称', var_date: '投稿日期', var_title: '投稿标题', var_post_id: '投稿 ID', var_index: '投稿内序号', var_name: '原文件名', var_plan: '订阅方案', var_price: '方案月费', var_type: '文件类型', var_fanclub: '粉丝团名称', var_fanclub_id: '粉丝团 ID', var_year: '年', var_month: '月', var_day: '日', var_time: '时间 HH-mm', var_content_title: '内容区块标题', var_content_id: '内容区块 ID', var_page: '区块内序号', var_tags: '标签', var_ext: '扩展名', var_zip: '压缩包标记',
      public: '公开', free: '免费', plan_n: '方案 {id}', fee_above: '{fee}円以上', fee_jpy: '{fee}円', all_paid_patrons: '所有付费赞助者', patron_content: '赞助内容', rule_n: '规则 {id}', free_plan_chip: '公开内容（无方案限制）', free_content: '公开内容', collection_none: '未合集', collection_n: '合集 {id}', untitled: '无标题',
      cloud_generic: '网盘', baidu: '百度网盘', aliyun: '阿里云盘', lanzou: '蓝奏云', pan123: '123云盘', pan115: '115网盘', ctfile: '城通网盘', cloud189: '天翼云盘',
      unresolved_pending: '卡片链接待解析', unresolved_failed: '未能提取链接', unresolved_card_type: '卡片类型无法提取链接',
      open_panel: '打开 FanLoot', launcher_title: '使用 FanLoot 抓取', close: '关闭', subtitle_default: '打开 Fantia / Fanbox / Patreon / Pawchive 作者主页或投稿页即可开始',
      tab_crawl: '① 抓取筛选', tab_download: '② 文件名与下载', tab_more: '更多',
      label_target: '抓取目标', label_target_small: '作者 / 投稿', ph_target: 'Fantia / Fanbox / Patreon / Pawchive 作者主页或投稿链接', hint_target: '支持 Fantia / Fanbox / Patreon / Pawchive 作者主页、投稿链接，以及 Patreon 合集链接。', scope_all: '该作者全部投稿', scope_one: '仅当前投稿',
      label_date: '投稿日期', label_date_small: '本地时区，含起止日', to: '至', aria_from: '开始日期', aria_to: '结束日期', quick_30: '近 30 天', quick_90: '近 90 天', quick_year: '今年', quick_clear: '不限', hint_date_single: '已选择“仅当前投稿”，不按投稿日期筛选。',
      label_keyword: '标题关键词', optional: '可选', ph_include: '包含任一关键词', ph_exclude: '排除关键词',
      label_plans: '限定方案', label_plans_small: '内容区块', plans_all: '全选方案', plans_none: '全不选', hint_plans: '只能下载你当前账号已解锁的内容；未解锁内容会单独计数。',
      label_collections: '限定合集', collections_all: '全选合集', collections_none: '全不选', hint_collections: '可按合集筛选投稿；未归入任何合集的投稿对应“未合集”。',
      label_types: '文件类型', label_delay: '请求间隔', hint_delay: '毫秒。作品很多时建议 600 以上，降低被限流概率。',
      btn_crawl: '开始抓取', btn_crawl_stop: '停止抓取', btn_next: '下一步',
      label_template: '文件名规则', label_template_small: '用 / 建文件夹', hint_template: '点击变量可插入到光标处；未使用 {ext} 时会自动补扩展名；使用 {.zip}/ 生成压缩包。', warning_multiple_zip: '一个命名规则只能使用一个 {.zip}/；第二个标记不会生效。',
      label_zip_password: 'ZIP 密码（可选）', hint_zip_password: '留空则不加密。填写后，本次生成的所有 ZIP 都使用 AES-256，包内文件名仍可见。',
      err_zip_crypto: '无法加密 ZIP：浏览器的加密功能不可用。未生成未加密的压缩包。', err_zip_size: '加密 ZIP 超出当前打包支持的大小或文件数限制，请分包后重试。',
      label_date_format: '日期格式', label_date_format_small: '用于 {date}', hint_date_format: '可用 YYYY、YY、MM、DD、HH、mm、ss，例如 YYYYMMDD 或 YYYY-MM-DD_HH-mm。',
      label_preview: '命名预览', label_dl_settings: '下载设置', concurrent: '同时下载', skip_downloaded: '跳过已下载过的文件', download_mode: '下载方式', download_mode_file: '逐文件下载', download_mode_post: '按帖子打包', download_mode_all: '全部打包', label_template_archive: '压缩包命名规则', inner_template: '包内文件名规则',
      btn_download: '开始下载', btn_pause: '暂停', btn_resume: '继续', btn_stop: '停止', btn_retry: '重试失败', btn_clear_history: '清除记录', dl_not_started: '尚未开始下载',
      label_export: '导出', btn_copy: '复制当前筛选结果的链接', hint_copy: '每行格式：URL + Tab + 预计保存路径。Fantia / Fanbox / Patreon / Pawchive 的直链都可能有时效，Fantia / Fanbox / Patreon 通常还需要保持登录状态。',
      btn_export_log: '导出完整日志', btn_export_redacted_log: '导出脱敏日志', hint_export_log: '遇到问题请先复现，再在刷新或关闭页面前导出。日志保留本页最近 {n} 条诊断事件，并单独保留最近一次失败摘要。',
      notice_export_log: '日志会明文记录目标链接（含查询参数）、关键词、文件命名规则、日期、方案与合集筛选、近期操作及下载历史命中数量。这些信息可能涉及隐私，请先检查再分享。日志不会自动上传。',
      notice_export_redacted_log: '脱敏日志省略目标链接、关键词、命名规则、筛选日期及方案和合集标识，保留任务时间、计数和错误码。公开分享前仍建议检查。',
      msg_export_log_started: '已请求浏览器下载日志。', msg_export_log_failed: '无法发起日志下载，请重试。',
      github: 'GitHub 项目地址',
      label_history: '下载记录', hint_history: '记录用于“跳过已下载过的文件”，按 投稿 ID + 文件 ID 识别。', label_tips: '使用提示',
      tip1: '推荐 <b>Tampermonkey</b>。如需按文件夹保存，请在 Tampermonkey 设置的“下载 BETA”中选择 <b>浏览器 API</b>。',
      tip2: '视频或压缩包下载失败并提示白名单时，请在“下载 BETA → 白名单扩展名”中添加对应扩展名，或使用 <b>/.*/</b>。',
      tip3: '浏览器若每个文件都弹出“另存为”，请关闭浏览器设置中的“下载前询问每个文件的保存位置”。',
      tip4: '请在对应网站打开本面板后再抓取：Fantia、Fanbox、Patreon、Pawchive 互相不能跨站代抓。',
      tip5: 'Fantia / Fanbox / Patreon 的下载链接常有时效，失败较多时请重新抓取；Pawchive 多为站点直链，一般更稳定。',
      tip6: 'Patreon 支持按订阅方案与合集筛选；Fanbox / Fantia 主要按订阅方案筛选；Pawchive 无方案概念，按页面可见内容抓取。',
      tip7: '正文/卡片里的网盘链接可汇总导出。Fanbox 与 Pawchive 的 iframely 卡片会尽量自动还原为真实网盘地址。',
      status_ready: '准备就绪', empty_crawling: '正在抓取…', empty_idle: '设置筛选条件后点击“开始抓取”。', crawl_progress: '抓取进度：{done}/{total}',
      summary_posts: '投稿 / 已读取 {n}', summary_files: '待下载文件', summary_size: '已知大小',
      notice_locked: '有 {n} 个所选方案的内容区块尚未解锁，已跳过。', notice_stream: '有 {n} 个内容只有在线播放，没有下载地址。', notice_links: '已提取 {n} 条网盘链接，将按投稿分别保存。',
      preview_sample: '示例', preview_sample_hint: '抓取后将显示真实文件名', preview_more: '另有 {n} 个文件',
      progress_meta: '完成 {done} · 失败 {failed} · 跳过 {skipped} · 等待 {queued}', archive_progress_files: '已打包 {done}/{total} 个文件', progress_paused: ' · 已暂停', waiting_response: '等待响应',
      status_paused: '已暂停', status_downloading: '下载中', history_count: '已记录 {n} 个文件',
      identifying: '正在识别目标…', recognized: '已识别：{site} · {name}（{id}）', collections_count: ' · {n} 个合集', owner_sub: '{site} · {name} · {plans} 个订阅方案{collections}',
      reading_plans: '正在读取订阅方案…', paw_no_plans: 'Pawchive 无订阅方案筛选', reading_collections: '正在读取合集…', no_collections: '未找到合集（可打开作者合集页后再试）',
      unknown_error: '未知错误',
      err_not_whitelisted: '扩展名未加入 Tampermonkey 下载白名单', err_not_enabled: 'Tampermonkey 未启用下载功能', err_not_permitted: '浏览器未授予下载权限', err_not_supported: '当前下载模式不支持此操作', err_not_succeeded: '下载未成功，链接可能已过期或网络中断', err_timeout: '下载超时', err_user_canceled: '用户已取消下载', err_file_access: '文件写入权限不足', err_no_space: '磁盘空间不足', err_name_long: '文件路径或名称过长', err_file_failed: '本地文件保存失败', err_network_failed: '网络连接失败', err_network_timeout: '网络请求超时', err_network_disconnected: '网络已断开', err_server_bad: '服务器返回异常内容（链接可能已失效）', err_server_forbidden: '服务器拒绝访问（HTTP 403）', err_server_unauthorized: '未授权或登录已过期（HTTP 401）', err_server_failed: '服务器响应失败',
      msg_no_download_api: '当前环境不支持下载接口，请使用 Tampermonkey 或 FanLoot 浏览器扩展。',
      msg_no_files: '没有可下载的文件，请先抓取或调整筛选条件。',
      msg_start_download: '开始下载 {n} 个文件',
      msg_skip_downloaded: '，跳过 {n} 个已下载文件',
      msg_download_end: '下载结束：成功 {done}，失败 {failed}，跳过 {skipped}，用时 {seconds} 秒。',
      msg_download_end_fail: '下载结束，有 {n} 个失败',
      msg_download_all_done: '全部下载完成',
      msg_download_fail_item: '下载失败：{name} — {reason}', msg_archive_start: '正在生成 {n} 个压缩包', msg_archive_fetch: '正在打包：{name}（{done}/{total}）', msg_archive_empty: '压缩包中没有可用文件',
      msg_paused: '已暂停：正在进行的文件会继续完成。',
      msg_resumed: '继续下载。',
      msg_stopped: '下载已停止。',
      msg_status_stopped: '下载已停止',
      msg_retry: '重试 {n} 个失败文件。若仍失败，请重新抓取以刷新下载链接。',
      msg_no_history: '当前没有可清除的下载记录。',
      msg_confirm_clear_history: '确定清除 {n} 条下载记录吗？',
      msg_history_cleared: '下载记录已清除。',
      msg_no_copy: '没有可复制的链接。',
      msg_copied: '已复制 {n} 条链接。',
      msg_copy_fail: '复制失败：{error}',
      msg_need_target: '请输入当前 {site} 的作者主页或投稿链接。',
      msg_cross_site: '当前页面是 {page}，但目标是 {target}。已清空跨站目标，请填写当前站点链接后再抓取。',
      msg_crawl_one: '抓取单个{site}投稿 #{id}',
      msg_crawl_list: '开始读取 {site} 作者 {owner} 的投稿列表',
      msg_list_page: '投稿列表第 {page} 页，已发现 {total} 个投稿',
      msg_collection_fallback: '列表未带合集关系，改用合集 {id} 的 {n} 个投稿 ID',
      msg_collection_filter: '已按合集 {id} 预筛：{before} → {after}',
      msg_found_posts: '发现 {total} 个投稿',
      msg_preskip: '，按日期/合集预先跳过 {n} 个',
      msg_reading_post: '正在读取投稿 {i}/{total}（#{id}）',
      msg_post_fail: '投稿 #{id} 读取失败：{error}',
      msg_crawl_stopped: '抓取已停止，已保留当前结果。',
      msg_crawl_done: '抓取完成：{posts} 个投稿，{files} 个文件。',
      msg_crawl_locked: '有 {n} 个所选方案内容尚未解锁（未订阅或订阅等级不足），已跳过。',
      msg_crawl_stream: '有 {n} 个内容只提供在线播放，没有下载地址。',
      msg_crawl_fail: '抓取失败：{error}',
      msg_ready_files: '已就绪：{n} 个文件',
      msg_no_downloadable: '没有可下载的文件',
      msg_busy_http: '请求过快或服务器繁忙（HTTP {status}），{seconds} 秒后重试…',
      msg_busy_http_site: '{site} 请求过快或服务器繁忙（HTTP {status}），{seconds} 秒后重试…',
      msg_temp_unrecognized: '暂时无法识别目标：{error}',
      msg_auto_plans: '已自动勾选已解锁方案：{labels}',
    },
    en: {
      type_image: 'Images', type_video: 'Videos', type_audio: 'Audio', type_file: 'Attachments', type_cover: 'Covers', type_text: 'Post text', type_link: 'Links',
      var_user: 'Creator', var_date: 'Post date', var_title: 'Post title', var_post_id: 'Post ID', var_index: 'Index in post', var_name: 'Original filename', var_plan: 'Membership plan', var_price: 'Plan price', var_type: 'File type', var_fanclub: 'Fanclub name', var_fanclub_id: 'Fanclub ID', var_year: 'Year', var_month: 'Month', var_day: 'Day', var_time: 'Time HH-mm', var_content_title: 'Content block title', var_content_id: 'Content block ID', var_page: 'Index in block', var_tags: 'Tags', var_ext: 'Extension', var_zip: 'Archive marker',
      public: 'Public', free: 'Free', plan_n: 'Plan {id}', fee_above: '{fee} JPY+', fee_jpy: '{fee} JPY', all_paid_patrons: 'All paid patrons', patron_content: 'Patron content', rule_n: 'Rule {id}', free_plan_chip: 'Public content (no plan limit)', free_content: 'Public content', collection_none: 'Uncollected', collection_n: 'Collection {id}', untitled: 'Untitled',
      cloud_generic: 'Cloud drive', baidu: 'Baidu Drive', aliyun: 'Aliyun Drive', lanzou: 'Lanzou Cloud', pan123: '123 Cloud', pan115: '115 Cloud', ctfile: 'CTFile', cloud189: 'Cloud189',
      unresolved_pending: 'Card link pending resolve', unresolved_failed: 'Failed to extract link', unresolved_card_type: 'Card type cannot extract link',
      open_panel: 'Open FanLoot', launcher_title: 'Crawl with FanLoot', close: 'Close', subtitle_default: 'Open a Fantia / Fanbox / Patreon / Pawchive creator or post page to start',
      tab_crawl: '1. Crawl & Filter', tab_download: '2. Names & Download', tab_more: 'More',
      label_target: 'Target', label_target_small: 'Creator / post', ph_target: 'Fantia / Fanbox / Patreon / Pawchive creator or post URL', hint_target: 'Supports Fantia / Fanbox / Patreon / Pawchive creator pages, post URLs, and Patreon collection URLs.', scope_all: 'All posts by creator', scope_one: 'Current post only',
      label_date: 'Post date', label_date_small: 'Local time zone, inclusive', to: 'to', aria_from: 'Start date', aria_to: 'End date', quick_30: 'Last 30 days', quick_90: 'Last 90 days', quick_year: 'This year', quick_clear: 'Any', hint_date_single: '“Current post only” is selected, so date filters are disabled.',
      label_keyword: 'Title keywords', optional: 'Optional', ph_include: 'Include any keyword', ph_exclude: 'Exclude keywords',
      label_plans: 'Plans', label_plans_small: 'Content blocks', plans_all: 'Select all', plans_none: 'Select none', hint_plans: 'Only content unlocked by your account can be downloaded; locked content is counted separately.',
      label_collections: 'Collections', collections_all: 'Select all', collections_none: 'Select none', hint_collections: 'Filter posts by collection; posts outside any collection map to “Uncollected”.',
      label_types: 'File types', label_delay: 'Request interval', hint_delay: 'ms. For large libraries, use 600+ to reduce rate limiting.',
      btn_crawl: 'Start crawl', btn_crawl_stop: 'Stop crawl', btn_next: 'Next',
      label_template: 'Filename pattern', label_template_small: 'Use / for folders', hint_template: 'Click a variable to insert it; if {ext} is omitted, the extension is added automatically; use {.zip}/ to create an archive.', warning_multiple_zip: 'A naming rule can use only one {.zip}/; the second marker has no effect.',
      label_zip_password: 'ZIP password (optional)', hint_zip_password: 'Leave blank for no encryption. A password applies AES-256 to all ZIPs in this batch. Filenames remain visible.',
      err_zip_crypto: 'Could not encrypt the ZIP: browser cryptography is unavailable. No unencrypted archive was created.', err_zip_size: 'The encrypted ZIP exceeds the supported size or file count. Split it into smaller archives and try again.',
      label_date_format: 'Date format', label_date_format_small: 'For {date}', hint_date_format: 'Supports YYYY, YY, MM, DD, HH, mm, ss — e.g. YYYYMMDD or YYYY-MM-DD_HH-mm.',
      label_preview: 'Name preview', label_dl_settings: 'Download settings', concurrent: 'Concurrent', skip_downloaded: 'Skip already downloaded files', download_mode: 'Download mode', download_mode_file: 'Download files', download_mode_post: 'Archive by post', download_mode_all: 'Archive all', label_template_archive: 'Archive filename pattern', inner_template: 'Files inside archive',
      btn_download: 'Start download', btn_pause: 'Pause', btn_resume: 'Resume', btn_stop: 'Stop', btn_retry: 'Retry failed', btn_clear_history: 'Clear history', dl_not_started: 'Download has not started',
      label_export: 'Export', btn_copy: 'Copy filtered links', hint_copy: 'One line per file: URL + Tab + expected save path. Direct links may expire; Fantia / Fanbox / Patreon usually also require an active login.',
      btn_export_log: 'Export full log', btn_export_redacted_log: 'Export redacted log', hint_export_log: 'Reproduce the issue, then export before refreshing or closing this page. Includes up to {n} recent events from this page, plus a separate summary of the latest failure.',
      notice_export_log: 'The log includes the target link (including query parameters), keywords, filename template, dates, plan and collection filters, recent actions, and download-history match counts in plain text. Review it for sensitive information before sharing. It is not uploaded automatically.',
      notice_export_redacted_log: 'The redacted log omits target links, keywords, filename templates, filter dates, and plan and collection identifiers. It keeps task timestamps, counts, and error codes. Review it before sharing publicly.',
      msg_export_log_started: 'Log download requested.', msg_export_log_failed: 'Could not start the log download. Please try again.',
      github: 'GitHub repository',
      label_history: 'Download history', hint_history: 'Used by “Skip already downloaded files”, keyed by post ID + file ID.', label_tips: 'Tips',
      tip1: 'Recommended: <b>Tampermonkey</b>. To keep folder structure, set Download BETA → mode to <b>Browser API</b>.',
      tip2: 'If videos/archives fail with a whitelist error, add the extension under Download BETA → Whitelisted extensions, or use <b>/.*/</b>.',
      tip3: 'If the browser asks where to save every file, disable “Ask where to save each file before downloading”.',
      tip4: 'Open this panel on the matching site first. Fantia, Fanbox, Patreon, and Pawchive cannot crawl each other.',
      tip5: 'Fantia / Fanbox / Patreon download URLs often expire — re-crawl if many fail. Pawchive usually has more stable direct links.',
      tip6: 'Patreon supports plan + collection filters; Fanbox / Fantia mainly use plan filters; Pawchive has no plan concept and crawls visible page content.',
      tip7: 'Cloud-drive links in post text/cards can be exported. Fanbox and Pawchive iframely cards are resolved to real URLs when possible.',
      status_ready: 'Ready', empty_crawling: 'Crawling…', empty_idle: 'Set filters, then click “Start crawl”.', crawl_progress: 'Crawl progress: {done}/{total}',
      summary_posts: 'Posts / read {n}', summary_files: 'Files to download', summary_size: 'Known size',
      notice_locked: '{n} selected plan content blocks are still locked and were skipped.', notice_stream: '{n} items are stream-only with no download URL.', notice_links: 'Extracted {n} cloud links; they will be saved separately for each post.',
      preview_sample: 'Sample', preview_sample_hint: 'Real filenames appear after crawling', preview_more: '{n} more files',
      progress_meta: 'Done {done} · Failed {failed} · Skipped {skipped} · Queued {queued}', archive_progress_files: 'Packaged {done}/{total} files', progress_paused: ' · paused', waiting_response: 'Waiting',
      status_paused: 'Paused', status_downloading: 'Downloading', history_count: '{n} files recorded',
      identifying: 'Identifying target…', recognized: 'Recognized: {site} · {name} ({id})', collections_count: ' · {n} collections', owner_sub: '{site} · {name} · {plans} plans{collections}',
      reading_plans: 'Loading membership plans…', paw_no_plans: 'Pawchive has no plan filter', reading_collections: 'Loading collections…', no_collections: 'No collections found (open the creator collections page and retry)',
      unknown_error: 'Unknown error',
      err_not_whitelisted: 'Extension is not on the Tampermonkey download whitelist', err_not_enabled: 'Tampermonkey downloads are disabled', err_not_permitted: 'Browser download permission was not granted', err_not_supported: 'Current download mode does not support this action', err_not_succeeded: 'Download failed; the link may have expired or the network dropped', err_timeout: 'Download timed out', err_user_canceled: 'Download canceled by user', err_file_access: 'File write permission denied', err_no_space: 'Not enough disk space', err_name_long: 'File path or name is too long', err_file_failed: 'Failed to save the local file', err_network_failed: 'Network connection failed', err_network_timeout: 'Network request timed out', err_network_disconnected: 'Network disconnected', err_server_bad: 'Server returned unexpected content (link may be invalid)', err_server_forbidden: 'Server forbidden (HTTP 403)', err_server_unauthorized: 'Unauthorized or login expired (HTTP 401)', err_server_failed: 'Server response failed',
      msg_no_download_api: 'Downloads are unavailable here. Use Tampermonkey or the FanLoot browser extension.',
      msg_no_files: 'No downloadable files. Crawl first or adjust filters.',
      msg_start_download: 'Starting download of {n} files',
      msg_skip_downloaded: ', skipped {n} already downloaded',
      msg_download_end: 'Download finished: {done} succeeded, {failed} failed, {skipped} skipped, {seconds}s elapsed.',
      msg_download_end_fail: 'Download finished with {n} failures',
      msg_download_all_done: 'All downloads completed',
      msg_download_fail_item: 'Download failed: {name} — {reason}', msg_archive_start: 'Generating {n} archive(s)', msg_archive_fetch: 'Packaging: {name} ({done}/{total})', msg_archive_empty: 'The archive has no usable files',
      msg_paused: 'Paused: in-flight files will still finish.',
      msg_resumed: 'Resuming downloads.',
      msg_stopped: 'Download stopped.',
      msg_status_stopped: 'Download stopped',
      msg_retry: 'Retrying {n} failed files. If they fail again, re-crawl to refresh links.',
      msg_no_history: 'There is no download history to clear.',
      msg_confirm_clear_history: 'Clear {n} download history records?',
      msg_history_cleared: 'Download history cleared.',
      msg_no_copy: 'No links to copy.',
      msg_copied: 'Copied {n} links.',
      msg_copy_fail: 'Copy failed: {error}',
      msg_need_target: 'Enter a {site} creator or post URL for the current site.',
      msg_cross_site: 'This page is {page}, but the target is {target}. Cleared the cross-site target; enter a URL for the current site before crawling.',
      msg_crawl_one: 'Crawling one {site} post #{id}',
      msg_crawl_list: 'Reading {site} posts for {owner}',
      msg_list_page: 'Post list page {page}, found {total} posts',
      msg_collection_fallback: 'List lacked collection relations; using {n} post IDs from collection {id}',
      msg_collection_filter: 'Filtered by collection {id}: {before} → {after}',
      msg_found_posts: 'Found {total} posts',
      msg_preskip: ', pre-skipped {n} by date/collection',
      msg_reading_post: 'Reading post {i}/{total} (#{id})',
      msg_post_fail: 'Failed to read post #{id}: {error}',
      msg_crawl_stopped: 'Crawl stopped; keeping current results.',
      msg_crawl_done: 'Crawl finished: {posts} posts, {files} files.',
      msg_crawl_locked: '{n} selected plan items are still locked and were skipped.',
      msg_crawl_stream: '{n} items are stream-only with no download URL.',
      msg_crawl_fail: 'Crawl failed: {error}',
      msg_ready_files: 'Ready: {n} files',
      msg_no_downloadable: 'No downloadable files',
      msg_busy_http: 'Too many requests or server busy (HTTP {status}); retrying in {seconds}s…',
      msg_busy_http_site: '{site} is busy or rate-limited (HTTP {status}); retrying in {seconds}s…',
      msg_temp_unrecognized: 'Could not identify target: {error}',
      msg_auto_plans: 'Auto-selected unlocked plans: {labels}',
    },
  };

  function t(key, vars) {
    const table = (I18N[UI_LANG] || I18N.zh);
    let text = (table && table[key]) || (I18N.zh && I18N.zh[key]) || key;
    if (vars && typeof vars === 'object') {
      text = String(text).replace(/\{([a-zA-Z0-9_]+)\}/g, (whole, name) => (
        Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole
      ));
    }
    return text;
  }


  function detectSite(input) {
    const value = String(input || (typeof location !== 'undefined' ? location.href : '') || '').trim();
    if (!value) return 'fantia';
    if (/pawchive\.pw/i.test(value) || value === 'pawchive') return 'pawchive';
    if (/^(?:https?:[/][/])?(?:www[.])?patreon[.]com(?:[/?#]|$)/i.test(value) || value === 'patreon') return 'patreon';
    if (/fanbox\.cc/i.test(value) || /pixiv\.net\/fanbox/i.test(value)) return 'fanbox';
    if (/fantia\.jp/i.test(value)) return 'fantia';
    return /fanbox/i.test(value) ? 'fanbox' : 'fantia';
  }

  function siteOrigin(site) {
    if (site === 'pawchive') return PAWCHIVE_ORIGIN;
    if (site === 'patreon') return PATREON_ORIGIN;
    return site === 'fanbox' ? FANBOX_WWW : FANTIA_ORIGIN;
  }

  function siteLabel(site) {
    if (site === 'pawchive') return 'Pawchive';
    if (site === 'patreon') return 'Patreon';
    return site === 'fanbox' ? 'Fanbox' : 'Fantia';
  }

    function siteTheme(site) {
    const themes = {
      fantia: {
        accent: '#92d864',
        accentDeep: '#5ea63a',
        accentSoft: '#e9f8dc',
        apricot: '#c7ef9e',
        shadow: '146, 216, 100',
      },
      fanbox: {
        accent: '#0096fa',
        accentDeep: '#006fba',
        accentSoft: '#d9efff',
        apricot: '#63c3ff',
        shadow: '0, 150, 250',
      },
      patreon: {
        accent: '#ff5a00',
        accentDeep: '#d14600',
        accentSoft: '#ffe4d6',
        apricot: '#ff945c',
        shadow: '255, 90, 0',
      },
      pawchive: {
        accent: '#cc9e97',
        accentDeep: '#a87c76',
        accentSoft: '#f4e8e6',
        apricot: '#e0c0ba',
        shadow: '204, 158, 151',
      },
    };
    return themes[site] || themes.fantia;
  }

  function applyTheme(site) {
    if (!ui || !ui.root) return;
    const theme = siteTheme(site || PAGE_SITE);
    const root = ui.root.querySelector('.fdl');
    if (!root) return;
    root.style.setProperty('--accent', theme.accent);
    root.style.setProperty('--accent-deep', theme.accentDeep);
    root.style.setProperty('--accent-soft', theme.accentSoft);
    root.style.setProperty('--apricot', theme.apricot);
    root.style.setProperty('--shadow-rgb', theme.shadow);
    root.classList.add('theme-ready');
  }
function defaultTemplateFor(site) {
    if (site === 'pawchive') return 'Pawchive/{user}/{date} {title} ({post_id})/{index}_{name}';
    if (site === 'patreon') return 'Patreon/{user}/{date} {title} ({post_id})/{index}_{name}';
    return site === 'fanbox'
      ? 'Fanbox/{user}/{date} {title} ({post_id})/{index}_{name}'
      : 'Fantia/{user}/{date} {title} ({post_id})/{index}_{name}';
  }

  const PAGE_SITE = detectSite(typeof location !== 'undefined' ? location.href : '');
  const ORIGIN = siteOrigin(PAGE_SITE);

  function typeLabels() {
    return {
      image: t('type_image'),
      video: t('type_video'),
      audio: t('type_audio'),
      file: t('type_file'),
      cover: t('type_cover'),
      text: t('type_text'),
      link: t('type_link'),
    };
  }
  const TYPE_LABELS = typeLabels();
  const TYPE_ORDER = ['image', 'video', 'audio', 'file', 'link', 'cover', 'text'];
  const EXT_GROUPS = {
    image: ['jpg', 'jpeg', 'jfif', 'png', 'gif', 'webp', 'bmp', 'avif', 'heic', 'heif', 'tif', 'tiff'],
    video: ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', 'wmv', 'flv', 'ts', 'mpg', 'mpeg', '3gp'],
    audio: ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'wma', 'aif', 'aiff', 'alac'],
  };

  function variableDefs() {
    return [
      ['{user}', t('var_user')],
      ['{date}', t('var_date')],
      ['{title}', t('var_title')],
      ['{post_id}', t('var_post_id')],
      ['{index}', t('var_index')],
      ['{name}', t('var_name')],
      ['{plan}', t('var_plan')],
      ['{price}', t('var_price')],
      ['{type}', t('var_type')],
      ['{fanclub}', t('var_fanclub')],
      ['{fanclub_id}', t('var_fanclub_id')],
      ['{year}', t('var_year')],
      ['{month}', t('var_month')],
      ['{day}', t('var_day')],
      ['{time}', t('var_time')],
      ['{content_title}', t('var_content_title')],
      ['{content_id}', t('var_content_id')],
      ['{page}', t('var_page')],
      ['{tags}', t('var_tags')],
      ['{ext}', t('var_ext')],
      ['{.zip}/', t('var_zip')],
    ];
  }
  const VARIABLES = variableDefs();

  const DEFAULT_SETTINGS = {
    target: '',
    targetsBySite: { fantia: '', fanbox: '', patreon: '', pawchive: '' },
    scope: 'fanclub',
    dateFrom: '',
    dateTo: '',
    keyword: '',
    excludeKeyword: '',
    types: { image: true, video: true, audio: true, file: true, cover: false, text: false, link: true },
    excludedPlans: [],
    excludedCollections: [],
    template: '{user}/{date} {title}/{index}_{name}',
    archiveTemplate: '{user}/{date} {title}',
    innerTemplate: '{index}_{name}',
    archiveTemplateByMode: { post: '{user}/{date} {title}', all: '{user}' },
    innerTemplateByMode: { post: '{index}_{name}', all: '{date} {title}/{index}_{name}' },
    dateFormat: 'YYYY-MM-DD',
    concurrency: 3,
    requestDelay: 600,
    skipDownloaded: true,
    archiveMode: 'none',
  };

  // ---------- Generic helpers ----------

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const pad = (value, length = 2) => String(value).padStart(length, '0');

  function sleepAbortable(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) return reject(new DOMException('Aborted', 'AbortError'));
      const timer = setTimeout(resolve, ms);
      if (signal) {
        signal.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        }, { once: true });
      }
    });
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[c]);
  }

  const IS_EXT = typeof chrome !== 'undefined'
    && !!(chrome && chrome.runtime && chrome.runtime.id)
    && typeof GM_download !== 'function';
  const extStorageCache = Object.create(null);
  const extActiveDownloads = new Map();
  const extActiveXhrs = new Map();
  let extReqSeq = 0;

  if (IS_EXT && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'FANLOOT_OPEN_PANEL') {
        if (!ui) mountUI();
        openPanel();
        return;
      }
      if (msg.type === 'FANLOOT_DL_PROGRESS') {
        const entry = extActiveDownloads.get(msg.requestId);
        if (entry && typeof entry.onprogress === 'function') {
          entry.onprogress({ loaded: msg.loaded || 0, total: msg.total || 0 });
        }
        return;
      }
      if (msg.type === 'FANLOOT_XHR_PROGRESS') {
        const entry = extActiveXhrs.get(msg.requestId);
        if (entry && typeof entry.onprogress === 'function') entry.onprogress({ loaded: msg.loaded || 0, total: msg.total || 0 });
        return;
      }
      if (msg.type === 'FANLOOT_XHR_CHUNK') {
        const entry = extActiveXhrs.get(msg.requestId);
        if (entry && entry.chunks && msg.chunk) entry.chunks.push(new Uint8Array(msg.chunk));
        return;
      }
      if (msg.type === 'FANLOOT_DL_DONE') {
        const entry = extActiveDownloads.get(msg.requestId);
        if (!entry) return;
        extActiveDownloads.delete(msg.requestId);
        if (msg.ok) {
          if (typeof entry.onload === 'function') entry.onload();
        } else if (typeof entry.onerror === 'function') {
          entry.onerror({ error: msg.error || 'not_succeeded', details: msg.details });
        }
      }
    });
  }

  function hydrateExtensionStorage() {
    if (!IS_EXT || !chrome.storage || !chrome.storage.local) return Promise.resolve();
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get([SETTINGS_KEY, HISTORY_KEY], (items) => {
          if (items && typeof items === 'object') {
            if ( items[SETTINGS_KEY] !== undefined) extStorageCache[SETTINGS_KEY] = items[SETTINGS_KEY];
            if ( items[HISTORY_KEY] !== undefined) extStorageCache[HISTORY_KEY] = items[HISTORY_KEY];
          }
          resolve();
        });
      } catch (_) {
        resolve();
      }
    });
  }

  function hasCrossOriginXhr() {
    return typeof GM_xmlhttpRequest === 'function' || IS_EXT;
  }

  function crossOriginXhr(details) {
    if (typeof GM_xmlhttpRequest === 'function') return GM_xmlhttpRequest(details);
    if (!IS_EXT) {
      if (details && typeof details.onerror === 'function') details.onerror(new Error('unsupported'));
      return { abort() {} };
    }
    let aborted = false;
    const requestId = `xhr_${Date.now()}_${++extReqSeq}`;
    const xhrEntry = { ...details, chunks: [] };
    extActiveXhrs.set(requestId, xhrEntry);
    chrome.runtime.sendMessage({
      type: 'FANLOOT_XHR',
      requestId,
      method: (details && details.method) || 'GET',
      url: details && details.url,
      headers: (details && details.headers) || {},
      anonymous: !!(details && details.anonymous),
      responseType: (details && details.responseType) || 'text',
    }, (res) => {
      if (aborted) return;
      extActiveXhrs.delete(requestId);
      const lastErr = chrome.runtime && chrome.runtime.lastError;
      if (lastErr || !res || !res.ok) {
        if (res && res.status && typeof details.onload === 'function') {
          details.onload({ status: res.status, responseText: res.text || '' });
        } else if (typeof details.onerror === 'function') {
          details.onerror(new Error((res && res.error) || (lastErr && lastErr.message) || 'network error'));
        }
        return;
      }
      if (typeof details.onload === 'function') {
        let response = res.buffer;
        if (details.responseType === 'arraybuffer' && xhrEntry.chunks.length) {
          const size = xhrEntry.chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
          const joined = new Uint8Array(size);
          let offset = 0;
          for (const chunk of xhrEntry.chunks) { joined.set(chunk, offset); offset += chunk.byteLength; }
          response = joined.buffer;
        }
        details.onload({ status: res.status || 200, responseText: res.text || '', response });
      }
    });
    return {
      abort() {
        aborted = true;
        extActiveXhrs.delete(requestId);
      },
    };
  }

  function hasNativeDownload() {
    return typeof GM_download === 'function' || IS_EXT;
  }

  function startNativeDownload(details) {
    if (typeof GM_download === 'function') return GM_download(details);
    const requestId = `dl_${Date.now()}_${++extReqSeq}`;
    extActiveDownloads.set(requestId, details);
    chrome.runtime.sendMessage({
      type: 'FANLOOT_DOWNLOAD',
      requestId,
      url: String(details.url || ''),
      name: String(details.name || 'download'),
      saveAs: !!details.saveAs,
      conflictAction: details.conflictAction || 'uniquify',
    }, (res) => {
      const lastErr = chrome.runtime && chrome.runtime.lastError;
      if (lastErr || (res && res.ok === false)) {
        if (!extActiveDownloads.has(requestId)) return;
        extActiveDownloads.delete(requestId);
        if (typeof details.onerror === 'function') {
          details.onerror({
            error: (res && res.error) || 'not_succeeded',
            details: (res && res.details) || (lastErr && lastErr.message),
          });
        }
      }
    });
    return {
      abort() {
        extActiveDownloads.delete(requestId);
        try {
          chrome.runtime.sendMessage({ type: 'FANLOOT_DL_ABORT', requestId });
        } catch (_) { /* ignore */ }
      },
    };
  }

  function gmGet(key, fallback) {
    try {
      if (typeof GM_getValue === 'function') return GM_getValue(key, fallback);
      if (IS_EXT && Object.prototype.hasOwnProperty.call(extStorageCache, key)) {
        return extStorageCache[key];
      }
      const raw = localStorage.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function gmSet(key, value) {
    try {
      if (typeof GM_setValue === 'function') GM_setValue(key, value);
      else {
        if (IS_EXT) {
          extStorageCache[key] = value;
          if (chrome.storage && chrome.storage.local) {
            chrome.storage.local.set({ [key]: value });
          }
        }
        localStorage.setItem(key, JSON.stringify(value));
      }
    } catch (_) { /* storage is best-effort */ }
  }

  function loadSettings() {
    const saved = gmGet(SETTINGS_KEY, {}) || {};
    const targetsBySite = {
      fantia: '',
      fanbox: '',
      patreon: '',
      pawchive: '',
      ...((saved && saved.targetsBySite) || {}),
    };
    const migratedTarget = String((saved && saved.target) || '').trim();
    if (migratedTarget) {
      const migratedSite = detectSite(migratedTarget);
      if (!targetsBySite[migratedSite]) targetsBySite[migratedSite] = migratedTarget;
    }
    const pageTarget = targetsBySite[PAGE_SITE] || (detectSite(migratedTarget) === PAGE_SITE ? migratedTarget : '');
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      types: { ...DEFAULT_SETTINGS.types, ...(saved.types || {}) },
      archiveTemplateByMode: { ...DEFAULT_SETTINGS.archiveTemplateByMode, ...(saved.archiveTemplateByMode || {}), post: (saved.archiveTemplateByMode && saved.archiveTemplateByMode.post) || saved.archiveTemplate || DEFAULT_SETTINGS.archiveTemplateByMode.post },
      innerTemplateByMode: { ...DEFAULT_SETTINGS.innerTemplateByMode, ...(saved.innerTemplateByMode || {}), post: (saved.innerTemplateByMode && saved.innerTemplateByMode.post) || saved.innerTemplate || DEFAULT_SETTINGS.innerTemplateByMode.post },
      excludedPlans: Array.isArray(saved.excludedPlans) ? saved.excludedPlans.map(String) : [],
      excludedCollections: Array.isArray(saved.excludedCollections) ? saved.excludedCollections.map(String) : [],
      targetsBySite,
      target: pageTarget,
    };
  }

  function maybePreferSiteTemplate(site) {
    const current = String(settings.template || '').trim();
    const fantiaDefault = defaultTemplateFor('fantia');
    const fanboxDefault = defaultTemplateFor('fanbox');
    const patreonDefault = defaultTemplateFor('patreon');
    const pawchiveDefault = defaultTemplateFor('pawchive');
    if (!current || current === fantiaDefault || current === fanboxDefault || current === patreonDefault || current === pawchiveDefault) {
      const next = defaultTemplateFor(site);
      if (current !== next) {
        settings.template = next;
        saveSettings();
        if (ui) ui.$('fdl-template').value = settings.template;
        schedulePreview();
      }
    }
  }

  function absUrl(url, base = ORIGIN) {
    if (!url) return '';
    try {
      return new URL(url, base).href;
    } catch (_) {
      return '';
    }
  }

  function fileNameFromUrl(url, base = ORIGIN) {
    if (!url) return '';
    try {
      const path = new URL(url, base).pathname;
      return decodeURIComponent(path.split('/').filter(Boolean).pop() || '');
    } catch (_) {
      return '';
    }
  }

  function extFromName(name) {
    const match = String(name || '').match(/\.([a-z0-9]{1,8})$/i);
    return match ? match[1].toLowerCase() : '';
  }

  function extFromUrl(url) {
    return extFromName(fileNameFromUrl(url));
  }

  function baseName(name) {
    return String(name || '').replace(/\.[a-z0-9]{1,8}$/i, '');
  }

  function cleanCdnName(name) {
    return baseName(name).replace(/^(?:main|large|medium|thumb|micro|ogp)_(?:webp_)?/i, '');
  }

  function classifyExt(ext) {
    const value = String(ext || '').toLowerCase();
    if (EXT_GROUPS.image.includes(value)) return 'image';
    if (EXT_GROUPS.video.includes(value)) return 'video';
    if (EXT_GROUPS.audio.includes(value)) return 'audio';
    return 'file';
  }

  function parseDate(value) {
    if (!value) return null;
    const text = String(value).trim();
    // Date.parse treats bare ISO dates as UTC, unlike local calendar dates.
    const ms = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T00:00:00` : text);
    return Number.isFinite(ms) ? ms : null;
  }

  function localDateParts(ms) {
    const d = new Date(ms);
    return {
      Y: d.getFullYear(),
      M: d.getMonth() + 1,
      D: d.getDate(),
      h: d.getHours(),
      m: d.getMinutes(),
      s: d.getSeconds(),
    };
  }

  function formatDate(ms, pattern = 'YYYY-MM-DD') {
    if (ms == null) return '';
    const p = localDateParts(ms);
    const tokens = {
      YYYY: String(p.Y),
      YY: String(p.Y).slice(-2),
      MM: pad(p.M),
      DD: pad(p.D),
      HH: pad(p.h),
      mm: pad(p.m),
      ss: pad(p.s),
    };
    return String(pattern || 'YYYY-MM-DD').replace(/YYYY|YY|MM|DD|HH|mm|ss/g, (token) => tokens[token]);
  }

  function dateInputToMs(value, endOfDay) {
    const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const [, y, m, d] = match.map(Number);
    return endOfDay ? new Date(y, m - 1, d + 1).getTime() - 1 : new Date(y, m - 1, d).getTime();
  }

  function shiftLocalDays(ms, days) {
    const date = new Date(ms);
    return date.setDate(date.getDate() + days);
  }

  function listDateToMs(value) {
    const match = String(value || '').match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (!match) return null;
    const [, y, m, d, h = 0, min = 0] = match.map((part) => (part == null ? part : Number(part)));
    return new Date(y, m - 1, d, h, min).getTime();
  }

  function splitWords(value) {
    return String(value || '')
      .split(/[\s,，、]+/)
      .map((word) => word.trim().toLowerCase())
      .filter(Boolean);
  }

  function truncateChars(value, max) {
    const chars = Array.from(String(value ?? ''));
    return chars.length > max ? chars.slice(0, max).join('').trim() : chars.join('');
  }

  function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
    return `${(value / 1024 ** i).toFixed(i >= 2 ? 2 : 0)} ${units[i]}`;
  }

  // ---------- File naming ----------

  const ILLEGAL_MAP = {
    '\\': '＼', '/': '／', ':': '：', '*': '＊', '?': '？', '"': '＂', '<': '＜', '>': '＞', '|': '｜',
  };

  function sanitizeSegment(input, max = 120) {
    let value = String(input ?? '')
      .replace(/[\\/:*?"<>|]/g, (c) => ILLEGAL_MAP[c])
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[.\s]+|[.\s]+$/g, '');
    value = truncateChars(value, max).replace(/[.\s]+$/g, '');
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(value)) value = `_${value}`;
    return value;
  }

  function buildVars(item, settings) {
    const meta = item.post;
    const ms = meta.postedMs;
    const parts = ms == null ? null : localDateParts(ms);
    const postLevel = item.kind === 'cover' || item.kind === 'text' || item.kind === 'link';
    return {
      user: meta.user || 'unknown',
      fanclub: meta.fanclub || '',
      fanclub_id: meta.fanclubId || '',
      post_id: meta.id,
      title: truncateChars(meta.title || 'untitled', 80),
      tags: meta.tags || '',
      date: ms == null ? 'unknown-date' : formatDate(ms, settings.dateFormat || DEFAULT_SETTINGS.dateFormat),
      year: parts ? String(parts.Y) : '',
      month: parts ? pad(parts.M) : '',
      day: parts ? pad(parts.D) : '',
      time: parts ? `${pad(parts.h)}-${pad(parts.m)}` : '',
      plan: item.plan ? item.plan.name : (postLevel ? '' : t('public')),
      price: item.plan ? item.plan.price : 0,
      content_id: item.contentId || '',
      content_title: item.contentTitle || '',
      index: pad(item.index || 0, 3),
      page: pad(item.page || 1, 2),
      name: item.name || 'file',
      ext: item.ext || '',
      type: typeLabels()[item.kind] || TYPE_LABELS[item.kind] || item.kind,
    };
  }

  function buildPath(item, settings) {
    const template = String(settings.template || '').trim() || DEFAULT_SETTINGS.template;
    const vars = buildVars(item, settings);
    const rendered = template.replace(/\{([a-z_]+)\}/gi, (whole, key) => (
      Object.prototype.hasOwnProperty.call(vars, key) ? sanitizeSegment(vars[key]) : whole
    ));
    const segments = rendered.split(/[\\/]+/).map((segment) => sanitizeSegment(segment)).filter(Boolean);
    if (!segments.length) segments.push(sanitizeSegment(item.name) || 'file');
    let path = segments.join('/');
    if (!/\{ext\}/i.test(template) && item.ext) path += `.${item.ext}`;
    return path;
  }

  function buildTemplatePath(item, template, settings) {
    const vars = buildVars(item, settings);
    const rendered = String(template || '').replace(/\{([a-z_]+)\}/gi, (whole, key) => (
      Object.prototype.hasOwnProperty.call(vars, key) ? sanitizeSegment(vars[key]) : whole
    ));
    return rendered.split(/[\\/]+/).map((segment) => sanitizeSegment(segment)).filter(Boolean).join('/');
  }

  function isArchiveTemplate(template = settings.template) {
    return /\{\.zip\}\//i.test(String(template || ''));
  }

  function splitArchiveTemplate(template = settings.template) {
    const parts = String(template || '').split(/\{\.zip\}\//i);
    if (parts.length < 2) return null;
    const archiveTemplate = `${parts[0]}.zip`;
    const innerTemplate = parts.slice(1).join('{.zip}/').replace(/^[\\/]+/, '');
    return { archiveTemplate, innerTemplate: innerTemplate || '{index}_{name}' };
  }

  function renderTemplateWarning() {
    if (!ui) return;
    const warning = ui.$('fdl-template-warning');
    if (!warning) return;
    const count = (String(settings.template || '').match(/\{\.zip\}\//gi) || []).length;
    warning.hidden = count < 2;
    warning.textContent = count < 2 ? '' : t('warning_multiple_zip');
    ui.$('fdl-zip-password-row').hidden = count === 0;
    if (!count) ui.$('fdl-zip-password').value = '';
  }

  function archiveScope(template = settings.template) {
    const parts = splitArchiveTemplate(template);
    if (!parts) return 'none';
    return /\{(?:post_id|date|title)\}/i.test(parts.archiveTemplate) ? 'post' : 'all';
  }

  function buildInnerPath(item, settings) {
    const archiveParts = splitArchiveTemplate(settings.template);
    const template = archiveParts ? archiveParts.innerTemplate : '';
    if (!template) return buildPath(item, settings);
    let path = buildTemplatePath(item, template, settings).replace(/^\/*/, '') || sanitizeSegment(item.name) || 'file';
    const ext = item.ext || extFromUrl(item.url || '') || '';
    if (!/\{ext\}/i.test(template) && ext && !new RegExp(`\.${String(ext).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i').test(path)) path += `.${ext}`;
    return path;
  }

  // ---------- Shared / Fantia / Fanbox parsing ----------

  function normalizePlan(plan) {
    if (!plan || plan.id == null) return null;
    return {
      id: String(plan.id),
      name: plan.name || t('plan_n', { id: plan.id }),
      price: plan.price ?? plan.fee ?? '',
    };
  }

  function feePlan(feeRequired) {
    const fee = Number(feeRequired) || 0;
    if (fee <= 0) return null;
    return {
      id: `fee:${fee}`,
      name: t('fee_above', { fee: fee.toLocaleString() }),
      price: fee,
    };
  }

  function parseTarget(input) {
    const value = String(input || '').trim();
    if (!value) return null;
    if (/pawchive\.pw/i.test(value) || /^\/(?:fanbox|patreon|fantia)\/user\//i.test(value)) {
      const paw = parsePawchiveTarget(value);
      if (paw) return paw;
    }
    if (/^(?:https?:[/][/])?(?:www[.])?patreon[.]com(?:[/?#]|$)/i.test(value)) return parsePatreonTarget(value);

    let match = value.match(/^(?:https?:\/\/)?([a-z0-9_-]+)\.fanbox\.cc(?:\/|$)/i);
    if (match && !['www', 'api', 'downloads'].includes(match[1].toLowerCase())) {
      const creatorId = match[1];
      const post = value.match(/\/posts\/(\d+)/i);
      return post
        ? { site: 'fanbox', creatorId, postId: post[1] }
        : { site: 'fanbox', creatorId };
    }

    match = value.match(/(?:www\.)?fanbox\.cc\/@([a-z0-9_-]+)/i) || value.match(/pixiv\.net\/fanbox\/creator\/\d+.*?creatorId=([a-z0-9_-]+)/i);
    if (match) {
      const creatorId = match[1];
      const post = value.match(/\/posts\/(\d+)/i);
      return post
        ? { site: 'fanbox', creatorId, postId: post[1] }
        : { site: 'fanbox', creatorId };
    }

    match = value.match(/(?:www\.)?fanbox\.cc\/posts\/(\d+)/i);
    if (match) return { site: 'fanbox', postId: match[1] };

    if (/fanbox/i.test(value)) {
      match = value.match(/posts\/(\d+)/i);
      if (match) return { site: 'fanbox', postId: match[1] };
      match = value.match(/@([a-z0-9_-]+)/i);
      if (match) return { site: 'fanbox', creatorId: match[1] };
    }

    match = value.match(/fanclubs\/(\d+)/i);
    if (match) return { site: 'fantia', fanclubId: match[1] };
    match = value.match(/(?:fantia\.jp\/)?posts\/(\d+)/i);
    if (match && !/fanbox/i.test(value)) return { site: 'fantia', postId: match[1] };
    if (/^\d+$/.test(value)) return { site: 'fantia', fanclubId: value };
    return null;
  }

  function parsePawchiveTarget(input) {
    const value = String(input || '').trim();
    if (!value) return null;
    let url;
    try {
      url = new URL(value, PAWCHIVE_ORIGIN);
    } catch (_) {
      return null;
    }
    if (!/pawchive\.pw$/i.test(url.hostname) && !/^\/(?:fanbox|patreon|fantia)\/user\//i.test(value)) {
      // Allow relative /service/user/... paths when already on Pawchive.
      if (!/pawchive\.pw/i.test(String(input || ''))) return null;
    }
    const match = url.pathname.match(/^\/(fanbox|patreon|fantia)\/user\/([^/?#]+)(?:\/post\/(\d+))?/i);
    if (!match) return null;
    const service = match[1].toLowerCase();
    const userId = decodeURIComponent(match[2]);
    const postId = match[3] || '';
    const out = {
      site: 'pawchive',
      service,
      userId,
      creatorId: `${service}:${userId}`,
    };
    if (postId) out.postId = postId;
    return out;
  }

  function pawchivePostUrl(service, userId, postId) {
    return `${PAWCHIVE_ORIGIN}/${service}/user/${userId}/post/${postId}`;
  }

  function pawchiveUserUrl(service, userId, offset) {
    const base = `${PAWCHIVE_ORIGIN}/${service}/user/${userId}`;
    return offset ? `${base}?o=${offset}` : base;
  }

  function pawchiveOwnerKey(service, userId) {
    return `${service}:${userId}`;
  }

  function splitPawchiveOwner(ownerId) {
    const value = String(ownerId || '');
    const idx = value.indexOf(':');
    if (idx <= 0) return null;
    return {
      service: value.slice(0, idx).toLowerCase(),
      userId: value.slice(idx + 1),
    };
  }

  function pawchiveNameFromDownload(url, downloadAttr) {
    const fromAttr = decodeHtmlEntities(String(downloadAttr || '').trim());
    if (fromAttr) return cleanCdnName(fromAttr) || fromAttr;
    try {
      const parsed = new URL(url, PAWCHIVE_ORIGIN);
      const q = parsed.searchParams.get('f');
      if (q) return cleanCdnName(decodeURIComponent(q)) || decodeURIComponent(q);
    } catch (_) { /* ignore */ }
    return cleanCdnName(fileNameFromUrl(url, PAWCHIVE_ORIGIN)) || 'file';
  }

  function pawchiveTitleFromNode(node) {
    if (!node) return '';
    const spans = Array.from(node.querySelectorAll('span')).map((span) => span.textContent.trim()).filter(Boolean);
    if (spans.length) {
      const cleaned = spans.filter((text) => !/^\((?:Pixiv\s+)?(?:Fanbox|Patreon|Fantia)\)$/i.test(text));
      if (cleaned.length) return cleaned.join(' ').trim();
    }
    return String(node.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function parsePawchiveListCards(doc) {
    const cards = [];
    const seen = new Set();
    for (const article of Array.from(doc.querySelectorAll('article.post-card'))) {
      const id = String(article.getAttribute('data-id') || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const service = String(article.getAttribute('data-service') || '').trim().toLowerCase();
      const userId = String(article.getAttribute('data-user') || '').trim();
      const anchor = article.querySelector('a[href*="/post/"]');
      const href = anchor ? absUrl(anchor.getAttribute('href') || '', PAWCHIVE_ORIGIN) : '';
      const titleNode = article.querySelector('.post-card__header');
      const timeNode = article.querySelector('time[datetime], time');
      const publishedMs = parseDate(timeNode && (timeNode.getAttribute('datetime') || timeNode.textContent))
        ?? listDateToMs(timeNode && timeNode.textContent);
      cards.push({
        id,
        title: titleNode ? titleNode.textContent.trim() : '',
        publishedMs,
        updatedMs: publishedMs,
        service,
        userId,
        href,
      });
    }
    return cards;
  }

  function parsePawchiveUserFromDoc(doc, fallback = {}) {
    const header = doc.querySelector('.user-header[data-id], .user-header');
    const service = String((header && header.getAttribute('data-service')) || fallback.service || '').trim().toLowerCase();
    const userId = String((header && header.getAttribute('data-id')) || fallback.userId || '').trim();
    const nameNode = doc.querySelector('.user-header__name [itemprop="name"], .user-header__name, .post__user-name');
    const name = nameNode ? nameNode.textContent.trim() : (fallback.name || userId || '');
    return {
      id: pawchiveOwnerKey(service, userId),
      service,
      userId,
      name,
      user: name,
      site: 'pawchive',
    };
  }

  function extractPawchivePost(doc, hint = {}) {
    const pathMatch = String(hint.url || hint.path || '').match(/\/(fanbox|patreon|fantia)\/user\/([^/?#]+)\/post\/(\d+)/i);
    const article = doc.querySelector('article[data-id], .post[data-id], [data-id][data-service]');
    const service = String(
      hint.service
      || (article && article.getAttribute('data-service'))
      || (pathMatch && pathMatch[1])
      || ''
    ).trim().toLowerCase();
    const userId = String(
      hint.userId
      || (article && article.getAttribute('data-user'))
      || (pathMatch && pathMatch[2])
      || ''
    ).trim();
    const postId = String(
      hint.postId
      || (article && article.getAttribute('data-id'))
      || (pathMatch && pathMatch[3])
      || ''
    ).trim();
    if (!postId) throw new Error('Pawchive 页面缺少投稿 ID');

    const userNode = doc.querySelector('.post__user-name, .user-header__name [itemprop="name"], .user-header__name');
    const userName = (userNode && userNode.textContent.trim()) || hint.user || userId || '';
    const titleNode = doc.querySelector('.post__title');
    const publishedNode = doc.querySelector('.post__published, time[datetime]');
    const publishedText = publishedNode
      ? ((publishedNode.getAttribute && publishedNode.getAttribute('datetime')) || publishedNode.textContent || '')
      : '';
    const postedMs = parseDate(publishedText) ?? listDateToMs(publishedText);
    const meta = {
      id: postId,
      title: pawchiveTitleFromNode(titleNode) || `Post ${postId}`,
      postedMs,
      user: userName,
      fanclub: userName,
      fanclubId: userId,
      tags: '',
      url: hint.url || pawchivePostUrl(service || 'fanbox', userId || 'unknown', postId),
      site: 'pawchive',
      creatorId: pawchiveOwnerKey(service || 'fanbox', userId || ''),
      service: service || '',
      collectionIds: [],
    };
    const entry = createEntry(meta);
    const push = makePusher(entry, meta);
    const textParts = [];
    const base = { contentId: meta.id, contentTitle: '', plan: null };
    entry.plans.push(null);

    const seenData = new Set();
    const pushUnique = (item) => {
      if (!item || !item.url) {
        push(item);
        return;
      }
      let key = String(item.url).toLowerCase();
      try {
        const parsed = new URL(item.url, PAWCHIVE_ORIGIN);
        const match = parsed.pathname.match(/\/data\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{40,}\.[^/?#]+/i);
        key = (match ? match[0] : parsed.pathname).toLowerCase();
      } catch (_) { /* keep raw */ }
      if (seenData.has(key)) return;
      seenData.add(key);
      push(item);
    };

    const sectionMap = new Map();
    for (const heading of Array.from(doc.querySelectorAll('h2'))) {
      const title = String(heading.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (!title) continue;
      let node = heading.nextElementSibling;
      while (node && node.tagName && node.tagName.toLowerCase() === 'script') node = node.nextElementSibling;
      sectionMap.set(title, node || heading.parentElement);
    }

    const videosRoot = sectionMap.get('videos') || doc.querySelector('.post__videos');
    if (videosRoot) {
      let page = 0;
      for (const video of Array.from(videosRoot.querySelectorAll('video'))) {
        const source = video.querySelector('source[src]') || video;
        const url = absUrl((source && (source.getAttribute('src') || source.src)) || '', PAWCHIVE_ORIGIN);
        if (!url) continue;
        page += 1;
        const summary = video.closest('li') && video.closest('li').querySelector('summary');
        const name = pawchiveNameFromDownload(url, summary ? summary.textContent : '');
        const ext = extFromName(name) || extFromUrl(url) || 'mp4';
        pushUnique({
          uid: `video:${page}:${name}`,
          kind: classifyExt(ext) === 'audio' ? 'audio' : 'video',
          url,
          ext,
          name: baseName(name) || `video_${page}`,
          plan: null,
          page,
          size: 0,
          contentId: base.contentId,
          contentTitle: base.contentTitle,
        });
      }
    }

    const downloadsRoot = sectionMap.get('downloads') || doc.querySelector('.post__attachments');
    if (downloadsRoot) {
      let page = 0;
      for (const link of Array.from(downloadsRoot.querySelectorAll('a.post__attachment-link, a[download], a[href*="pawchive.pw/data/"]'))) {
        const url = absUrl(link.getAttribute('href') || link.href || '', PAWCHIVE_ORIGIN);
        if (!url || /\/thumbnail\//i.test(url)) continue;
        page += 1;
        const name = pawchiveNameFromDownload(url, link.getAttribute('download') || link.textContent);
        const ext = extFromName(name) || extFromUrl(url) || 'bin';
        const kind = classifyExt(ext);
        pushUnique({
          uid: `download:${page}:${name}`,
          kind: kind === 'image' ? 'file' : kind,
          url,
          ext,
          name: baseName(name) || `file_${page}`,
          plan: null,
          page,
          size: 0,
          contentId: base.contentId,
          contentTitle: base.contentTitle,
        });
      }
    }

    const filesRoot = sectionMap.get('files') || doc.querySelector('.post__files');
    if (filesRoot) {
      let page = 0;
      for (const link of Array.from(filesRoot.querySelectorAll('a.fileThumb, a[download], a[href*="pawchive.pw/data/"]'))) {
        const url = absUrl(link.getAttribute('href') || link.href || '', PAWCHIVE_ORIGIN);
        if (!url || /\/thumbnail\//i.test(url)) continue;
        page += 1;
        const name = pawchiveNameFromDownload(url, link.getAttribute('download') || '');
        const ext = extFromName(name) || extFromUrl(url) || 'jpg';
        const kind = classifyExt(ext);
        pushUnique({
          uid: `file:${page}:${name}`,
          kind: kind === 'file' ? 'image' : kind,
          url,
          ext,
          name: baseName(name) || `image_${page}`,
          plan: null,
          page,
          size: 0,
          contentId: base.contentId,
          contentTitle: base.contentTitle,
        });
      }
    }

    const contentRoot = sectionMap.get('content') || doc.querySelector('.post__content');
    if (contentRoot) {
      textParts.push(String(contentRoot.innerText || contentRoot.textContent || '').trim());
      for (const link of Array.from(contentRoot.querySelectorAll('a[href]'))) {
        const href = decodeHtmlEntities(link.getAttribute('href') || link.href || '');
        if (!href) continue;
        textParts.push(href);
        if (/iframely\.net\//i.test(href)) {
          // Keep raw wrapper for later async resolve; also mark until resolved.
          noteUnresolvedLinkPost(entry, t('unresolved_pending'));
        }
      }
      for (const iframe of Array.from(contentRoot.querySelectorAll('iframe[src]'))) {
        const src = decodeHtmlEntities(iframe.getAttribute('src') || '');
        if (src) textParts.push(src);
      }
      // Some pages only keep the wrapper card URL in attributes / raw HTML.
      const rawHtml = String(contentRoot.innerHTML || '');
      for (const url of extractUrlsFromText(rawHtml)) {
        if (/iframely\.net\/|iframe\.ly\//i.test(url)) {
          textParts.push(url);
          noteUnresolvedLinkPost(entry, t('unresolved_pending'));
        } else if (looksLikeCloudUrl(url)) {
          textParts.push(url);
        }
      }
    }

    pushTextItem(push, meta, textParts, entry);
    return entry;
  }

  function parsePatreonTarget(input) {
    let url;
    try {
      const value = String(input || '').trim();
      url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    } catch (_) {
      return null;
    }
    if (!['patreon.com', 'www.patreon.com'].includes(url.hostname.toLowerCase())) return null;
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'collection' && /^\d+$/.test(parts[1] || '')) {
      return { site: 'patreon', collectionId: parts[1] };
    }
    if (parts[0] === 'user' && /^\d+$/.test(url.searchParams.get('u') || '')) {
      return { site: 'patreon', userId: url.searchParams.get('u') };
    }
    const postIndex = parts.indexOf('posts');
    if (postIndex >= 0 && parts[postIndex + 1]) {
      const match = parts[postIndex + 1].match(/(?:^|-)(\d+)$/);
      if (match) {
        let creatorId = '';
        if (postIndex > 0) {
          const prev = parts[postIndex - 1];
          if (!['c', 'cw'].includes(String(prev).toLowerCase())) creatorId = prev;
          else if (postIndex > 1) creatorId = parts[postIndex - 2];
        }
        return { site: 'patreon', postId: match[1], ...(creatorId ? { creatorId } : {}) };
      }
      return null;
    }
    let creatorId = '';
    if (['c', 'cw'].includes(String(parts[0] || '').toLowerCase())) creatorId = parts[1] || '';
    else creatorId = parts[0] || '';
    const reserved = new Set(['api', 'home', 'login', 'logout', 'join', 'checkout', 'collection', 'collections', 'user', 'posts', 'settings', 'search', 'notifications', 'messages', 'explore', 'c', 'cw', 'bePatron', 'pledges']);
    if (!creatorId || reserved.has(creatorId.toLowerCase()) || !/^[a-z0-9_.-]+$/i.test(creatorId)) return null;
    const out = { site: 'patreon', creatorId };
    if (parts.includes('collections') || parts.includes('collection')) out.wantsCollections = true;
    return out;
  }

  function patreonResourceIndex(payload) {
    const index = new Map();
    const primary = payload && payload.data;
    const rows = Array.isArray(primary) ? primary : (primary ? [primary] : []);
    const included = (payload && payload.included) || [];
    for (const row of rows.concat(included)) {
      if (!row || row.id == null || !row.type) continue;
      const key = `${row.type}:${row.id}`;
      const previous = index.get(key) || {};
      index.set(key, {
        ...previous,
        ...row,
        attributes: { ...(previous.attributes || {}), ...(row.attributes || {}) },
        relationships: { ...(previous.relationships || {}), ...(row.relationships || {}) },
      });
    }
    return index;
  }

  function patreonRelated(resource, name, index) {
    const data = resource && resource.relationships && resource.relationships[name] && resource.relationships[name].data;
    const refs = Array.isArray(data) ? data : (data ? [data] : []);
    return refs.map((ref) => index.get(`${ref.type}:${ref.id}`) || ref);
  }

  function parsePatreonPage(raw) {
    const source = String(raw || '');
    const chunks = [];
    const pushes = /self\.__next_f\.push\(([\s\S]*?)\)\s*<\/script>/g;
    let match;
    while ((match = pushes.exec(source))) {
      try {
        const payload = JSON.parse(match[1]);
        if (payload[0] === 1 && typeof payload[1] === 'string') chunks.push(payload[1]);
      } catch (_) { /* Ignore non-data script chunks; never execute page scripts. */ }
    }
    const stream = chunks.length ? chunks.join('') : source;
    const textRecords = new Map();
    const textStarts = /(?:^|\n)([0-9a-f]+):T([0-9a-f]+),/gi;
    while ((match = textStarts.exec(stream))) {
      const start = textStarts.lastIndex;
      const expectedBytes = parseInt(match[2], 16);
      let end = start;
      let bytes = 0;
      // Flight text lengths count UTF-8 bytes, not JavaScript characters.
      while (end < stream.length && bytes < expectedBytes) {
        const code = stream.codePointAt(end);
        bytes += code <= 127 ? 1 : code <= 2047 ? 2 : code <= 65535 ? 3 : 4;
        end += code > 0xffff ? 2 : 1;
      }
      if (bytes === expectedBytes) {
        textRecords.set(`$${match[1]}`, stream.slice(start, end));
        textStarts.lastIndex = end;
      }
    }
    function resolveTextReferences(value) {
      if (typeof value === 'string') return textRecords.has(value) ? textRecords.get(value) : value;
      if (Array.isArray(value)) return value.map(resolveTextReferences);
      if (value && typeof value === 'object') {
        for (const key of Object.keys(value)) value[key] = resolveTextReferences(value[key]);
      }
      return value;
    }
    const resources = [];
    const starts = /\{"id":"[^"\n]+","type":"(?:post|campaign|collection|reward|access-rule|media|user|member|pledge|content-unlock-option|free-membership-subscription|launcher-feed-section)"/g;
    while ((match = starts.exec(stream))) {
      let depth = 0;
      let quoted = false;
      let escaped = false;
      for (let i = match.index; i < stream.length; i += 1) {
        const ch = stream[i];
        if (quoted) {
          if (escaped) escaped = false;
          else if (ch.charCodeAt(0) === 92) escaped = true;
          else if (ch === '"') quoted = false;
          continue;
        }
        if (ch === '"') quoted = true;
        else if (ch === '{') depth += 1;
        else if (ch === '}' && --depth === 0) {
          try {
            const resource = JSON.parse(stream.slice(match.index, i + 1));
            if (resource && resource.type === 'launcher-feed-section' && !resource.attributes) {
              resource.attributes = {
                header: resource.header,
                sectionTypeId: resource.sectionTypeId,
                items: resource.items,
                layout: resource.layout,
                footer: resource.footer,
              };
            }
            if (resource && resource.type === 'collection' && !resource.attributes && (resource.title || resource.post_ids || resource.url)) {
              resource.attributes = resource;
            }
            if (resource.attributes || resource.relationships || resource.type === 'launcher-feed-section') {
              resources.push(resolveTextReferences(resource));
            }
          } catch (_) { /* A truncated Flight record is not a complete resource. */ }
          break;
        }
      }
    }
    return { data: Array.from(patreonResourceIndex({ data: resources }).values()), included: [] };
  }


  function patreonPostUrl(creatorId, postId, attrs) {
    if (attrs && attrs.url) return absUrl(attrs.url, PATREON_ORIGIN);
    if (attrs && attrs.patreon_url) return absUrl(attrs.patreon_url, PATREON_ORIGIN);
    if (creatorId) return `${PATREON_ORIGIN}/${creatorId}/posts/${postId}`;
    return `${PATREON_ORIGIN}/posts/${postId}`;
  }

  function patreonMediaUrl(media) {
    if (!media) return '';
    const attrs = media.attributes || media;
    const imageUrls = attrs.image_urls || {};
    const display = attrs.display || {};
    return attrs.download_url
      || display.url
      || imageUrls.original
      || imageUrls.default
      || imageUrls.url
      || attrs.url
      || '';
  }

  function patreonMediaName(media, fallback) {
    const attrs = (media && media.attributes) || media || {};
    return baseName(attrs.file_name)
      || cleanCdnName(fileNameFromUrl(patreonMediaUrl(media), PATREON_ORIGIN))
      || fallback
      || 'file';
  }

  function patreonMediaExt(media, url) {
    const attrs = (media && media.attributes) || media || {};
    return extFromName(attrs.file_name)
      || extFromUrl(url || patreonMediaUrl(media))
      || 'bin';
  }

  function patreonMediaSize(media) {
    const attrs = (media && media.attributes) || media || {};
    const meta = attrs.metadata || {};
    return Number(attrs.size_bytes || attrs.file_size || meta.size_bytes || meta.file_size || 0) || 0;
  }

  function pushPatreonLinkishAttrs(attrs, textParts) {
    if (!attrs || typeof attrs !== 'object') return;
    for (const key of Object.keys(attrs)) {
      const value = attrs[key];
      if (value == null) continue;
      if (typeof value === 'string' || typeof value === 'number') {
        const text = String(value).trim();
        if (text) textParts.push(text);
        continue;
      }
      if (Array.isArray(value) || (typeof value === 'object')) pushPatreonLinkishAttrs(value, textParts);
    }
  }

  function walkPatreonContent(node, textParts, mediaIds) {
    if (!node) return;
    if (typeof node === 'string') {
      const text = node.trim();
      if (text) textParts.push(text);
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((child) => walkPatreonContent(child, textParts, mediaIds));
      return;
    }
    if (typeof node !== 'object') return;
    const type = String(node.type || '').toLowerCase();
    if ((type === 'text' || type === 'hardbreak' || type === 'hard_break') && node.text) {
      const text = String(node.text).trim();
      if (text) textParts.push(text);
    }
    if ((type === 'image' || type === 'audio' || type === 'video' || type === 'file') && node.attrs) {
      const mediaId = node.attrs.media_id || node.attrs.mediaId;
      if (mediaId != null) mediaIds.push(String(mediaId));
      if (node.attrs.src) textParts.push(String(node.attrs.src));
      if (node.attrs.link) textParts.push(String(node.attrs.link));
    }
    // Link / bookmark / preview cards rendered as body “网盘卡片”.
    if (type.includes('link') || type.includes('bookmark') || type.includes('embed') || type.includes('card') || type.includes('cta') || type.includes('preview') || type.includes('button')) {
      pushPatreonLinkishAttrs(node.attrs || {}, textParts);
      if (node.title) textParts.push(String(node.title));
      if (node.description) textParts.push(String(node.description));
      if (node.href) textParts.push(String(node.href));
      if (node.url) textParts.push(String(node.url));
    }
    if (node.attrs && node.attrs.href) textParts.push(String(node.attrs.href));
    if (node.attrs && node.attrs.url) textParts.push(String(node.attrs.url));
    if (node.attrs && node.attrs.link) textParts.push(String(node.attrs.link));
    if (Array.isArray(node.content)) walkPatreonContent(node.content, textParts, mediaIds);
    if (Array.isArray(node.marks)) {
      for (const mark of node.marks) {
        if (mark && mark.attrs && mark.attrs.href) textParts.push(String(mark.attrs.href));
      }
    }
    // Some card nodes nest the destination URL under arbitrary keys.
    if (type && (type.includes('link') || type.includes('card') || type.includes('embed'))) {
      for (const key of Object.keys(node)) {
        if (key === 'content' || key === 'marks' || key === 'attrs' || key === 'type') continue;
        const value = node[key];
        if (typeof value === 'string' && /https?:\/\//i.test(value)) textParts.push(value);
      }
    }
  }

  function parsePatreonContentJson(raw) {
    const textParts = [];
    const mediaIds = [];
    if (!raw) return { textParts, mediaIds };
    let doc = raw;
    if (typeof raw === 'string') {
      try { doc = JSON.parse(raw); } catch (_) {
        const text = String(raw).trim();
        return { textParts: text ? [text] : [], mediaIds };
      }
    }
    walkPatreonContent(doc, textParts, mediaIds);
    return { textParts, mediaIds };
  }

  function patreonPlanFromAccessRule(rule, index) {
    if (!rule) return null;
    const attrs = rule.attributes || {};
    const type = String(attrs.access_rule_type || attrs.accessRuleType || '').toLowerCase();
    if (type === 'public' || rule.id === 'public') return null;
    const tier = patreonRelated(rule, 'tier', index)[0];
    if (tier && tier.id != null) {
      const tAttrs = tier.attributes || {};
      return normalizePlan({
        id: String(tier.id),
        name: tAttrs.title || tAttrs.name || `Tier ${tier.id}`,
        price: ((Number(tAttrs.amount_cents) || 0) / 100),
      });
    }
    if (type === 'patrons' || type === 'members' || type === 'all_patrons') {
      return normalizePlan({ id: PATREONS_PLAN_KEY, name: t('all_paid_patrons'), price: '' });
    }
    if (attrs.amount_cents != null) {
      const cents = Number(attrs.amount_cents) || 0;
      return normalizePlan({
        id: `cents:${cents}`,
        name: cents > 0 ? `$${ (cents / 100).toFixed(2) }+` : t('patron_content'),
        price: cents / 100,
      });
    }
    if (rule.id != null) {
      return normalizePlan({ id: String(rule.id), name: attrs.title || t('rule_n', { id: rule.id }), price: '' });
    }
    return null;
  }

  function extractPatreonPost(post, indexInput) {
    const index = indexInput || patreonResourceIndex({ data: post, included: [] });
    const attrs = post.attributes || {};
    const campaign = patreonRelated(post, 'campaign', index)[0];
    const campaignAttrs = (campaign && campaign.attributes) || {};
    const user = patreonRelated(post, 'user', index)[0];
    const userAttrs = (user && user.attributes) || {};
    const creatorId = campaignAttrs.vanity
      || campaignAttrs.name
      || userAttrs.vanity
      || '';
    const rules = patreonRelated(post, 'access_rules', index);
    const plans = [];
    const seenPlan = new Set();
    for (const rule of rules) {
      const plan = patreonPlanFromAccessRule(rule, index);
      if (!plan) {
        plans.push(null);
        continue;
      }
      if (seenPlan.has(plan.id)) continue;
      seenPlan.add(plan.id);
      plans.push(plan);
    }
    if (!plans.length) plans.push(null);
    const primaryPlan = plans.find(Boolean) || null;

    const collectionIds = collectionIdsForPost(
      post.id,
      patreonRelated(post, 'collections', index).map((item) => String(item.id)).filter(Boolean),
    );

    const meta = {
      id: String(post.id),
      title: attrs.title || '',
      postedMs: parseDate(attrs.published_at) ?? parseDate(attrs.edited_at) ?? parseDate(attrs.created_at),
      user: campaignAttrs.name || userAttrs.full_name || creatorId || '',
      fanclub: campaignAttrs.name || creatorId || '',
      fanclubId: campaign && campaign.id != null ? String(campaign.id) : '',
      tags: patreonRelated(post, 'user_defined_tags', index)
        .map((tag) => ((tag.attributes || {}).value || (tag.attributes || {}).tag || ''))
        .filter(Boolean)
        .join(' '),
      url: patreonPostUrl(creatorId, post.id, attrs),
      site: 'patreon',
      creatorId: creatorId || (campaign && campaign.id != null ? String(campaign.id) : ''),
      collectionIds,
    };
    const entry = createEntry(meta);
    {
      const uniq = new Map();
      for (const plan of plans) {
        if (!plan) {
          if (!uniq.has(FREE_PLAN_KEY)) uniq.set(FREE_PLAN_KEY, null);
          continue;
        }
        uniq.set(plan.id, plan);
      }
      entry.plans = Array.from(uniq.values());
    }

    const textParts = [];
    const push = makePusher(entry, meta);
    const base = {
      contentId: meta.id,
      contentTitle: '',
      plan: primaryPlan,
    };
    const canView = attrs.current_user_can_view !== false;

    if (!canView) {
      entry.locked.push(base);
      if (attrs.content_teaser_text) textParts.push(String(attrs.content_teaser_text));
      else if (attrs.cleaned_teaser_text) textParts.push(String(attrs.cleaned_teaser_text));
      const thumb = attrs.thumbnail_url
        || (attrs.image && (attrs.image.large_url || attrs.image.url))
        || '';
      if (thumb) {
        push({
          uid: 'cover',
          kind: 'cover',
          url: absUrl(thumb, PATREON_ORIGIN),
          ext: extFromUrl(thumb) || 'jpg',
          name: 'cover',
          plan: null,
          page: 1,
          size: 0,
        });
      }
      pushTextItem(push, meta, textParts, entry);
      return entry;
    }

    const usedMedia = new Set();
    const pushMedia = (media, prefix) => {
      if (!media || media.id == null) return;
      const id = String(media.id);
      if (usedMedia.has(id)) return;
      const url = patreonMediaUrl(media);
      if (!url) return;
      usedMedia.add(id);
      const ext = patreonMediaExt(media, url);
      push({
        ...base,
        uid: `${prefix}-${id}`,
        kind: classifyExt(ext),
        url: absUrl(url, PATREON_ORIGIN),
        ext,
        name: patreonMediaName(media, `${prefix}_${id}`),
        page: usedMedia.size,
        size: patreonMediaSize(media),
      });
    };

    // Attachments first.
    for (const media of patreonRelated(post, 'attachments_media', index)) pushMedia(media, 'attachment');

    // Explicit image / audio / video relations.
    for (const media of patreonRelated(post, 'images', index)) pushMedia(media, 'image');
    for (const media of patreonRelated(post, 'audio', index)) pushMedia(media, 'audio');
    for (const media of patreonRelated(post, 'video', index)) pushMedia(media, 'video');

    // post_file cover/main asset.
    if (attrs.post_file && attrs.post_file.url) {
      const file = attrs.post_file;
      const mediaId = file.media_id != null ? String(file.media_id) : '';
      if (!mediaId || !usedMedia.has(mediaId)) {
        if (mediaId) usedMedia.add(mediaId);
        const url = file.url;
        const ext = extFromUrl(url) || 'bin';
        push({
          ...base,
          uid: `postfile-${mediaId || usedMedia.size + 1}`,
          kind: classifyExt(ext),
          url: absUrl(url, PATREON_ORIGIN),
          ext,
          name: cleanCdnName(fileNameFromUrl(url, PATREON_ORIGIN)) || `postfile_${meta.id}`,
          page: usedMedia.size || 1,
          size: 0,
        });
      }
    }

    const parsedContent = parsePatreonContentJson(attrs.content_json_string || attrs.content);
    for (const mediaId of parsedContent.mediaIds) {
      const media = index.get(`media:${mediaId}`);
      if (media) pushMedia(media, 'content');
    }
    textParts.push(...parsedContent.textParts);

    if (attrs.embed) {
      const embed = attrs.embed;
      const embedBits = [embed.url, embed.provider, embed.subject, embed.description, embed.html]
        .filter(Boolean)
        .map(String);
      textParts.push(...embedBits);
    }
    // Some posts only expose the clickable “网盘卡片” in HTML content / teaser fields.
    for (const raw of [attrs.content, attrs.teaser_text, attrs.content_teaser_text, attrs.cleaned_teaser_text]) {
      if (!raw || typeof raw !== 'string') continue;
      if (/https?:\/\//i.test(raw) || /href=/i.test(raw)) textParts.push(String(raw));
    }

    // Remaining downloadable media relation as fallback.
    for (const media of patreonRelated(post, 'media', index)) {
      const url = patreonMediaUrl(media);
      if (!url) continue;
      // Skip pure thumbnails without download_url when already covered.
      const attrsMedia = media.attributes || {};
      if (!attrsMedia.download_url && usedMedia.has(String(media.id))) continue;
      pushMedia(media, 'media');
    }

    const cover = attrs.meta_image_url
      || attrs.thumbnail_url
      || (attrs.image && (attrs.image.large_url || attrs.image.url))
      || '';
    if (cover) {
      push({
        uid: 'cover',
        kind: 'cover',
        url: absUrl(cover, PATREON_ORIGIN),
        ext: extFromUrl(cover) || 'jpg',
        name: 'cover',
        plan: null,
        page: 1,
        size: 0,
      });
    }

    pushTextItem(push, meta, textParts, entry);
    return entry;
  }

  function targetSite(target, fallbackInput) {
    if (target && target.site) return target.site;
    return detectSite(fallbackInput || settings.target || (typeof location !== 'undefined' ? location.href : ''));
  }

  function deltaToText(comment) {
    try {
      const delta = typeof comment === 'string' ? JSON.parse(comment) : comment;
      return (delta && Array.isArray(delta.ops) ? delta.ops : [])
        .map((op) => (typeof op.insert === 'string' ? op.insert : ''))
        .join('')
        .trim();
    } catch (_) {
      return String(comment || '').trim();
    }
  }

  function fanboxPostUrl(creatorId, postId) {
    if (creatorId) return `${FANBOX_WWW}/@${creatorId}/posts/${postId}`;
    return `${FANBOX_WWW}/posts/${postId}`;
  }

  function createEntry(meta) {
    return {
      meta,
      items: [],
      locked: [],
      streamOnly: [],
      plans: [],
      cloudLinks: [],
      unresolvedLinkPosts: [],
      fetchedAt: Date.now(),
    };
  }

  function makePusher(entry, meta) {
    let index = 0;
    return (item) => {
      if (!item.url && item.kind !== 'text' && item.kind !== 'link') return;
      const postLevel = item.kind === 'cover' || item.kind === 'text' || item.kind === 'link';
      entry.items.push({
        ...item,
        post: meta,
        index: postLevel ? 0 : ++index,
        key: `${meta.id}:${item.uid}`,
      });
    };
  }

  const CLOUD_HOST_HINTS = [
    'pan.baidu.com',
    'yun.baidu.com',
    'baidu.com/s/',
    'mega.nz',
    'mega.co.nz',
    'drive.google.com',
    'docs.google.com',
    'googleapis.com/drive',
    'www.dropbox.com',
    'dropbox.com',
    'dl.dropboxusercontent.com',
    'onedrive.live.com',
    '1drv.ms',
    'sharepoint.com',
    'mediafire.com',
    'workupload.com',
    'pixeldrain.com',
    'gofile.io',
    'anonfiles.com',
    'catbox.moe',
    'litter.catbox.moe',
    'krakenfiles.com',
    'icedrive.net',
    'pcloud.com',
    'box.com',
    'terabox.com',
    '1024tera.com',
    'aliyundrive.com',
    'alipan.com',
    'quark.cn',
    'lanzou',
    '123pan.com',
    '115.com',
    'ctfile.com',
    'cloud.189.cn',
  ];

  function looksLikeCloudUrl(url) {
    const value = String(url || '').toLowerCase();
    if (!/^https?:\/\//i.test(value)) return false;
    // Preview images / static assets from cloud hosts are not share links.
    if (/\.(?:png|jpe?g|gif|webp|svg|ico|bmp|avif|css|js|map|woff2?|ttf|eot)(?:$|[?#])/i.test(value)) return false;
    if (/\/rich-folder(?:\.png)?(?:$|[?#])/i.test(value)) return false;
    // Wrapper cards are resolved later; still treat them as harvestable link targets.
    if (!CLOUD_HOST_HINTS.some((hint) => value.includes(hint))) return false;
    // MEGA share links should be file/folder/embed (or legacy hash forms), not site assets.
    if (value.includes('mega.nz') || value.includes('mega.co.nz')) {
      return /\/(?:file|folder|embed)\/[\w-]+/i.test(value)
        || /[?#].*!(?:[\w-]+)/i.test(value)
        || /[/#](?:#!|#f!)/i.test(value);
    }
    return true;
  }

  function cloudProviderLabel(url) {
    const value = String(url || '').toLowerCase();
    if (value.includes('baidu.com')) return t('baidu');
    if (value.includes('mega.nz') || value.includes('mega.co.nz')) return 'MEGA';
    if (value.includes('drive.google.com') || value.includes('docs.google.com') || value.includes('googleapis.com/drive')) return 'Google Drive';
    if (value.includes('dropbox.com') || value.includes('dropboxusercontent.com')) return 'Dropbox';
    if (value.includes('onedrive.live.com') || value.includes('1drv.ms') || value.includes('sharepoint.com')) return 'OneDrive';
    if (value.includes('mediafire.com')) return 'MediaFire';
    if (value.includes('aliyundrive.com') || value.includes('alipan.com')) return t('aliyun');
    if (value.includes('lanzou')) return t('lanzou');
    if (value.includes('123pan.com')) return t('pan123');
    if (value.includes('115.com')) return t('pan115');
    if (value.includes('ctfile.com')) return t('ctfile');
    if (value.includes('cloud.189.cn')) return t('cloud189');
    if (value.includes('terabox.com') || value.includes('1024tera.com')) return 'Terabox';
    if (value.includes('gofile.io')) return 'Gofile';
    if (value.includes('pixeldrain.com')) return 'Pixeldrain';
    try {
      return new URL(url).hostname.replace(/^www\./i, '') || t('cloud_generic');
    } catch (_) {
      return t('cloud_generic');
    }
  }

  function decodeHtmlEntities(value) {
    return String(value || '')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>');
  }

  function extractUrlsFromText(text) {
    const source = decodeHtmlEntities(text);
    const found = [];
    const seen = new Set();
    const re = /https?:\/\/[^\s<>"'`\]\)}，。；；、】》』」）]+/gi;
    let match;
    while ((match = re.exec(source))) {
      let url = match[0].replace(/[)\],.;:!?，。；：！？]+$/g, '');
      if (!url || seen.has(url)) continue;
      seen.add(url);
      found.push(url);
    }
    return found;
  }

  function extractCodeNear(text, url, index) {
    const source = String(text || '');
    const at = index == null ? source.indexOf(url) : index;
    const start = Math.max(0, at - 80);
    const end = Math.min(source.length, at + String(url).length + 120);
    const windowText = source.slice(start, end);
    const patterns = [
      /(?:提取码|密碼|密码|アクセスコード|pass(?:word)?|pwd|code)[:：\s]*([A-Za-z0-9]{3,8})/i,
      /\b(?:pwd|pass)=([A-Za-z0-9]{3,8})\b/i,
    ];
    for (const pattern of patterns) {
      const match = windowText.match(pattern);
      if (match && match[1]) return match[1];
    }
    return '';
  }

  function collectCloudLinks(textParts) {
    const blobs = (Array.isArray(textParts) ? textParts : [textParts])
      .map((part) => String(part || '').trim())
      .filter(Boolean);
    if (!blobs.length) return [];

    const links = [];
    const seen = new Set();
    for (const blob of blobs) {
      for (const url of extractUrlsFromText(blob)) {
        if (!looksLikeCloudUrl(url) || seen.has(url)) continue;
        seen.add(url);
        const idx = blob.indexOf(url);
        links.push({
          url,
          provider: cloudProviderLabel(url),
          code: extractCodeNear(blob, url, idx),
        });
      }
    }
    return links;
  }

  function noteUnresolvedLinkPost(entry, reason) {
    if (!entry || !entry.meta || !entry.meta.url) return;
    const url = String(entry.meta.url);
    if (entry.unresolvedLinkPosts.some((item) => item.url === url)) return;
    entry.unresolvedLinkPosts.push({
      id: entry.meta.id,
      title: entry.meta.title || '',
      url,
      reason: reason || t('unresolved_failed'),
    });
  }

  function recordCloudLinks(entry, textParts) {
    if (!entry) return 0;
    const links = collectCloudLinks(textParts);
    if (!links.length) return 0;
    const seen = new Set(entry.cloudLinks.map((item) => item.url));
    for (const link of links) {
      if (seen.has(link.url)) continue;
      seen.add(link.url);
      entry.cloudLinks.push(link);
    }
    return links.length;
  }

  function pushTextItem(push, meta, textParts, entry) {
    if (entry) recordCloudLinks(entry, textParts);
    if (!textParts.length) return;
    const header = [
      meta.title,
      meta.url,
      `作者：${meta.user}`,
      `投稿日期：${formatDate(meta.postedMs, 'YYYY-MM-DD HH:mm')}`,
      meta.tags ? `标签：${meta.tags}` : '',
    ].filter(Boolean).join('\n');
    push({
      uid: 'text',
      kind: 'text',
      url: '',
      text: `${header}\n\n${textParts.join('\n\n')}\n`,
      ext: 'txt',
      name: 'post',
      plan: null,
      page: 1,
      size: 0,
    });
  }

  function buildAggregateLinkItem(entries, settings) {
    const links = [];
    const unresolved = [];
    const seenLink = new Set();
    const seenPost = new Set();

    for (const entry of entries) {
      for (const link of entry.cloudLinks || []) {
        const key = `${entry.meta.id}|${link.url}`;
        if (seenLink.has(key)) continue;
        seenLink.add(key);
        links.push({
          postId: entry.meta.id,
          title: entry.meta.title || '',
          postUrl: entry.meta.url || '',
          provider: link.provider,
          url: link.url,
          code: link.code || '',
        });
      }
      for (const item of entry.unresolvedLinkPosts || []) {
        if (seenPost.has(item.url)) continue;
        seenPost.add(item.url);
        unresolved.push(item);
      }
    }

    if (!links.length && !unresolved.length) return null;
    const linkOwner = entries && entries[0] && entries[0].meta;

    const lines = [IS_EN ? '# FanLoot link summary' : '# FanLoot 链接汇总', ''];
    if (links.length) {
      lines.push(`## 已提取链接（${links.length}）`, '');
      links.forEach((link, index) => {
        lines.push(`${index + 1}. ${link.title || link.postId}`);
        if (link.postUrl) lines.push(`投稿：${link.postUrl}`);
        lines.push(`来源：${link.provider}`);
        lines.push(`链接：${link.url}`);
        if (link.code) lines.push(`提取码：${link.code}`);
        lines.push('');
      });
    } else {
      lines.push('## 已提取链接', '', '（无）', '');
    }

    lines.push(`## 无法提取链接的投稿（${unresolved.length}）`, '');
    const unresolvedSites = new Set(
      (entries || [])
        .filter((entry) => (entry.unresolvedLinkPosts || []).length)
        .map((entry) => entry.meta && entry.meta.site)
        .filter(Boolean),
    );
    lines.push('说明：下列投稿的链接未能完整提取，请打开原帖核对。');
    lines.push('');
    if (unresolved.length) {
      unresolved.forEach((item, index) => {
        lines.push(`${index + 1}. ${item.title || item.id}`);
        lines.push(`投稿：${item.url}`);
        lines.push(`${IS_EN ? 'Reason' : '原因'}：${item.reason || t('unresolved_failed')}`);
        lines.push('');
      });
    } else {
      lines.push('（无）', '');
    }

    const stamp = formatDate(Date.now(), 'YYYYMMDD_HHmm');
    return {
      uid: 'links-aggregate',
      kind: 'link',
      url: '',
      text: `${lines.join('\n')}\n`,
      ext: 'txt',
      name: `FanLoot_links_${stamp}`,
      plan: null,
      page: 1,
      size: 0,
      post: linkOwner ? { ...linkOwner, id: linkOwner.id, title: linkOwner.title || '链接汇总' } : {
        id: 'links', title: '链接汇总', postedMs: Date.now(), user: 'FanLoot', fanclub: 'FanLoot', fanclubId: '', tags: '', url: '', site: PAGE_SITE, creatorId: '',
      },
      index: 0,
      key: `links:aggregate:${stamp}`,
      linkCount: links.length,
      unresolvedCount: unresolved.length,
    };
  }

  function buildPostLinkItem(entry) {
    const item = buildAggregateLinkItem([entry], settings);
    if (!item) return null;
    item.uid = `links:${entry.meta.id}`;
    item.key = `links:${entry.meta.id}`;
    item.name = 'links';
    item.index = 0;
    item.post = entry.meta;
    return item;
  }

  function extractFantiaPost(post) {
    const fanclub = post.fanclub || {};
    const meta = {
      id: String(post.id),
      title: post.title || '',
      postedMs: parseDate(post.posted_at) ?? parseDate(post.converted_at),
      user: fanclub.creator_name || (fanclub.user && fanclub.user.name) || fanclub.name || '',
      fanclub: fanclub.name || fanclub.fanclub_name || '',
      fanclubId: fanclub.id == null ? '' : String(fanclub.id),
      tags: (post.tags || []).map((tag) => (typeof tag === 'string' ? tag : tag.name)).filter(Boolean).join(' '),
      url: `${FANTIA_ORIGIN}/posts/${post.id}`,
      site: 'fantia',
      creatorId: '',
    };
    const entry = createEntry(meta);
    const textParts = [];
    const push = makePusher(entry, meta);

    if (post.comment) textParts.push(String(post.comment).trim());

    for (const content of Array.isArray(post.post_contents) ? post.post_contents : []) {
      const plan = normalizePlan(content.plan);
      const base = {
        contentId: content.id == null ? '' : String(content.id),
        contentTitle: content.title || '',
        plan,
      };
      entry.plans.push(plan);

      if (content.visible_status && content.visible_status !== 'visible') {
        entry.locked.push(base);
        continue;
      }

      const sectionTitle = `${content.title || t('untitled')}${plan ? ` [${plan.name}]` : ''}`;
      if (content.category === 'photo_gallery') {
        (content.post_content_photos || []).forEach((photo, i) => {
          const urls = photo.url || {};
          const url = urls.original || urls.main || urls.large || '';
          push({
            ...base,
            uid: `photo-${photo.id ?? `${content.id}-${i}`}`,
            kind: 'image',
            url: absUrl(url, FANTIA_ORIGIN),
            ext: extFromUrl(url, FANTIA_ORIGIN) || 'jpg',
            name: cleanCdnName(fileNameFromUrl(url, FANTIA_ORIGIN)) || `${content.id}_${i + 1}`,
            page: i + 1,
            size: 0,
          });
        });
        if (content.comment) textParts.push(`--- ${sectionTitle} ---\n${content.comment}`);
      } else if (content.category === 'file') {
        if (!content.download_uri) {
          if (content.hls_uri) entry.streamOnly.push(base);
          continue;
        }
        const ext = extFromName(content.filename) || extFromUrl(content.download_uri, FANTIA_ORIGIN) || 'bin';
        push({
          ...base,
          uid: `file-${content.id}`,
          kind: classifyExt(ext),
          url: absUrl(content.download_uri, FANTIA_ORIGIN),
          ext,
          name: baseName(content.filename) || `file_${content.id}`,
          page: 1,
          size: Number(content.file_size) || 0,
        });
        if (content.comment) textParts.push(`--- ${sectionTitle} ---\n${content.comment}`);
      } else if (content.category === 'blog') {
        let delta = null;
        try {
          delta = typeof content.comment === 'string' ? JSON.parse(content.comment) : content.comment;
        } catch (_) { /* old or malformed blog content */ }
        let page = 0;
        for (const op of delta && Array.isArray(delta.ops) ? delta.ops : []) {
          const image = op && op.insert && op.insert.fantiaImage;
          if (!image) continue;
          const url = image.original_url || image.url;
          const extSource = image.url || image.original_url;
          page += 1;
          push({
            ...base,
            uid: `blog-${image.id ?? `${content.id}-${page}`}`,
            kind: 'image',
            url: absUrl(url, FANTIA_ORIGIN),
            ext: extFromUrl(extSource, FANTIA_ORIGIN) || 'jpg',
            name: cleanCdnName(fileNameFromUrl(image.url, FANTIA_ORIGIN)) || `blog_${image.id || page}`,
            page,
            size: 0,
          });
        }
        const text = deltaToText(content.comment);
        if (text) textParts.push(`--- ${sectionTitle} ---\n${text}`);
      } else if (content.comment) {
        textParts.push(`--- ${sectionTitle} ---\n${content.comment}`);
      }
    }

    const thumb = post.thumb && (post.thumb.original || post.thumb.main || post.thumb.large);
    if (thumb) {
      push({
        uid: 'cover',
        kind: 'cover',
        url: absUrl(thumb, FANTIA_ORIGIN),
        ext: extFromUrl(thumb, FANTIA_ORIGIN) || 'jpg',
        name: 'cover',
        plan: null,
        page: 1,
        size: 0,
      });
    }

    pushTextItem(push, meta, textParts, entry);
    return entry;
  }

  function extractFanboxImage(image, base, push, page, prefix) {
    if (!image) return page;
    const url = image.originalUrl || image.url || image.thumbnailUrl || '';
    if (!url) return page;
    const next = page + 1;
    const ext = extFromName(image.extension) || extFromUrl(url) || 'jpg';
    push({
      ...base,
      uid: `${prefix}-${image.id || next}`,
      kind: 'image',
      url: absUrl(url),
      ext,
      name: cleanCdnName(fileNameFromUrl(url)) || `${prefix}_${image.id || next}`,
      page: next,
      size: 0,
    });
    return next;
  }

  function extractFanboxFile(file, base, push, page, prefix) {
    if (!file) return page;
    const url = file.url || file.downloadUrl || '';
    if (!url) return page;
    const next = page + 1;
    const ext = extFromName(file.extension) || extFromName(file.name) || extFromUrl(url) || 'bin';
    push({
      ...base,
      uid: `${prefix}-${file.id || next}`,
      kind: classifyExt(ext),
      url: absUrl(url),
      ext,
      name: baseName(file.name) || cleanCdnName(fileNameFromUrl(url)) || `${prefix}_${file.id || next}`,
      page: next,
      size: Number(file.size) || 0,
    });
    return next;
  }

  function extractFanboxArticle(body, base, push, textParts, entry) {
    if (!body) return;
    const blocks = Array.isArray(body.blocks) ? body.blocks : (Array.isArray(body) ? body : []);
    const imageMap = body.imageMap || {};
    const fileMap = body.fileMap || {};
    const urlEmbedMap = body.urlEmbedMap || {};
    const embedMap = body.embedMap || {};
    let page = 0;
    const lines = [];

    for (const block of blocks) {
      if (!block || typeof block !== 'object') continue;
      const type = block.type || '';
      if (type === 'p' || type === 'text' || type === 'header') {
        const text = String(block.text || '').trim();
        if (text) lines.push(text);
      } else if (type === 'image') {
        page = extractFanboxImage(imageMap[block.imageId] || block, base, push, page, 'article-image');
      } else if (type === 'file') {
        page = extractFanboxFile(fileMap[block.fileId] || block, base, push, page, 'article-file');
      } else if (type === 'url_embed' || type === 'urlEmbed') {
        const embed = urlEmbedMap[block.urlEmbedId] || block;
        if (embed) {
          const candidates = [
            embed.url,
            embed.host && /^https?:/i.test(embed.host) ? embed.host : '',
            embed.html,
          ].filter(Boolean);
          let added = false;
          const found = [];
          const seen = new Set();
          for (const candidate of candidates) {
            for (const url of extractUrlsFromText(candidate)) {
              const cleaned = decodeHtmlEntities(url).trim();
              if (!cleaned || seen.has(cleaned)) continue;
              seen.add(cleaned);
              found.push(cleaned);
            }
          }
          const clouds = found.filter((url) => looksLikeCloudUrl(url) && !isIframelyUrl(url));
          const wraps = found.filter((url) => isIframelyUrl(url));
          if (clouds.length) {
            lines.push(...clouds);
            added = true;
          } else if (wraps.length) {
            // API often only keeps iframely wrappers; resolve them later / via page DOM.
            lines.push(...wraps);
            noteUnresolvedLinkPost(entry, t('unresolved_pending'));
            added = true;
          }
          if (!added) {
            noteUnresolvedLinkPost(entry, t('unresolved_failed'));
            if (embed.host) lines.push(String(embed.host));
          }
        }
      } else if (type === 'embed') {
        const embed = embedMap[block.embedId] || block;
        if (embed) {
          const label = [embed.serviceProvider || embed.provider, embed.id || embed.contentId || ''].filter(Boolean).join(':');
          if (label) {
            entryStreamNote(lines, label);
          }
        }
      }
    }

    if (lines.length) textParts.push(lines.join('\n'));
  }

  function entryStreamNote(lines, label) {
    lines.push(`[外部嵌入] ${label}`);
  }

  function extractFanboxPost(post) {
    const user = post.user || {};
    const creatorId = post.creatorId || '';
    const plan = feePlan(post.feeRequired);
    const meta = {
      id: String(post.id),
      title: post.title || '',
      postedMs: parseDate(post.publishedDatetime) ?? parseDate(post.updatedDatetime),
      user: user.name || creatorId || '',
      fanclub: creatorId || user.name || '',
      fanclubId: creatorId || (user.userId == null ? '' : String(user.userId)),
      tags: (post.tags || []).map((tag) => (typeof tag === 'string' ? tag : tag.name)).filter(Boolean).join(' '),
      url: fanboxPostUrl(creatorId, post.id),
      site: 'fanbox',
      creatorId,
    };
    const entry = createEntry(meta);
    const textParts = [];
    const push = makePusher(entry, meta);
    const base = {
      contentId: meta.id,
      contentTitle: '',
      plan,
    };
    if (plan) entry.plans.push(plan);
    else entry.plans.push(null);

    if (post.isRestricted) {
      entry.locked.push(base);
      const cover = (post.cover && (post.cover.url || post.cover.originalUrl)) || post.coverImageUrl || '';
      if (cover) {
        push({
          uid: 'cover',
          kind: 'cover',
          url: absUrl(cover),
          ext: extFromUrl(cover) || 'jpg',
          name: 'cover',
          plan: null,
          page: 1,
          size: 0,
        });
      }
      if (post.excerpt) textParts.push(String(post.excerpt));
      pushTextItem(push, meta, textParts, entry);
      return entry;
    }

    const body = post.body || {};
    const type = String(post.type || '').toLowerCase();

    if (type === 'image') {
      let page = 0;
      for (const image of body.images || []) page = extractFanboxImage(image, base, push, page, 'image');
      if (body.text) textParts.push(String(body.text).trim());
    } else if (type === 'file') {
      let page = 0;
      for (const file of body.files || []) page = extractFanboxFile(file, base, push, page, 'file');
      if (body.text) textParts.push(String(body.text).trim());
    } else if (type === 'article') {
      extractFanboxArticle(body, base, push, textParts, entry);
    } else if (type === 'text' || type === 'entry') {
      if (body.text) textParts.push(String(body.text).trim());
      else if (typeof body === 'string') textParts.push(body.trim());
    } else if (type === 'video') {
      if (body && body.video) {
        const video = body.video;
        if (video.url || video.downloadUrl) {
          extractFanboxFile({
            id: video.id || 'video',
            url: video.url || video.downloadUrl,
            name: video.name || video.id || 'video',
            extension: video.extension || extFromUrl(video.url || video.downloadUrl) || 'mp4',
            size: video.size || 0,
          }, base, push, 0, 'video');
        } else {
          entry.streamOnly.push({
            ...base,
            contentTitle: [video.serviceProvider || video.provider, video.videoId || video.id].filter(Boolean).join(' '),
          });
          if (video.serviceProvider || video.provider) {
            textParts.push(`[外部视频] ${video.serviceProvider || video.provider}:${video.videoId || video.id || ''}`);
          }
        }
      }
      // Some "video" posts are actually downloadable files hosted on downloads.fanbox.cc
      for (const file of body.files || []) extractFanboxFile(file, base, push, entry.items.filter((item) => item.kind !== 'cover' && item.kind !== 'text').length, 'video-file');
      if (body.text) textParts.push(String(body.text).trim());
    } else {
      // Unknown / mixed payload: best-effort harvest.
      let page = 0;
      for (const image of body.images || []) page = extractFanboxImage(image, base, push, page, 'image');
      for (const file of body.files || []) page = extractFanboxFile(file, base, push, page, 'file');
      if (body.blocks || body.imageMap || body.fileMap) extractFanboxArticle(body, base, push, textParts, entry);
      if (body.text) textParts.push(String(body.text).trim());
    }

    const cover = (post.cover && (post.cover.url || post.cover.originalUrl)) || post.coverImageUrl || '';
    if (cover) {
      push({
        uid: 'cover',
        kind: 'cover',
        url: absUrl(cover),
        ext: extFromUrl(cover) || 'jpg',
        name: 'cover',
        plan: null,
        page: 1,
        size: 0,
      });
    }

    pushTextItem(push, meta, textParts, entry);
    return entry;
  }

  function extractPost(post, site, index) {
    const resolved = site || (post && post.creatorId ? 'fanbox' : (post && post.type === 'post' ? 'patreon' : 'fantia'));
    if (resolved === 'pawchive') return extractPawchivePost(post, index || {});
    if (resolved === 'fanbox') return extractFanboxPost(post);
    if (resolved === 'patreon') return extractPatreonPost(post, index);
    return extractFantiaPost(post);
  }

  function filterEntries(entries, settings) {
    const ignoreDate = settings.scope === 'post';
    const from = (!ignoreDate && settings.dateFrom) ? dateInputToMs(settings.dateFrom, false) : null;
    const to = (!ignoreDate && settings.dateTo) ? dateInputToMs(settings.dateTo, true) : null;
    const include = splitWords(settings.keyword);
    const exclude = splitWords(settings.excludeKeyword);
    const excludedPlans = new Set((settings.excludedPlans || []).map(String));
    const excludedCollections = new Set((settings.excludedCollections || []).map(String));
    const allowPlan = (plan) => !excludedPlans.has(plan ? plan.id : FREE_PLAN_KEY);
    const allowCollections = (collectionIds) => {
      const ids = Array.isArray(collectionIds) ? collectionIds.map(String) : [];
      if (!ids.length) return !excludedCollections.has(COLLECTION_NONE_KEY);
      return ids.some((id) => !excludedCollections.has(id));
    };
    const result = {
      items: [],
      posts: 0,
      matchedPosts: 0,
      locked: 0,
      streamOnly: 0,
      linkCount: 0,
      unresolvedLinkPosts: 0,
      matchedEntries: [],
    };

    for (const entry of entries) {
      const meta = entry.meta;
      if (!ignoreDate) {
        if (from != null && (meta.postedMs == null || meta.postedMs < from)) continue;
        if (to != null && (meta.postedMs == null || meta.postedMs > to)) continue;
      }
      const haystack = `${meta.title} ${meta.tags}`.toLowerCase();
      if (include.length && !include.some((word) => haystack.includes(word))) continue;
      if (exclude.some((word) => haystack.includes(word))) continue;
      if (entry.plans.length && !entry.plans.some(allowPlan)) continue;
      if (!allowCollections(meta.collectionIds || [])) continue;

      result.matchedPosts += 1;
      result.matchedEntries.push(entry);
      let count = 0;
      for (const item of entry.items) {
        if (item.kind === 'link') continue;
        if (!settings.types[item.kind]) continue;
        if (item.kind !== 'cover' && item.kind !== 'text' && !allowPlan(item.plan)) continue;
        result.items.push(item);
        count += 1;
      }
      result.locked += entry.locked.filter((content) => allowPlan(content.plan)).length;
      result.streamOnly += entry.streamOnly.filter((content) => allowPlan(content.plan)).length;
      if (settings.types.link) {
        const linkItem = buildPostLinkItem(entry);
        if (linkItem) {
          result.items.push(linkItem);
          result.linkCount += linkItem.linkCount || 0;
          result.unresolvedLinkPosts += linkItem.unresolvedCount || 0;
          count += 1;
        }
      }
      if (count) result.posts += 1;
    }

    return result;
  }

  function parsePostCards(doc) {
    const cards = [];
    const anchors = doc.querySelectorAll('.module.post a.link-block[href*="/posts/"], .post a.link-block[href*="/posts/"]');
    for (const anchor of anchors) {
      const match = String(anchor.getAttribute('href') || '').match(/\/posts\/(\d+)/);
      if (!match) continue;
      const card = anchor.closest('.module.post, .post') || anchor.parentElement;
      const dateNode = card && card.querySelector('.post-date .mr-5, .post-date span, .post-date');
      cards.push({
        id: match[1],
        title: (card && card.querySelector('.post-title') && card.querySelector('.post-title').textContent.trim()) || anchor.getAttribute('title') || '',
        updatedMs: listDateToMs(dateNode && dateNode.textContent),
      });
    }
    return cards;
  }

  if (TEST_HOOK) {
    Object.assign(TEST_HOOK, {
      buildPath,
      dateInputToMs,
      extractPost,
      extractPawchivePost,
      filterEntries,
      formatDate,
      listDateToMs,
      parseTarget,
      parsePatreonTarget,
      parsePawchiveTarget,
      parsePawchiveListCards,
      patreonResourceIndex,
      patreonRelated,
      parsePatreonPage,
      detectSite,
      sanitizeSegment,
      collectCloudLinks,
      looksLikeCloudUrl,
      extractCanonicalOrCloudFromHtml,
    });
    return;
  }

  // ---------- Runtime state ----------

  let settings = loadSettings();
  const state = {
    history: new Set(gmGet(HISTORY_KEY, []) || []),
    posts: new Map(),
    order: [],
    plans: new Map(),
    plansFor: '',
    collections: new Map(),
    collectionsFor: '',
    collectionPostMap: new Map(),
    fanclub: null,
    unlockedPlanIds: null,
    planAutoKey: '',
    planAutoTried: '',
    planManual: false,
    collectionManual: false,
    filtered: { items: [], posts: 0, matchedPosts: 0, locked: 0, streamOnly: 0 },
    crawling: false,
    crawlProgress: { done: 0, total: 0 },
    crawlAbort: null,
    crawlDiagnostic: null,
    csrfToken: '',
    pawPostHints: new Map(),
    dl: null,
  };
  let ui = null;
  let saveTimer = 0;
  let historyTimer = 0;
  let targetTimer = 0;
  let previewTimer = 0;
  let progressFrame = 0;
  let progressTimer = 0;

  function saveSettings() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => gmSet(SETTINGS_KEY, settings), 250);
  }

  function saveHistory() {
    clearTimeout(historyTimer);
    historyTimer = setTimeout(() => gmSet(HISTORY_KEY, Array.from(state.history)), 500);
  }

  // ---------- Site requests ----------

  function patreonQuery(params) {
    const search = new URLSearchParams();
    Object.entries(params || {}).forEach(([key, value]) => {
      if (value == null || value === '') return;
      if (Array.isArray(value)) {
        value.forEach((item) => {
          if (item == null || item === '') return;
          search.append(key, String(item));
        });
        return;
      }
      if (typeof value === 'boolean') search.set(key, value ? 'true' : 'false');
      else search.set(key, String(value));
    });
    const query = search.toString();
    return query ? `?${query}` : '';
  }

  function getPatreonCsrf() {
    const match = String(document.cookie || '').match(/(?:^|;\s*)csrftoken=([^;]+)/i);
    return match ? decodeURIComponent(match[1]) : '';
  }

  async function requestPatreon(pathOrUrl, options = {}, attempt = 1) {
    const json = options.json !== false;
    const url = /^https?:/i.test(pathOrUrl)
      ? pathOrUrl
      : `${PATREON_ORIGIN}/${String(pathOrUrl).replace(/^\//, '')}`;
    const headers = {
      Accept: json ? 'application/vnd.api+json, application/json, text/plain, */*' : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    };
    if (options.method && String(options.method).toUpperCase() !== 'GET') {
      headers['Content-Type'] = 'application/vnd.api+json';
    }
    const csrf = getPatreonCsrf();
    if (csrf) headers['x-csrf-token'] = csrf;
    let response;
    try {
      response = await fetch(url, {
        credentials: 'include',
        headers,
        signal: options.signal,
      });
    } catch (error) {
      if (options.signal && options.signal.aborted) throw error;
      if (attempt < 4) {
        await sleepAbortable(1500 * attempt, options.signal);
        return requestPatreon(pathOrUrl, options, attempt + 1);
      }
      throw error;
    }

    if ((response.status === 429 || response.status >= 500) && attempt < 4) {
      recordRequestRetry(options.signal, 'patreon', response.status, attempt);
      log(t('msg_busy_http_site', { site: 'Patreon', status: response.status, seconds: 4 * attempt }), 'warn');
      await sleepAbortable(4000 * attempt, options.signal);
      return requestPatreon(pathOrUrl, options, attempt + 1);
    }
    if (!response.ok) {
      const label = /^https?:/i.test(pathOrUrl)
        ? pathOrUrl.replace(/^https?:\/\/[^/]+\/?/, '')
        : String(pathOrUrl);
      throw new Error(`HTTP ${response.status} (${label})`);
    }
    return json ? response.json() : response.text();
  }

  function patreonCampaignFromIndex(index) {
    for (const resource of index.values()) {
      if (resource && resource.type === 'campaign') return resource;
    }
    return null;
  }

  function patreonCreatorSlug(campaign, fallback = '') {
    const attrs = (campaign && campaign.attributes) || {};
    const url = String(attrs.url || '');
    const fromUrl = url.match(/patreon\.com\/(?:c(?:w)?\/)?([^/?#]+)/i);
    return attrs.vanity
      || (fromUrl && fromUrl[1] && !['user', 'posts', 'login', 'home'].includes(fromUrl[1].toLowerCase()) ? fromUrl[1] : '')
      || attrs.name
      || fallback
      || '';
  }

  function rememberPatreonCollection(collection) {
    if (!collection || collection.id == null) return null;
    const attrs = collection.attributes || {};
    const id = String(collection.id);
    const postIds = Array.isArray(attrs.post_ids)
      ? attrs.post_ids.map(String)
      : ((state.collections.get(id) && state.collections.get(id).postIds) || []);
    const item = {
      id,
      title: attrs.title || t('collection_n', { id }),
      url: attrs.url || `${PATREON_ORIGIN}/collection/${id}`,
      postIds,
      numPosts: Number(attrs.num_posts != null ? attrs.num_posts : postIds.length) || postIds.length,
    };
    state.collections.set(id, item);
    for (const postId of postIds) {
      const key = String(postId);
      const set = state.collectionPostMap.get(key) || new Set();
      set.add(id);
      state.collectionPostMap.set(key, set);
    }
    return item;
  }

  function collectionIdsForPost(postId, extraIds) {
    const ids = new Set((extraIds || []).map(String).filter(Boolean));
    const mapped = state.collectionPostMap.get(String(postId));
    if (mapped) mapped.forEach((id) => ids.add(String(id)));
    return Array.from(ids);
  }

  function attachPatreonCollections(entry) {
    if (!entry || !entry.meta) return entry;
    entry.meta.collectionIds = collectionIdsForPost(entry.meta.id, entry.meta.collectionIds || []);
    return entry;
  }

  const PATREON_POST_INCLUDE = [
    'campaign',
    'access_rules',
    'access_rules.tier.null',
    'attachments_media',
    'audio',
    'audio_preview.null',
    'images',
    'media',
    'user',
    'user_defined_tags',
    'video.null',
    'collections',
    'content_unlock_options.product_variant.null',
    'content_unlock_options.reward.null',
  ].join(',');

  const PATREON_POST_FIELDS = [
    'content_json_string',
    'content',
    'content_teaser_text',
    'cleaned_teaser_text',
    'created_at',
    'edited_at',
    'published_at',
    'current_user_can_view',
    'embed',
    'image',
    'is_paid',
    'meta_image_url',
    'min_cents_pledged_to_view',
    'patreon_url',
    'post_file',
    'post_type',
    'teaser_text_json_string',
    'thumbnail',
    'thumbnail_url',
    'title',
    'url',
    'was_posted_by_campaign_owner',
  ].join(',');

  function buildPatreonPostsUrl(campaignId, cursor) {
    const params = {
      include: PATREON_POST_INCLUDE,
      'fields[campaign]': 'currency,name,url,avatar_photo_url,is_nsfw,patron_count,vanity,creation_name',
      'fields[post]': PATREON_POST_FIELDS,
      'fields[post_tag]': 'tag_type,value',
      'fields[user]': 'image_url,full_name,url,vanity',
      'fields[access_rule]': 'access_rule_type,amount_cents',
      'fields[media]': 'id,image_urls,display,download_url,metadata,file_name,state,size_bytes',
      'fields[reward]': 'amount_cents,title,description,is_free_tier,patron_amount_cents,published',
      'fields[collection]': 'title,url,post_ids,num_posts',
      'filter[campaign_id]': String(campaignId),
      'filter[contains_exclusive_posts]': true,
      'filter[is_draft]': false,
      sort: '-published_at',
      'json-api-use-default-includes': false,
      'json-api-version': '1.0',
    };
    if (cursor) params['page[cursor]'] = cursor;
    return `/api/posts${patreonQuery(params)}`;
  }

  async function fetchPatreonPageResources(pathOrUrl, signal) {
    const html = await requestPatreon(pathOrUrl, { json: false, signal });
    return parsePatreonPage(html);
  }

  async function resolvePatreonCampaign(target, signal) {
    if (!target) throw new Error('缺少 Patreon 目标');
    if (state.fanclub && state.fanclub.site === 'patreon' && state.fanclub.id) {
      const sameCampaign = target.campaignId && String(target.campaignId) === String(state.fanclub.id);
      const sameCreator = target.creatorId && String(target.creatorId) === String(state.fanclub.user || state.fanclub.creatorId || '');
      if (sameCampaign || sameCreator) return state.fanclub;
    }

    const finish = (campaign, extra = {}) => {
      if (!campaign || campaign.id == null) throw new Error('无法识别 Patreon 作者');
      const slug = patreonCreatorSlug(campaign, extra.creatorId || target.creatorId || '');
      const attrs = campaign.attributes || {};
      state.fanclub = {
        id: String(campaign.id),
        name: attrs.name || slug || String(campaign.id),
        user: slug || attrs.name || String(campaign.id),
        creatorId: slug || '',
        site: 'patreon',
        currency: attrs.currency || 'USD',
        ...extra,
      };
      return state.fanclub;
    };

    if (target.campaignId) {
      try {
        const data = await requestPatreon(`/api/campaigns/${target.campaignId}${patreonQuery({
          include: 'creator,rewards',
          'fields[campaign]': 'name,url,vanity,currency,avatar_photo_url,patron_count,is_nsfw,creation_name',
          'fields[reward]': 'amount_cents,title,is_free_tier,patron_amount_cents,published',
          'fields[user]': 'full_name,url,vanity',
          'json-api-version': '1.0',
        })}`, { signal });
        const index = patreonResourceIndex(data);
        registerPatreonRewardsFromIndex(index);
        return finish(data.data, { creatorId: target.creatorId || '' });
      } catch (error) {
        if (signal && signal.aborted) throw error;
        if (state.fanclub && String(state.fanclub.id) === String(target.campaignId)) return state.fanclub;
        throw error;
      }
    }

    if (target.collectionId) {
      try {
        const data = await requestPatreon(`/api/collection/${target.collectionId}${patreonQuery({
          include: 'campaign,cover_media',
          'fields[collection]': 'title,url,post_ids,num_posts,description',
          'fields[campaign]': 'name,url,vanity,currency,avatar_photo_url',
          'json-api-version': '1.0',
        })}`, { signal });
        const index = patreonResourceIndex(data);
        rememberPatreonCollection(data.data);
        const campaign = patreonRelated(data.data, 'campaign', index)[0] || patreonCampaignFromIndex(index);
        if (campaign) return finish(campaign, { collectionId: String(target.collectionId) });
      } catch (error) {
        if (signal && signal.aborted) throw error;
        log(`合集接口读取失败，改解析合集页：${error.message}`, 'warn');
      }
      const page = await fetchPatreonPageResources(`/collection/${target.collectionId}`, signal);
      const index = patreonResourceIndex(page);
      const collection = index.get(`collection:${target.collectionId}`) || Array.from(index.values()).find((row) => row.type === 'collection');
      if (collection) rememberPatreonCollection(collection);
      const campaign = patreonCampaignFromIndex(index);
      return finish(campaign, { collectionId: String(target.collectionId) });
    }

    if (target.postId) {
      const { entry } = await getPostEntry(target.postId, signal, 'patreon');
      if (!entry.meta.fanclubId) throw new Error('无法从投稿中识别 Patreon 作者');
      state.fanclub = {
        id: String(entry.meta.fanclubId),
        name: entry.meta.fanclub || entry.meta.user || entry.meta.creatorId || entry.meta.fanclubId,
        user: entry.meta.creatorId || entry.meta.user || entry.meta.fanclubId,
        creatorId: entry.meta.creatorId || '',
        site: 'patreon',
      };
      return state.fanclub;
    }

    const tryPages = [];
    if (target.userId) tryPages.push(`/user?u=${encodeURIComponent(target.userId)}`);
    if (target.creatorId) {
      tryPages.push(`/${target.creatorId}`);
      tryPages.push(`/cw/${target.creatorId}`);
      tryPages.push(`/c/${target.creatorId}`);
      tryPages.push(`/cw/${target.creatorId}/posts`);
      tryPages.push(`/c/${target.creatorId}/posts`);
    }

    // Prefer JSON API vanity lookup when possible.
    if (target.creatorId) {
      try {
        const data = await requestPatreon(`/api/campaigns${patreonQuery({
          'filter[vanity]': target.creatorId,
          'fields[campaign]': 'name,url,vanity,currency,avatar_photo_url,patron_count,is_nsfw,creation_name',
          'json-api-version': '1.0',
        })}`, { signal });
        const rows = Array.isArray(data.data) ? data.data : (data.data ? [data.data] : []);
        if (rows[0]) return finish(rows[0], { creatorId: target.creatorId });
      } catch (error) {
        if (signal && signal.aborted) throw error;
      }
    }

    let lastError = null;
    for (const pagePath of tryPages) {
      try {
        const page = await fetchPatreonPageResources(pagePath, signal);
        const index = patreonResourceIndex(page);
        const campaign = patreonCampaignFromIndex(index);
        if (campaign) return finish(campaign, { creatorId: target.creatorId || '' });
      } catch (error) {
        if (signal && signal.aborted) throw error;
        lastError = error;
      }
    }
    throw lastError || new Error('无法识别 Patreon 作者');
  }

  function extractPatreonCollectionIdsFromHtml(html) {
    const source = String(html || '');
    const ids = new Set();
    const push = (value) => {
      const id = String(value || '').trim();
      if (/^\d+$/.test(id)) ids.add(id);
    };

    const collectByNeedle = (needle) => {
      let from = 0;
      while (true) {
        const at = source.indexOf(needle, from);
        if (at < 0) break;
        const slice = source.slice(at, at + needle.length + 24);
        const digits = slice.slice(needle.length).match(/^(\d{3,})/);
        if (digits) push(digits[1]);
        from = at + needle.length;
      }
    };

    collectByNeedle('/collection/');
    collectByNeedle('collection/');
    collectByNeedle('collection%2F');
    collectByNeedle('collection\u002f');
    collectByNeedle('collection\/');

    let idx = 0;
    while (true) {
      const at = source.indexOf('"type":"collection"', idx);
      if (at < 0) break;
      const slice = source.slice(Math.max(0, at - 120), at + 160);
      const idMatch = slice.match(/"id":"(\d+)"/);
      if (idMatch) push(idMatch[1]);
      idx = at + 18;
    }

    idx = 0;
    while (true) {
      const at = source.indexOf('internal_destination', idx);
      if (at < 0) break;
      const slice = source.slice(at, at + 120);
      const marker = slice.indexOf('collection/');
      if (marker >= 0) {
        const digits = slice.slice(marker + 'collection/'.length).match(/^(\d{3,})/);
        if (digits) push(digits[1]);
      }
      idx = at + 20;
    }

    return Array.from(ids);
  }

  function ingestPatreonLauncherCollections(payload) {
    const rows = Array.isArray(payload && payload.data)
      ? payload.data
      : (payload && payload.data ? [payload.data] : []);
    const extras = (payload && payload.included) || [];
    const found = [];
    for (const row of rows.concat(extras)) {
      if (!row) continue;
      if (row.type === 'collection') {
        // Flight dumps sometimes flatten attributes onto the resource root.
        const normalized = row.attributes ? row : {
          id: row.id,
          type: 'collection',
          attributes: row,
        };
        const item = rememberPatreonCollection(normalized);
        if (item) found.push(item);
        continue;
      }
      if (row.type !== 'launcher-feed-section') continue;
      const attrs = row.attributes || row;
      const header = attrs.header || {};
      const destination = (header.navigation && header.navigation.destination) || {};
      const url = String(destination.url || attrs.url || '');
      const internal = String(destination.internal_destination || attrs.internal_destination || attrs.sectionTypeId || '');
      const match = url.match(/\/collection\/(\d+)/i)
        || internal.match(/(?:^|\/)collection\/(\d+)/i)
        || String(attrs.sectionTypeId || '').match(/collection[_/:-]?(\d+)/i);
      if (!match) continue;
      const id = String(match[1]);
      const subtitle = String(header.subtitle || attrs.subtitle || '');
      const countMatch = subtitle.match(/(\d+)/);
      const title = (typeof header.title === 'string' ? header.title : '')
        || (header.title && header.title.text)
        || attrs.title
        || t('collection_n', { id });
      const item = rememberPatreonCollection({
        id,
        type: 'collection',
        attributes: {
          title,
          url: url || `${PATREON_ORIGIN}/collection/${id}`,
          num_posts: countMatch ? Number(countMatch[1]) : undefined,
          post_ids: (state.collections.get(id) && state.collections.get(id).postIds) || [],
        },
      });
      if (item) found.push(item);
    }
    return found;
  }

  function discoverPatreonCollectionEndpointsFromPerformance(campaignId) {
    const out = [];
    const seen = new Set();
    const push = (value) => {
      const url = String(value || '').trim();
      if (!url || seen.has(url)) return;
      if (!/patreon\.com\/api\//i.test(url)) return;
      if (!/collection/i.test(url)) return;
      seen.add(url);
      out.push(url);
    };
    try {
      const entries = (typeof performance !== 'undefined' && performance.getEntriesByType)
        ? performance.getEntriesByType('resource')
        : [];
      for (const entry of entries) {
        const name = String((entry && entry.name) || '');
        if (!/\/api\/(?:collections?|campaigns\/\d+\/collections?)/i.test(name)) continue;
        if (campaignId && name.includes('campaign_id=') && !name.includes(String(campaignId))) continue;
        push(name);
      }
    } catch (_) { /* ignore */ }
    return out;
  }

  function scrapePatreonCollectionsFromDom() {
    const found = [];
    try {
      if (typeof document === 'undefined') return found;
      for (const a of Array.from(document.querySelectorAll('a[href*="/collection/"]')).slice(0, 200)) {
        const href = String(a.href || a.getAttribute('href') || '');
        const match = href.match(/\/collection\/(\d+)/i);
        if (!match) continue;
        const id = String(match[1]);
        const title = String(a.textContent || '').replace(/\s+/g, ' ').trim() || t('collection_n', { id });
        const item = rememberPatreonCollection({
          id,
          type: 'collection',
          attributes: {
            title,
            url: href.startsWith('http') ? href : `${PATREON_ORIGIN}/collection/${id}`,
            post_ids: (state.collections.get(id) && state.collections.get(id).postIds) || [],
          },
        });
        if (item) found.push(item);
      }
    } catch (_) { /* ignore */ }
    return found;
  }

  async function fetchPatreonCollections(campaignId, signal, creatorSlug) {
    const ownerKey = String(campaignId || '');
    if (state.collectionsFor === ownerKey && state.collections.size) return Array.from(state.collections.values());

    state.collections = new Map();
    state.collectionPostMap = new Map();
    state.collectionsFor = ownerKey;
    renderCollections(t('reading_collections'));

    const ingestPayload = (payload) => {
      const rows = Array.isArray(payload && payload.data)
        ? payload.data
        : (payload && payload.data ? [payload.data] : []);
      const extras = (payload && payload.included) || [];
      for (const row of rows.concat(extras)) {
        if (row && row.type === 'collection') rememberPatreonCollection(row);
      }
      ingestPatreonLauncherCollections(payload);
    };

    const hasReadyCollections = () => {
      if (!state.collections.size) return false;
      // Prefer stopping once we have real post membership data.
      return Array.from(state.collections.values()).some((item) => item.postIds && item.postIds.length);
    };

    const collectionFields = 'title,url,post_ids,num_posts,description,created_at,edited_at,thumbnail';
    const discoveredIds = new Set();

    // 1) Free local signals first.
    scrapePatreonCollectionsFromDom();
    for (const id of state.collections.keys()) discoveredIds.add(String(id));

    // 2) Reuse already-seen Network URLs when possible.
    for (const endpoint of discoverPatreonCollectionEndpointsFromPerformance(campaignId)) {
      try {
        const data = await requestPatreon(endpoint, { signal });
        ingestPayload(data);
        for (const id of state.collections.keys()) discoveredIds.add(String(id));
        if (hasReadyCollections()) {
          renderCollections();
          log(`已读取 ${state.collections.size} 个 Patreon 合集`);
          return Array.from(state.collections.values());
        }
      } catch (error) {
        if (signal && signal.aborted) throw error;
      }
    }

    // 3) One primary list API, then stop if it works.
    const primaryEndpoints = [
      `/api/collections${patreonQuery({
        include: 'cover_media',
        'fields[collection]': collectionFields,
        'fields[media]': 'id,image_urls,download_url,file_name,state,size_bytes',
        'filter[campaign_id]': String(campaignId),
        'page[count]': 100,
        sort: '-created_at',
        'json-api-version': '1.0',
        'json-api-use-default-includes': false,
      })}`,
      `/api/campaigns/${campaignId}/collections${patreonQuery({
        include: 'cover_media',
        'fields[collection]': collectionFields,
        'page[count]': 100,
        'json-api-version': '1.0',
        'json-api-use-default-includes': false,
      })}`,
    ];
    for (const endpoint of primaryEndpoints) {
      try {
        const data = await requestPatreon(endpoint, { signal });
        ingestPayload(data);
        for (const id of state.collections.keys()) discoveredIds.add(String(id));
        if (hasReadyCollections()) {
          renderCollections();
          log(`已读取 ${state.collections.size} 个 Patreon 合集`);
          return Array.from(state.collections.values());
        }
        if (state.collections.size) break;
      } catch (error) {
        if (signal && signal.aborted) throw error;
      }
    }

    // 4) Parse only a small set of likely pages, stop early when IDs appear.
    const pageCandidates = [];
    if (typeof location !== 'undefined' && /patreon\.com/i.test(String(location.href || ''))) {
      pageCandidates.push(String(location.pathname || '/') + String(location.search || ''));
    }
    if (creatorSlug) {
      pageCandidates.push(`/cw/${creatorSlug}/collections`);
      pageCandidates.push(`/cw/${creatorSlug}/home`);
      pageCandidates.push(`/cw/${creatorSlug}`);
      pageCandidates.push(`/c/${creatorSlug}/collections`);
      pageCandidates.push(`/${creatorSlug}/collections`);
    }
    for (const pagePath of pageCandidates) {
      try {
        const html = await requestPatreon(pagePath, { json: false, signal });
        for (const id of extractPatreonCollectionIdsFromHtml(html)) discoveredIds.add(String(id));
        ingestPayload(parsePatreonPage(html));
        for (const id of state.collections.keys()) discoveredIds.add(String(id));
        if (state.collections.size) break;
      } catch (error) {
        if (signal && signal.aborted) throw error;
      }
    }

    // 5) Optional launcher-feed once.
    if (!state.collections.size) {
      const launcherEndpoints = [
        `/api/launcher-feed${patreonQuery({
          'filter[campaign_id]': String(campaignId),
          'json-api-version': '1.0',
        })}`,
        `/api/campaigns/${campaignId}/launcher-feed${patreonQuery({ 'json-api-version': '1.0' })}`,
      ];
      for (const endpoint of launcherEndpoints) {
        try {
          const data = await requestPatreon(endpoint, { signal });
          ingestPayload(data);
          for (const id of extractPatreonCollectionIdsFromHtml(JSON.stringify(data))) discoveredIds.add(String(id));
          for (const id of state.collections.keys()) discoveredIds.add(String(id));
          if (state.collections.size) break;
        } catch (error) {
          if (signal && signal.aborted) throw error;
        }
      }
    }

    scrapePatreonCollectionsFromDom();
    for (const id of state.collections.keys()) discoveredIds.add(String(id));

    // 6) Hydrate only collections still missing post_ids, and cap the work.
    const missing = Array.from(discoveredIds).filter((id) => {
      const existing = state.collections.get(id);
      return !(existing && existing.postIds && existing.postIds.length);
    }).slice(0, 20);
    for (const id of missing) {
      try {
        const data = await requestPatreon(`/api/collection/${id}${patreonQuery({
          include: 'campaign,cover_media',
          'fields[collection]': collectionFields,
          'fields[campaign]': 'name,url,vanity',
          'json-api-version': '1.0',
          'json-api-use-default-includes': false,
        })}`, { signal });
        ingestPayload(data);
        await sleepAbortable(Math.max(80, Math.floor(settings.requestDelay / 4)), signal);
      } catch (error) {
        if (signal && signal.aborted) throw error;
      }
    }

    if (!state.collections.size) {
      log('未从接口读到合集。请先打开作者主页或合集页，再点一次刷新目标。', 'warn');
      renderCollections(t('no_collections'));
    } else {
      log(`已读取 ${state.collections.size} 个 Patreon 合集`);
      renderCollections();
    }
    return Array.from(state.collections.values());
  }

  async function ensurePatreonCollections(campaignId, signal, preferredCollectionId) {
    if (!campaignId) return;
    const creatorSlug = (state.fanclub && (state.fanclub.creatorId || state.fanclub.user)) || '';
    await fetchPatreonCollections(campaignId, signal, creatorSlug);

    if (preferredCollectionId) {
      const preferred = String(preferredCollectionId);
      if (!state.collectionManual) {
        const allIds = [COLLECTION_NONE_KEY, ...Array.from(state.collections.keys())];
        settings.excludedCollections = allIds.filter((id) => id !== preferred);
        saveSettings();
      }
      if (!state.collections.has(preferred)) {
        try {
          const data = await requestPatreon(`/api/collection/${preferred}`, { signal });
          rememberPatreonCollection(data.data);
        } catch (_) { /* ignore */ }
      }
    }
    renderCollections();
  }

  function registerPatreonRewardsFromIndex(index) {
    let changed = false;
    for (const resource of index.values()) {
      if (!resource || resource.type !== 'reward') continue;
      const attrs = resource.attributes || {};
      if (attrs.is_free_tier || String(resource.id) === '-1') continue;
      const cents = Number(attrs.amount_cents != null ? attrs.amount_cents : attrs.patron_amount_cents) || 0;
      const plan = normalizePlan({
        id: String(resource.id),
        name: attrs.title || attrs.name || `Tier ${resource.id}`,
        price: cents / 100,
      });
      if (plan && !state.plans.has(plan.id)) {
        state.plans.set(plan.id, plan);
        changed = true;
      }
    }
    return changed;
  }

  async function detectPatreonUnlockedPlanIds(campaignId, signal) {
    const unlocked = new Set([FREE_PLAN_KEY]);
    try {
      const data = await requestPatreon(`/api/campaigns/${campaignId}${patreonQuery({
        include: [
          'rewards',
          'current_user_pledge',
          'current_user_pledge.reward',
          'current_user_free_membership_subscription',
          'creator',
        ].join(','),
        'fields[campaign]': 'name,url,vanity,currency,patron_count',
        'fields[reward]': 'amount_cents,title,is_free_tier,patron_amount_cents,published',
        'fields[pledge]': 'amount_cents,currency,status',
        'json-api-version': '1.0',
      })}`, { signal });
      const index = patreonResourceIndex(data);
      registerPatreonRewardsFromIndex(index);
      const campaign = data.data;
      const freeSub = patreonRelated(campaign, 'current_user_free_membership_subscription', index)[0];
      const pledge = patreonRelated(campaign, 'current_user_pledge', index)[0];
      if (freeSub) unlocked.add(FREE_PLAN_KEY);
      if (pledge) {
        unlocked.add(PATREONS_PLAN_KEY);
        const reward = patreonRelated(pledge, 'reward', index)[0];
        const pledgeCents = Number((pledge.attributes || {}).amount_cents) || 0;
        if (reward && reward.id != null) unlocked.add(String(reward.id));
        for (const plan of state.plans.values()) {
          const priceCents = Math.round((Number(plan.price) || 0) * 100);
          if (priceCents > 0 && priceCents <= pledgeCents) unlocked.add(String(plan.id));
        }
      }

      // Fallback: parse creator page membership bootstrap when pledge relation is empty.
      if (!pledge) {
        const slug = patreonCreatorSlug(campaign, state.fanclub && state.fanclub.creatorId);
        if (slug) {
          const page = await fetchPatreonPageResources(`/cw/${slug}`, signal).catch(() => null)
            || await fetchPatreonPageResources(`/c/${slug}`, signal).catch(() => null)
            || await fetchPatreonPageResources(`/${slug}`, signal).catch(() => null);
          if (page) {
            const pageIndex = patreonResourceIndex(page);
            registerPatreonRewardsFromIndex(pageIndex);
            for (const resource of pageIndex.values()) {
              if (resource.type === 'member') {
                const reward = patreonRelated(resource, 'reward', pageIndex)[0];
                if (reward && reward.id != null && String(reward.id) !== '-1') {
                  unlocked.add(String(reward.id));
                  unlocked.add(PATREONS_PLAN_KEY);
                }
              }
              if (resource.type === 'free-membership-subscription') unlocked.add(FREE_PLAN_KEY);
              if (resource.type === 'pledge') {
                unlocked.add(PATREONS_PLAN_KEY);
                const cents = Number((resource.attributes || {}).amount_cents) || 0;
                for (const plan of state.plans.values()) {
                  const priceCents = Math.round((Number(plan.price) || 0) * 100);
                  if (priceCents > 0 && priceCents <= cents) unlocked.add(String(plan.id));
                }
              }
            }
          }
        }
      }
      return unlocked;
    } catch (error) {
      if (signal && signal.aborted) throw error;
      log(`Patreon 已解锁方案检测失败：${error.message}`, 'warn');
      return null;
    }
  }

  function harvestPatreonBannerLinks(html) {
    const source = String(html || '');
    const found = [];
    const seen = new Set();
    const push = (value) => {
      let url = decodeHtmlEntities(String(value || '').trim());
      if (!url) return;
      url = url.replace(/&amp;/gi, '&');
      if (!/^https?:\/\//i.test(url)) return;
      if (/patreon\.com/i.test(url) && !looksLikeCloudUrl(url)) return;
      if (seen.has(url)) return;
      seen.add(url);
      found.push(url);
    };
    const patterns = [
      /href="(https?:\/\/[^"]+)"[^>]*(?:SmallLinkBanner|LinkPreview|linkBanner|ExternalLink|link-card)/gi,
      /href='(https?:\/\/[^']+)'[^>]*(?:SmallLinkBanner|LinkPreview|linkBanner|ExternalLink|link-card)/gi,
      /(?:SmallLinkBanner|LinkPreview|linkBanner|ExternalLink|link-card)[\s\S]{0,320}?href="(https?:\/\/[^"]+)"/gi,
      /(?:SmallLinkBanner|LinkPreview|linkBanner|ExternalLink|link-card)[\s\S]{0,320}?href='(https?:\/\/[^']+)'/gi,
    ];
    for (const re of patterns) {
      for (const match of source.matchAll(re)) push(match[1]);
    }
    for (const match of source.matchAll(/href="(https?:\/\/[^"]+)"/gi)) {
      if (looksLikeCloudUrl(match[1])) push(match[1]);
    }
    for (const match of source.matchAll(/href='(https?:\/\/[^']+)'/gi)) {
      if (looksLikeCloudUrl(match[1])) push(match[1]);
    }
    return found;
  }

  function mergePatreonTeaserLinks(post, links) {
    if (!post || !links || !links.length) return;
    post.attributes = post.attributes || {};
    const extra = links.join('\n');
    post.attributes.content_teaser_text = [post.attributes.content_teaser_text || '', extra].filter(Boolean).join('\n');
  }

  async function fetchPatreonPost(postId, signal) {
    const tries = [
      `/api/posts/${postId}${patreonQuery({
        include: PATREON_POST_INCLUDE,
        'fields[campaign]': 'currency,name,url,avatar_photo_url,is_nsfw,patron_count,vanity,creation_name',
        'fields[post]': PATREON_POST_FIELDS,
        'fields[post_tag]': 'tag_type,value',
        'fields[user]': 'image_url,full_name,url,vanity',
        'fields[access_rule]': 'access_rule_type,amount_cents',
        'fields[media]': 'id,image_urls,display,download_url,metadata,file_name,state,size_bytes',
        'fields[reward]': 'amount_cents,title,description,is_free_tier,patron_amount_cents,published',
        'fields[collection]': 'title,url,post_ids,num_posts',
        'json-api-use-default-includes': false,
        'json-api-version': '1.0',
      })}`,
    ];
    let lastError = null;
    for (const endpoint of tries) {
      try {
        const data = await requestPatreon(endpoint, { signal });
        if (!data || !data.data) throw new Error('接口没有返回投稿数据');
        const index = patreonResourceIndex(data);
        registerPatreonRewardsFromIndex(index);
        for (const resource of index.values()) {
          if (resource.type === 'collection') rememberPatreonCollection(resource);
        }
        const post = data.data;
        // If user is currently viewing this post, also scrape on-page link cards.
        try {
          if (typeof location !== 'undefined' && String(location.href || '').includes(String(postId))) {
            const anchors = Array.from(document.querySelectorAll('a[href^="http"]'));
            const bannerLinks = anchors
              .filter((a) => /SmallLinkBanner|LinkPreview|linkBanner|ExternalLink|link-card/i.test(`${a.className || ''} ${a.parentElement && a.parentElement.className || ''}`) || looksLikeCloudUrl(a.href))
              .map((a) => a.href)
              .filter(Boolean);
            mergePatreonTeaserLinks(post, bannerLinks);
            mergePatreonTeaserLinks(post, harvestPatreonBannerLinks(document.documentElement ? document.documentElement.outerHTML : ''));
          }
        } catch (_) { /* DOM scrape is best-effort */ }
        return { post, index };
      } catch (error) {
        if (signal && signal.aborted) throw error;
        lastError = error;
      }
    }

    // Fallback to page bootstrap when API shape differs.
    try {
      const html = await requestPatreon(`/posts/${postId}`, { json: false, signal });
      const page = parsePatreonPage(html);
      const index = patreonResourceIndex(page);
      const post = index.get(`post:${postId}`) || Array.from(index.values()).find((row) => row.type === 'post');
      if (!post) throw lastError || new Error('Patreon 页面没有投稿数据');
      registerPatreonRewardsFromIndex(index);
      for (const resource of index.values()) {
        if (resource.type === 'collection') rememberPatreonCollection(resource);
      }
      // Harvest visible link-card anchors (SmallLinkBanner etc.) that may not appear in content_json.
      mergePatreonTeaserLinks(post, harvestPatreonBannerLinks(html));
      return { post, index };
    } catch (error) {
      throw lastError || error;
    }
  }

  async function listPatreonPosts(campaignId, signal, onPage, options = {}) {
    const seen = new Set();
    const cards = [];
    let nextUrl = buildPatreonPostsUrl(campaignId);
    let page = 0;
    const stopBeforeMs = options.stopBeforeMs == null ? null : Number(options.stopBeforeMs);
    while (nextUrl && page < 1000) {
      page += 1;
      const data = await requestPatreon(nextUrl, { signal });
      const index = patreonResourceIndex(data);
      registerPatreonRewardsFromIndex(index);
      for (const resource of index.values()) {
        if (resource.type === 'collection') rememberPatreonCollection(resource);
      }
      const posts = Array.isArray(data.data) ? data.data : [];
      let fresh = 0;
      let reachedOld = false;
      for (const post of posts) {
        const id = String(post.id);
        if (seen.has(id)) continue;
        seen.add(id);
        const attrs = post.attributes || {};
        const publishedMs = parseDate(attrs.published_at) ?? parseDate(attrs.edited_at) ?? parseDate(attrs.created_at);
        const updatedMs = parseDate(attrs.edited_at) ?? publishedMs;
        // Newest-first listing: once published_at is older than the lower bound, later pages are older too.
        if (stopBeforeMs != null && publishedMs != null && publishedMs < stopBeforeMs) {
          reachedOld = true;
          continue;
        }
        cards.push({
          id,
          title: attrs.title || '',
          publishedMs,
          updatedMs,
          canView: attrs.current_user_can_view !== false,
          collectionIds: collectionIdsForPost(id, patreonRelated(post, 'collections', index).map((item) => String(item.id))),
        });
        fresh += 1;
      }
      onPage(page, cards.length);
      if (reachedOld) {
        log(`Patreon 列表已到达起始日期之前，提前结束翻页（已收集 ${cards.length} 个）`);
        break;
      }
      nextUrl = (data.links && (data.links.next || data.links.Next)) || null;
      if (!nextUrl || !fresh) break;
      await sleepAbortable(Math.max(200, settings.requestDelay), signal);
    }
    return cards;
  }


  async function getCsrfToken() {
    if (state.csrfToken) return state.csrfToken;
    const meta = document.querySelector('meta[name="csrf-token"]');
    if (meta && meta.content) {
      state.csrfToken = meta.content;
      return state.csrfToken;
    }
    const response = await fetch(`${FANTIA_ORIGIN}/`, { credentials: 'include' });
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    state.csrfToken = (doc.querySelector('meta[name="csrf-token"]') || {}).content || '';
    return state.csrfToken;
  }

  async function requestFantia(url, options = {}, attempt = 1) {
    const json = options.json !== false;
    const headers = {};
    if (json) {
      headers.Accept = 'application/json, text/plain, */*';
      headers['X-Requested-With'] = 'XMLHttpRequest';
      headers['X-CSRF-Token'] = await getCsrfToken();
    }
    let response;
    try {
      response = await fetch(absUrl(url, FANTIA_ORIGIN), { credentials: 'include', headers, signal: options.signal });
    } catch (error) {
      if (options.signal && options.signal.aborted) throw error;
      if (attempt < 4) {
        await sleepAbortable(1500 * attempt, options.signal);
        return requestFantia(url, options, attempt + 1);
      }
      throw error;
    }

    if ((response.status === 429 || response.status >= 500) && attempt < 4) {
      recordRequestRetry(options.signal, 'fantia', response.status, attempt);
      log(t('msg_busy_http', { status: response.status, seconds: 4 * attempt }), 'warn');
      await sleepAbortable(4000 * attempt, options.signal);
      return requestFantia(url, options, attempt + 1);
    }
    if (json && [401, 403, 422].includes(response.status) && attempt === 1) {
      state.csrfToken = '';
      return requestFantia(url, options, attempt + 1);
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return json ? response.json() : response.text();
  }

  function fanboxQuery(params) {
    const search = new URLSearchParams();
    Object.entries(params || {}).forEach(([key, value]) => {
      if (value == null || value === '') return;
      if (typeof value === 'boolean') search.set(key, value ? 'true' : 'false');
      else search.set(key, String(value));
    });
    const query = search.toString();
    return query ? `?${query}` : '';
  }

  async function requestFanbox(pathOrUrl, options = {}, attempt = 1) {
    const url = /^https?:/i.test(pathOrUrl)
      ? pathOrUrl
      : `${FANBOX_API}/${String(pathOrUrl).replace(/^\//, '')}`;
    let response;
    try {
      response = await fetch(url, {
        credentials: 'include',
        headers: {
          Accept: 'application/json, text/plain, */*',
          Origin: FANBOX_WWW,
          Referer: `${FANBOX_WWW}/`,
        },
        signal: options.signal,
      });
    } catch (error) {
      if (options.signal && options.signal.aborted) throw error;
      if (attempt < 4) {
        await sleepAbortable(1500 * attempt, options.signal);
        return requestFanbox(pathOrUrl, options, attempt + 1);
      }
      throw error;
    }

    if ((response.status === 429 || response.status >= 500) && attempt < 4) {
      recordRequestRetry(options.signal, 'fanbox', response.status, attempt);
      log(t('msg_busy_http_site', { site: 'Fanbox', status: response.status, seconds: 4 * attempt }), 'warn');
      await sleepAbortable(4000 * attempt, options.signal);
      return requestFanbox(pathOrUrl, options, attempt + 1);
    }
    if (!response.ok) {
      const label = /^https?:/i.test(pathOrUrl)
        ? pathOrUrl.replace(/^https?:\/\/[^/]+\/?/, '')
        : String(pathOrUrl);
      throw new Error(`HTTP ${response.status} (${label})`);
    }
    return response.json();
  }

  async function request(url, options = {}, attempt = 1) {
    // Backward-compatible Fantia helper used by older call sites.
    return requestFantia(url, options, attempt);
  }

  async function requestPawchive(pathOrUrl, options = {}, attempt = 1) {
    const url = /^https?:/i.test(pathOrUrl)
      ? pathOrUrl
      : absUrl(pathOrUrl, PAWCHIVE_ORIGIN);
    // Same-origin pages can use fetch; cross-origin helpers (e.g. iframely) need GM XHR.
    const sameOrigin = (() => {
      try {
        return new URL(url).origin === PAWCHIVE_ORIGIN || (typeof location !== 'undefined' && new URL(url).origin === location.origin);
      } catch (_) {
        return false;
      }
    })();
    if (!sameOrigin && hasCrossOriginXhr()) {
      try {
        const html = await new Promise((resolve, reject) => {
          const req = crossOriginXhr({
            method: 'GET',
            url,
            anonymous: false,
            responseType: 'text',
            onload: (response) => {
              if (response.status >= 200 && response.status < 300) resolve(response.responseText || '');
              else reject(new Error(`HTTP ${response.status}`));
            },
            onerror: () => reject(new Error('network error')),
            ontimeout: () => reject(new Error('timeout')),
          });
          if (options.signal) {
            const onAbort = () => {
              try { if (req && typeof req.abort === 'function') req.abort(); } catch (_) { /* ignore */ }
              reject(new DOMException('Aborted', 'AbortError'));
            };
            if (options.signal.aborted) onAbort();
            else options.signal.addEventListener('abort', onAbort, { once: true });
          }
        });
        return html;
      } catch (error) {
        if (options.signal && options.signal.aborted) throw error;
        if (attempt < 4 && error && error.name !== 'AbortError') {
          await sleepAbortable(1500 * attempt, options.signal);
          return requestPawchive(pathOrUrl, options, attempt + 1);
        }
        throw error;
      }
    }
    let response;
    try {
      response = await fetch(url, {
        credentials: 'include',
        headers: {
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        signal: options.signal,
      });
    } catch (error) {
      if (options.signal && options.signal.aborted) throw error;
      if (attempt < 4) {
        await sleepAbortable(1500 * attempt, options.signal);
        return requestPawchive(pathOrUrl, options, attempt + 1);
      }
      throw error;
    }
    if ((response.status === 429 || response.status >= 500) && attempt < 4) {
      recordRequestRetry(options.signal, 'pawchive', response.status, attempt);
      log(t('msg_busy_http_site', { site: 'Pawchive', status: response.status, seconds: 4 * attempt }), 'warn');
      await sleepAbortable(4000 * attempt, options.signal);
      return requestPawchive(pathOrUrl, options, attempt + 1);
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  }

  function extractCanonicalOrCloudFromHtml(html) {
    const text = String(html || '');
    const canonical = text.match(/<meta[^>]+name=["']canonical["'][^>]+content=["']([^"']+)["'][^>]*>/i)
      || text.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']canonical["'][^>]*>/i)
      || text.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["'][^>]*>/i);
    const canonicalUrl = canonical ? decodeHtmlEntities(canonical[1]).trim() : '';
    if (canonicalUrl && looksLikeCloudUrl(canonicalUrl) && !isIframelyUrl(canonicalUrl)) {
      return canonicalUrl.replace(/\\+$/g, '');
    }
    const urls = extractUrlsFromText(decodeHtmlEntities(text));
    for (const url of urls) {
      if (looksLikeCloudUrl(url) && !isIframelyUrl(url)) return String(url).replace(/\\+$/g, '');
    }
    return '';
  }

  function isIframelyUrl(url) {
    const value = String(url || '').trim();
    if (!value) return false;
    try {
      const host = new URL(value).hostname.toLowerCase();
      return host === 'iframely.net'
        || host === 'iframe.ly'
        || host.endsWith('.iframely.net')
        || host.endsWith('.iframe.ly');
    } catch (_) {
      return /(?:^|[\/.:])(?:iframely\.net|iframe\.ly)(?:[:/?#]|$)/i.test(value);
    }
  }

  function iframelyIdFromUrl(url) {
    const value = decodeHtmlEntities(String(url || '').trim());
    const match = value.match(/(?:iframely\.net|iframe\.ly)\/([A-Za-z0-9_-]{5,})/i);
    return match ? match[1] : '';
  }

  async function requestExternalText(url, options = {}, attempt = 1) {
    const target = String(url || '').trim();
    if (!target) throw new Error('empty url');
    if (hasCrossOriginXhr()) {
      try {
        return await new Promise((resolve, reject) => {
          const req = crossOriginXhr({
            method: 'GET',
            url: target,
            anonymous: true,
            responseType: 'text',
            headers: {
              Accept: options.accept || 'application/json,text/html,*/*',
            },
            onload: (response) => {
              if (response.status >= 200 && response.status < 300) resolve(response.responseText || '');
              else reject(new Error(`HTTP ${response.status}`));
            },
            onerror: () => reject(new Error('network error')),
            ontimeout: () => reject(new Error('timeout')),
          });
          if (options.signal) {
            const onAbort = () => {
              try { if (req && typeof req.abort === 'function') req.abort(); } catch (_) { /* ignore */ }
              reject(new DOMException('Aborted', 'AbortError'));
            };
            if (options.signal.aborted) onAbort();
            else options.signal.addEventListener('abort', onAbort, { once: true });
          }
        });
      } catch (error) {
        if (options.signal && options.signal.aborted) throw error;
        if (attempt < 3 && error && error.name !== 'AbortError') {
          await sleepAbortable(1000 * attempt, options.signal);
          return requestExternalText(url, options, attempt + 1);
        }
        throw error;
      }
    }
    const response = await fetch(target, {
      credentials: 'omit',
      headers: { Accept: options.accept || 'application/json,text/html,*/*' },
      signal: options.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  }

  function cloudUrlFromIframelyPayload(payload) {
    if (!payload) return '';
    if (typeof payload === 'string') {
      try {
        return cloudUrlFromIframelyPayload(JSON.parse(payload));
      } catch (_) {
        return extractCanonicalOrCloudFromHtml(payload);
      }
    }
    const candidates = [
      payload.url,
      payload.canonical,
      payload.meta && payload.meta.canonical,
      payload.meta && payload.meta.url,
    ];
    for (const item of candidates) {
      const url = decodeHtmlEntities(String(item || '').trim()).replace(/\\+$/g, '');
      if (url && looksLikeCloudUrl(url) && !isIframelyUrl(url)) return url;
    }
    return '';
  }

  function inspectIframelyPayload(payload) {
    if (!payload) return { kind: 'empty', url: '' };
    let data = payload;
    let html = '';
    if (typeof payload === 'string') {
      html = payload;
      try { data = JSON.parse(payload); }
      catch (_) { data = null; }
    }
    if (data && typeof data === 'object') {
      const candidates = [
        data.url,
        data.canonical,
        data.meta && data.meta.canonical,
        data.meta && data.meta.url,
        data.meta && data.meta.site,
      ].map((item) => decodeHtmlEntities(String(item || '').trim()).replace(/\\+$/g, '')).filter(Boolean);
      for (const url of candidates) {
        if (looksLikeCloudUrl(url) && !isIframelyUrl(url)) return { kind: 'cloud', url };
      }
      // Non-cloud destinations such as Ci-en / DLsite / DMM should be ignored quietly.
      for (const url of candidates) {
        if (/^https?:\/\//i.test(url) && !isIframelyUrl(url)) return { kind: 'external', url };
      }
      const site = String((data.meta && (data.meta.site || data.meta.medium)) || '').toLowerCase();
      if (site && !/mega|drive|dropbox|onedrive|mediafire|gofile|pixeldrain|baidu|aliyun|alipan/.test(site)) {
        return { kind: 'external', url: candidates[0] || site };
      }
    }
    if (html) {
      const twt = html.match(/class=["']twt["']\s*>\s*([^<]+)\s*</i);
      if (twt) {
        const label = String(twt[1] || '').trim().toLowerCase();
        if (/mega\.nz|mega\.co\.nz|drive\.google|dropbox|onedrive|1drv\.ms|mediafire|gofile|pixeldrain|baidu|aliyundrive|alipan|lanzou|123pan|terabox/.test(label)) {
          const cloud = extractCanonicalOrCloudFromHtml(html);
          if (cloud) return { kind: 'cloud', url: cloud };
        }
        return { kind: 'external', url: label };
      }
      const cloud = extractCanonicalOrCloudFromHtml(html);
      if (cloud) return { kind: 'cloud', url: cloud };
    }
    return { kind: 'empty', url: '' };
  }

  async function resolveIframelyCloudUrl(url, signal) {
    const target = decodeHtmlEntities(String(url || '').trim());
    if (!target || !isIframelyUrl(target)) return '';
    const id = iframelyIdFromUrl(target);
    const endpoints = [];
    if (id) {
      endpoints.push(`https://cdn.iframe.ly/${id}.json`);
      endpoints.push(`https://iframely.net/${id}.json`);
      endpoints.push(`https://cdn.iframe.ly/${id}`);
      endpoints.push(`https://iframely.net/${id}`);
    }
    endpoints.push(target);
    let lastError = '';
    try {
      for (const endpoint of endpoints) {
        try {
          const body = await requestExternalText(endpoint, {
            signal,
            accept: /\.json(?:$|\?)/i.test(endpoint) ? 'application/json,*/*' : 'text/html,*/*',
          });
          const inspected = inspectIframelyPayload(body);
          if (inspected.kind === 'cloud' && inspected.url) return inspected.url;
          if (inspected.kind === 'external') return null; // non-cloud outer link, ignore quietly
          lastError = `empty payload from ${endpoint}`;
        } catch (error) {
          if (signal && signal.aborted) throw error;
          lastError = `${endpoint} → ${error.message}`;
        }
      }
      if (lastError) log(`iframely 未能还原：${lastError}`, 'warn');
      return '';
    } catch (error) {
      if (signal && signal.aborted) throw error;
      log(`iframely 解析失败：${error.message}`, 'warn');
      return '';
    }
  }

  async function resolvePawchiveCloudLinks(entry, signal) {
    if (!entry) return entry;
    const pending = [];
    const seen = new Set();
    for (const link of entry.cloudLinks || []) {
      if (link && isIframelyUrl(link.url) && !seen.has(link.url)) {
        seen.add(link.url);
        pending.push(link.url);
      }
    }
    // Also scan text item for leftover iframely urls.
    for (const item of entry.items || []) {
      if (item.kind !== 'text' || !item.text) continue;
      for (const url of extractUrlsFromText(item.text)) {
        if (isIframelyUrl(url) && !seen.has(url)) {
          seen.add(url);
          pending.push(url);
        }
      }
    }
    if (!pending.length) return entry;

    log(`正在解析 ${pending.length} 个 iframely 卡片链接…`);

    const resolved = [];
    let ignoredExternal = 0;
    for (const wrap of pending) {
      const cloud = await resolveIframelyCloudUrl(wrap, signal);
      if (cloud) resolved.push({ from: wrap, to: cloud });
      else if (cloud === null) ignoredExternal += 1;
      if (signal && signal.aborted) break;
      await sleepAbortable(Math.max(120, Math.floor(settings.requestDelay / 3)), signal);
    }
    // Always drop unresolved iframely wrappers from the final link list.
    const resolvedSet = new Set(resolved.map((item) => item.from));
    entry.cloudLinks = (entry.cloudLinks || []).filter((link) => !(isIframelyUrl(link.url) && !resolvedSet.has(link.url)));
    if (!resolved.length) {
      entry.unresolvedLinkPosts = (entry.unresolvedLinkPosts || []).filter((row) => row.reason !== t('unresolved_pending') && row.reason !== '卡片链接待解析');
      if (ignoredExternal && ignoredExternal === pending.length) {
        log(`已忽略 ${ignoredExternal} 个非网盘外链卡片`, 'ok');
        return entry;
      }
      log('卡片链接未能还原为真实网盘地址，已保留原始 iframely 链接', 'warn');
      return entry;
    }

    const map = new Map(resolved.map((item) => [item.from, item.to]));
    entry.cloudLinks = (entry.cloudLinks || [])
      .map((link) => {
        if (!map.has(link.url)) return link;
        const next = map.get(link.url);
        return {
          url: next,
          provider: cloudProviderLabel(next),
          code: link.code || '',
        };
      })
      .filter((link) => !isIframelyUrl(link.url))
      .filter((link, index, arr) => arr.findIndex((other) => other.url === link.url) === index);

    for (const item of resolved) {
      if (!entry.cloudLinks.some((link) => link.url === item.to)) {
        entry.cloudLinks.push({
          url: item.to,
          provider: cloudProviderLabel(item.to),
          code: '',
        });
      }
    }

    // Drop unresolved markers if at least one real cloud link exists now.
    const unresolvedLeft = pending.some((wrap) => !map.has(wrap));
    if (!unresolvedLeft) {
      entry.unresolvedLinkPosts = (entry.unresolvedLinkPosts || []).filter((row) => row.reason !== t('unresolved_pending') && row.reason !== '卡片链接待解析');
    }
    log(`已还原 ${resolved.length} 个网盘卡片${ignoredExternal ? `，忽略 ${ignoredExternal} 个非网盘外链` : ''}`, 'ok');
    return entry;
  }

  async function fetchFantiaPost(postId, signal) {
    const data = await requestFantia(`/api/v1/posts/${postId}`, { signal });
    if (!data || !data.post) throw new Error('接口没有返回投稿数据');
    return data.post;
  }

  async function fetchFanboxPost(postId, signal) {
    const data = await requestFanbox(`post.info${fanboxQuery({ postId })}`, { signal });
    const post = data && (data.body && data.body.post ? data.body.post : data.post || data.body);
    if (!post || post.id == null) throw new Error('Fanbox 接口没有返回投稿数据');
    return post;
  }

  function currentPageLooksLikeFanboxPost(postId) {
    const id = String(postId || '');
    if (!id || typeof location === 'undefined') return false;
    if (detectSite(location.href) !== 'fanbox') return false;
    const match = String(location.pathname || '').match(/\/posts\/(\d+)/i);
    return !!(match && match[1] === id);
  }

  function harvestFanboxDomCloudLinks(postId) {
    if (!currentPageLooksLikeFanboxPost(postId) || typeof document === 'undefined') return [];
    const roots = [
      document.querySelector('article'),
      document.querySelector('[class*="Post"]'),
      document.body,
    ].filter(Boolean);
    const found = [];
    const seen = new Set();
    for (const root of roots) {
      const anchors = root.querySelectorAll('a.thl[href], a[href*="mega.nz"], a[href*="mega.co.nz"], a[href*="drive.google"], a[href*="dropbox.com"], a[href*="iframely.net"], a[href*="iframe.ly"]');
      for (const anchor of anchors) {
        const href = decodeHtmlEntities(anchor.getAttribute('href') || anchor.href || '').trim();
        if (!href || seen.has(href)) continue;
        // Only keep real cloud destinations from DOM; iframely wrappers are resolved separately.
        if (!looksLikeCloudUrl(href) || isIframelyUrl(href)) continue;
        // Prefer MEGA cards that expose the host label when present.
        const card = anchor.closest('.iframely-card, .iframely-embed, [class*="Embed"], [class*="Card"]') || anchor.parentElement;
        const twt = card && card.querySelector && card.querySelector('.twt');
        if (twt) {
          const label = String(twt.textContent || '').trim().toLowerCase();
          if (label && !/mega\.nz|mega\.co\.nz|drive\.google|dropbox|onedrive|1drv\.ms|mediafire|gofile|pixeldrain|baidu|aliyun|alipan|lanzou|123pan|terabox/.test(label)) continue;
        }
        seen.add(href);
        found.push(href);
      }
      if (found.some((url) => looksLikeCloudUrl(url) && !isIframelyUrl(url))) break;
    }
    return found;
  }

  async function resolveFanboxCloudLinks(entry, signal) {
    if (!entry || !entry.meta) return entry;
    const pendingWraps = [];
    const seenWrap = new Set();
    const pushWrap = (url) => {
      const value = decodeHtmlEntities(String(url || '').trim());
      if (!value || !isIframelyUrl(value) || seenWrap.has(value)) return;
      seenWrap.add(value);
      pendingWraps.push(value);
    };

    for (const link of entry.cloudLinks || []) pushWrap(link.url);
    for (const item of entry.items || []) {
      if (item.kind === 'text' && item.text) {
        for (const url of extractUrlsFromText(item.text)) pushWrap(url);
      }
    }

    // Prefer live page DOM when viewing the same post: Fanbox renders real MEGA anchors there.
    const domLinks = harvestFanboxDomCloudLinks(entry.meta.id);
    if (domLinks.length) {
      recordCloudLinks(entry, domLinks);
      for (const url of domLinks) pushWrap(url);
    }

    const hasReal = (entry.cloudLinks || []).some((link) => looksLikeCloudUrl(link.url) && !isIframelyUrl(link.url));
    if (hasReal) {
      entry.unresolvedLinkPosts = (entry.unresolvedLinkPosts || []).filter((row) => !/(卡片链接待解析|未能提取链接|卡片类型无法提取链接|Card link pending resolve|Failed to extract link|Card type cannot extract link)/.test(String(row.reason || '')));
      // Drop leftover iframely wrappers once real destinations exist.
      entry.cloudLinks = (entry.cloudLinks || []).filter((link) => !isIframelyUrl(link.url));
      return entry;
    }

    if (!pendingWraps.length) return entry;
    log(`正在解析 ${pendingWraps.length} 个 Fanbox 卡片链接…`);
    const resolved = [];
    let ignoredExternal = 0;
    for (const wrap of pendingWraps) {
      const cloud = await resolveIframelyCloudUrl(wrap, signal);
      if (cloud) resolved.push({ from: wrap, to: cloud });
      else if (cloud === null) ignoredExternal += 1;
      if (signal && signal.aborted) break;
      await sleepAbortable(Math.max(120, Math.floor(settings.requestDelay / 3)), signal);
    }
    if (!resolved.length) {
      entry.cloudLinks = (entry.cloudLinks || []).filter((link) => !isIframelyUrl(link.url));
      entry.unresolvedLinkPosts = (entry.unresolvedLinkPosts || []).filter((row) => !/(卡片链接待解析|未能提取链接|卡片类型无法提取链接|Card link pending resolve|Failed to extract link|Card type cannot extract link)/.test(String(row.reason || '')));
      if (ignoredExternal && ignoredExternal === pendingWraps.length) {
        log(`已忽略 ${ignoredExternal} 个非网盘外链卡片`, 'ok');
        return entry;
      }
      log('Fanbox 网盘卡片未能还原为真实地址', 'warn');
      return entry;
    }

    const map = new Map(resolved.map((item) => [item.from, item.to]));
    entry.cloudLinks = (entry.cloudLinks || [])
      .map((link) => {
        if (!map.has(link.url)) return link;
        const next = map.get(link.url);
        return { url: next, provider: cloudProviderLabel(next), code: link.code || '' };
      })
      .filter((link, index, arr) => arr.findIndex((other) => other.url === link.url) === index)
      .filter((link) => !isIframelyUrl(link.url));

    for (const item of resolved) {
      if (!entry.cloudLinks.some((link) => link.url === item.to)) {
        entry.cloudLinks.push({ url: item.to, provider: cloudProviderLabel(item.to), code: '' });
      }
    }
    entry.unresolvedLinkPosts = (entry.unresolvedLinkPosts || []).filter((row) => !/(卡片链接待解析|未能提取链接|卡片类型无法提取链接|Card link pending resolve|Failed to extract link|Card type cannot extract link)/.test(String(row.reason || '')));
    log(`已还原 ${resolved.length} 个 Fanbox 网盘卡片${ignoredExternal ? `，忽略 ${ignoredExternal} 个非网盘外链` : ''}`, 'ok');
    return entry;
  }

  function rememberPawchivePostHint(cardOrHint) {
    if (!cardOrHint || cardOrHint.id == null) return;
    const id = String(cardOrHint.id);
    const prev = state.pawPostHints.get(id) || {};
    const next = {
      ...prev,
      id,
      service: cardOrHint.service || prev.service || (state.fanclub && state.fanclub.service) || '',
      userId: cardOrHint.userId || prev.userId || (state.fanclub && state.fanclub.userId) || '',
      url: cardOrHint.href || cardOrHint.url || prev.url || '',
      user: cardOrHint.user || prev.user || (state.fanclub && state.fanclub.user) || '',
      title: cardOrHint.title || prev.title || '',
    };
    if (!next.url && next.service && next.userId) {
      next.url = pawchivePostUrl(next.service, next.userId, id);
    }
    state.pawPostHints.set(id, next);
  }

  async function fetchPawchivePost(postId, signal, hintInput) {
    const id = String(postId);
    const hint = hintInput || state.pawPostHints.get(id) || {};
    let service = hint.service || (state.fanclub && state.fanclub.service) || '';
    let userId = hint.userId || (state.fanclub && state.fanclub.userId) || '';
    let url = hint.url || hint.href || '';
    if (!url) {
      if (!service || !userId) throw new Error(`缺少 Pawchive 作者信息，无法读取投稿 #${id}`);
      url = pawchivePostUrl(service, userId, id);
    }
    const html = await requestPawchive(url, { signal });
    const doc = new DOMParser().parseFromString(html, 'text/html');
    let entry = extractPawchivePost(doc, {
      postId: id,
      service,
      userId,
      url,
      user: hint.user || '',
    });
    entry = await resolvePawchiveCloudLinks(entry, signal);
    rememberPawchivePostHint({
      id: entry.meta.id,
      service: entry.meta.service,
      userId: entry.meta.fanclubId,
      url: entry.meta.url,
      user: entry.meta.user,
      title: entry.meta.title,
    });
    return entry;
  }

  async function listPawchivePosts(ownerId, signal, onPage, options = {}) {
    const parts = splitPawchiveOwner(ownerId);
    if (!parts || !parts.service || !parts.userId) throw new Error('Pawchive 作者 ID 无效');
    const seen = new Set();
    const cards = [];
    const stopBeforeMs = options.stopBeforeMs == null ? null : Number(options.stopBeforeMs);
    let offset = 0;
    let page = 0;
    for (let guard = 0; guard < 1000; guard += 1) {
      page += 1;
      const html = await requestPawchive(pawchiveUserUrl(parts.service, parts.userId, offset || 0), { signal });
      const doc = new DOMParser().parseFromString(html, 'text/html');
      if (!state.fanclub || state.fanclub.site !== 'pawchive' || String(state.fanclub.id) !== String(ownerId)) {
        state.fanclub = parsePawchiveUserFromDoc(doc, parts);
      }
      let fresh = 0;
      let reachedOld = false;
      for (const card of parsePawchiveListCards(doc)) {
        if (seen.has(card.id)) continue;
        seen.add(card.id);
        rememberPawchivePostHint(card);
        if (stopBeforeMs != null && card.publishedMs != null && card.publishedMs < stopBeforeMs) {
          reachedOld = true;
          continue;
        }
        cards.push(card);
        fresh += 1;
      }
      if (typeof onPage === 'function') onPage(page, cards.length);

      let nextOffset = null;
      for (const anchor of Array.from(doc.querySelectorAll('a[href*="?o="]'))) {
        try {
          const href = absUrl(anchor.getAttribute('href') || '', PAWCHIVE_ORIGIN);
          const url = new URL(href);
          const o = Number(url.searchParams.get('o'));
          if (!Number.isFinite(o)) continue;
          if (o > offset && (nextOffset == null || o < nextOffset)) nextOffset = o;
        } catch (_) { /* ignore */ }
      }

      if (reachedOld) {
        log(`Pawchive 列表已到达起始日期之前，提前结束翻页（已收集 ${cards.length} 个）`);
        break;
      }
      if (nextOffset == null || nextOffset <= offset || !fresh) break;
      offset = nextOffset;
      await sleepAbortable(Math.max(200, settings.requestDelay), signal);
    }
    return cards;
  }

  async function fetchPost(postId, signal, site = 'fantia') {
    if (site === 'fanbox') return fetchFanboxPost(postId, signal);
    if (site === 'patreon') return fetchPatreonPost(postId, signal);
    if (site === 'pawchive') throw new Error('Pawchive 请使用带作者信息的抓取路径');
    return fetchFantiaPost(postId, signal);
  }

  async function getPostEntry(postId, signal, site = 'fantia') {
    const cached = state.posts.get(String(postId));
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL) {
      // Older cache may still hold unresolved iframely wrappers; refresh them.
      if (site === 'pawchive' || site === 'fanbox') {
        const pending = (cached.cloudLinks || []).some((link) => isIframelyUrl(link && link.url))
          || (cached.unresolvedLinkPosts || []).some((row) => /(卡片链接待解析|Card link pending resolve)/.test(String(row && row.reason || '')));
        if (pending) {
          const refreshed = site === 'fanbox'
            ? await resolveFanboxCloudLinks(cached, signal)
            : await resolvePawchiveCloudLinks(cached, signal);
          state.posts.set(refreshed.meta.id, refreshed);
          return { entry: refreshed, fresh: true };
        }
      }
      return { entry: cached, fresh: false };
    }
    let entry;
    let raw = null;
    if (site === 'pawchive') {
      entry = await fetchPawchivePost(postId, signal);
    } else {
      raw = await fetchPost(postId, signal, site);
      if (site === 'patreon') {
        const payload = raw && raw.post ? raw : { post: raw, index: null };
        entry = extractPost(payload.post, site, payload.index);
        attachPatreonCollections(entry);
      } else if (site === 'fanbox') {
        entry = extractPost(raw, site);
        entry = await resolveFanboxCloudLinks(entry, signal);
      } else {
        entry = extractPost(raw, site);
      }
    }
    state.posts.set(entry.meta.id, entry);
    registerPlans(entry);
    if (!state.fanclub) {
      if (site === 'fanbox') {
        state.fanclub = {
          id: entry.meta.creatorId || entry.meta.fanclubId || '',
          name: entry.meta.fanclub || '',
          user: entry.meta.user || '',
          site: 'fanbox',
        };
      } else if (site === 'patreon') {
        state.fanclub = {
          id: entry.meta.fanclubId || '',
          name: entry.meta.fanclub || entry.meta.user || entry.meta.creatorId || '',
          user: entry.meta.creatorId || entry.meta.user || entry.meta.fanclubId || '',
          creatorId: entry.meta.creatorId || '',
          site: 'patreon',
        };
      } else if (site === 'pawchive') {
        const parts = splitPawchiveOwner(entry.meta.creatorId) || {
          service: entry.meta.service || '',
          userId: entry.meta.fanclubId || '',
        };
        state.fanclub = {
          id: entry.meta.creatorId || pawchiveOwnerKey(parts.service, parts.userId),
          name: entry.meta.user || parts.userId || '',
          user: entry.meta.user || parts.userId || '',
          service: parts.service || '',
          userId: parts.userId || '',
          site: 'pawchive',
        };
      } else if (raw && raw.fanclub) {
        state.fanclub = {
          id: String(raw.fanclub.id),
          name: raw.fanclub.name || '',
          user: raw.fanclub.creator_name || '',
          site: 'fantia',
        };
      }
    }
    return { entry, fresh: true };
  }

  async function resolveFanclubId(target, signal) {
    const site = targetSite(target);
    if (site === 'patreon') {
      const fanclub = await resolvePatreonCampaign(target, signal);
      return fanclub.id;
    }
    if (site === 'pawchive') {
      if (target.creatorId) return target.creatorId;
      if (target.service && target.userId) return pawchiveOwnerKey(target.service, target.userId);
      if (target.postId) {
        const { entry } = await getPostEntry(target.postId, signal, 'pawchive');
        if (!entry.meta.creatorId) throw new Error('无法从投稿中识别 Pawchive 作者');
        return entry.meta.creatorId;
      }
      throw new Error('请输入 Pawchive 作者主页或投稿链接');
    }
    if (target.fanclubId) return target.fanclubId;
    if (target.creatorId) return target.creatorId;
    const { entry } = await getPostEntry(target.postId, signal, site);
    if (site === 'fanbox') {
      if (!entry.meta.creatorId && !entry.meta.fanclubId) throw new Error('无法从投稿中识别 Fanbox 作者');
      return entry.meta.creatorId || entry.meta.fanclubId;
    }
    if (!entry.meta.fanclubId) throw new Error('无法从投稿中识别作者');
    return entry.meta.fanclubId;
  }

  async function listFantiaPosts(fanclubId, signal, onPage, options = {}) {
    const seen = new Set();
    const cards = [];
    const stopBeforeMs = options.stopBeforeMs == null ? null : Number(options.stopBeforeMs);
    for (let page = 1; page <= 1000; page += 1) {
      const html = await requestFantia(`/fanclubs/${fanclubId}/posts?page=${page}`, { json: false, signal });
      const doc = new DOMParser().parseFromString(html, 'text/html');
      let fresh = 0;
      let reachedOld = false;
      for (const card of parsePostCards(doc)) {
        if (seen.has(card.id)) continue;
        seen.add(card.id);
        if (stopBeforeMs != null && card.updatedMs != null && card.updatedMs < stopBeforeMs) {
          reachedOld = true;
          continue;
        }
        cards.push(card);
        fresh += 1;
      }
      onPage(page, cards.length);
      if (reachedOld) {
        log(`Fantia 列表已到达起始日期之前，提前结束翻页（已收集 ${cards.length} 个）`);
        break;
      }
      if (!fresh || !doc.querySelector('.pagination a[rel="next"], a[rel="next"]')) break;
      await sleepAbortable(Math.max(200, settings.requestDelay), signal);
    }
    return cards;
  }

  async function listFanboxPosts(creatorId, signal, onPage, options = {}) {
    const seen = new Set();
    const cards = [];
    let nextUrl = null;
    let page = 0;
    const stopBeforeMs = options.stopBeforeMs == null ? null : Number(options.stopBeforeMs);

    const pushPost = (post) => {
      const id = String(post.id);
      if (seen.has(id)) return { fresh: 0, old: false };
      seen.add(id);
      const publishedMs = parseDate(post.publishedDatetime);
      const updatedMs = parseDate(post.updatedDatetime) ?? publishedMs;
      if (stopBeforeMs != null && publishedMs != null && publishedMs < stopBeforeMs) {
        return { fresh: 0, old: true };
      }
      if (stopBeforeMs != null && publishedMs == null && updatedMs != null && updatedMs < stopBeforeMs) {
        return { fresh: 0, old: true };
      }
      cards.push({
        id,
        title: post.title || '',
        publishedMs,
        updatedMs,
        feeRequired: post.feeRequired,
        isRestricted: !!post.isRestricted,
      });
      return { fresh: 1, old: false };
    };

    // Prefer official pagination URLs when available.
    try {
      const paged = await requestFanbox(`post.paginateCreator${fanboxQuery({ creatorId, sort: 'newest' })}`, { signal });
      const pageUrls = (paged && paged.body && paged.body.pageUrls) || (paged && paged.pageUrls) || [];
      if (Array.isArray(pageUrls) && pageUrls.length) {
        for (const pageUrl of pageUrls) {
          if (signal && signal.aborted) break;
          page += 1;
          const data = await requestFanbox(pageUrl, { signal });
          const posts = (data && data.body && data.body.posts) || (data && data.posts) || [];
          let fresh = 0;
          let reachedOld = false;
          for (const post of posts) {
            const result = pushPost(post);
            fresh += result.fresh;
            if (result.old) reachedOld = true;
          }
          onPage(page, cards.length);
          if (reachedOld) {
            log(`Fanbox 列表已到达起始日期之前，提前结束翻页（已收集 ${cards.length} 个）`);
            break;
          }
          if (!fresh) break;
          await sleepAbortable(Math.max(200, settings.requestDelay), signal);
        }
        return cards;
      }
    } catch (error) {
      if (signal && signal.aborted) throw error;
      log(`Fanbox 分页目录读取失败，改用连续翻页：${error.message}`, 'warn');
    }

    while (page < 1000) {
      page += 1;
      let data;
      if (nextUrl) {
        data = await requestFanbox(nextUrl, { signal });
      } else {
        try {
          data = await requestFanbox(`post.listCreator${fanboxQuery({ creatorId, limit: 10, withPinned: true })}`, { signal });
        } catch (error) {
          if (signal && signal.aborted) throw error;
          log(`Fanbox 带置顶列表失败，改用不带 withPinned：${error.message}`, 'warn');
          data = await requestFanbox(`post.listCreator${fanboxQuery({ creatorId, limit: 10 })}`, { signal });
        }
      }
      const body = (data && data.body) || data || {};
      const posts = body.posts || [];
      let fresh = 0;
      let reachedOld = false;
      for (const post of posts) {
        const result = pushPost(post);
        fresh += result.fresh;
        if (result.old) reachedOld = true;
      }
      onPage(page, cards.length);
      if (reachedOld) {
        log(`Fanbox 列表已到达起始日期之前，提前结束翻页（已收集 ${cards.length} 个）`);
        break;
      }
      nextUrl = body.nextUrl || null;
      if (!nextUrl || !fresh) break;
      await sleepAbortable(Math.max(200, settings.requestDelay), signal);
    }
    return cards;
  }

  async function listPosts(ownerId, signal, onPage, site = 'fantia', options = {}) {
    if (site === 'fanbox') return listFanboxPosts(ownerId, signal, onPage, options);
    if (site === 'patreon') return listPatreonPosts(ownerId, signal, onPage, options);
    if (site === 'pawchive') return listPawchivePosts(ownerId, signal, onPage, options);
    return listFantiaPosts(ownerId, signal, onPage, options);
  }

  async function ensurePlans(ownerId, signal, site = 'fantia') {
    if (!ownerId) return;
    const ownerKey = planOwnerKey(site, ownerId);
    const sameOwner = state.plansFor === String(ownerId) && state.fanclub && state.fanclub.site === site;
    // 同一作者只拉一次方案；若尚未完成自动勾选，则只补检测。
    if (sameOwner && state.unlockedPlanIds) return;
    if (sameOwner && !state.unlockedPlanIds && state.planAutoTried === ownerKey) return;
    if (state.planAutoKey !== ownerKey) state.planManual = false;

    if (!sameOwner) {
      state.plansFor = String(ownerId);
      state.plans = new Map();
      if (!((site === 'patreon' || site === 'pawchive') && state.fanclub && String(state.fanclub.id) === String(ownerId))) {
        state.fanclub = null;
      }
      state.unlockedPlanIds = null;
      state.planAutoTried = '';
      renderPlans(t('reading_plans'));
    }

    let creatorHint = null;
    let fantiaPlansHtml = '';

    if (site === 'pawchive') {
      const parts = splitPawchiveOwner(ownerId);
      if (!state.fanclub || state.fanclub.site !== 'pawchive' || String(state.fanclub.id) !== String(ownerId)) {
        if (parts) {
          try {
            const html = await requestPawchive(pawchiveUserUrl(parts.service, parts.userId), { signal });
            const doc = new DOMParser().parseFromString(html, 'text/html');
            state.fanclub = parsePawchiveUserFromDoc(doc, parts);
          } catch (error) {
            state.fanclub = {
              id: String(ownerId),
              name: (parts && parts.userId) || String(ownerId),
              user: (parts && parts.userId) || String(ownerId),
              service: (parts && parts.service) || '',
              userId: (parts && parts.userId) || '',
              site: 'pawchive',
            };
            log(`Pawchive 作者页读取失败，使用链接信息继续：${error.message}`, 'warn');
          }
        }
      }
      state.plans = new Map();
      renderTargetInfo();
      renderPlans(t('paw_no_plans'));
      renderCollections();
      const unlocked = new Set([FREE_PLAN_KEY]);
      applyUnlockedPlanSelection(site, ownerId, unlocked);
      state.planAutoTried = ownerKey;
      return;
    }

    if (site === 'patreon') {
      try {
        if (!(state.fanclub && state.fanclub.site === 'patreon' && String(state.fanclub.id) === String(ownerId))) {
          await resolvePatreonCampaign({ site: 'patreon', campaignId: ownerId }, signal);
        }
        const campaignData = await requestPatreon(`/api/campaigns/${ownerId}${patreonQuery({
          include: 'rewards,creator',
          'fields[campaign]': 'name,url,vanity,currency,avatar_photo_url,patron_count,is_nsfw,creation_name',
          'fields[reward]': 'amount_cents,title,description,is_free_tier,patron_amount_cents,published',
          'fields[user]': 'full_name,url,vanity',
          'json-api-version': '1.0',
        })}`, { signal });
        const index = patreonResourceIndex(campaignData);
        registerPatreonRewardsFromIndex(index);
        const campaign = campaignData.data;
        const attrs = (campaign && campaign.attributes) || {};
        const slug = patreonCreatorSlug(campaign, state.fanclub && state.fanclub.creatorId);
        state.fanclub = {
          id: String(campaign.id || ownerId),
          name: attrs.name || slug || String(ownerId),
          user: slug || attrs.name || String(ownerId),
          creatorId: slug || '',
          site: 'patreon',
          currency: attrs.currency || 'USD',
        };
        // Also collect tiers seen from already fetched posts.
        for (const entry of state.posts.values()) {
          if (String(entry.meta.fanclubId) !== String(ownerId)) continue;
          for (const plan of entry.plans) if (plan && !state.plans.has(plan.id)) state.plans.set(plan.id, plan);
        }
        if (!state.plans.has(PATREONS_PLAN_KEY)) {
          state.plans.set(PATREONS_PLAN_KEY, normalizePlan({ id: PATREONS_PLAN_KEY, name: t('all_paid_patrons'), price: '' }));
        }
      } catch (error) {
        log(`Patreon 方案读取失败：${error.message}`, 'warn');
        if (!state.fanclub) state.fanclub = { id: String(ownerId), name: String(ownerId), user: String(ownerId), site: 'patreon' };
      }
    } else if (site === 'fanbox') {
      try {
        const [creatorData, planData] = await Promise.all([
          requestFanbox(`creator.get${fanboxQuery({ creatorId: ownerId })}`, { signal }),
          requestFanbox(`plan.listCreator${fanboxQuery({ creatorId: ownerId })}`, { signal }),
        ]);
        const creator = (creatorData && creatorData.body) || creatorData || {};
        creatorHint = creator;
        const user = creator.user || {};
        state.fanclub = {
          id: creator.creatorId || ownerId,
          name: creator.creatorId || user.name || ownerId,
          user: user.name || creator.creatorId || ownerId,
          site: 'fanbox',
        };
        const plans = (planData && planData.body && planData.body.plans) || (planData && planData.plans) || [];
        for (const plan of plans) {
          const fee = Number(plan.fee ?? plan.price) || 0;
          const normalized = normalizePlan({
            // Fanbox posts only expose feeRequired, so key plans by fee for stable filtering.
            id: fee > 0 ? `fee:${fee}` : (plan.id != null ? plan.id : 'free'),
            name: plan.title || plan.name || (fee > 0 ? t('fee_jpy', { fee: fee.toLocaleString() }) : t('free')),
            price: fee || '',
          });
          if (normalized) state.plans.set(normalized.id, normalized);
        }
      } catch (error) {
        log(`Fanbox 方案读取失败：${error.message}`, 'warn');
        state.fanclub = { id: ownerId, name: ownerId, user: ownerId, site: 'fanbox' };
      }
    } else {
      try {
        const data = await requestFantia(`/api/v1/fanclubs/${ownerId}`, { signal });
        const fanclub = data.fanclub || data;
        state.fanclub = {
          id: String(fanclub.id || ownerId),
          name: fanclub.name || fanclub.fanclub_name || '',
          user: fanclub.creator_name || (fanclub.user && fanclub.user.name) || '',
          site: 'fantia',
        };
        for (const plan of fanclub.plans || []) {
          const normalized = normalizePlan(plan);
          if (normalized) state.plans.set(normalized.id, normalized);
          if (plan && (plan.joined || plan.is_joined || plan.current || plan.joined_at)) {
            // API 若直接标记已加入，先记下来，后续 HTML 再补全。
            if (!state.unlockedPlanIds) state.unlockedPlanIds = new Set([FREE_PLAN_KEY]);
            state.unlockedPlanIds.add(String(normalized ? normalized.id : plan.id));
          }
        }
      } catch (error) {
        log(`方案接口读取失败，尝试解析方案页面：${error.message}`, 'warn');
        try {
          fantiaPlansHtml = await requestFantia(`/fanclubs/${ownerId}/plans`, { json: false, signal });
          const doc = new DOMParser().parseFromString(fantiaPlansHtml, 'text/html');
          for (const node of doc.querySelectorAll('[id^="plan-id-"]')) {
            const id = node.id.replace('plan-id-', '');
            const title = node.querySelector('.plan-title');
            const price = node.querySelector('.plan-price');
            const priceMatch = price && price.textContent.match(/([\d,]+)\s*(?:JPY|円|日元)/i);
            state.plans.set(id, {
              id,
              name: (title && title.textContent.trim()) || t('plan_n', { id }),
              price: priceMatch ? Number(priceMatch[1].replace(/,/g, '')) : '',
            });
          }
        } catch (fallbackError) {
          log(`方案页面读取失败：${fallbackError.message}`, 'warn');
        }
        const cachedEntry = Array.from(state.posts.values()).find((entry) => entry.meta.fanclubId === String(ownerId));
        if (cachedEntry) {
          state.fanclub = { id: String(ownerId), name: cachedEntry.meta.fanclub, user: cachedEntry.meta.user, site: 'fantia' };
        }
      }
    }

    for (const entry of state.posts.values()) {
      const sameOwnerEntry = site === 'fanbox'
        ? (entry.meta.creatorId === String(ownerId) || entry.meta.fanclubId === String(ownerId))
        : entry.meta.fanclubId === String(ownerId);
      if (!sameOwnerEntry) continue;
      for (const plan of entry.plans) if (plan && !state.plans.has(plan.id)) state.plans.set(plan.id, plan);
      if (site === 'patreon') attachPatreonCollections(entry);
    }

    let unlocked = state.unlockedPlanIds;
    if (site === 'patreon') {
      unlocked = await detectPatreonUnlockedPlanIds(ownerId, signal);
    } else if (site === 'fanbox') {
      unlocked = await detectFanboxUnlockedPlanIds(ownerId, signal, creatorHint);
    } else if (!unlocked || unlocked.size <= 1) {
      unlocked = fantiaPlansHtml
        ? (() => {
            const joined = parseFantiaJoinedPlanIds(fantiaPlansHtml, state.plans);
            const set = new Set([FREE_PLAN_KEY, ...joined]);
            return set;
          })()
        : await detectFantiaUnlockedPlanIds(ownerId, signal, state.plans);
    }

    renderTargetInfo();
    renderPlans();
    const applied = applyUnlockedPlanSelection(site, ownerId, unlocked);
    state.planAutoTried = ownerKey;
    if (!applied && unlocked) {
      // 用户已手动改过勾选时，仍记录检测结果，避免下次覆盖。
      state.unlockedPlanIds = new Set(Array.from(unlocked).map(String));
    }
  }

  function planOwnerKey(site, ownerId) {
    return `${site || 'fantia'}:${ownerId || ''}`;
  }

  function markPlanSelectionManual() {
    state.planManual = true;
  }

  function parseFantiaJoinedPlanIds(html, plans) {
    const joined = new Set();
    if (!html) return joined;
    const doc = new DOMParser().parseFromString(String(html), 'text/html');
    const nodes = Array.from(doc.querySelectorAll('.module.plan, [id^="plan-id-"]'));
    for (const node of nodes) {
      const block = node.closest('.list-group-item') || node;
      const textContent = block.textContent || '';
      const unsub = block.querySelector('a[href*="/orders/delete"], a[href*="/users/plans/"][href*="delete"]');
      const joinedHint = !!(unsub || /退订方案|退会する|ご利用中|参加中|加入中/.test(textContent));
      if (!joinedHint) continue;

      const idNode = block.id && block.id.startsWith('plan-id-')
        ? block
        : (block.querySelector('[id^="plan-id-"]') || node);
      const id = idNode && idNode.id ? idNode.id.replace(/^plan-id-/, '') : '';
      if (id) joined.add(String(id));

      const titleNode = block.querySelector('.plan-title');
      const title = titleNode ? titleNode.textContent.trim() : '';
      const priceText = ((block.querySelector('.plan-price') || {}).textContent || '');
      const priceMatch = priceText.match(/([\d,]+)\s*(?:JPY|円|日元)/i);
      const price = priceMatch ? Number(priceMatch[1].replace(/,/g, '')) : null;

      for (const plan of (plans || new Map()).values()) {
        if (title && plan.name && title === plan.name) joined.add(String(plan.id));
        if (price != null && Number(plan.price) === price) joined.add(String(plan.id));
        if ((Number(plan.price) || 0) === 0 && /無料|免费|free/i.test(title)) joined.add(String(plan.id));
      }
    }
    return joined;
  }

  async function detectFantiaUnlockedPlanIds(ownerId, signal, knownPlans) {
    try {
      const html = await requestFantia(`/fanclubs/${ownerId}/plans`, { json: false, signal });
      const joined = parseFantiaJoinedPlanIds(html, knownPlans || state.plans);
      const unlocked = new Set([FREE_PLAN_KEY, ...Array.from(joined).map(String)]);
      return unlocked;
    } catch (error) {
      log(`Fantia 已加入方案检测失败：${error.message}`, 'warn');
      return null;
    }
  }

  async function detectFanboxUnlockedPlanIds(ownerId, signal, creator) {
    const unlocked = new Set([FREE_PLAN_KEY]);
    let supportedFee = null;
    try {
      const data = await requestFanbox('plan.listSupporting', { signal });
      const plans = (data && data.body && data.body.plans) || (data && data.plans) || [];
      const matched = plans.filter((plan) => {
        const creatorId = plan.creatorId
          || (plan.creator && plan.creator.creatorId)
          || (plan.user && plan.user.creatorId)
          || '';
        return String(creatorId) === String(ownerId);
      });
      if (matched.length) {
        supportedFee = Math.max(0, ...matched.map((plan) => Number(plan.fee ?? plan.price) || 0));
      } else if (creator && creator.isSupported === false) {
        supportedFee = 0;
      } else if (creator && creator.isSupported === true) {
        supportedFee = null;
      } else {
        supportedFee = 0;
      }
    } catch (error) {
      log(`Fanbox 赞助方案检测失败：${error.message}`, 'warn');
      if (creator && creator.isSupported === false) supportedFee = 0;
      else return null;
    }

    if (supportedFee == null) return null;
    for (const plan of state.plans.values()) {
      const fee = Number(plan.price) || 0;
      if (fee <= supportedFee) unlocked.add(String(plan.id));
    }
    return unlocked;
  }

  function applyUnlockedPlanSelection(site, ownerId, unlockedIds) {
    if (!unlockedIds) return false;
    const key = planOwnerKey(site, ownerId);
    if (state.planAutoKey === key && state.planManual) return false;

    const unlocked = new Set(Array.from(unlockedIds).map(String));
    unlocked.add(FREE_PLAN_KEY);
    const allIds = [FREE_PLAN_KEY, ...Array.from(state.plans.keys()).map(String)];
    const excluded = allIds.filter((id) => !unlocked.has(id));
    const prev = (settings.excludedPlans || []).map(String).sort().join(',');
    const next = excluded.slice().sort().join(',');
    settings.excludedPlans = excluded;
    state.unlockedPlanIds = unlocked;
    state.planAutoKey = key;
    state.planManual = false;
    if (prev !== next) saveSettings();
    renderPlans();
    applyFilters();

    const selectedLabels = [];
    if (unlocked.has(FREE_PLAN_KEY)) selectedLabels.push(t('free_content'));
    for (const plan of state.plans.values()) {
      if (unlocked.has(String(plan.id))) selectedLabels.push(plan.name || plan.id);
    }
    state.planAutoTried = key;
    if (prev !== next) recordFilterChange('autoPlans');
    log(t('msg_auto_plans', { labels: selectedLabels.join(IS_EN ? ', ' : '、') || t('free_content') }), 'ok');
    return true;
  }

  function registerPlans(entry) {
    let changed = false;
    for (const plan of entry.plans) {
      if (plan && !state.plans.has(plan.id)) {
        state.plans.set(plan.id, plan);
        changed = true;
      }
    }
    if (changed) renderPlans();
  }

  // ---------- Crawl ----------

  async function crawl() {
    if (state.crawling) return;
    syncTargetWithCurrentPage(true);
    let target = parseTarget(settings.target);
    if (!target) {
      recordDiagnostic('crawl.invalid_target', { target: settings.target });
      log(t('msg_need_target', { site: siteLabel(PAGE_SITE) }), 'bad');
      return;
    }

    let site = targetSite(target);
    maybePreferSiteTemplate(site);
    if (PAGE_SITE !== site) {
      recordDiagnostic('crawl.cross_site_target', { target: settings.target });
      log(t('msg_cross_site', { page: siteLabel(PAGE_SITE), target: siteLabel(site) }), 'bad');
      settings.target = targetFromLocation() || '';
      rememberTargetForSite(PAGE_SITE, settings.target);
      saveSettings();
      if (ui) fillForm();
      return;
    }

    const controller = new AbortController();
    state.crawlAbort = controller;
    state.crawling = true;
    state.crawlProgress = { done: 0, total: 0 };
    renderCrawlProgress();
    state.order = [];
    applyFilters();
    renderButtons();
    clearLog();
    const diagnostic = state.crawlDiagnostic = beginDiagnosticTask('crawl.start', { ...diagnosticFilterState(), inputs: diagnosticInputs(), config: diagnosticConfig() });

    let phase = 'target';
    try {
      let cards;
      if (target.postId && settings.scope === 'post') {
        cards = [{ id: target.postId, updatedMs: null }];
        log(t('msg_crawl_one', { site: siteLabel(site), id: target.postId }));
        if (site === 'pawchive') {
          rememberPawchivePostHint({
            id: target.postId,
            service: target.service,
            userId: target.userId,
            url: target.service && target.userId
              ? pawchivePostUrl(target.service, target.userId, target.postId)
              : '',
          });
          if (target.creatorId || (target.service && target.userId)) {
            await ensurePlans(target.creatorId || pawchiveOwnerKey(target.service, target.userId), controller.signal, site);
          }
        }
      } else {
        const ownerId = await resolveFanclubId(target, controller.signal);
        await ensurePlans(ownerId, controller.signal, site);
        if (site === 'patreon') {
          await ensurePatreonCollections(ownerId, controller.signal, target.collectionId || '');
        }
        log(t('msg_crawl_list', { site: siteLabel(site), owner: state.fanclub && state.fanclub.user ? state.fanclub.user : ownerId }));
        const fromMs = settings.dateFrom ? dateInputToMs(settings.dateFrom, false) : null;
        const toMs = settings.dateTo ? dateInputToMs(settings.dateTo, true) : null;
        // List APIs are newest-first; stop paging after crossing the lower bound.
        const stopBeforeMs = fromMs == null ? null : shiftLocalDays(fromMs, -1);
        phase = 'list';
        recordTaskDiagnostic(diagnostic, 'crawl.list_start', { fromMs, toMs, stopBeforeMs });
        const allCards = await listPosts(ownerId, controller.signal, (page, total) => {
          setStatus(t('msg_list_page', { page, total }));
          state.crawlProgress.total = Math.max(state.crawlProgress.total, Number(total) || 0);
          renderCrawlProgress();
        }, site, { stopBeforeMs });
        cards = allCards.filter((card) => {
          const published = card.publishedMs != null ? card.publishedMs : card.updatedMs;
          if (fromMs != null && published != null && published < fromMs) return false;
          if (toMs != null && published != null && published > toMs) return false;
          // If only updatedMs exists, keep a soft lower bound to avoid missing edited-in-range old posts.
          if (stopBeforeMs != null && card.publishedMs == null && card.updatedMs != null && card.updatedMs < stopBeforeMs) return false;
          return true;
        });
        if (site === 'patreon' && target.collectionId) {
          const wanted = String(target.collectionId);
          const before = cards.length;
          cards = cards.filter((card) => collectionIdsForPost(card.id, card.collectionIds || []).includes(wanted));
          // If list endpoint lacks collection relations, fall back to known post_ids.
          if (!cards.length) {
            const known = state.collections.get(wanted);
            if (known && known.postIds && known.postIds.length) {
              cards = known.postIds.map((id) => ({ id: String(id), updatedMs: null, publishedMs: null, collectionIds: [wanted] }));
              log(t('msg_collection_fallback', { id: wanted, n: cards.length }));
            }
          } else if (cards.length !== before) {
            log(t('msg_collection_filter', { id: wanted, before, after: cards.length }));
          }
        }
        log(`${t('msg_found_posts', { total: allCards.length })}${allCards.length !== cards.length ? t('msg_preskip', { n: allCards.length - cards.length }) : ''}`);
        recordTaskDiagnostic(diagnostic, 'crawl.list', { found: allCards.length, selected: cards.length });
        state.crawlProgress.total = cards.length;
        renderCrawlProgress();
      }

      phase = 'posts';
      state.crawlProgress.total = cards.length;
      renderCrawlProgress();
      for (let i = 0; i < cards.length; i += 1) {
        if (controller.signal.aborted) break;
        const id = cards[i].id;
        setStatus(t('msg_reading_post', { i: i + 1, total: cards.length, id }));
        try {
          const { entry, fresh } = await getPostEntry(id, controller.signal, site);
          state.order.push(entry.meta.id);
          state.crawlProgress.done = i + 1;
          renderCrawlProgress();
          if (fresh && i < cards.length - 1) await sleepAbortable(settings.requestDelay, controller.signal);
          if (i % 3 === 0 || i === cards.length - 1) applyFilters();
        } catch (error) {
          if (controller.signal.aborted) break;
          rememberDiagnosticFailure(diagnostic, recordTaskDiagnostic(diagnostic, 'crawl.post_failed', { index: i + 1, ...diagnosticError(error) }));
          log(t('msg_post_fail', { id, error: error.message }), 'bad');
        }
      }

      applyFilters();
      const result = state.filtered;
      finishDiagnosticTask(diagnostic, 'crawl.finish', { stopped: controller.signal.aborted, posts: result.posts, files: result.items.length, locked: result.locked, streamOnly: result.streamOnly, ...diagnosticFilterState(), config: diagnosticConfig() });
      log(controller.signal.aborted ? t('msg_crawl_stopped') : t('msg_crawl_done', { posts: result.posts, files: result.items.length }), controller.signal.aborted ? 'warn' : 'ok');
      if (result.locked) log(t('msg_crawl_locked', { n: result.locked }), 'warn');
      if (result.streamOnly) log(t('msg_crawl_stream', { n: result.streamOnly }), 'warn');
    } catch (error) {
      if (controller.signal.aborted) finishDiagnosticTask(diagnostic, 'crawl.stopped', { phase });
      else {
        const failure = recordTaskDiagnostic(diagnostic, 'crawl.failed', { phase, ...diagnosticError(error) });
        rememberDiagnosticFailure(diagnostic, failure, failure);
      }
      if (error.name !== 'AbortError') log(t('msg_crawl_fail', { error: error.message }), 'bad');
    } finally {
      state.crawling = false;
      state.crawlProgress.done = state.crawlProgress.total;
      renderCrawlProgress();
      state.crawlAbort = null;
      state.crawlDiagnostic = null;
      setStatus(state.filtered.items.length ? t('msg_ready_files', { n: state.filtered.items.length }) : t('msg_no_downloadable'));
      renderButtons();
      if (!controller.signal.aborted && state.filtered.items.length) switchTab('download');
    }
  }

  function stopCrawl() {
    if (state.crawlAbort) {
      recordTaskDiagnostic(state.crawlDiagnostic, 'crawl.stop_requested');
      state.crawlAbort.abort();
    }
  }

  function applyFilters() {
    const entries = state.order.map((id) => state.posts.get(id)).filter(Boolean);
    state.filtered = filterEntries(entries, settings);
    renderSummary();
    schedulePreview();
    renderBadge();
  }

  // ---------- Downloads ----------

  function startDownload() {
    if (!hasNativeDownload()) {
      const diagnostic = beginDiagnosticTask('download.api_unavailable', { inputs: diagnosticInputs(), config: diagnosticConfig() });
      rememberDiagnosticFailure(diagnostic, diagnostic.start, diagnostic.start);
      log(t('msg_no_download_api'), 'bad');
      return;
    }
    if (state.crawling || state.dl?.running) return;
    const all = state.filtered.items.slice();
    if (!all.length) {
      recordDiagnostic('download.empty', { ...diagnosticFilterState(), inputs: diagnosticInputs(), config: diagnosticConfig() });
      log(t('msg_no_files'), 'warn');
      return;
    }
    const mode = archiveScope(settings.template);
    const groups = archiveGroups(all);
    const queue = [];
    const zipGroups = [];
    let skippedMembers = 0;
    let partiallySkippedZips = 0;
    for (const [index, group] of groups.entries()) {
      const members = group.members.filter((item) => !(settings.skipDownloaded && state.history.has(item.key)));
      const skippedByHistory = group.members.length - members.length;
      skippedMembers += skippedByHistory;
      if (mode !== 'none' && skippedByHistory && members.length) partiallySkippedZips += 1;
      const groupIndex = index + 1;
      if (mode !== 'none' && zipGroups.length < DIAGNOSTIC_ARCHIVE_LIMIT) {
        zipGroups.push({ groupIndex, totalMembers: group.members.length, queuedMembers: members.length, skippedByHistory });
      }
      if (members.length) queue.push({ ...group, members, groupIndex, attempts: 0 });
    }
    const skippedGroups = groups.length - queue.length;
    const passwordInput = ui?.$('fdl-zip-password');
    const zipPassword = mode !== 'none' && queue.length ? (passwordInput?.value || '') : '';
    if (zipPassword && !globalThis.crypto?.subtle) {
      log(t('err_zip_crypto'), 'bad');
      return;
    }
    if (zipPassword) passwordInput.value = '';
    if (state.dl) state.dl.zipPassword = '';
    state.dl = {
      running: true,
      paused: false,
      archiveSettings: mode === 'none' ? null : { ...settings },
      zipPassword,
      queue,
      active: new Map(),
      done: 0,
      skipped: mode === 'none' ? all.length - queue.length : skippedGroups,
      failed: [],
      total: mode === 'none' ? all.length : groups.length,
      startedAt: Date.now(),
    };
    state.dl.diagnostic = beginDiagnosticTask('download.start', {
      queued: queue.length, skipped: state.dl.skipped, skipDownloaded: Boolean(settings.skipDownloaded),
      template: settings.template, archive: mode !== 'none', concurrency: mode !== 'none' ? 1 : Math.min(Math.max(Number(settings.concurrency) || 1, 1), 6),
      historyEntries: state.history.size, totalMembers: all.length, skippedMembers,
      ...(mode !== 'none' ? { zipGroups, omittedZipGroups: groups.length - zipGroups.length, partiallySkippedZips } : {}),
      inputs: diagnosticInputs(), config: diagnosticConfig(),
    });
    log(`${mode !== 'none' ? t('msg_archive_start', { n: queue.length }) : t('msg_start_download', { n: queue.length })}${state.dl.skipped ? t('msg_skip_downloaded', { n: state.dl.skipped }) : ''}`);
    switchTab('download');
    pump();
  }

  function pump() {
    const dl = state.dl;
    if (!dl || !dl.running) return;
    startProgressTicker();
    if (!dl.paused) {
      const limit = dl.archiveSettings ? 1 : Math.min(Math.max(Number(settings.concurrency) || 1, 1), 6);
      while (dl.active.size < limit && dl.queue.length) launch(dl.queue.shift());
    }
    if (!dl.active.size && !dl.queue.length) {
      dl.running = false;
      if (!dl.failed.length) dl.zipPassword = '';
      if (progressTimer) {
        clearInterval(progressTimer);
        progressTimer = 0;
      }
      const seconds = Math.round((Date.now() - dl.startedAt) / 1000);
      finishDiagnosticTask(dl.diagnostic, 'download.finish', { done: dl.done, failed: dl.failed.length, skipped: dl.skipped, seconds });
      log(t('msg_download_end', { done: dl.done, failed: dl.failed.length, skipped: dl.skipped, seconds }), dl.failed.length ? 'warn' : 'ok');
      setStatus(dl.failed.length ? t('msg_download_end_fail', { n: dl.failed.length }) : t('msg_download_all_done'));
    }
    renderButtons();
    scheduleProgress();
  }

  function textDataUrl(text) {
    return `data:text/plain;charset=utf-8,${encodeURIComponent(`\ufeff${text || ''}`)}`;
  }

  function requestBinary(url, onprogress) {
    let request;
    let rejectPromise;
    const promise = new Promise((resolve, reject) => {
      rejectPromise = reject;
      request = crossOriginXhr({
        method: 'GET', url, responseType: 'arraybuffer',
        onprogress,
        onload: (response) => {
          if (response.status < 200 || response.status >= 300 || !response.response) {
            reject(new Error(`HTTP ${response.status || 0}`));
            return;
          }
          resolve(response.response);
        },
        onerror: (error) => reject(error || new Error('network error')),
        ontimeout: () => reject(new Error('timeout')),
      });
    });
    return { promise, abort: () => { try { request && request.abort(); } catch (_) { /* ignore */ } rejectPromise(new Error('USER_CANCELED')); } };
  }

  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
      let value = i;
      for (let bit = 0; bit < 8; bit += 1) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
      table[i] = value >>> 0;
    }
    return table;
  })();

  async function crc32(bytes) {
    let crc = 0xffffffff;
    const slice = 1024 * 1024;
    for (let start = 0; start < bytes.length; start += slice) {
      const end = Math.min(start + slice, bytes.length);
      for (let i = start; i < end; i += 1) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ bytes[i]) & 0xff];
      await sleep(0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  // Vendored zip.js 2.25.1: lib/core/streams/codecs/aes-hmac-sha1.js.
  // PBKDF2 is provided by Web Crypto instead. Initialize the engine lazily.
  let createZipAesEngine;
  function zipAesEngine() {
    if (createZipAesEngine) return createZipAesEngine;
    /*
     Copyright (c) 2026 Gildas Lormeau. All rights reserved.

     Redistribution and use in source and binary forms, with or without
     modification, are permitted provided that the following conditions are met:

     1. Redistributions of source code must retain the above copyright notice,
     this list of conditions and the following disclaimer.

     2. Redistributions in binary form must reproduce the above copyright
     notice, this list of conditions and the following disclaimer in
     the documentation and/or other materials provided with the distribution.

     3. The names of the authors may not be used to endorse or promote products
     derived from this software without specific prior written permission.

     THIS SOFTWARE IS PROVIDED ''AS IS'' AND ANY EXPRESSED OR IMPLIED WARRANTIES,
     INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND
     FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL JCRAFT,
     INC. OR ANY CONTRIBUTORS TO THIS SOFTWARE BE LIABLE FOR ANY DIRECT, INDIRECT,
     INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
     LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA,
     OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF
     LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
     NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE,
     EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
     */

    const BLOCK_LENGTH = 16;
    const ROUND_KEYS_LENGTH = 60;
    const SHA1_BLOCK_LENGTH = 64;
    const SHA1_DIGEST_LENGTH = 20;
    const SHA1_SCHEDULE_LENGTH = 16;
    const SHA1_LENGTH_OFFSET = 56;
    const SHA1_PADDING = new Uint8Array([0x80]);
    const SHA1_ZERO = new Uint8Array(1);
    const SHA1_INITIAL_STATE = new Int32Array([0x67452301, 0xEFCDAB89, 0x98BADCFE, 0x10325476, 0xC3D2E1F0]);
    const HMAC_INNER_PADDING = 0x36;
    const HMAC_OUTER_PADDING = 0x5c;
    const S_BOX = new Uint8Array(256);
    const T0 = new Int32Array(256);
    const T1 = new Int32Array(256);
    const T2 = new Int32Array(256);
    const T3 = new Int32Array(256);

    let tablesInitialized = false;


    function createEngine(key, authenticationKey) {
      initTables();
      const roundKeys = new Int32Array(ROUND_KEYS_LENGTH);
      const rounds = expandKey(key, roundKeys);
      const keystream = new Int32Array(BLOCK_LENGTH / 4);
      const hmac = createHmac(authenticationKey);
      let counter0 = 0;
      let counter1 = 0;
      let counter2 = 0;
      let counter3 = 0;
      return {
        process(data, decrypt) {
          if (decrypt) {
            hmac.update(data, 0, data.length);
          }
          encrypt(data);
          if (!decrypt) {
            hmac.update(data, 0, data.length);
          }
        },
        digest() {
          return hmac.digest();
        }
      };

      function encrypt(data) {
        const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
        const length = data.length;
        let offset = 0;
        for (; offset + BLOCK_LENGTH <= length; offset += BLOCK_LENGTH) {
          nextKeystream();
          view.setInt32(offset, view.getInt32(offset) ^ keystream[0]);
          view.setInt32(offset + 4, view.getInt32(offset + 4) ^ keystream[1]);
          view.setInt32(offset + 8, view.getInt32(offset + 8) ^ keystream[2]);
          view.setInt32(offset + 12, view.getInt32(offset + 12) ^ keystream[3]);
        }
        if (offset < length) {
          nextKeystream();
          for (let indexByte = 0; offset < length; offset++, indexByte++) {
            data[offset] ^= keystream[indexByte >> 2] >>> (24 - 8 * (indexByte & 3));
          }
        }
      }

      function nextKeystream() {
        counter0 = (counter0 + 1) | 0;
        if (!counter0) {
          counter1 = (counter1 + 1) | 0;
          if (!counter1) {
            counter2 = (counter2 + 1) | 0;
            if (!counter2) {
              counter3 = (counter3 + 1) | 0;
            }
          }
        }
        let s0 = swapBytes(counter0) ^ roundKeys[0];
        let s1 = swapBytes(counter1) ^ roundKeys[1];
        let s2 = swapBytes(counter2) ^ roundKeys[2];
        let s3 = swapBytes(counter3) ^ roundKeys[3];
        let t0 = T0[s0 >>> 24] ^ T1[(s1 >>> 16) & 255] ^ T2[(s2 >>> 8) & 255] ^ T3[s3 & 255] ^ roundKeys[4];
        let t1 = T0[s1 >>> 24] ^ T1[(s2 >>> 16) & 255] ^ T2[(s3 >>> 8) & 255] ^ T3[s0 & 255] ^ roundKeys[5];
        let t2 = T0[s2 >>> 24] ^ T1[(s3 >>> 16) & 255] ^ T2[(s0 >>> 8) & 255] ^ T3[s1 & 255] ^ roundKeys[6];
        let t3 = T0[s3 >>> 24] ^ T1[(s0 >>> 16) & 255] ^ T2[(s1 >>> 8) & 255] ^ T3[s2 & 255] ^ roundKeys[7];
        s0 = T0[t0 >>> 24] ^ T1[(t1 >>> 16) & 255] ^ T2[(t2 >>> 8) & 255] ^ T3[t3 & 255] ^ roundKeys[8];
        s1 = T0[t1 >>> 24] ^ T1[(t2 >>> 16) & 255] ^ T2[(t3 >>> 8) & 255] ^ T3[t0 & 255] ^ roundKeys[9];
        s2 = T0[t2 >>> 24] ^ T1[(t3 >>> 16) & 255] ^ T2[(t0 >>> 8) & 255] ^ T3[t1 & 255] ^ roundKeys[10];
        s3 = T0[t3 >>> 24] ^ T1[(t0 >>> 16) & 255] ^ T2[(t1 >>> 8) & 255] ^ T3[t2 & 255] ^ roundKeys[11];
        t0 = T0[s0 >>> 24] ^ T1[(s1 >>> 16) & 255] ^ T2[(s2 >>> 8) & 255] ^ T3[s3 & 255] ^ roundKeys[12];
        t1 = T0[s1 >>> 24] ^ T1[(s2 >>> 16) & 255] ^ T2[(s3 >>> 8) & 255] ^ T3[s0 & 255] ^ roundKeys[13];
        t2 = T0[s2 >>> 24] ^ T1[(s3 >>> 16) & 255] ^ T2[(s0 >>> 8) & 255] ^ T3[s1 & 255] ^ roundKeys[14];
        t3 = T0[s3 >>> 24] ^ T1[(s0 >>> 16) & 255] ^ T2[(s1 >>> 8) & 255] ^ T3[s2 & 255] ^ roundKeys[15];
        s0 = T0[t0 >>> 24] ^ T1[(t1 >>> 16) & 255] ^ T2[(t2 >>> 8) & 255] ^ T3[t3 & 255] ^ roundKeys[16];
        s1 = T0[t1 >>> 24] ^ T1[(t2 >>> 16) & 255] ^ T2[(t3 >>> 8) & 255] ^ T3[t0 & 255] ^ roundKeys[17];
        s2 = T0[t2 >>> 24] ^ T1[(t3 >>> 16) & 255] ^ T2[(t0 >>> 8) & 255] ^ T3[t1 & 255] ^ roundKeys[18];
        s3 = T0[t3 >>> 24] ^ T1[(t0 >>> 16) & 255] ^ T2[(t1 >>> 8) & 255] ^ T3[t2 & 255] ^ roundKeys[19];
        t0 = T0[s0 >>> 24] ^ T1[(s1 >>> 16) & 255] ^ T2[(s2 >>> 8) & 255] ^ T3[s3 & 255] ^ roundKeys[20];
        t1 = T0[s1 >>> 24] ^ T1[(s2 >>> 16) & 255] ^ T2[(s3 >>> 8) & 255] ^ T3[s0 & 255] ^ roundKeys[21];
        t2 = T0[s2 >>> 24] ^ T1[(s3 >>> 16) & 255] ^ T2[(s0 >>> 8) & 255] ^ T3[s1 & 255] ^ roundKeys[22];
        t3 = T0[s3 >>> 24] ^ T1[(s0 >>> 16) & 255] ^ T2[(s1 >>> 8) & 255] ^ T3[s2 & 255] ^ roundKeys[23];
        s0 = T0[t0 >>> 24] ^ T1[(t1 >>> 16) & 255] ^ T2[(t2 >>> 8) & 255] ^ T3[t3 & 255] ^ roundKeys[24];
        s1 = T0[t1 >>> 24] ^ T1[(t2 >>> 16) & 255] ^ T2[(t3 >>> 8) & 255] ^ T3[t0 & 255] ^ roundKeys[25];
        s2 = T0[t2 >>> 24] ^ T1[(t3 >>> 16) & 255] ^ T2[(t0 >>> 8) & 255] ^ T3[t1 & 255] ^ roundKeys[26];
        s3 = T0[t3 >>> 24] ^ T1[(t0 >>> 16) & 255] ^ T2[(t1 >>> 8) & 255] ^ T3[t2 & 255] ^ roundKeys[27];
        t0 = T0[s0 >>> 24] ^ T1[(s1 >>> 16) & 255] ^ T2[(s2 >>> 8) & 255] ^ T3[s3 & 255] ^ roundKeys[28];
        t1 = T0[s1 >>> 24] ^ T1[(s2 >>> 16) & 255] ^ T2[(s3 >>> 8) & 255] ^ T3[s0 & 255] ^ roundKeys[29];
        t2 = T0[s2 >>> 24] ^ T1[(s3 >>> 16) & 255] ^ T2[(s0 >>> 8) & 255] ^ T3[s1 & 255] ^ roundKeys[30];
        t3 = T0[s3 >>> 24] ^ T1[(s0 >>> 16) & 255] ^ T2[(s1 >>> 8) & 255] ^ T3[s2 & 255] ^ roundKeys[31];
        s0 = T0[t0 >>> 24] ^ T1[(t1 >>> 16) & 255] ^ T2[(t2 >>> 8) & 255] ^ T3[t3 & 255] ^ roundKeys[32];
        s1 = T0[t1 >>> 24] ^ T1[(t2 >>> 16) & 255] ^ T2[(t3 >>> 8) & 255] ^ T3[t0 & 255] ^ roundKeys[33];
        s2 = T0[t2 >>> 24] ^ T1[(t3 >>> 16) & 255] ^ T2[(t0 >>> 8) & 255] ^ T3[t1 & 255] ^ roundKeys[34];
        s3 = T0[t3 >>> 24] ^ T1[(t0 >>> 16) & 255] ^ T2[(t1 >>> 8) & 255] ^ T3[t2 & 255] ^ roundKeys[35];
        t0 = T0[s0 >>> 24] ^ T1[(s1 >>> 16) & 255] ^ T2[(s2 >>> 8) & 255] ^ T3[s3 & 255] ^ roundKeys[36];
        t1 = T0[s1 >>> 24] ^ T1[(s2 >>> 16) & 255] ^ T2[(s3 >>> 8) & 255] ^ T3[s0 & 255] ^ roundKeys[37];
        t2 = T0[s2 >>> 24] ^ T1[(s3 >>> 16) & 255] ^ T2[(s0 >>> 8) & 255] ^ T3[s1 & 255] ^ roundKeys[38];
        t3 = T0[s3 >>> 24] ^ T1[(s0 >>> 16) & 255] ^ T2[(s1 >>> 8) & 255] ^ T3[s2 & 255] ^ roundKeys[39];
        let indexKey = 40;
        if (rounds > 10) {
          s0 = T0[t0 >>> 24] ^ T1[(t1 >>> 16) & 255] ^ T2[(t2 >>> 8) & 255] ^ T3[t3 & 255] ^ roundKeys[40];
          s1 = T0[t1 >>> 24] ^ T1[(t2 >>> 16) & 255] ^ T2[(t3 >>> 8) & 255] ^ T3[t0 & 255] ^ roundKeys[41];
          s2 = T0[t2 >>> 24] ^ T1[(t3 >>> 16) & 255] ^ T2[(t0 >>> 8) & 255] ^ T3[t1 & 255] ^ roundKeys[42];
          s3 = T0[t3 >>> 24] ^ T1[(t0 >>> 16) & 255] ^ T2[(t1 >>> 8) & 255] ^ T3[t2 & 255] ^ roundKeys[43];
          t0 = T0[s0 >>> 24] ^ T1[(s1 >>> 16) & 255] ^ T2[(s2 >>> 8) & 255] ^ T3[s3 & 255] ^ roundKeys[44];
          t1 = T0[s1 >>> 24] ^ T1[(s2 >>> 16) & 255] ^ T2[(s3 >>> 8) & 255] ^ T3[s0 & 255] ^ roundKeys[45];
          t2 = T0[s2 >>> 24] ^ T1[(s3 >>> 16) & 255] ^ T2[(s0 >>> 8) & 255] ^ T3[s1 & 255] ^ roundKeys[46];
          t3 = T0[s3 >>> 24] ^ T1[(s0 >>> 16) & 255] ^ T2[(s1 >>> 8) & 255] ^ T3[s2 & 255] ^ roundKeys[47];
          indexKey = 48;
        }
        if (rounds > 12) {
          s0 = T0[t0 >>> 24] ^ T1[(t1 >>> 16) & 255] ^ T2[(t2 >>> 8) & 255] ^ T3[t3 & 255] ^ roundKeys[48];
          s1 = T0[t1 >>> 24] ^ T1[(t2 >>> 16) & 255] ^ T2[(t3 >>> 8) & 255] ^ T3[t0 & 255] ^ roundKeys[49];
          s2 = T0[t2 >>> 24] ^ T1[(t3 >>> 16) & 255] ^ T2[(t0 >>> 8) & 255] ^ T3[t1 & 255] ^ roundKeys[50];
          s3 = T0[t3 >>> 24] ^ T1[(t0 >>> 16) & 255] ^ T2[(t1 >>> 8) & 255] ^ T3[t2 & 255] ^ roundKeys[51];
          t0 = T0[s0 >>> 24] ^ T1[(s1 >>> 16) & 255] ^ T2[(s2 >>> 8) & 255] ^ T3[s3 & 255] ^ roundKeys[52];
          t1 = T0[s1 >>> 24] ^ T1[(s2 >>> 16) & 255] ^ T2[(s3 >>> 8) & 255] ^ T3[s0 & 255] ^ roundKeys[53];
          t2 = T0[s2 >>> 24] ^ T1[(s3 >>> 16) & 255] ^ T2[(s0 >>> 8) & 255] ^ T3[s1 & 255] ^ roundKeys[54];
          t3 = T0[s3 >>> 24] ^ T1[(s0 >>> 16) & 255] ^ T2[(s1 >>> 8) & 255] ^ T3[s2 & 255] ^ roundKeys[55];
          indexKey = 56;
        }
        keystream[0] = ((S_BOX[t0 >>> 24] << 24) | (S_BOX[(t1 >>> 16) & 255] << 16) | (S_BOX[(t2 >>> 8) & 255] << 8) | S_BOX[t3 & 255]) ^ roundKeys[indexKey];
        keystream[1] = ((S_BOX[t1 >>> 24] << 24) | (S_BOX[(t2 >>> 16) & 255] << 16) | (S_BOX[(t3 >>> 8) & 255] << 8) | S_BOX[t0 & 255]) ^ roundKeys[indexKey + 1];
        keystream[2] = ((S_BOX[t2 >>> 24] << 24) | (S_BOX[(t3 >>> 16) & 255] << 16) | (S_BOX[(t0 >>> 8) & 255] << 8) | S_BOX[t1 & 255]) ^ roundKeys[indexKey + 2];
        keystream[3] = ((S_BOX[t3 >>> 24] << 24) | (S_BOX[(t0 >>> 16) & 255] << 16) | (S_BOX[(t1 >>> 8) & 255] << 8) | S_BOX[t2 & 255]) ^ roundKeys[indexKey + 3];
      }
    }


    function createHmac(key) {
      const sha1 = createSha1();
      const innerKey = new Uint8Array(SHA1_BLOCK_LENGTH);
      const outerKey = new Uint8Array(SHA1_BLOCK_LENGTH);
      if (key.length > SHA1_BLOCK_LENGTH) {
        sha1.update(key, 0, key.length);
        key = sha1.digest();
      }
      for (let indexByte = 0; indexByte < SHA1_BLOCK_LENGTH; indexByte++) {
        const keyByte = indexByte < key.length ? key[indexByte] : 0;
        innerKey[indexByte] = keyByte ^ HMAC_INNER_PADDING;
        outerKey[indexByte] = keyByte ^ HMAC_OUTER_PADDING;
      }
      sha1.update(innerKey, 0, SHA1_BLOCK_LENGTH);
      return {
        update(data, offset, length) {
          sha1.update(data, offset, length);
        },
        digest() {
          const innerDigest = sha1.digest();
          sha1.update(outerKey, 0, SHA1_BLOCK_LENGTH);
          sha1.update(innerDigest, 0, SHA1_DIGEST_LENGTH);
          const result = sha1.digest();
          sha1.update(innerKey, 0, SHA1_BLOCK_LENGTH);
          return result;
        }
      };
    }

    function createSha1() {
      const state = new Int32Array(SHA1_INITIAL_STATE);
      const schedule = new Int32Array(SHA1_SCHEDULE_LENGTH);
      const block = new Uint8Array(SHA1_BLOCK_LENGTH);
      const blockView = new DataView(block.buffer);
      const lengthBytes = new Uint8Array(8);
      let blockLength = 0;
      let totalLength = 0;
      return {
        update,
        digest
      };

      function update(data, offset, length) {
        const end = offset + length;
        totalLength += length;
        if (blockLength) {
          while (offset < end && blockLength < SHA1_BLOCK_LENGTH) {
            block[blockLength++] = data[offset++];
          }
          if (blockLength == SHA1_BLOCK_LENGTH) {
            compress(blockView, 0);
            blockLength = 0;
          }
        }
        if (offset + SHA1_BLOCK_LENGTH <= end) {
          const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
          for (; offset + SHA1_BLOCK_LENGTH <= end; offset += SHA1_BLOCK_LENGTH) {
            compress(view, offset);
          }
        }
        while (offset < end) {
          block[blockLength++] = data[offset++];
        }
      }

      function digest() {
        const bits = totalLength * 8;
        const high = Math.floor(bits / 0x100000000);
        const low = bits >>> 0;
        update(SHA1_PADDING, 0, 1);
        while (blockLength != SHA1_LENGTH_OFFSET) {
          update(SHA1_ZERO, 0, 1);
        }
        lengthBytes[0] = high >>> 24;
        lengthBytes[1] = high >>> 16;
        lengthBytes[2] = high >>> 8;
        lengthBytes[3] = high;
        lengthBytes[4] = low >>> 24;
        lengthBytes[5] = low >>> 16;
        lengthBytes[6] = low >>> 8;
        lengthBytes[7] = low;
        update(lengthBytes, 0, 8);
        const result = new Uint8Array(SHA1_DIGEST_LENGTH);
        const resultView = new DataView(result.buffer);
        for (let indexWord = 0; indexWord < state.length; indexWord++) {
          resultView.setInt32(4 * indexWord, state[indexWord]);
        }
        state.set(SHA1_INITIAL_STATE);
        blockLength = 0;
        totalLength = 0;
        return result;
      }

      function compress(view, offset) {
        for (let index = 0; index < 16; index++) {
          schedule[index] = view.getInt32(offset + 4 * index);
        }
        let a = state[0];
        let b = state[1];
        let c = state[2];
        let d = state[3];
        let e = state[4];
        let t;
        for (let index = 0; index < 15; index += 5) {
          e = (((a << 5) | (a >>> 27)) + (((c ^ d) & b) ^ d) + e + 0x5A827999 + schedule[index]) | 0;
          b = (b << 30) | (b >>> 2);
          d = (((e << 5) | (e >>> 27)) + (((b ^ c) & a) ^ c) + d + 0x5A827999 + schedule[index + 1]) | 0;
          a = (a << 30) | (a >>> 2);
          c = (((d << 5) | (d >>> 27)) + (((a ^ b) & e) ^ b) + c + 0x5A827999 + schedule[index + 2]) | 0;
          e = (e << 30) | (e >>> 2);
          b = (((c << 5) | (c >>> 27)) + (((e ^ a) & d) ^ a) + b + 0x5A827999 + schedule[index + 3]) | 0;
          d = (d << 30) | (d >>> 2);
          a = (((b << 5) | (b >>> 27)) + (((d ^ e) & c) ^ e) + a + 0x5A827999 + schedule[index + 4]) | 0;
          c = (c << 30) | (c >>> 2);
        }
        e = (((a << 5) | (a >>> 27)) + (((c ^ d) & b) ^ d) + e + 0x5A827999 + schedule[15]) | 0;
        b = (b << 30) | (b >>> 2);
        t = schedule[13] ^ schedule[8] ^ schedule[2] ^ schedule[0];
        t = (t << 1) | (t >>> 31);
        schedule[0] = t;
        d = (((e << 5) | (e >>> 27)) + (((b ^ c) & a) ^ c) + d + 0x5A827999 + t) | 0;
        a = (a << 30) | (a >>> 2);
        t = schedule[14] ^ schedule[9] ^ schedule[3] ^ schedule[1];
        t = (t << 1) | (t >>> 31);
        schedule[1] = t;
        c = (((d << 5) | (d >>> 27)) + (((a ^ b) & e) ^ b) + c + 0x5A827999 + t) | 0;
        e = (e << 30) | (e >>> 2);
        t = schedule[15] ^ schedule[10] ^ schedule[4] ^ schedule[2];
        t = (t << 1) | (t >>> 31);
        schedule[2] = t;
        b = (((c << 5) | (c >>> 27)) + (((e ^ a) & d) ^ a) + b + 0x5A827999 + t) | 0;
        d = (d << 30) | (d >>> 2);
        t = schedule[0] ^ schedule[11] ^ schedule[5] ^ schedule[3];
        t = (t << 1) | (t >>> 31);
        schedule[3] = t;
        a = (((b << 5) | (b >>> 27)) + (((d ^ e) & c) ^ e) + a + 0x5A827999 + t) | 0;
        c = (c << 30) | (c >>> 2);
        for (let index = 20; index < 40; index += 5) {
          t = schedule[(index - 3) & 15] ^ schedule[(index - 8) & 15] ^ schedule[(index - 14) & 15] ^ schedule[(index) & 15];
          t = (t << 1) | (t >>> 31);
          schedule[(index) & 15] = t;
          e = (((a << 5) | (a >>> 27)) + (b ^ c ^ d) + e + 0x6ED9EBA1 + t) | 0;
          b = (b << 30) | (b >>> 2);
          t = schedule[(index - 2) & 15] ^ schedule[(index - 7) & 15] ^ schedule[(index - 13) & 15] ^ schedule[(index + 1) & 15];
          t = (t << 1) | (t >>> 31);
          schedule[(index + 1) & 15] = t;
          d = (((e << 5) | (e >>> 27)) + (a ^ b ^ c) + d + 0x6ED9EBA1 + t) | 0;
          a = (a << 30) | (a >>> 2);
          t = schedule[(index - 1) & 15] ^ schedule[(index - 6) & 15] ^ schedule[(index - 12) & 15] ^ schedule[(index + 2) & 15];
          t = (t << 1) | (t >>> 31);
          schedule[(index + 2) & 15] = t;
          c = (((d << 5) | (d >>> 27)) + (e ^ a ^ b) + c + 0x6ED9EBA1 + t) | 0;
          e = (e << 30) | (e >>> 2);
          t = schedule[(index) & 15] ^ schedule[(index - 5) & 15] ^ schedule[(index - 11) & 15] ^ schedule[(index + 3) & 15];
          t = (t << 1) | (t >>> 31);
          schedule[(index + 3) & 15] = t;
          b = (((c << 5) | (c >>> 27)) + (d ^ e ^ a) + b + 0x6ED9EBA1 + t) | 0;
          d = (d << 30) | (d >>> 2);
          t = schedule[(index + 1) & 15] ^ schedule[(index - 4) & 15] ^ schedule[(index - 10) & 15] ^ schedule[(index + 4) & 15];
          t = (t << 1) | (t >>> 31);
          schedule[(index + 4) & 15] = t;
          a = (((b << 5) | (b >>> 27)) + (c ^ d ^ e) + a + 0x6ED9EBA1 + t) | 0;
          c = (c << 30) | (c >>> 2);
        }
        for (let index = 40; index < 60; index += 5) {
          t = schedule[(index - 3) & 15] ^ schedule[(index - 8) & 15] ^ schedule[(index - 14) & 15] ^ schedule[(index) & 15];
          t = (t << 1) | (t >>> 31);
          schedule[(index) & 15] = t;
          e = (((a << 5) | (a >>> 27)) + ((b & c) | ((b | c) & d)) + e + 0x8F1BBCDC + t) | 0;
          b = (b << 30) | (b >>> 2);
          t = schedule[(index - 2) & 15] ^ schedule[(index - 7) & 15] ^ schedule[(index - 13) & 15] ^ schedule[(index + 1) & 15];
          t = (t << 1) | (t >>> 31);
          schedule[(index + 1) & 15] = t;
          d = (((e << 5) | (e >>> 27)) + ((a & b) | ((a | b) & c)) + d + 0x8F1BBCDC + t) | 0;
          a = (a << 30) | (a >>> 2);
          t = schedule[(index - 1) & 15] ^ schedule[(index - 6) & 15] ^ schedule[(index - 12) & 15] ^ schedule[(index + 2) & 15];
          t = (t << 1) | (t >>> 31);
          schedule[(index + 2) & 15] = t;
          c = (((d << 5) | (d >>> 27)) + ((e & a) | ((e | a) & b)) + c + 0x8F1BBCDC + t) | 0;
          e = (e << 30) | (e >>> 2);
          t = schedule[(index) & 15] ^ schedule[(index - 5) & 15] ^ schedule[(index - 11) & 15] ^ schedule[(index + 3) & 15];
          t = (t << 1) | (t >>> 31);
          schedule[(index + 3) & 15] = t;
          b = (((c << 5) | (c >>> 27)) + ((d & e) | ((d | e) & a)) + b + 0x8F1BBCDC + t) | 0;
          d = (d << 30) | (d >>> 2);
          t = schedule[(index + 1) & 15] ^ schedule[(index - 4) & 15] ^ schedule[(index - 10) & 15] ^ schedule[(index + 4) & 15];
          t = (t << 1) | (t >>> 31);
          schedule[(index + 4) & 15] = t;
          a = (((b << 5) | (b >>> 27)) + ((c & d) | ((c | d) & e)) + a + 0x8F1BBCDC + t) | 0;
          c = (c << 30) | (c >>> 2);
        }
        for (let index = 60; index < 80; index += 5) {
          t = schedule[(index - 3) & 15] ^ schedule[(index - 8) & 15] ^ schedule[(index - 14) & 15] ^ schedule[(index) & 15];
          t = (t << 1) | (t >>> 31);
          schedule[(index) & 15] = t;
          e = (((a << 5) | (a >>> 27)) + (b ^ c ^ d) + e + 0xCA62C1D6 + t) | 0;
          b = (b << 30) | (b >>> 2);
          t = schedule[(index - 2) & 15] ^ schedule[(index - 7) & 15] ^ schedule[(index - 13) & 15] ^ schedule[(index + 1) & 15];
          t = (t << 1) | (t >>> 31);
          schedule[(index + 1) & 15] = t;
          d = (((e << 5) | (e >>> 27)) + (a ^ b ^ c) + d + 0xCA62C1D6 + t) | 0;
          a = (a << 30) | (a >>> 2);
          t = schedule[(index - 1) & 15] ^ schedule[(index - 6) & 15] ^ schedule[(index - 12) & 15] ^ schedule[(index + 2) & 15];
          t = (t << 1) | (t >>> 31);
          schedule[(index + 2) & 15] = t;
          c = (((d << 5) | (d >>> 27)) + (e ^ a ^ b) + c + 0xCA62C1D6 + t) | 0;
          e = (e << 30) | (e >>> 2);
          t = schedule[(index) & 15] ^ schedule[(index - 5) & 15] ^ schedule[(index - 11) & 15] ^ schedule[(index + 3) & 15];
          t = (t << 1) | (t >>> 31);
          schedule[(index + 3) & 15] = t;
          b = (((c << 5) | (c >>> 27)) + (d ^ e ^ a) + b + 0xCA62C1D6 + t) | 0;
          d = (d << 30) | (d >>> 2);
          t = schedule[(index + 1) & 15] ^ schedule[(index - 4) & 15] ^ schedule[(index - 10) & 15] ^ schedule[(index + 4) & 15];
          t = (t << 1) | (t >>> 31);
          schedule[(index + 4) & 15] = t;
          a = (((b << 5) | (b >>> 27)) + (c ^ d ^ e) + a + 0xCA62C1D6 + t) | 0;
          c = (c << 30) | (c >>> 2);
        }
        state[0] = (state[0] + a) | 0;
        state[1] = (state[1] + b) | 0;
        state[2] = (state[2] + c) | 0;
        state[3] = (state[3] + d) | 0;
        state[4] = (state[4] + e) | 0;
      }
    }

    function initTables() {
      if (!tablesInitialized) {
        let p = 1;
        let q = 1;
        do {
          p = (p ^ (p << 1) ^ ((p & 0x80) ? 0x1b : 0)) & 255;
          q = (q ^ (q << 1)) & 255;
          q = (q ^ (q << 2)) & 255;
          q = (q ^ (q << 4)) & 255;
          if (q & 0x80) {
            q ^= 0x09;
          }
          S_BOX[p] = (q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4)) ^ 0x63) & 255;
        } while (p != 1);
        S_BOX[0] = 0x63;
        for (let index = 0; index < 256; index++) {
          const s = S_BOX[index];
          const s2 = multiplyByTwo(s);
          const t = (s2 << 24) | (s << 16) | (s << 8) | (s2 ^ s);
          T0[index] = t;
          T1[index] = (t >>> 8) | (t << 24);
          T2[index] = (t >>> 16) | (t << 16);
          T3[index] = (t >>> 24) | (t << 8);
        }
        tablesInitialized = true;
      }
    }

    function expandKey(key, roundKeys) {
      const keyWords = key.length >> 2;
      const rounds = keyWords + 6;
      const total = 4 * (rounds + 1);
      let roundConstant = 1;
      for (let index = 0; index < keyWords; index++) {
        roundKeys[index] = (key[4 * index] << 24) | (key[4 * index + 1] << 16) | (key[4 * index + 2] << 8) | key[4 * index + 3];
      }
      for (let index = keyWords; index < total; index++) {
        let word = roundKeys[index - 1];
        if (index % keyWords == 0) {
          word = substituteWord((word << 8) | (word >>> 24)) ^ (roundConstant << 24);
          roundConstant = multiplyByTwo(roundConstant);
        } else if (keyWords > 6 && index % keyWords == 4) {
          word = substituteWord(word);
        }
        roundKeys[index] = roundKeys[index - keyWords] ^ word;
      }
      return rounds;
    }

    function substituteWord(word) {
      return (S_BOX[word >>> 24] << 24) | (S_BOX[(word >>> 16) & 255] << 16) | (S_BOX[(word >>> 8) & 255] << 8) | S_BOX[word & 255];
    }

    function swapBytes(value) {
      return (value << 24) | ((value & 0xff00) << 8) | ((value >>> 8) & 0xff00) | (value >>> 24);
    }

    function multiplyByTwo(value) {
      return ((value << 1) ^ ((value >> 7) * 0x1b)) & 255;
    }

    createZipAesEngine = createEngine;
    return createZipAesEngine;
  }

  // WinZip AE-2: AES-256, stored (not deflated), with authentication instead of CRC.
  const ZIP_AES_EXTRA = new Uint8Array([0x01, 0x99, 7, 0, 2, 0, 0x41, 0x45, 3, 0, 0]);
  const ZIP_AES_OVERHEAD = 16 + 2 + 10; // Salt, password verifier, authentication tag.

  async function encryptZipData(data, passwordKey, checkCanceled) {
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
    let material;
    try {
      material = new Uint8Array(await globalThis.crypto.subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-1', salt, iterations: 1000 }, passwordKey, 66 * 8,
      ));
    } catch (_) {
      throw new Error('ZIP_CRYPTO_UNAVAILABLE');
    }
    const verifier = material.slice(64);
    const engine = zipAesEngine()(material.subarray(0, 32), material.subarray(32, 64));
    material.fill(0);
    // The fetched buffer is ours. Encrypt in place, yielding on AES block boundaries.
    const chunkSize = 256 * 1024;
    for (let start = 0; start < data.length; start += chunkSize) {
      checkCanceled();
      engine.process(data.subarray(start, start + chunkSize), false);
      if (start + chunkSize < data.length) await sleep(0);
    }
    checkCanceled();
    return [salt, verifier, data, engine.digest().subarray(0, 10)];
  }

  async function makeZip(files, password = '', checkCanceled = () => {}) {
    const encoder = new TextEncoder();
    const chunks = [];
    const central = [];
    let offset = 0;
    let passwordKey = null;
    if (password) {
      const bytes = encoder.encode(password);
      try {
        passwordKey = await globalThis.crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveBits']);
      } catch (_) {
        throw new Error('ZIP_CRYPTO_UNAVAILABLE');
      } finally {
        bytes.fill(0);
      }
    }
    const extra = passwordKey ? ZIP_AES_EXTRA : null;
    const extraLength = extra?.length || 0;
    const version = passwordKey ? 51 : 20;
    const flags = passwordKey ? 0x801 : 0x800;
    const method = passwordKey ? 99 : 0;
    if (passwordKey && files.length >= 0xffff) throw new Error('ZIP_SIZE_LIMIT');
    const write16 = (view, at, value) => view.setUint16(at, value, true);
    const write32 = (view, at, value) => view.setUint32(at, value >>> 0, true);
    for (const file of files) {
      checkCanceled();
      const name = encoder.encode(file.name);
      const data = new Uint8Array(file.data);
      const packedSize = data.length + (passwordKey ? ZIP_AES_OVERHEAD : 0);
      if (passwordKey && (name.length > 0xffff || offset + 30 + name.length + extraLength + packedSize >= 0xffffffff)) {
        throw new Error('ZIP_SIZE_LIMIT');
      }
      const local = new Uint8Array(30 + name.length + extraLength);
      const lv = new DataView(local.buffer);
      write32(lv, 0, 0x04034b50); write16(lv, 4, version); write16(lv, 6, flags); write16(lv, 8, method);
      const checksum = passwordKey ? 0 : await crc32(data);
      write16(lv, 10, 0); write16(lv, 12, 0); write32(lv, 14, checksum); write32(lv, 18, packedSize);
      write32(lv, 22, data.length); write16(lv, 26, name.length); write16(lv, 28, extraLength); local.set(name, 30);
      if (extra) local.set(extra, 30 + name.length);
      if (passwordKey) chunks.push(local, ...await encryptZipData(data, passwordKey, checkCanceled));
      else chunks.push(local, data);
      const entry = new Uint8Array(46 + name.length + extraLength);
      const ev = new DataView(entry.buffer);
      write32(ev, 0, 0x02014b50); write16(ev, 4, version); write16(ev, 6, version); write16(ev, 8, flags); write16(ev, 10, method);
      write16(ev, 12, 0); write16(ev, 14, 0); write32(ev, 16, checksum); write32(ev, 20, packedSize); write32(ev, 24, data.length);
      write16(ev, 28, name.length); write16(ev, 30, extraLength); write16(ev, 32, 0); write16(ev, 34, 0); write16(ev, 36, 0); write32(ev, 38, 0); write32(ev, 42, offset); entry.set(name, 46);
      if (extra) entry.set(extra, 46 + name.length);
      central.push(entry); offset += local.length + packedSize;
    }
    const centralSize = central.reduce((sum, item) => sum + item.length, 0);
    if (passwordKey && offset + centralSize + 22 >= 0xffffffff) throw new Error('ZIP_SIZE_LIMIT');
    checkCanceled();
    const end = new Uint8Array(22); const ev = new DataView(end.buffer);
    write32(ev, 0, 0x06054b50); write16(ev, 8, files.length); write16(ev, 10, files.length); write32(ev, 12, centralSize); write32(ev, 16, offset);
    return new Blob(chunks.concat(central, end), { type: 'application/zip' });
  }

  function archiveGroups(items) {
    const template = splitArchiveTemplate(settings.template);
    if (!template) return items.map((item) => ({ key: item.key, name: buildPath(item, settings), members: [item], item }));
    const groups = new Map();
    for (const item of items) {
      const archivePath = buildTemplatePath(item, template.archiveTemplate, settings) || 'FanLoot.zip';
      const groupKey = archivePath.toLowerCase();
      if (!groups.has(groupKey)) groups.set(groupKey, { key: groupKey, members: [], label: archivePath });
      groups.get(groupKey).members.push(item);
    }
    return Array.from(groups.values()).map((group) => ({ ...group, item: group.members[0], name: group.label }));
  }

  async function buildArchive(task, active, archiveSettings, password) {
    const files = [];
    let canceled = false;
    let request = null;
    active.handle = { abort() { canceled = true; request?.abort(); } };
    const checkCanceled = () => { if (canceled) throw new Error('USER_CANCELED'); };
    active.archiveBuilding = true;
    active.archiveDone = 0;
    active.archiveTotal = task.members.length;
    for (let i = 0; i < task.members.length; i += 1) {
      checkCanceled();
      const item = task.members[i];
      active.name = `${task.name} — ${i + 1}/${task.members.length}`;
      active.currentFile = buildInnerPath(item, archiveSettings);
      active.fileLoaded = 0;
      active.fileTotal = item.size || 0;
      active.fileLastAt = Date.now();
      active.fileLastLoaded = 0;
      log(t('msg_archive_fetch', { name: item.name || buildPath(item, archiveSettings), done: i + 1, total: task.members.length }));
      let data;
      if (item.kind === 'text' || item.kind === 'link') {
        data = new TextEncoder().encode(`\ufeff${item.text || ''}`).buffer;
      } else {
        request = requestBinary(item.url, (event) => {
          const now = Date.now();
          const elapsed = Math.max(now - active.fileLastAt, 1) / 1000;
          active.fileLoaded = event.loaded || 0;
          active.fileTotal = event.total || active.fileTotal;
          active.speed = Math.max(0, active.fileLoaded - active.fileLastLoaded) / elapsed;
          active.fileLastAt = now;
          active.fileLastLoaded = active.fileLoaded;
        });
        data = await request.promise;
        request = null;
      }
      checkCanceled();
      files.push({ name: active.currentFile, data });
      active.archiveDone = i + 1;
      await sleep(0);
    }
    if (!files.length) throw new Error(t('msg_archive_empty'));
    await sleep(0);
    return makeZip(files, password, checkCanceled);
  }

  function describeDownloadError(error) {
    const code = error && (error.error || error.message || error);
    const hints = {
      not_whitelisted: t('err_not_whitelisted'),
      not_enabled: t('err_not_enabled'),
      not_permitted: t('err_not_permitted'),
      not_supported: t('err_not_supported'),
      not_succeeded: t('err_not_succeeded'),
      timeout: t('err_timeout'),
      USER_CANCELED: t('err_user_canceled'),
      ZIP_CRYPTO_UNAVAILABLE: t('err_zip_crypto'),
      ZIP_SIZE_LIMIT: t('err_zip_size'),
      FILE_ACCESS_DENIED: t('err_file_access'),
      FILE_NO_SPACE: t('err_no_space'),
      FILE_NAME_TOO_LONG: t('err_name_long'),
      FILE_FAILED: t('err_file_failed'),
      NETWORK_FAILED: t('err_network_failed'),
      NETWORK_TIMEOUT: t('err_network_timeout'),
      NETWORK_DISCONNECTED: t('err_network_disconnected'),
      SERVER_BAD_CONTENT: t('err_server_bad'),
      SERVER_FORBIDDEN: t('err_server_forbidden'),
      SERVER_UNAUTHORIZED: t('err_server_unauthorized'),
      SERVER_FAILED: t('err_server_failed'),
    };
    const detail = error && error.details ? `${IS_EN ? ' (' : '（'}${typeof error.details === 'string' ? error.details : JSON.stringify(error.details)}${IS_EN ? ')' : '）'}` : '';
    return `${hints[code] || code || t('unknown_error')}${detail}`;
  }

  function launch(task) {
    const dl = state.dl;
    const item = task.item;
    const name = task.name || buildPath(item, settings);
    const active = { task, name, loaded: 0, total: item.size || 0, handle: null, archiveUrl: '', archiveBuilding: !!dl.archiveSettings, archiveDone: 0, archiveTotal: 0, currentFile: '', fileLoaded: 0, fileTotal: 0, speed: 0, lastAt: Date.now(), lastLoaded: 0 };
    dl.active.set(item.key, active);
    task.attempts += 1;

    const finish = (ok, error, diagnosticCause = error) => {
      if (state.dl !== dl || !dl.active.has(item.key)) return;
      dl.active.delete(item.key);
      if (active.archiveUrl) { try { URL.revokeObjectURL(active.archiveUrl); } catch (_) { /* ignore */ } active.archiveUrl = ''; }
      if (ok) {
        dl.done += 1;
        for (const member of (task.members || [item])) state.history.add(member.key);
        saveHistory();
      } else {
        const code = error && error.error;
        const permanent = ['not_whitelisted', 'not_enabled', 'not_permitted', 'not_supported', 'USER_CANCELED', 'FILE_ACCESS_DENIED', 'FILE_NO_SPACE', 'FILE_NAME_TOO_LONG', 'ZIP_CRYPTO_UNAVAILABLE', 'ZIP_SIZE_LIMIT'].includes(code);
        const retrying = !permanent && task.attempts < 3 && dl.running;
        const failure = recordTaskDiagnostic(dl.diagnostic, 'download.attempt_failed', { groupIndex: task.groupIndex, attempt: task.attempts, retrying, phase: active.archiveBuilding ? 'archive' : 'transfer', ...diagnosticError(diagnosticCause) });
        if (retrying) {
          dl.queue.push(task);
        } else {
          if (dl.running) rememberDiagnosticFailure(dl.diagnostic, failure);
          dl.failed.push({ task, name, reason: describeDownloadError(error) });
          log(t('msg_download_fail_item', { name, reason: describeDownloadError(error) }), 'bad');
        }
      }
      setTimeout(pump, 0);
    };

    try {
      const archivePromise = dl.archiveSettings ? buildArchive(task, active, dl.archiveSettings, dl.zipPassword) : Promise.resolve(null);
      archivePromise.then((archiveBlob) => {
        if (state.dl !== dl || !dl.active.has(item.key)) return;
        let url = (item.kind === 'text' || item.kind === 'link') ? textDataUrl(item.text) : item.url;
        const details = {
          url,
          name,
          saveAs: false,
          conflictAction: 'uniquify',
          onprogress: (event) => {
            const now = Date.now();
            const elapsed = Math.max(now - active.lastAt, 1) / 1000;
            active.loaded = event.loaded || active.loaded;
            active.total = event.total || active.total;
            active.speed = Math.max(0, active.loaded - active.lastLoaded) / elapsed;
            active.lastAt = now;
            active.lastLoaded = active.loaded;
          },
          onload: () => finish(true),
          onerror: (error) => finish(false, error),
          ontimeout: () => finish(false, { error: 'timeout' }),
        };
        if (archiveBlob) {
          details.mime = 'application/zip';
          url = URL.createObjectURL(archiveBlob);
          active.archiveUrl = url;
          details.url = url;
        }
        active.archiveBuilding = false;
        active.handle = startNativeDownload(details);
      }).catch((error) => finish(false, { error: error.message || error }, error));
    } catch (error) {
      finish(false, { error: error.message }, error);
    }
  }

  function togglePause() {
    const dl = state.dl;
    if (!dl || !dl.running) return;
    dl.paused = !dl.paused;
    recordTaskDiagnostic(dl.diagnostic, dl.paused ? 'download.paused' : 'download.resumed');
    log(dl.paused ? t('msg_paused') : t('msg_resumed'), 'warn');
    pump();
  }

  function stopDownload() {
    const dl = state.dl;
    if (!dl || !dl.running) return;
    finishDiagnosticTask(dl.diagnostic, 'download.stopped', { done: dl.done, failed: dl.failed.length, active: dl.active.size, queued: dl.queue.length });
    dl.running = false;
    for (const active of dl.active.values()) {
      try {
        if (active.handle && typeof active.handle.abort === 'function') active.handle.abort();
      } catch (_) { /* ignore */ }
    }
    dl.active.clear();
    dl.queue = [];
    if (!dl.failed.length) dl.zipPassword = '';
    log(t('msg_stopped'), 'warn');
    setStatus(t('msg_status_stopped'));
    renderButtons();
    scheduleProgress();
  }

  function retryFailed() {
    const dl = state.dl;
    if (!dl || dl.running || !dl.failed.length) return;
    const tasks = dl.failed.map((failure) => ({ ...failure.task, attempts: 0 }));
    dl.failed = [];
    dl.queue = tasks;
    dl.running = true;
    dl.paused = false;
    dl.startedAt = Date.now();
    dl.diagnostic = beginDiagnosticTask('download.retry', {
      parentTaskId: dl.diagnostic.id, queued: tasks.length, inputs: diagnosticInputs(), config: diagnosticConfig(),
    });
    log(t('msg_retry', { n: tasks.length }));
    pump();
  }

  // ---------- UI ----------

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    .fdl {
      --accent: #92d864;
      --accent-deep: #5ea63a;
      --accent-soft: #e9f8dc;
      --apricot: #c7ef9e;
      --shadow-rgb: 146, 216, 100;
      --ink: #2a1c21;
      --muted: #806d73;
      --line: #efdfe2;
      --paper: #fffaf7;
      --card: #ffffff;
      --ok: #138a60;
      --warn: #b86b00;
      --bad: #c93434;
      color: var(--ink);
      font: 13px/1.55 "Zen Kaku Gothic New", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans CJK SC", "Source Han Sans SC", "Microsoft YaHei UI", sans-serif;
    }
    button, input { font: inherit; color: inherit; }
    button { cursor: pointer; }
    button:disabled { cursor: not-allowed; opacity: .45; }
    .launcher {
      position: fixed !important;
      right: var(--launcher-right, 24px) !important;
      top: var(--launcher-top, auto) !important;
      bottom: auto !important;
      left: auto !important;
      z-index: 2147483645;
      width: 56px; height: 56px; min-height: 56px; padding: 0; border: 0;
      border-radius: 18px; display: inline-grid; place-items: center; gap: 0;
      color: #fff; background: var(--ink);
      font: 900 28px/1 "Zen Kaku Gothic New", "Hiragino Sans", "Microsoft YaHei UI", sans-serif;
      box-shadow: none;
      transition: transform .18s ease, box-shadow .18s ease, background .15s ease;
      overflow: visible;
      margin: 0 !important;
      inset: auto var(--launcher-right, 24px) auto auto !important;
      top: var(--launcher-top, calc(100vh - 80px)) !important;
    }
    .launcher:hover {
      transform: translateY(-2px);
      box-shadow: none;
      background: #3a2830;
    }
    .theme-ready .launcher {
      box-shadow: 5px 5px 0 var(--accent);
    }
    .theme-ready .launcher:hover {
      box-shadow: 7px 7px 0 var(--accent);
    }
    .launcher-mark {
      display: block; pointer-events: none; user-select: none;
      transform: translateY(-1px);
    }
    .badge {
      position: absolute; top: -4px; right: -4px; min-width: 22px; height: 22px; padding: 0 6px;
      border: 2px solid #fff; border-radius: 99px; display: grid; place-items: center;
      color: var(--accent-deep); background: #fff3c4; font-size: 11px; font-weight: 800;
    }
    .overlay {
      position: fixed; inset: 0; z-index: 2147483646; display: none;
      background: rgba(42, 28, 33, .36); backdrop-filter: blur(3px);
    }
    .panel {
      position: fixed; top: 50%; left: 50%; z-index: 2147483647;
      width: min(780px, calc(100vw - 24px)); max-height: min(90vh, 920px);
      display: none; flex-direction: column; overflow: hidden;
      transform: translate(-50%, -50%);
      border: 1px solid rgba(255,255,255,.7); border-radius: 22px;
      background: var(--paper);
      box-shadow: 0 32px 90px rgba(42, 28, 33, .34);
    }
    .fdl.open .overlay { display: block; animation: fade .2s ease both; }
    .fdl.open .panel { display: flex; animation: panelIn .34s cubic-bezier(.2,.9,.25,1.12) both; }
    .head {
      position: relative; padding: 18px 22px 0; border-bottom: 1px solid var(--line);
      background: #fff;
    }
    .head-top { display: flex; justify-content: space-between; gap: 14px; align-items: flex-start; }
    .brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .mark {
      flex: 0 0 auto; width: 42px; height: 42px; border-radius: 14px; display: grid; place-items: center;
      color: #fff; background: var(--ink); font: 900 22px/1 "Zen Kaku Gothic New", "Hiragino Sans", "Microsoft YaHei UI", sans-serif;
      box-shadow: 5px 5px 0 var(--accent);
    }
    .title { font-size: 20px; font-weight: 900; letter-spacing: .02em; }
    .sub { color: var(--muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .icon-btn { width: 36px; height: 36px; border: 0; border-radius: 12px; background: rgba(42,28,33,.06); font-size: 24px; line-height: 1; }
    .icon-btn:hover { background: var(--accent-soft); color: var(--accent); }
    .tabs { display: flex; gap: 6px; margin-top: 14px; overflow: hidden; flex-wrap: wrap; }
    .tab { position: relative; padding: 9px 15px 11px; border: 0; background: transparent; color: var(--muted); font-weight: 800; white-space: nowrap; }
    .tab::after { content: ""; position: absolute; left: 12px; right: 12px; bottom: -1px; height: 3px; border-radius: 3px 3px 0 0; background: var(--accent); transform: scaleX(0); transition: transform .2s ease; }
    .tab.active { color: var(--ink); }
    .tab.active::after { transform: scaleX(1); }
    .body { min-height: 0; overflow: auto; padding: 4px 22px 18px; }
    .pane { display: none; }
    .pane.active { display: block; }
    .pane.active.from-right { animation: paneFromRight .28s ease both; }
    .pane.active.from-left { animation: paneFromLeft .28s ease both; }
    .row {
      display: grid; grid-template-columns: 116px minmax(0, 1fr); gap: 14px; align-items: start;
      padding: 13px 0; border-bottom: 1px dashed var(--line);
      animation: rise .38s ease both; animation-delay: calc(var(--i, 0) * 38ms);
    }
    .label { padding-top: 7px; font-weight: 800; }
    .row > * { min-width: 0; }
    .label small { display: block; color: var(--muted); font-weight: 500; font-size: 11px; }
    .input, .date, .number {
      width: 100%; min-height: 36px; padding: 7px 10px; border: 1px solid #e5cfd4; border-radius: 10px;
      outline: none; background: #fff; transition: border-color .15s, box-shadow .15s;
    }
    .input:focus, .date:focus, .number:focus { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(var(--shadow-rgb), .16); }
    .date { width: auto; min-width: 150px; }
    .row.is-disabled { opacity: .45; }
    .row.is-disabled .input,
    .row.is-disabled .date,
    .row.is-disabled .mini {
      cursor: not-allowed;
      pointer-events: none;
    }
    .date:disabled,
    .input:disabled,
    .row.is-disabled .date,
    .row.is-disabled .input {
      background: #efe6e9;
      color: #8f7f84;
      border-color: #e2d2d7;
    }
    .number { width: 110px; }
    .mono { font-family: "Cascadia Code", "JetBrains Mono", Consolas, monospace; }
    .inline { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .hint { margin-top: 6px; color: var(--muted); font-size: 11.5px; }
    .chips, .vars, .quick { display: flex; flex-wrap: wrap; gap: 7px; }
    .quick { margin-top: 8px; }
    .chip { position: relative; display: inline-flex; }
    .chip input { position: absolute; opacity: 0; pointer-events: none; }
    .chip span, .mini, .var {
      display: inline-flex; align-items: center; gap: 6px; min-height: 30px; padding: 5px 11px;
      border: 1px solid var(--line); border-radius: 999px; background: #fff; color: var(--muted);
      transition: background .15s, color .15s, border-color .15s, transform .15s;
    }
    .chip span::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: #e6d5d9; }
    .chip input:checked + span { border-color: color-mix(in srgb, var(--accent) 42%, white); background: var(--accent-soft); color: var(--accent-deep); font-weight: 800; }
    .chip input:checked + span::before { background: var(--accent); box-shadow: 0 0 0 3px rgba(var(--shadow-rgb), .16); }
    .chip input:focus-visible + span { outline: 2px solid var(--accent); outline-offset: 2px; }
    .chip:hover span, .mini:hover, .var:hover { transform: translateY(-1px); border-color: color-mix(in srgb, var(--accent) 45%, white); }
    .mini { border-radius: 9px; font-size: 12px; }
    .var { border-radius: 8px; border-style: dashed; font-size: 12px; }
    .var code { color: var(--accent-deep); font: 700 12px "Cascadia Code", Consolas, monospace; }
    .seg { display: inline-flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; padding: 4px; border-radius: 12px; background: var(--accent-soft); }
    .seg label { display: inline-flex; }
    .seg input { position: absolute; opacity: 0; pointer-events: none; }
    .seg span { padding: 5px 10px; border-radius: 9px; color: var(--muted); }
    .seg input:checked + span { background: #fff; color: var(--accent-deep); font-weight: 800; box-shadow: 0 2px 7px rgba(42,28,33,.08); }
    .check { display: inline-flex; align-items: center; gap: 8px; margin-left: 18px; }
    .check input { accent-color: var(--accent); width: 16px; height: 16px; }
    .actions { display: flex; flex-wrap: wrap; gap: 9px; padding: 16px 0 12px; animation: rise .38s ease both; animation-delay: 260ms; }
    .danger-actions { display: inline-flex; gap: 9px; margin-left: auto; }
    .btn { min-height: 39px; padding: 8px 17px; border: 1px solid transparent; border-radius: 12px; font-weight: 900; transition: transform .15s, box-shadow .15s, background .15s; }
    .btn:not(:disabled):hover { transform: translateY(-1px); }
    .primary { color: #fff; background: var(--accent); box-shadow: 0 9px 18px rgba(var(--shadow-rgb), .24); }
    .dark { color: #fff; background: var(--ink); box-shadow: 4px 4px 0 var(--accent); }
    .ghost { border-color: var(--line); background: #fff; }
    .text-link { color: var(--accent-deep); text-decoration: underline; text-underline-offset: 3px; }
    .github-note { margin-top: 5px; color: var(--muted); opacity: .72; font-size: 12px; }
    .danger { color: var(--bad); border-color: #f0c8c8; background: #fff; }
    .summary {
      margin-top: 2px; padding: 14px; border: 1px solid var(--line); border-radius: 16px;
      background: #fff;
    }
    .stats { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 8px; }
    .stat { padding: 10px; border-radius: 12px; background: #fff; border: 1px solid #f4e6e8; }
    .stat b { display: block; font: 900 21px/1.1 "Zen Kaku Gothic New", "Hiragino Sans", "Microsoft YaHei UI", sans-serif; }
    .stat span { color: var(--muted); font-size: 11.5px; }
    .empty { color: var(--muted); text-align: center; padding: 10px; }
    .notice { margin-top: 10px; color: var(--warn); font-size: 12px; }
    .log, .preview, .fail-list {
      max-height: 170px; overflow: auto; margin-top: 12px; padding: 10px 12px; border-radius: 13px;
      color: #f9edf0; background: #2a1c21; font: 11.5px/1.65 "Cascadia Code", Consolas, monospace;
    }
    .log:empty { display: none; }
    .log .ok { color: #7ee0b2; }
    .log .warn { color: #ffd479; }
    .log .bad { color: #ff9a9a; }
    .preview { max-height: 205px; margin-top: 0; color: #ffeef2; }
    .preview div { white-space: nowrap; }
    .preview i { display: inline-block; min-width: 34px; color: var(--apricot); font-style: normal; }
    .ascii-tree { margin: 0; white-space: pre; font: inherit; }
    .template-tools { margin-top: 10px; opacity: 1; transform: translateY(0); }
    .template-warning { margin-top: 7px; color: var(--bad); font-size: 12px; font-weight: 700; }
    #fdl-template-vars { margin-top: 7px; }
    .progress { height: 12px; overflow: hidden; border-radius: 99px; background: #f2e2e5; }
    .bar { width: 0%; height: 100%; border-radius: inherit; background: var(--accent); transition: width .25s ease; }
    .dl-meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; margin-top: 8px; color: var(--muted); }
    .active-list { display: grid; gap: 7px; margin-top: 10px; }
    .job { padding: 8px 10px; border: 1px solid var(--line); border-radius: 11px; background: #fff; }
    .job-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
    .job-bar { height: 4px; margin-top: 5px; border-radius: 9px; background: #f2e2e5; overflow: hidden; }
    .job-bar div { height: 100%; background: var(--accent); }
    .job-submeta { margin-top: 6px; color: var(--muted); font-size: 11px; }
    .job-bar.small { height: 3px; margin-top: 3px; }
    .job-bar.small div { background: var(--accent-deep); }
    .fail-list { color: #ffcaca; }
    .fail-list:empty { display: none; }
    .foot {
      display: flex; align-items: center; gap: 10px; padding: 11px 22px; border-top: 1px solid var(--line);
      background: rgba(255,255,255,.75); color: var(--muted); font-size: 12px;
    }
    .version { margin-left: auto; opacity: .48; font-size: 11px; font-family: "Cascadia Code", Consolas, monospace; }
    .pulse { width: 8px; height: 8px; border-radius: 50%; background: var(--ok); box-shadow: 0 0 0 4px rgba(19,138,96,.12); }
    .busy .pulse { background: var(--accent); animation: pulse 1s ease-in-out infinite; }
    .tips { margin: 0; padding-left: 18px; color: var(--muted); }
    .tips li { margin: 5px 0; }
    .tips b { color: var(--ink); }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes panelIn { from { opacity: 0; transform: translate(-50%, -46%) scale(.97); } to { opacity: 1; transform: translate(-50%, -50%) scale(1); } }
    @keyframes sheetIn { from { opacity: .6; transform: translateY(40px); } to { opacity: 1; transform: translateY(0); } }
    @keyframes rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
    @keyframes launcherIn { from { opacity: 0; transform: translateY(20px) scale(.7) rotate(12deg); } to { opacity: 1; transform: none; } }
    @keyframes pulse { 50% { transform: scale(.65); opacity: .55; } }
    @keyframes paneFromRight { from { opacity: 0; transform: translateX(24px); } to { opacity: 1; transform: translateX(0); } }
    @keyframes paneFromLeft { from { opacity: 0; transform: translateX(-24px); } to { opacity: 1; transform: translateX(0); } }
    @media (max-width: 640px) {
      .launcher { right: var(--launcher-right, 16px) !important; top: var(--launcher-top, calc(100vh - 72px)) !important; bottom: auto !important; left: auto !important; }
      .panel { top: auto; left: 0; bottom: 0; width: 100vw; max-height: 92vh; transform: none; border-radius: 22px 22px 0 0; }
      .fdl.open .panel { animation-name: sheetIn; }
      .head { padding: 15px 15px 0; }
      .body { padding: 2px 15px 16px; }
      .foot { padding: 10px 15px; }
      .row { grid-template-columns: minmax(0, 1fr); gap: 7px; }
      .label { padding-top: 0; }
      .two, .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .var { max-width: 100%; }
      .date { flex: 1 1 130px; min-width: 0; }
      .check { margin: 8px 0 0; display: flex; }
      .btn { flex: 1 1 auto; }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; }
    }
  `;

  function buildHtml() {
    return `
    <div class="fdl" id="fdl">
      <button class="launcher" id="fdl-launch" type="button" title="${escapeHtml(t('launcher_title'))}" aria-label="${escapeHtml(t('launcher_title'))}"><span class="launcher-mark">F</span><span class="badge" id="fdl-badge" hidden></span></button>
      <div class="overlay" id="fdl-overlay"></div>
      <section class="panel" role="dialog" aria-modal="true" aria-label="FanLoot">
        <header class="head">
          <div class="head-top">
            <div class="brand">
              <div class="mark">F</div>
              <div style="min-width:0">
                <div class="title">FanLoot</div>
                <div class="sub" id="fdl-sub">${escapeHtml(t('subtitle_default'))}</div>
              </div>
            </div>
            <button class="icon-btn" id="fdl-close" type="button" aria-label="${escapeHtml(t('close'))}">×</button>
          </div>
          <nav class="tabs">
            <button class="tab active" type="button" data-tab="crawl">${escapeHtml(t('tab_crawl'))}</button>
            <button class="tab" type="button" data-tab="download">${escapeHtml(t('tab_download'))}</button>
            <button class="tab" type="button" data-tab="more">${escapeHtml(t('tab_more'))}</button>
          </nav>
        </header>

        <div class="body">
          <div class="pane active" data-pane="crawl">
            <div class="row">
              <div class="label">${escapeHtml(t('label_target'))}<small>${escapeHtml(t('label_target_small'))}</small></div>
              <div>
                <input class="input" id="fdl-target" placeholder="${escapeHtml(t('ph_target'))}">
                <div class="hint" id="fdl-target-info">${escapeHtml(t('hint_target'))}</div>
                <div class="seg" id="fdl-scope" hidden>
                  <label><input type="radio" name="fdl-scope" value="fanclub"><span>${escapeHtml(t('scope_all'))}</span></label>
                  <label><input type="radio" name="fdl-scope" value="post"><span>${escapeHtml(t('scope_one'))}</span></label>
                </div>
              </div>
            </div>
            <div class="row">
              <div class="label">${escapeHtml(t('label_date'))}<small>${escapeHtml(t('label_date_small'))}</small></div>
              <div id="fdl-date-controls">
                <div class="inline">
                  <input class="date" id="fdl-from" type="date" aria-label="${escapeHtml(t('aria_from'))}">
                  <span>${escapeHtml(t('to'))}</span>
                  <input class="date" id="fdl-to" type="date" aria-label="${escapeHtml(t('aria_to'))}">
                </div>
                <div class="quick">
                  <button class="mini" type="button" data-quick="30">${escapeHtml(t('quick_30'))}</button>
                  <button class="mini" type="button" data-quick="90">${escapeHtml(t('quick_90'))}</button>
                  <button class="mini" type="button" data-quick="year">${escapeHtml(t('quick_year'))}</button>
                  <button class="mini" type="button" data-quick="clear">${escapeHtml(t('quick_clear'))}</button>
                </div>
                <div class="hint" id="fdl-date-hint" hidden>${escapeHtml(t('hint_date_single'))}</div>
              </div>
            </div>
            <div class="row">
              <div class="label">${escapeHtml(t('label_keyword'))}<small>${escapeHtml(t('optional'))}</small></div>
              <div class="two">
                <input class="input" id="fdl-keyword" placeholder="${escapeHtml(t('ph_include'))}">
                <input class="input" id="fdl-exclude" placeholder="${escapeHtml(t('ph_exclude'))}">
              </div>
            </div>
            <div class="row">
              <div class="label">${escapeHtml(t('label_plans'))}<small>${escapeHtml(t('label_plans_small'))}</small></div>
              <div>
                <div class="chips" id="fdl-plans"></div>
                <div class="quick">
                  <button class="mini" type="button" data-plans="all">${escapeHtml(t('plans_all'))}</button>
                  <button class="mini" type="button" data-plans="none">${escapeHtml(t('plans_none'))}</button>
                </div>
                <div class="hint">${escapeHtml(t('hint_plans'))}</div>
              </div>
            </div>
            <div class="row" id="fdl-collections-row" hidden>
              <div class="label">${escapeHtml(t('label_collections'))}<small>Patreon</small></div>
              <div>
                <div class="chips" id="fdl-collections"></div>
                <div class="quick">
                  <button class="mini" type="button" data-collections="all">${escapeHtml(t('collections_all'))}</button>
                  <button class="mini" type="button" data-collections="none">${escapeHtml(t('collections_none'))}</button>
                </div>
                <div class="hint">${escapeHtml(t('hint_collections'))}</div>
              </div>
            </div>
            <div class="row">
              <div class="label">${escapeHtml(t('label_delay'))}</div>
              <div class="inline">
                <input class="number" id="fdl-delay" type="number" min="200" max="10000" step="100">
                <span class="hint" style="margin:0">${escapeHtml(t('hint_delay'))}</span>
              </div>
            </div>
             <div class="actions">
              <button class="btn primary" id="fdl-crawl" type="button">${escapeHtml(t('btn_crawl'))}</button>
              <button class="btn ghost" id="fdl-crawl-stop" type="button">${escapeHtml(t('btn_crawl_stop'))}</button>
            </div>
            <div class="progress" id="fdl-crawl-progress" hidden><div class="bar"></div></div>
            <div class="dl-meta" id="fdl-crawl-progress-meta" hidden></div>
            <div class="summary" id="fdl-summary"></div>
            <div class="log" id="fdl-log"></div>
          </div>

          <div class="pane" data-pane="download">
            <div class="row">
              <div class="label">${escapeHtml(t('label_types'))}</div>
              <div class="chips" id="fdl-types"></div>
            </div>
            <div class="row">
              <div class="label">${escapeHtml(t('label_template'))}<small>${escapeHtml(t('label_template_small'))}</small></div>
              <div>
                <input class="input mono" id="fdl-template" spellcheck="false">
                <div class="template-tools" id="fdl-template-tools">
                  <div class="hint">${escapeHtml(t('hint_template'))}</div>
                  <div class="template-warning" id="fdl-template-warning" hidden></div>
                  <div class="vars" id="fdl-template-vars"></div>
                </div>
              </div>
            </div>
            <div class="row" id="fdl-zip-password-row" hidden>
              <label class="label" for="fdl-zip-password">${escapeHtml(t('label_zip_password'))}</label>
              <div>
                <input class="input" id="fdl-zip-password" type="password" autocomplete="off" spellcheck="false" aria-describedby="fdl-zip-password-hint">
                <div class="hint" id="fdl-zip-password-hint">${escapeHtml(t('hint_zip_password'))}</div>
              </div>
            </div>
            <div class="row">
              <div class="label">${escapeHtml(t('label_date_format'))}<small>${escapeHtml(t('label_date_format_small'))}</small></div>
              <div>
                <input class="input mono" id="fdl-date-format" spellcheck="false" style="max-width:260px">
                <div class="hint">${escapeHtml(t('hint_date_format'))}</div>
              </div>
            </div>
            <div class="row">
              <div class="label">${escapeHtml(t('label_preview'))}</div>
              <div class="preview" id="fdl-preview"></div>
            </div>
            <div class="row">
              <div class="label">${escapeHtml(t('label_dl_settings'))}</div>
              <div class="inline">
                <span>${escapeHtml(t('concurrent'))}</span>
                <input class="number" id="fdl-concurrency" type="number" min="1" max="6" step="1">
                <label class="check"><input type="checkbox" id="fdl-skip">${escapeHtml(t('skip_downloaded'))}</label>
              </div>
            </div>
            <div class="actions">
              <button class="btn primary" id="fdl-download" type="button">${escapeHtml(t('btn_download'))}</button>
              <button class="btn ghost" id="fdl-pause" type="button">${escapeHtml(t('btn_pause'))}</button>
              <button class="btn ghost" id="fdl-retry" type="button">${escapeHtml(t('btn_retry'))}</button>
              <span class="danger-actions">
                <button class="btn danger" id="fdl-stop" type="button">${escapeHtml(t('btn_stop'))}</button>
                <button class="btn danger" id="fdl-clear-history-dl" type="button">${escapeHtml(t('btn_clear_history'))}</button>
              </span>
            </div>
            <div class="progress"><div class="bar" id="fdl-bar"></div></div>
            <div class="dl-meta" id="fdl-dl-meta"><span>${escapeHtml(t('dl_not_started'))}</span></div>
            <div class="active-list" id="fdl-active"></div>
            <div class="fail-list" id="fdl-failed"></div>
          </div>

          <div class="pane" data-pane="more">
            <div class="row">
              <div class="label">${escapeHtml(t('github'))}</div>
              <div><a class="text-link" href="https://github.com/McGuffinCN/FanLoot" target="_blank" rel="noreferrer">https://github.com/McGuffinCN/FanLoot</a><div class="github-note">如果您喜欢此工具，请为本项目点一个 Star :)</div></div>
            </div>
            <div class="row">
              <div class="label">${escapeHtml(t('label_export'))}</div>
              <div>
                <button class="btn ghost" id="fdl-copy" type="button">${escapeHtml(t('btn_copy'))}</button>
                <div class="hint">${escapeHtml(t('hint_copy'))}</div>
                <button class="btn ghost" id="fdl-export-log" type="button">${escapeHtml(t('btn_export_log'))}</button>
                <button class="btn ghost" id="fdl-export-redacted-log" type="button">${escapeHtml(t('btn_export_redacted_log'))}</button>
                <div class="hint">${escapeHtml(t('hint_export_log', { n: DIAGNOSTIC_LIMIT }))}</div>
                <div class="hint">${escapeHtml(t('notice_export_log'))}</div>
                <div class="hint">${escapeHtml(t('notice_export_redacted_log'))}</div>
                <div class="hint" id="fdl-export-log-status" role="status"></div>
              </div>
            </div>
            <div class="row">
              <div class="label">${escapeHtml(t('label_history'))}</div>
              <div>
                <div class="inline">
                  <span id="fdl-history-count"></span>
                  <button class="btn danger" id="fdl-clear-history" type="button">${escapeHtml(t('btn_clear_history'))}</button>
                </div>
                <div class="hint">${escapeHtml(t('hint_history'))}</div>
              </div>
            </div>
            <div class="row">
              <div class="label">${escapeHtml(t('label_tips'))}</div>
              <ul class="tips">
                <li>${t('tip1')}</li>
                <li>${t('tip2')}</li>
                <li>${t('tip3')}</li>
                <li>${t('tip4')}</li>
                <li>${t('tip5')}</li>
                <li>${t('tip6')}</li>
                <li>${t('tip7')}</li>
              </ul>
            </div>
          </div>
        </div>
        <footer class="foot" id="fdl-foot"><span class="pulse"></span><span id="fdl-status">${escapeHtml(t('status_ready'))}</span><span class="version">v${FANLOOT_VERSION}</span></footer>
      </section>
    </div>
  `;
  }



  function isVisibleFixed(el) {
    if (!el || el.nodeType !== 1) return false;
    const style = window.getComputedStyle(el);
    if (!style || style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity || 1) === 0) return false;
    if (!(style.position === 'fixed' || style.position === 'sticky')) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 24 && rect.height > 24 && rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
  }

  function updateLauncherAvoidance() {
    if (!ui || !ui.root) return;
    const launcher = ui.$('fdl-launch');
    const shell = ui.root.querySelector('.fdl');
    const host = document.getElementById('fanloot-downloader');
    if (!launcher || !shell) return;

    const base = window.matchMedia('(max-width: 640px)').matches ? 16 : 24;
    const gap = 12;
    const launcherHeight = Math.max(launcher.offsetHeight || 56, 48);
    const launcherWidth = Math.max(launcher.offsetWidth || 56, 48);
    // Keep the button in the lower-right corner. Only lift a little for compact
    // bottom-right widgets; never let avoidance throw it to the top.
    const maxLift = Math.min(120, Math.floor(window.innerHeight * 0.18));
    let lift = 0;

    const rightEdge = window.innerWidth - base;
    const leftEdge = Math.max(0, rightEdge - launcherWidth - 28);
    const nodes = document.body ? document.body.querySelectorAll('*') : [];
    for (const el of nodes) {
      if (!el || el === host || (host && host.contains(el))) continue;
      if (!isVisibleFixed(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.height > 140 || rect.width > 360) continue;
      if (rect.top < window.innerHeight - 220) continue;
      const overlapsX = rect.left < rightEdge && rect.right > leftEdge;
      const nearBottom = rect.bottom > window.innerHeight - 150 && rect.bottom <= window.innerHeight + 8;
      if (!overlapsX || !nearBottom) continue;
      const needed = Math.ceil((window.innerHeight - rect.top) + gap - base);
      if (needed > lift) lift = needed;
    }

    lift = Math.max(0, Math.min(lift, maxLift));
    const top = Math.max(base, window.innerHeight - base - launcherHeight - lift);
    shell.style.setProperty('--launcher-right', `${base}px`);
    shell.style.setProperty('--launcher-top', `${top}px`);

    // Hard-pin with viewport coordinates so host/page CSS cannot drag it away.
    const pin = (node) => {
      if (!node) return;
      node.style.setProperty('position', 'fixed', 'important');
      node.style.setProperty('right', `${base}px`, 'important');
      node.style.setProperty('top', `${top}px`, 'important');
      node.style.setProperty('bottom', 'auto', 'important');
      node.style.setProperty('left', 'auto', 'important');
      node.style.setProperty('margin', '0', 'important');
      node.style.setProperty('transform', 'none', 'important');
      node.style.setProperty('inset', `auto ${base}px auto auto`, 'important');
      node.style.setProperty('top', `${top}px`, 'important');
    };
    pin(launcher);
    if (host) {
      host.style.setProperty('position', 'static', 'important');
      host.style.setProperty('transform', 'none', 'important');
      host.style.setProperty('filter', 'none', 'important');
      host.style.setProperty('perspective', 'none', 'important');
      host.style.setProperty('contain', 'none', 'important');
    }
  }

  function scheduleLauncherAvoidance() {
    if (!ui) return;
    if (ui.launcherAvoidTimer) clearTimeout(ui.launcherAvoidTimer);
    ui.launcherAvoidTimer = setTimeout(() => {
      ui.launcherAvoidTimer = 0;
      updateLauncherAvoidance();
    }, 80);
  }

  function startLauncherAvoidance() {
    if (!ui || ui.launcherAvoidStarted) return;
    ui.launcherAvoidStarted = true;
    updateLauncherAvoidance();
    window.addEventListener('resize', scheduleLauncherAvoidance, { passive: true });
    window.addEventListener('scroll', scheduleLauncherAvoidance, { passive: true });
    if (typeof MutationObserver === 'function' && document.body) {
      ui.launcherAvoidObserver = new MutationObserver(scheduleLauncherAvoidance);
      ui.launcherAvoidObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
    }
    setTimeout(updateLauncherAvoidance, 400);
    setTimeout(updateLauncherAvoidance, 1200);
  }

  function mountUI() {
    const host = document.createElement('div');
    host.id = 'fanloot-downloader';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style>${buildHtml()}`;
    document.documentElement.appendChild(host);
    const $ = (id) => root.querySelector(`#${id}`);
    ui = { root, $ };
    applyTheme(PAGE_SITE);
    ui.launcherAvoidTimer = 0;
    ui.launcherAvoidObserver = null;
    ui.launcherAvoidStarted = false;
    startLauncherAvoidance();

    root.querySelectorAll('.pane').forEach((pane) => {
      pane.querySelectorAll('.row').forEach((row, i) => row.style.setProperty('--i', String(i)));
    });

    $('fdl-types').innerHTML = TYPE_ORDER.map((type) => `
      <label class="chip"><input type="checkbox" data-type="${type}"><span>${escapeHtml(typeLabels()[type] || type)}</span></label>
    `).join('');
    const variableButtons = variableDefs().map(([token, label]) => `
      <button class="var" type="button" data-var="${token}" title="${escapeHtml(label)}"><code>${token}</code>${escapeHtml(label)}</button>
    `).join('');
    $('fdl-template-vars').innerHTML = variableButtons;

    syncTargetWithCurrentPage(true);
    fillForm();
    bindEvents();
    renderTemplateWarning();
    renderPlans();
    renderCollections();
    renderSummary();
    renderCrawlProgress();
    renderButtons();
    renderHistory();
    schedulePreview();
    scheduleProgress();
  }

  function fillForm() {
    const $ = ui.$;
    $('fdl-target').value = settings.target;
    $('fdl-from').value = settings.dateFrom;
    $('fdl-to').value = settings.dateTo;
    $('fdl-keyword').value = settings.keyword;
    $('fdl-exclude').value = settings.excludeKeyword;
    $('fdl-delay').value = settings.requestDelay;
    $('fdl-template').value = settings.template;
    $('fdl-date-format').value = settings.dateFormat;
    $('fdl-concurrency').value = settings.concurrency;
    $('fdl-skip').checked = settings.skipDownloaded;
    ui.root.querySelectorAll('[data-type]').forEach((input) => {
      input.checked = !!settings.types[input.dataset.type];
    });
    ui.root.querySelectorAll('input[name="fdl-scope"]').forEach((input) => {
      input.checked = input.value === settings.scope;
    });
    renderScope();
    renderDateControls();
  }

  function bindEvents() {
    const { root, $ } = ui;
    $('fdl-launch').addEventListener('click', openPanel);
    $('fdl-close').addEventListener('click', closePanel);
    $('fdl-overlay').addEventListener('click', closePanel);
    root.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closePanel();
    });
    root.querySelectorAll('[data-tab]').forEach((tab) => tab.addEventListener('click', () => switchTab(tab.dataset.tab)));

    $('fdl-target').addEventListener('input', () => {
      settings.target = $('fdl-target').value.trim();
      rememberTargetForSite(PAGE_SITE, settings.target);
      saveSettings();
      renderScope();
      clearTimeout(targetTimer);
      targetTimer = setTimeout(refreshTarget, 650);
    });
    $('fdl-target').addEventListener('change', () => recordDiagnostic('target.changed', { target: settings.target, valid: Boolean(parseTarget(settings.target)) }));
    root.querySelectorAll('input[name="fdl-scope"]').forEach((input) => input.addEventListener('change', () => {
      settings.scope = input.value;
      saveSettings();
      renderDateControls();
      applyFilters();
      recordFilterChange('scope');
    }));

    const bindFilter = (id, key) => {
      $(id).addEventListener('input', () => {
        settings[key] = $(id).value;
        saveSettings();
        applyFilters();
      });
      $(id).addEventListener('change', () => recordFilterChange(key));
    };
    bindFilter('fdl-from', 'dateFrom');
    bindFilter('fdl-to', 'dateTo');
    bindFilter('fdl-keyword', 'keyword');
    bindFilter('fdl-exclude', 'excludeKeyword');

    root.querySelectorAll('[data-quick]').forEach((button) => button.addEventListener('click', () => {
      if (settings.scope === 'post') return;
      const value = button.dataset.quick;
      const now = Date.now();
      if (value === 'clear') {
        settings.dateFrom = '';
        settings.dateTo = '';
      } else if (value === 'year') {
        settings.dateFrom = formatDate(now, 'YYYY-01-01');
        settings.dateTo = '';
      } else {
        settings.dateFrom = formatDate(shiftLocalDays(now, -Number(value)), 'YYYY-MM-DD');
        settings.dateTo = '';
      }
      $('fdl-from').value = settings.dateFrom;
      $('fdl-to').value = settings.dateTo;
      saveSettings();
      applyFilters();
      recordFilterChange('datePreset');
    }));

    $('fdl-types').addEventListener('change', (event) => {
      const input = event.target.closest('[data-type]');
      if (!input) return;
      settings.types[input.dataset.type] = input.checked;
      saveSettings();
      applyFilters();
      recordFilterChange('fileTypes');
    });
    $('fdl-plans').addEventListener('change', (event) => {
      const input = event.target.closest('[data-plan]');
      if (!input) return;
      const excluded = new Set(settings.excludedPlans);
      if (input.checked) excluded.delete(input.dataset.plan);
      else excluded.add(input.dataset.plan);
      settings.excludedPlans = Array.from(excluded);
      markPlanSelectionManual();
      saveSettings();
      applyFilters();
      recordFilterChange('plans');
    });
    root.querySelectorAll('[data-plans]').forEach((button) => button.addEventListener('click', () => {
      settings.excludedPlans = button.dataset.plans === 'all'
        ? []
        : [FREE_PLAN_KEY, ...Array.from(state.plans.keys())];
      markPlanSelectionManual();
      saveSettings();
      renderPlans();
      applyFilters();
      recordFilterChange('plans');
    }));
    $('fdl-collections').addEventListener('change', (event) => {
      const input = event.target.closest('[data-collection]');
      if (!input) return;
      const excluded = new Set(settings.excludedCollections);
      if (input.checked) excluded.delete(input.dataset.collection);
      else excluded.add(input.dataset.collection);
      settings.excludedCollections = Array.from(excluded);
      state.collectionManual = true;
      saveSettings();
      applyFilters();
      recordFilterChange('collections');
    });
    root.querySelectorAll('[data-collections]').forEach((button) => button.addEventListener('click', () => {
      settings.excludedCollections = button.dataset.collections === 'all'
        ? []
        : [COLLECTION_NONE_KEY, ...Array.from(state.collections.keys())];
      state.collectionManual = true;
      saveSettings();
      renderCollections();
      applyFilters();
      recordFilterChange('collections');
    }));

    $('fdl-delay').addEventListener('change', () => {
      settings.requestDelay = Math.min(Math.max(Number($('fdl-delay').value) || DEFAULT_SETTINGS.requestDelay, 200), 10000);
      $('fdl-delay').value = settings.requestDelay;
      saveSettings();
    });
    $('fdl-template').addEventListener('input', () => {
      settings.template = $('fdl-template').value;
      saveSettings();
      renderTemplateWarning();
      schedulePreview();
    });
    $('fdl-template').addEventListener('change', recordTemplateChange);
    $('fdl-date-format').addEventListener('input', () => {
      settings.dateFormat = $('fdl-date-format').value || DEFAULT_SETTINGS.dateFormat;
      saveSettings();
      schedulePreview();
    });
    root.addEventListener('mousedown', (event) => {
      const button = event.target.closest('[data-var]');
      if (button) event.preventDefault();
    });
    root.addEventListener('click', (event) => {
      const button = event.target.closest('[data-var]');
      if (button) insertVariable(button.dataset.var);
    });
    $('fdl-concurrency').addEventListener('change', () => {
      settings.concurrency = Math.min(Math.max(Number($('fdl-concurrency').value) || 1, 1), 6);
      $('fdl-concurrency').value = settings.concurrency;
      saveSettings();
      pump();
    });
    $('fdl-skip').addEventListener('change', () => {
      settings.skipDownloaded = $('fdl-skip').checked;
      saveSettings();
      recordDiagnostic('download.skip_changed', { enabled: settings.skipDownloaded });
    });

    $('fdl-crawl').addEventListener('click', crawl);
    $('fdl-crawl-stop').addEventListener('click', stopCrawl);
    $('fdl-download').addEventListener('click', startDownload);
    $('fdl-pause').addEventListener('click', togglePause);
    $('fdl-stop').addEventListener('click', stopDownload);
    $('fdl-retry').addEventListener('click', retryFailed);
    $('fdl-copy').addEventListener('click', copyLinks);
    $('fdl-export-log').addEventListener('click', () => exportDiagnosticLog(false));
    $('fdl-export-redacted-log').addEventListener('click', () => exportDiagnosticLog(true));
    const clearHistory = () => {
      if (!state.history.size) {
        recordDiagnostic('history.clear_ignored');
        log(t('msg_no_history'));
        return;
      }
      if (!confirm(t('msg_confirm_clear_history', { n: state.history.size }))) {
        recordDiagnostic('history.clear_cancelled');
        return;
      }
      recordDiagnostic('history.cleared', { entries: state.history.size });
      state.history.clear();
      gmSet(HISTORY_KEY, []);
      renderHistory();
      applyFilters();
      log(t('msg_history_cleared'), 'ok');
    };
    $('fdl-clear-history').addEventListener('click', clearHistory);
    const clearDl = $('fdl-clear-history-dl');
    if (clearDl) clearDl.addEventListener('click', clearHistory);
  }

  function insertVariable(token) {
    const input = ui.activeTemplateInput || ui.$('fdl-template');
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    input.value = `${input.value.slice(0, start)}${token}${input.value.slice(end)}`;
    input.focus();
    input.setSelectionRange(start + token.length, start + token.length);
    settings.template = input.value;
    saveSettings();
    recordTemplateChange();
    renderTemplateWarning();
    schedulePreview();
  }

  function extractFanboxCreatorFromDom() {
    const attrs = [];
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical && canonical.href) attrs.push(canonical.href);
    const ogUrl = document.querySelector('meta[property="og:url"]');
    if (ogUrl && (ogUrl.content || ogUrl.getAttribute('content'))) attrs.push(ogUrl.content || ogUrl.getAttribute('content'));
    for (const a of Array.from(document.querySelectorAll('a[href*="fanbox.cc/@"], a[href^="/@"]')).slice(0, 40)) {
      if (a.href) attrs.push(a.href);
    }
    for (const value of attrs) {
      const match = String(value).match(/(?:www\.)?fanbox\.cc\/@([a-z0-9_-]+)/i) || String(value).match(/\/@([a-z0-9_-]+)/i);
      if (match && match[1]) return match[1];
    }
    return '';
  }

  function targetFromLocation() {
    const href = String(location.href || '');
    const site = detectSite(href) || PAGE_SITE;
    if (site === 'pawchive') {
      const parsed = parsePawchiveTarget(href) || parsePawchiveTarget(location.pathname + location.search);
      if (!parsed) return '';
      if (parsed.postId) return pawchivePostUrl(parsed.service, parsed.userId, parsed.postId);
      return pawchiveUserUrl(parsed.service, parsed.userId);
    }
    if (site === 'patreon') {
      if (!parsePatreonTarget(href)) return '';
      return `${PATREON_ORIGIN}${location.pathname}${location.pathname === '/user' ? location.search : ''}`;
    }
    if (site === 'fanbox') {
      let match = location.hostname.match(/^([a-z0-9_-]+)\.fanbox\.cc$/i);
      if (match && !['www', 'api', 'downloads'].includes(match[1].toLowerCase())) {
        const creatorId = match[1];
        const post = location.pathname.match(/\/posts\/(\d+)/i);
        return post ? `https://${creatorId}.fanbox.cc/posts/${post[1]}` : `https://${creatorId}.fanbox.cc/`;
      }

      match = href.match(/(?:www\.)?fanbox\.cc\/@([a-z0-9_-]+)(?:\/(?:posts(?:\/(\d+))?|plans|shop|about)?)?/i)
        || location.pathname.match(/^\/@([a-z0-9_-]+)(?:\/(?:posts(?:\/(\d+))?|plans|shop|about)?)?/i);
      if (match) {
        return match[2]
          ? `${FANBOX_WWW}/@${match[1]}/posts/${match[2]}`
          : `${FANBOX_WWW}/@${match[1]}`;
      }

      match = location.pathname.match(/\/posts\/(\d+)/i) || href.match(/\/posts\/(\d+)/i);
      if (match) return `${FANBOX_WWW}/posts/${match[1]}`;

      const creatorId = extractFanboxCreatorFromDom();
      if (creatorId) return `${FANBOX_WWW}/@${creatorId}`;
      return '';
    }

    let match = location.pathname.match(/^\/fanclubs\/(\d+)/) || href.match(/fantia\.jp\/fanclubs\/(\d+)/i);
    if (match) return `${FANTIA_ORIGIN}/fanclubs/${match[1]}`;
    match = location.pathname.match(/^\/posts\/(\d+)/) || href.match(/fantia\.jp\/posts\/(\d+)/i);
    if (match) return `${FANTIA_ORIGIN}/posts/${match[1]}`;
    return '';
  }

  function getTargetForSite(site) {
    const map = settings.targetsBySite || {};
    return String(map[site] || '').trim();
  }

  function rememberTargetForSite(site, value) {
    const next = String(value || '').trim();
    settings.targetsBySite = {
      fantia: '',
      fanbox: '',
      patreon: '',
      pawchive: '',
      ...(settings.targetsBySite || {}),
      [site]: next,
    };
    if (site === PAGE_SITE) settings.target = next;
  }

  function activeTargetForCurrentPage(preferLocation = true) {
    const fromLocation = targetFromLocation();
    if (preferLocation && fromLocation) return fromLocation;

    // 只允许回填当前平台保存的目标，绝不串用另一平台链接。
    const saved = getTargetForSite(PAGE_SITE);
    const parsed = parseTarget(saved);
    if (parsed && targetSite(parsed) === PAGE_SITE) return saved;
    return fromLocation || '';
  }

  function resetOwnerStateIfNeeded(site) {
    if (state.fanclub && state.fanclub.site && state.fanclub.site !== site) {
      state.fanclub = null;
      state.plans = new Map();
      state.plansFor = '';
      state.collections = new Map();
      state.collectionsFor = '';
      state.collectionPostMap = new Map();
      state.unlockedPlanIds = null;
      state.planAutoKey = '';
      state.planAutoTried = '';
      state.planManual = false;
      state.collectionManual = false;
    }
  }

  function syncTargetWithCurrentPage(force = false) {
    if (state.crawling && !force) return settings.target;
    const fromLocation = targetFromLocation();
    const saved = getTargetForSite(PAGE_SITE);
    const savedParsed = parseTarget(saved);
    const savedOk = !!(savedParsed && targetSite(savedParsed) === PAGE_SITE);

    // 优先当前页；当前页识别失败时，回退到本平台已保存目标，绝不拿空值覆盖。
    let next = fromLocation || (savedOk ? saved : '');
    const parsedNext = parseTarget(next);
    const parsedCurrent = parseTarget(settings.target);
    const crossSite = !!(parsedCurrent && targetSite(parsedCurrent) !== PAGE_SITE);
    const shouldReplace = force || crossSite || settings.target !== next;

    if (shouldReplace) {
      if (next || crossSite) {
        settings.target = next;
        if (next) rememberTargetForSite(PAGE_SITE, next);
        else if (crossSite) rememberTargetForSite(PAGE_SITE, '');
        if (!(parsedNext && parsedNext.postId)) settings.scope = 'fanclub';
        resetOwnerStateIfNeeded(PAGE_SITE);
        saveSettings();
      }
    }
    if (ui) {
      fillForm();
      applyTheme(PAGE_SITE);
      if (ui.$('fdl-target')) ui.$('fdl-target').value = settings.target || '';
    }
    return settings.target || next;
  }

  function openPanel() {
    if (!ui) return;
    let fromLocation = syncTargetWithCurrentPage(true);
    applyTheme(PAGE_SITE);
    maybePreferSiteTemplate(PAGE_SITE);
    let target = parseTarget(settings.target || fromLocation);
    if (target && targetSite(target) === PAGE_SITE) maybePreferSiteTemplate(targetSite(target));
    ui.$('fdl').classList.add('open');
    scheduleLauncherAvoidance();
    renderHistory();
    if (ui.$('fdl-target')) ui.$('fdl-target').value = settings.target || '';
    refreshTarget();

    // 部分站点前端路由会晚一点写入地址栏 / DOM，短延迟后再同步一次。
    if ((PAGE_SITE === 'fanbox' || PAGE_SITE === 'patreon') && !parseTarget(settings.target)) {
      setTimeout(() => {
        if (!ui || !ui.$('fdl').classList.contains('open')) return;
        fromLocation = syncTargetWithCurrentPage(true);
        if (ui.$('fdl-target')) ui.$('fdl-target').value = settings.target || fromLocation || '';
        refreshTarget();
      }, 400);
      setTimeout(() => {
        if (!ui || !ui.$('fdl').classList.contains('open')) return;
        fromLocation = syncTargetWithCurrentPage(true);
        if (ui.$('fdl-target')) ui.$('fdl-target').value = settings.target || fromLocation || '';
        refreshTarget();
      }, 1200);
    }

    setTimeout(() => ui.$('fdl-target').focus({ preventScroll: true }), 80);
  }

  function closePanel() {
    if (ui) ui.$('fdl').classList.remove('open');
  }

  function switchTab(name) {
    const current = ui.root.querySelector('.pane.active');
    const next = ui.root.querySelector(`[data-pane="${name}"]`);
    const tabs = Array.from(ui.root.querySelectorAll('[data-tab]'));
    const oldIndex = Math.max(0, tabs.findIndex((tab) => tab.classList.contains('active')));
    const newIndex = Math.max(0, tabs.findIndex((tab) => tab.dataset.tab === name));
    ui.root.querySelectorAll('[data-tab]').forEach((tab) => tab.classList.toggle('active', tab.dataset.tab === name));
    ui.root.querySelectorAll('[data-pane]').forEach((pane) => pane.classList.remove('active', 'from-left', 'from-right'));
    if (next) {
      next.classList.add('active', newIndex >= oldIndex ? 'from-right' : 'from-left');
      setTimeout(() => next.classList.remove('from-left', 'from-right'), 320);
    }
    if (name === 'download') schedulePreview();
    if (name === 'more') renderHistory();
  }

  function renderScope() {
    const target = parseTarget(settings.target);
    ui.$('fdl-scope').hidden = !(target && target.postId);
    renderDateControls();
  }

  function renderDateControls() {
    if (!ui) return;
    const singlePost = settings.scope === 'post' && !!(parseTarget(settings.target) || {}).postId;
    const from = ui.$('fdl-from');
    const to = ui.$('fdl-to');
    const hint = ui.$('fdl-date-hint');
    const controls = ui.$('fdl-date-controls');
    const row = controls && controls.closest('.row');
    if (from) from.disabled = singlePost;
    if (to) to.disabled = singlePost;
    if (hint) hint.hidden = !singlePost;
    if (row) row.classList.toggle('is-disabled', singlePost);
    ui.root.querySelectorAll('[data-quick]').forEach((button) => {
      button.disabled = singlePost;
    });
  }

  async function refreshTarget() {
    const target = parseTarget(settings.target);
    renderScope();
    if (!target) {
      renderCollections();
      renderTargetInfo(t('hint_target'));
      return;
    }
    const site = targetSite(target);
    maybePreferSiteTemplate(site);
    try {
      const ownerId = await resolveFanclubId(target);
      await ensurePlans(ownerId, undefined, site);
      if (site === 'patreon') {
        await ensurePatreonCollections(ownerId, undefined, target.collectionId || '');
      } else {
        state.collections = new Map();
        state.collectionsFor = '';
        state.collectionPostMap = new Map();
        renderCollections();
      }
      renderTargetInfo();
    } catch (error) {
      recordDiagnostic('target.refresh_failed', diagnosticError(error));
      renderTargetInfo(t('msg_temp_unrecognized', { error: error.message }));
    }
  }

  function renderTargetInfo(message) {
    if (!ui) return;
    const fanclub = state.fanclub;
    const site = fanclub && fanclub.site ? fanclub.site : targetSite(parseTarget(settings.target));
    const displayName = fanclub ? `${fanclub.user || fanclub.name}${fanclub.name && fanclub.user && fanclub.name !== fanclub.user ? ` · ${fanclub.name}` : ''}` : '';
    const text = message || (fanclub ? t('recognized', { site: siteLabel(site), name: displayName, id: fanclub.id }) : t('identifying'));
    ui.$('fdl-target-info').textContent = text;
    const collectionPart = site === 'patreon' && state.collections.size
      ? t('collections_count', { n: state.collections.size })
      : '';
    ui.$('fdl-sub').textContent = fanclub
      ? t('owner_sub', { site: siteLabel(site), name: fanclub.user || fanclub.name, plans: state.plans.size, collections: collectionPart })
      : t('subtitle_default');
  }

  function formatPlanPrice(plan, site) {
    if (plan == null || plan.price === '' || plan.price == null) return '';
    const value = Number(plan.price);
    if (!Number.isFinite(value)) return '';
    if (site === 'patreon') {
      const currency = (state.fanclub && state.fanclub.currency) || 'USD';
      try {
        return ` · ${new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value)}`;
      } catch (_) {
        return ` · ${value}`;
      }
    }
    return ` · ${value.toLocaleString()}円`;
  }

  function renderPlans(message) {
    if (!ui) return;
    const excluded = new Set(settings.excludedPlans);
    const site = (state.fanclub && state.fanclub.site) || targetSite(parseTarget(settings.target)) || PAGE_SITE;
    const plans = Array.from(state.plans.values()).sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
    const chips = [
      { id: FREE_PLAN_KEY, label: t('free_plan_chip') },
      ...plans.map((plan) => ({ id: plan.id, label: `${plan.name}${formatPlanPrice(plan, site)}` })),
    ];
    ui.$('fdl-plans').innerHTML = chips.map((chip) => `
      <label class="chip"><input type="checkbox" data-plan="${escapeHtml(chip.id)}" ${excluded.has(chip.id) ? '' : 'checked'}><span>${escapeHtml(chip.label)}</span></label>
    `).join('') + (message ? `<span class="hint" style="margin:6px 0 0">${escapeHtml(message)}</span>` : '');
  }

  function renderCollections(message) {
    if (!ui) return;
    const row = ui.$('fdl-collections-row');
    const site = (state.fanclub && state.fanclub.site) || targetSite(parseTarget(settings.target)) || PAGE_SITE;
    const show = site === 'patreon';
    if (row) row.hidden = !show;
    if (!show) {
      if (ui.$('fdl-collections')) ui.$('fdl-collections').innerHTML = '';
      return;
    }
    const excluded = new Set((settings.excludedCollections || []).map(String));
    const collections = Array.from(state.collections.values()).sort((a, b) => String(a.title).localeCompare(String(b.title), 'zh'));
    const chips = [
      { id: COLLECTION_NONE_KEY, label: t('collection_none') },
      ...collections.map((item) => ({
        id: item.id,
        label: `${item.title}${item.numPosts ? ` · ${item.numPosts}` : ''}`,
      })),
    ];
    ui.$('fdl-collections').innerHTML = chips.map((chip) => `
      <label class="chip"><input type="checkbox" data-collection="${escapeHtml(chip.id)}" ${excluded.has(chip.id) ? '' : 'checked'}><span>${escapeHtml(chip.label)}</span></label>
    `).join('') + (message ? `<span class="hint" style="margin:6px 0 0">${escapeHtml(message)}</span>` : '');
  }

  function renderSummary() {
    if (!ui) return;
    const result = state.filtered;
    if (!state.order.length) {
      ui.$('fdl-summary').innerHTML = `<div class="empty">${state.crawling ? escapeHtml(t('empty_crawling')) : escapeHtml(t('empty_idle'))}</div>`;
      return;
    }
    const counts = Object.fromEntries(TYPE_ORDER.map((type) => [type, 0]));
    let knownSize = 0;
    for (const item of result.items) {
      counts[item.kind] += 1;
      knownSize += item.size || 0;
    }
    const cells = [
      [result.posts, t('summary_posts', { n: state.order.length })],
      [result.items.length, t('summary_files')],
      ...TYPE_ORDER.filter((type) => counts[type] || settings.types[type]).map((type) => [counts[type], typeLabels()[type] || type]),
    ];
    if (knownSize) cells.push([formatBytes(knownSize), t('summary_size')]);
    ui.$('fdl-summary').innerHTML = `
      <div class="stats">${cells.map(([value, label]) => `<div class="stat"><b>${escapeHtml(value)}</b><span>${escapeHtml(label)}</span></div>`).join('')}</div>
      ${result.locked ? `<div class="notice">${escapeHtml(t('notice_locked', { n: result.locked }))}</div>` : ''}
      ${result.streamOnly ? `<div class="notice">${escapeHtml(t('notice_stream', { n: result.streamOnly }))}</div>` : ''}
      ${settings.types.link && result.linkCount ? `<div class="notice">${escapeHtml(t('notice_links', { n: result.linkCount }))}</div>` : ''}
    `;
  }

  function renderCrawlProgress() {
    if (!ui) return;
    const box = ui.$('fdl-crawl-progress');
    if (!box) return;
    const meta = ui.$('fdl-crawl-progress-meta');
    const total = Math.max(state.crawlProgress.total || 0, 1);
    const done = Math.min(state.crawlProgress.done || 0, total);
    box.hidden = !state.crawling && !done;
    meta.hidden = box.hidden;
    meta.innerHTML = `<span>${escapeHtml(t('crawl_progress', { done, total: state.crawlProgress.total || 0 }))}</span><span>${done}/${state.crawlProgress.total || 0}${IS_EN ? ' (' : '（'}${Math.round((done / total) * 100)}%${IS_EN ? ')' : '）'}</span>`;
    box.querySelector('.bar').style.width = `${Math.round((done / total) * 100)}%`;
  }

  function schedulePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(renderPreview, 120);
  }

  function sampleItem() {
    return {
      kind: 'image',
      post: {
        id: '10001',
        title: 'Sample Post',
        postedMs: Date.UTC(2026, 0, 1, 12, 0),
        user: 'ExampleCreator',
        fanclub: 'Example Fanclub',
        fanclubId: '12345',
        tags: '',
      },
      plan: { id: '100', name: 'Sample Plan', price: 500 },
      contentId: '200',
      contentTitle: '',
      index: 1,
      page: 1,
      name: 'sample-image',
      ext: 'png',
    };
  }

  function renderPreview() {
    if (!ui) return;
    const items = state.filtered.items.length ? state.filtered.items.slice(0, 80) : [sampleItem()];
    const paths = !isArchiveTemplate(settings.template)
      ? items.map((item) => buildPath(item, settings))
      : archiveGroups(state.filtered.items.length ? state.filtered.items : items).slice(0, 30).flatMap((group) => [
        group.name,
        ...group.members.slice(0, 20).map((item) => `${group.name}/${buildInnerPath(item, settings)}`),
      ]);
    const rows = [renderAsciiTree(paths)];
    if (!state.filtered.items.length) rows.unshift(`<div><i>${escapeHtml(t('preview_sample'))}</i>${escapeHtml(t('preview_sample_hint'))}</div>`);
    if (state.filtered.items.length > 80) rows.push(`<div><i>…</i>${escapeHtml(t('preview_more', { n: state.filtered.items.length - 80 }))}</div>`);
    ui.$('fdl-preview').innerHTML = rows.join('\n');
  }

  function renderAsciiTree(paths) {
    const root = { children: new Map() };
    for (const rawPath of paths) {
      let node = root;
      const parts = String(rawPath || 'file').split('/').filter(Boolean);
      parts.forEach((part) => {
        if (!node.children.has(part)) node.children.set(part, { children: new Map() });
        node = node.children.get(part);
      });
    }
    const lines = [];
    const visit = (node, prefix) => {
      const entries = Array.from(node.children.entries());
      entries.forEach(([name, child], index) => {
        const last = index === entries.length - 1;
        lines.push(`${prefix}${last ? '└── ' : '├── '}${escapeHtml(name)}`);
        if (child.children.size) visit(child, `${prefix}${last ? '    ' : '│   '}`);
      });
    };
    visit(root, '');
    return `<pre class="ascii-tree">${lines.join('\n')}</pre>`;
  }

  function renderButtons() {
    if (!ui) return;
    const dl = state.dl;
    const downloading = !!(dl && dl.running);
    ui.$('fdl-crawl').disabled = state.crawling || downloading;
    ui.$('fdl-crawl-stop').disabled = !state.crawling;
    ui.$('fdl-download').disabled = state.crawling || downloading || !state.filtered.items.length;
    ui.$('fdl-zip-password').disabled = downloading;
    ui.$('fdl-pause').disabled = !downloading;
    ui.$('fdl-pause').textContent = dl && dl.paused ? t('btn_resume') : t('btn_pause');
    ui.$('fdl-stop').disabled = !downloading;
    ui.$('fdl-retry').disabled = downloading || !(dl && dl.failed.length);
    ui.$('fdl-foot').classList.toggle('busy', state.crawling || downloading);
    renderBadge();
  }

  function renderBadge() {
    if (!ui) return;
    const dl = state.dl;
    const badge = ui.$('fdl-badge');
    let text = '';
    if (dl && dl.running) {
      const completed = dl.done + dl.failed.length + dl.skipped;
      text = `${Math.floor((completed / Math.max(dl.total, 1)) * 100)}%`;
    } else if (state.filtered.items.length) {
      text = state.filtered.items.length > 999 ? '999+' : String(state.filtered.items.length);
    }
    badge.hidden = !text;
    badge.textContent = text;
  }

  function scheduleProgress() {
    if (progressFrame) return;
    progressFrame = requestAnimationFrame(() => {
      progressFrame = 0;
      renderProgress();
    });
  }

  function startProgressTicker() {
    if (progressTimer) return;
    const refreshMs = archiveScope(settings.template) !== 'none' ? 1000 : 300;
    progressTimer = setInterval(() => {
      if (state.dl && state.dl.running) renderProgress();
      else {
        clearInterval(progressTimer);
        progressTimer = 0;
      }
    }, refreshMs);
  }

  function renderProgress() {
    if (!ui) return;
    const dl = state.dl;
    if (!dl) {
      ui.$('fdl-bar').style.width = '0%';
      return;
    }
    const completed = dl.done + dl.failed.length + dl.skipped;
    const percent = Math.round((completed / Math.max(dl.total, 1)) * 100);
    ui.$('fdl-bar').style.width = `${percent}%`;
    ui.$('fdl-dl-meta').innerHTML = `
      <span>${escapeHtml(t('progress_meta', { done: dl.done, failed: dl.failed.length, skipped: dl.skipped, queued: dl.queue.length }))}</span>
      <span>${completed}/${dl.total}${IS_EN ? ' (' : '（'}${percent}%${IS_EN ? ')' : '）'}${dl.paused ? escapeHtml(t('progress_paused')) : ''}</span>
    `;
    ui.$('fdl-active').innerHTML = Array.from(dl.active.values()).map((active) => {
      const fileLoaded = active.archiveBuilding ? active.fileLoaded : active.loaded;
      const fileTotal = active.archiveBuilding ? active.fileTotal : active.total;
      const ratio = fileTotal ? Math.min(fileLoaded / fileTotal, 1) : 0;
      const size = active.archiveBuilding
        ? (active.currentFile ? `${escapeHtml(active.currentFile)}: ${formatBytes(active.fileLoaded)}${active.fileTotal ? ` / ${formatBytes(active.fileTotal)}` : ''}${active.speed ? ` · ${formatBytes(active.speed)}/s` : ''}` : t('waiting_response'))
        : (active.total ? `${formatBytes(active.loaded)} / ${formatBytes(active.total)}${active.speed ? ` · ${formatBytes(active.speed)}/s` : ''}` : (active.loaded ? `${formatBytes(active.loaded)}${active.speed ? ` · ${formatBytes(active.speed)}/s` : ''}` : t('waiting_response')));
      const archiveProgress = active.archiveTotal
        ? `<div class="job-submeta">${escapeHtml(t('archive_progress_files', { done: active.archiveDone, total: active.archiveTotal }))}</div><div class="job-bar small"><div style="width:${Math.round((active.archiveDone / Math.max(active.archiveTotal, 1)) * 100)}%"></div></div>`
        : '';
      return `<div class="job"><div class="job-name" title="${escapeHtml(active.name)}">${escapeHtml(active.name)}</div><div class="hint" style="margin:2px 0 0">${size}</div><div class="job-bar"><div style="width:${Math.round(ratio * 100)}%"></div></div>${archiveProgress}</div>`;
    }).join('');
    ui.$('fdl-failed').innerHTML = dl.failed.map((failure) => `<div>✕ ${escapeHtml(failure.name)}<br>&nbsp;&nbsp;${escapeHtml(failure.reason)}</div>`).join('');
    if (dl.running) setStatus(`${dl.paused ? t('status_paused') : t('status_downloading')}: ${completed}/${dl.total}`);
    renderBadge();
    renderHistory();
  }

  function renderHistory() {
    if (ui) ui.$('fdl-history-count').textContent = t('history_count', { n: state.history.size });
  }

  function setStatus(text) {
    if (ui) ui.$('fdl-status').textContent = text;
  }

  function clearLog() {
    if (ui) ui.$('fdl-log').innerHTML = '';
  }

  // Record only selected diagnostic fields; never copy raw log text or error details.
  function recordDiagnostic(event, data = {}) {
    if (diagnosticEvents.length >= DIAGNOSTIC_LIMIT) {
      diagnosticEvents.shift();
      droppedDiagnosticEvents += 1;
    }
    const entry = { time: new Date().toISOString(), event, ...data };
    diagnosticEvents.push(entry);
    return entry;
  }

  function beginDiagnosticTask(event, data) {
    const id = `${event.split('.')[0]}-${++diagnosticTaskSequence}`;
    return { id, start: recordDiagnostic(event, { ...data, taskId: id }) };
  }

  function recordTaskDiagnostic(task, event, data = {}) {
    return recordDiagnostic(event, task ? { ...data, taskId: task.id } : data);
  }

  function recordRequestRetry(signal, source, status, attempt) {
    const task = signal && signal === state.crawlAbort?.signal ? state.crawlDiagnostic : null;
    recordTaskDiagnostic(task, 'request.retry_http', { source, status, attempt });
  }

  function rememberDiagnosticFailure(task, failure, result = null) {
    // Keep the starting configuration without duplicating potentially hundreds of ZIP rows.
    const { zipGroups, omittedZipGroups, ...start } = task.start;
    latestDiagnosticFailure = { taskId: task.id, start, failure, result };
  }

  function finishDiagnosticTask(task, event, data) {
    const result = recordTaskDiagnostic(task, event, data);
    if (task && latestDiagnosticFailure?.taskId === task.id) latestDiagnosticFailure.result = result;
  }

  function diagnosticFilterState() {
    const singlePost = settings.scope === 'post';
    const from = !singlePost && settings.dateFrom ? dateInputToMs(settings.dateFrom, false) : null;
    const to = !singlePost && settings.dateTo ? dateInputToMs(settings.dateTo, true) : null;
    return {
      singlePost,
      hasStartDate: from != null,
      hasEndDate: to != null,
      reversedDateRange: from != null && to != null && from > to,
      hasIncludeKeywords: splitWords(settings.keyword).length > 0,
      hasExcludeKeywords: splitWords(settings.excludeKeyword).length > 0,
      enabledTypes: Object.keys(DEFAULT_SETTINGS.types).filter((type) => settings.types[type]),
      excludedPlans: settings.excludedPlans.length,
      excludedCollections: settings.excludedCollections.length,
      crawledPosts: state.order.length,
      matchedPosts: state.filtered.matchedPosts,
      eligibleFiles: state.filtered.items.length,
    };
  }

  function diagnosticInputs() {
    return {
      target: settings.target,
      keyword: settings.keyword,
      excludeKeyword: settings.excludeKeyword,
      template: settings.template,
    };
  }

  function diagnosticConfig() {
    return {
      scope: settings.scope,
      dateFrom: settings.dateFrom,
      dateTo: settings.dateTo,
      dateTimeZone: 'local',
      enabledTypes: Object.keys(DEFAULT_SETTINGS.types).filter((type) => settings.types[type]),
      excludedPlans: settings.excludedPlans.map((id) => ({ id, name: id === FREE_PLAN_KEY ? t('free_plan_chip') : state.plans.get(id)?.name || null })),
      excludedCollections: settings.excludedCollections.map((id) => ({ id, title: id === COLLECTION_NONE_KEY ? t('collection_none') : state.collections.get(id)?.title || null })),
      manualPlanSelection: state.planManual,
      manualCollectionSelection: state.collectionManual,
      dateFormat: settings.dateFormat,
      requestDelayMs: settings.requestDelay,
      skipDownloaded: Boolean(settings.skipDownloaded),
    };
  }

  function recordFilterChange(setting) {
    const data = { setting, ...diagnosticFilterState(), config: diagnosticConfig() };
    if (setting === 'keyword' || setting === 'excludeKeyword') data.value = settings[setting];
    recordDiagnostic('filter.changed', data);
  }

  function recordTemplateChange() {
    recordDiagnostic('download.template_changed', { template: settings.template, archive: archiveScope(settings.template) !== 'none' });
  }

  function diagnosticError(error) {
    const value = error && (error.error || error.message || error);
    const http = typeof value === 'string' && /^HTTP ([1-5][0-9]{2}|0)(?=\s|$)/.exec(value);
    if (http) return { code: 'HTTP', status: Number(http[1]) };
    const codes = [
      'timeout', 'network error', 'not_whitelisted', 'not_enabled', 'not_permitted', 'not_supported', 'not_succeeded',
      'USER_CANCELED', 'FILE_ACCESS_DENIED', 'FILE_NO_SPACE', 'FILE_NAME_TOO_LONG', 'FILE_FAILED',
      'NETWORK_FAILED', 'NETWORK_TIMEOUT', 'NETWORK_DISCONNECTED', 'SERVER_BAD_CONTENT', 'SERVER_FORBIDDEN',
      'SERVER_UNAUTHORIZED', 'SERVER_FAILED',
    ];
    if (codes.includes(value)) return { code: value };
    const name = error && error.name;
    return { code: ['AbortError', 'TypeError', 'SyntaxError', 'RangeError', 'TimeoutError', 'NetworkError'].includes(name) ? name : 'UNKNOWN' };
  }

  function redactDiagnosticReport(report) {
    // Only these string fields are generated from fixed labels, timestamps or task IDs.
    const safeText = new Set(['fanlootVersion', 'runtime', 'site', 'uiLanguage', 'exportedAt', 'time', 'event', 'taskId', 'parentTaskId', 'source', 'phase', 'code', 'setting', 'scope', 'dateTimeZone', 'enabledTypes']);
    const privateFields = new Set(['currentInputs', 'inputs', 'fromMs', 'toMs', 'stopBeforeMs']);
    const redact = (value, key) => {
      if (privateFields.has(key)) return undefined;
      if (typeof value === 'string') return safeText.has(key) ? value : undefined;
      if (Array.isArray(value)) {
        if (key === 'excludedPlans' || key === 'excludedCollections') return value.length;
        return value.map((item) => redact(item, key)).filter((item) => item !== undefined);
      }
      if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).flatMap(([name, item]) => {
          const redacted = redact(item, name);
          return redacted === undefined ? [] : [[name, redacted]];
        }));
      }
      return value;
    };
    return redact(report);
  }

  function exportDiagnosticLog(redacted) {
    const status = ui.$('fdl-export-log-status');
    const notice = t(redacted ? 'notice_export_redacted_log' : 'notice_export_log');
    if (!redacted && !confirm(notice)) return;
    let url;
    let link;
    try {
      const exportedAt = new Date().toISOString();
      const report = {
        schemaVersion: 4,
        fanlootVersion: FANLOOT_VERSION,
        runtime: IS_EXT ? 'extension' : 'userscript',
        site: PAGE_SITE,
        uiLanguage: IS_EN ? 'en' : 'zh',
        exportedAt,
        currentInputs: diagnosticInputs(),
        currentConfig: diagnosticConfig(),
        droppedEvents: droppedDiagnosticEvents,
        latestFailure: latestDiagnosticFailure,
        events: diagnosticEvents,
      };
      const output = { notice, redacted, ...(redacted ? redactDiagnosticReport(report) : report) };
      url = URL.createObjectURL(new Blob([JSON.stringify(output, null, 2) + '\n'], { type: 'application/json' }));
      link = document.createElement('a');
      link.href = url;
      link.download = `fanloot-diagnostics-${redacted ? 'redacted-' : ''}${exportedAt.replace(/[:.]/g, '-')}.json`;
      link.hidden = true;
      ui.root.appendChild(link);
      link.click();
      status.textContent = t('msg_export_log_started');
    } catch (error) {
      recordDiagnostic('log.export_failed', diagnosticError(error));
      status.textContent = t('msg_export_log_failed');
    } finally {
      if (link) link.remove();
      if (url) setTimeout(() => URL.revokeObjectURL(url), 30_000);
    }
  }

  function log(message, level = '') {
    console.log(`[FanLoot] ${message}`);
    if (!ui) return;
    const box = ui.$('fdl-log');
    const line = document.createElement('div');
    line.className = level;
    line.textContent = `${new Date().toLocaleTimeString()}  ${message}`;
    box.appendChild(line);
    while (box.children.length > 300) box.firstElementChild.remove();
    box.scrollTop = box.scrollHeight;
  }

  async function copyLinks() {
    const lines = state.filtered.items
      .filter((item) => item.url)
      .map((item) => `${item.url}\t${buildPath(item, settings)}`);
    if (!lines.length) {
      recordDiagnostic('links.copy_empty', diagnosticFilterState());
      log(t('msg_no_copy'), 'warn');
      return;
    }
    const text = lines.join('\n');
    try {
      if (typeof GM_setClipboard === 'function') GM_setClipboard(text, 'text');
      else await navigator.clipboard.writeText(text);
      recordDiagnostic('links.copied', { count: lines.length });
      log(t('msg_copied', { n: lines.length }), 'ok');
      setStatus(t('msg_copied', { n: lines.length }));
    } catch (error) {
      recordDiagnostic('links.copy_failed', diagnosticError(error));
      log(t('msg_copy_fail', { error: error.message }), 'bad');
    }
  }

  async function init() {
    if (window.top !== window.self || document.getElementById('fanloot-downloader') || document.getElementById('fantia-fanbox-batch-downloader') || document.getElementById('fantia-batch-downloader')) return;
    if (IS_EXT) {
      await hydrateExtensionStorage();
      settings = loadSettings();
      const savedHistory = gmGet(HISTORY_KEY, []);
      if (Array.isArray(savedHistory)) {
        savedHistory.forEach((item) => state.history.add(item));
      }
    }
    try {
      mountUI();
      recordDiagnostic('ui.ready');
    } catch (error) {
      console.error('[FanLoot] UI initialization failed', error);
      const host = document.getElementById('fanloot-downloader');
      if (host) host.remove();
    }
    if (typeof GM_registerMenuCommand === 'function') GM_registerMenuCommand(t('open_panel'), openPanel);
  }

  init();
})();
