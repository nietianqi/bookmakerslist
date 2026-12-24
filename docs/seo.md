# SEO 方案

资料收集于 2026 年 12 月。这里没有关键词搜索量，需要用 Google Keyword Planner、Ahrefs 或 Semrush 补上，再决定先写哪些页面。

## 同类网站怎么布局

看了 top100bookmakers、Covers、Bookmakers.net、AskGamblers、The Sports Geek。

| 做法 | 本站对应 |
|---|---|
| 按国家分开的排行页 | `/en/gb/betting-sites` |
| 按支付方式、产品、功能、新站分开的专题页 | `/en/gb/betting-sites/apple-pay` 等 |
| 每个品牌一页评测 | `/en/gb/reviews/bet365` |
| 投诉和论坛带来长尾内容 | `/en/gb/complaints`、`/en/gb/forum` |
| 当地是否合法的说明 | `/en/gb/betting-laws` |
| 新手指南和计算工具 | `/en/intl/guides`、赔率计算器 |
| 页面固定有更新日期、排名表、评分方法、常见问题、商业披露、18+ | 排行页和专题页都有 |

本站的差别：每条牌照资料都附官方名册链接和核对日期；付费位置不占名次；没有核实的写「未确认」。

## 关键词和页面

| 意图 | 英语 | 西班牙语 | 法语 | 页面 |
|---|---|---|---|---|
| 找平台 | best / top betting sites UK | mejores casas de apuestas (México, Colombia) | meilleurs sites de paris sportifs | 排行页 |
| 合法性 | licensed betting sites, is online betting legal | casas de apuestas legales | sites agréés ANJ, paris légaux | 排行页、法律页 |
| 品牌 | bet365 review | opiniones Caliente | avis Winamax | 评测页 |
| 支付 | PayPal / Apple Pay betting sites | casas de apuestas con … | sites de paris avec … | 支付专题页 |
| 产品和功能 | casino, horse racing, live streaming, betting apps | apuestas deportivas, casino | paris hippiques, poker, application | 产品专题页 |
| 新站 | new betting sites | casas de apuestas nuevas | nouveaux sites de paris | 新站专题页 |
| 出问题 | withdrawal problem, complaint | reclamación, retiro | réclamation, retrait | 投诉、指南 |

标题写「Top」「licensed」而不写「best」，因为排名依据是热度，不是我们判断谁最好。中文版不显示平台评测论坛板块。

## 网址规则

`/{语言}/{国家}/{页面}`，语言为 zh、en、es、fr，国家为 gb、ie、fr、mx、co 等，不分国家的内容用 intl。网址里的单词跟语言走，用错语言的单词会 301 到正确网址。

## 已经实现

- 服务端输出完整 HTML；正确的 200、301、403、404。
- 每页独立的标题、摘要、规范网址；各语言和国家版本用 hreflang 互指。
- 结构化数据：Organization、WebSite、BreadcrumbList、ItemList、FAQPage、Article、DiscussionForumPosting。平台有 10 份以上真实用户评分时才输出评分。
- 按语言和国家拆分的站点地图，只列爬虫能打开的页面。
- 内容太少的专题页（少于 3 家平台，或与总排行相同）、个人页面、搜索和筛选结果不收录。
- 压缩、长期缓存的静态文件、一分钟页面缓存。

## 上线步骤

1. 在 `.env` 填 `BASE_URL=https://你的域名`，重启后确认 `/robots.txt` 里有站点地图地址。
2. 完成法律评审，把目标国家和「其他国家」升到 L2。
3. 在 Google Search Console 和 Bing Webmaster Tools 验证域名，提交 `/sitemap.xml`。
4. 用 Search Console 的「网址检查」看一个评测页，确认谷歌能读到平台名称。

## 代码做不到、需要持续投入的

- 每个主要平台写一段真实使用体验：注册、存款、提款的截图和用时。只有名册资料的评测页很难排到前面。
- 核实支付方式和限额。PayPal、快速提款这类专题页要等资料够了才会自动开放收录。
- 作者介绍和审稿人信息。博彩属于谷歌对可信度要求较高的领域。
- 其他网站的引用。可以用投诉处理统计、牌照变动记录争取媒体引用；不要买链接。
