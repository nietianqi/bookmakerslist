# BookmakersList

四语博彩导航与论坛。后端 Spring Boot 4.1（Java 21）加 MySQL（8.0.17 以上，不支持 5.7 和 MariaDB），前端是 `src/main/resources/static` 里的原生 JS。网页由服务端用同一套模板（GraalJS）生成完整 HTML，搜索引擎不运行脚本也能读到全部内容。

SEO 的关键词、网址规则和上线步骤见 [docs/seo.md](docs/seo.md)。

## 本地演示

需要 JDK 21 和 Docker。

    docker compose -p bml-demo -f compose.demo.yml up -d
    ./mvnw package -DskipTests
    java -jar target/app.jar demo --spring.profiles.active=demo
    java -jar target/app.jar --spring.profiles.active=demo

打开 http://localhost:8788 。演示账号在 `data/demo-accounts.txt`。演示模式用页面右上角的选择器模拟访问国家，不能用于正式环境。

测试：`./mvnw test`（会用 Docker 临时启动一个 MySQL 8.4；加 `-Dmysql.image=mysql:8.0` 可换版本）。

## 部署到服务器

服务器需要 Docker、一个域名和带 HTTPS 的反向代理。

1. 复制本目录到服务器，把 `.env.example` 复制为 `.env`，填写 `DB_PASSWORD`、`BASE_URL`（正式网址）和国家识别方式。
2. 运行 `docker compose up -d --build`。程序只监听本机 8080，被占用时改 `.env` 里的 `APP_PORT`。
3. nginx 站点里加上：

       location / {
           proxy_pass http://127.0.0.1:8080;
           proxy_set_header Host $http_host;
           proxy_set_header X-Real-IP $remote_addr;
           # 使用 GEO_HEADER 时必须由 nginx 覆盖，防止访客伪造
           # proxy_set_header X-Geo-Country $geoip2_country_code;
       }

4. 在网站注册自己的账号，再设为管理员：

       docker compose exec app java -jar /app.jar role 你的邮箱 admin

   升级国家级别要两位管理员，所以需要第二个账号。

5. 导入平台资料（见下面「平台资料」）：

       docker compose exec app java -jar /app.jar import

### 使用服务器上已有的 MySQL

1. 建库和账号，密码换成自己的：

       CREATE DATABASE bookmakerslist CHARACTER SET utf8mb4;
       CREATE USER 'bookmakerslist'@'localhost' IDENTIFIED BY '你的密码';
       GRANT ALL ON bookmakerslist.* TO 'bookmakerslist'@'localhost';

2. 安装 JDK 21，用 `./mvnw package -DskipTests` 打包，得到 `target/app.jar`。
3. 设置环境变量 `DB_PASSWORD`、`BASE_URL`、`IP_HEADER=X-Real-IP`，以及 `GEO_HEADER` 或 `GEO_CSV`，运行 `java -jar app.jar`。数据库不在本机时再设 `DB_URL`，例如 `jdbc:mysql://地址:3306/bookmakerslist`。表会自动创建。启动时报 `Public Key Retrieval is not allowed`，说明这台 MySQL 没有开启 TLS，本机连接可在 `DB_URL` 末尾加 `?allowPublicKeyRetrieval=true`。

### 日常维护

- 重设密码：`docker compose exec app java -jar /app.jar password 邮箱`
- 备份：`docker compose exec db sh -c 'mysqldump --single-transaction --no-tablespaces -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"' > backup.sql`

## 收入怎么运作

两种收入都只在 L3 国家生效，都不改变名次、评分、评价和投诉结果。管理员在「运营后台 → 广告与佣金」管理。

**广告位费用**

- 每个国家有五个位置：榜首、榜中、首页展位 1 到 3。同一位置的日期不能重叠。
- 流程：创建订单 → 收到款后点「确认收款」→ 到开始日期自动上线 → 到期自动下线。
- 页面上标明「广告」，不占名次。平台牌照失效或国家降级时自动下线。
- 曝光按「同一访客每小时一次」计，点击按「同一访客 24 小时一次」计。

**注册佣金**

- 为每个平台在每个国家设置：推广链接、每个注册、每个首存、净收入分成。三种可以同时用。
- 访客点「前往」时，程序生成点击编号，替换推广链接里的 `{click}`，然后跳转。没有合作的平台直达官网，也计点击。
- 平台把结果回传到下面的地址，程序按当时的条件算佣金。重复回传不会重复入账。

      https://你的域名/api/postback?key=密钥&click=点击编号&event=reg
      https://你的域名/api/postback?key=密钥&click=点击编号&event=ftd
      https://你的域名/api/postback?key=密钥&click=点击编号&event=rev&amount=净收入&tx=流水号

- 平台不支持回传时，按对方月报手工补录。
- 对账状态：待确认 → 已确认 → 已收款。未收款前可以作废。
- 密钥在网址里，会出现在 nginx 访问日志中，不要公开日志。泄露时在后台更换。

程序只记账，不收款也不付款。

**合作来信**

平台从页脚的「广告与合作」提交订位、佣金合作或资料更正。来信显示在「运营后台 → 广告与佣金」，只有管理员能看。同一地址每天最多 5 条，处理完 90 天后自动删除。程序不发邮件提醒，需要自己进后台查看。

## 自动选语言

- 打开首页 `/`：先看访客以前手动选过的语言，再看浏览器语言（通常与系统语言一致），都不支持时用英语。
- 直接打开带语言的网址（例如从搜索结果进来）不会自动跳走，只提示「这个页面有中文版」。自动跳走会让搜索引擎抓不到其他语言的页面。
- 手动选择的语言保存一年（cookie `lang`）。

## 平台资料

`import` 命令写入 130 家真实平台在 6 个国家的 180 条资料（核对日期 2026-12-26）：

| 国家 | 条数 | 牌照来源 |
|---|---|---|
| 英国 | 40 | Gambling Commission 公开名册 |
| 秘鲁 | 44 | MINCETUR 远程博彩授权名册，只收「有效」的，被暂停的不收 |
| 爱尔兰 | 34 | Gambling Regulatory Authority of Ireland 牌照名册 |
| 墨西哥 | 30 | SEGOB 2026 年 8 月授权网站名单，只收「营运中」的 |
| 法国 | 17 | ANJ 获批运营商名单 |
| 哥伦比亚 | 15 | Coljuegos 网络博彩名单 |

- 热度档位来自 Chrome UX Report 2026 年 11 月数据（经 [crux-top-lists-country](https://github.com/InternetHealthReport/crux-top-lists-country) 取得，CC BY-SA 4.0）。它只有「前 1000、前 5000」这样的档位，同档平台并列，按名称排序。
- 成立年份来自 Wikidata（CC0）。
- iPhone 应用来自各国 App Store 公开接口，只收能对上持牌主体或品牌的。评分标明来源和日期，少于 10 个评分的不显示分数，也不写进结构化数据。
- 英国处罚记录来自 Gambling Commission 公开记录，从 2024 年 1 月起，按牌照账号对应到平台。12 个月内有处罚的平台，安全分扣 10 分。
- 没有核实到的内容一律留空，网页显示「未确认」。180 条里有 36 条写了支付方式，限额、到账时间大多还没有核实，也没有任何预设的用户评分。
- 命令可以反复运行：在后台改过的资料不会被覆盖，名册里消失的平台会下架，不改国家级别。
- 名册更新后，把各国名册下载到一个目录，先运行 `python tools/fetch_sources.py 目录 apps` 更新应用资料（接口限速，约需十几分钟），再运行 `python tools/build_operators.py 目录` 重新生成 `src/main/resources/data/operators.json`，再打包和导入。

其余内容在「运营后台 → 录入平台」补充。平台信息全站共用；牌照、限额、优惠、热度按国家分开。

想在本机查看真实数据，另开一个数据库：

    DB_PORT=53307 docker compose -p bml-real -f compose.demo.yml up -d
    export DB_URL=jdbc:mysql://localhost:53307/demo DB_USER=demo DB_PASSWORD=demo
    java -jar target/app.jar import
    java -jar target/app.jar --server.port=8789

新库所有国家都是 L1，看不到平台。只在这个本机库里可以直接改：`UPDATE countries SET lv=2 WHERE code IN ('GB','IE','FR','MX','CO','PE','XX');`

## 上线前必须知道

- 新装站点所有国家为 L1（中国大陆、日本为 L0），L1 不显示平台。完成当地法律评审后，再由两位管理员升级。
- 谷歌爬虫大多从美国访问，会被当作「其他国家」（XX）。要让平台页被收录，除了目标国家，也要把 XX 升到 L2。
- 不填 `BASE_URL` 时整站禁止收录，演示环境也一样。
- 平台图案由程序自动生成，还不能上传标志。使用平台标志前要取得许可。
- 没有邮箱验证和自助找回密码，需要先接入邮件服务。
