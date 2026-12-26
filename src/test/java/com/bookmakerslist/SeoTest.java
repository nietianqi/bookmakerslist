package com.bookmakerslist;

import static org.junit.jupiter.api.Assertions.*;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.env.Environment;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.json.JsonMapper;

/** 搜索引擎看到的网页、站点地图，以及平台资料导入。 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {"app.geo-header=x-geo", "server.address=127.0.0.1", "app.base-url=" + SeoTest.SITE})
class SeoTest {
  static final String SITE = "https://site.test";
  static final List<String> LANGS = List.of("zh", "en", "es", "fr");
  @DynamicPropertySource
  static void db(DynamicPropertyRegistry r) { ApiTest.db(r); }

  @Autowired Db db;
  @Autowired Demo demo;
  @Autowired Ssr ssr;
  @Autowired Import data;
  @Autowired Access access;
  @Autowired ViewController view;
  @Autowired Environment env;
  final HttpClient http = HttpClient.newHttpClient();

  @BeforeEach
  void reset() throws Exception {
    for (var t : List.of("conversions", "clicks", "ads", "deals", "ratings", "case_events", "cases", "posts", "threads", "follows", "level_requests", "sessions", "users", "corrections", "fakes", "listings", "operators", "audit", "hits", "leads")) db.run("DELETE FROM " + t);
    assertTrue(demo.seed()); db.run("UPDATE countries SET lv=2 WHERE code='XX'"); ssr.clear();
  }

  HttpResponse<String> get(String geo, String path, String... headers) throws Exception {
    var b = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + env.getProperty("local.server.port") + path)).header("x-geo", geo); if (headers.length > 0) b.headers(headers);
    return http.send(b.build(), HttpResponse.BodyHandlers.ofString());
  }
  static List<String> all(String re, String s) { return Pattern.compile(re).matcher(s).results().map(m -> m.group(1)).toList(); }
  static String local(String url) { assertTrue(url.startsWith(SITE + "/"), url); return url.substring(SITE.length()); }

  @Test void 站点地图里的每个网址都能被海外爬虫打开并收录() throws Exception {
    var maps = all("<loc>(.*?)</loc>", get("ZZ", "/sitemap.xml").body()); assertTrue(maps.size() >= 20, "国家和语言的组合：" + maps.size());
    var urls = new java.util.LinkedHashSet<String>(); for (var m : maps) { var r = get("ZZ", local(m)); assertEquals(200, r.statusCode()); urls.addAll(all("<loc>(.*?)</loc>", r.body())); }
    assertTrue(urls.stream().anyMatch(u -> u.endsWith("/en/gb/reviews/larkfield"))); assertTrue(urls.stream().noneMatch(u -> u.contains("/cn") || u.contains("/jp")), "关闭的国家不进站点地图");
    var json = JsonMapper.builder().build(); int n = 0;
    for (var u : urls) {
      if (n++ % 4 != 0 && !u.contains("/gb") && u.split("/").length > 5) continue;       // 各国首页和英国全查，其余用同一套模板，抽查四分之一
      var r = get("ZZ", local(u)); String h = r.body(); assertEquals(200, r.statusCode(), u); assertTrue(r.headers().firstValue("X-Robots-Tag").isEmpty(), u);
      assertEquals(List.of(u), all("rel=\"canonical\" href=\"(.*?)\"", h)); assertEquals(1, all("(<h1>)", h).size(), u); assertEquals(1, all("name=\"description\" content=\"(.+?)\"", h).size(), u);
      for (var bad : List.of("undefined", "NaN", "[object", "{{", "href=\"#")) assertFalse(h.contains(bad), u + " " + bad);
      for (var alt : all("hreflang=\"(?!x-default).*?\" href=\"(.*?)\"", h)) assertTrue(urls.contains(alt), u + " 指向了不可收录的 " + alt);
      json.readTree(all("(?s)application/ld\\+json\">(.*?)</script>", h).get(0));
    }
  }

  @Test void 状态码与跳转() throws Exception {
    assertEquals("/es/mx", get("MX", "/", "Accept-Language", "es-MX,en;q=0.5").headers().firstValue("Location").orElse("").replaceFirst("^http://[^/]+", ""));
    assertEquals("/en/intl", get("ZZ", "/").headers().firstValue("Location").orElse("").replaceFirst("^http://[^/]+", ""));
    for (var c : List.of(List.of("fr-CA,fr;q=0.9,en;q=0.5", "", "/fr/intl"), List.of("zh-TW,zh;q=0.9", "", "/zh/intl"), List.of("de-DE,es;q=0.4,en;q=0.3", "", "/es/intl"), List.of("ja", "", "/en/intl"), List.of("en-US", "lang=zh", "/zh/intl"), List.of("es", "lang=xx", "/es/intl"))) {   // 手动选过的语言优先，其次浏览器语言
      var r = get("ZZ", "/", "Accept-Language", c.get(0), "Cookie", c.get(1).isEmpty() ? "a=b" : c.get(1)); assertEquals(302, r.statusCode()); assertTrue(r.headers().firstValue("Location").orElse("").endsWith(c.get(2)), c.toString());
      assertEquals("Accept-Language, Cookie", r.headers().firstValue("Vary").orElse("")); assertEquals("no-store", r.headers().firstValue("Cache-Control").orElse(""));
    }
    assertEquals(200, get("ZZ", "/es/intl", "Accept-Language", "zh-CN").statusCode(), "带语言的网址不能自动跳走，否则搜索引擎抓不到");
    assertTrue(get("ZZ", "/en/intl/advertise").headers().firstValue("X-Robots-Tag").isEmpty()); assertTrue(get("GB", "/en/gb/advertise").body().contains("rel=\"canonical\" href=\"" + SITE + "/en/intl/advertise\""));
    for (var p : Map.of("/es/gb/betting-sites", "/es/gb/casas-de-apuestas", "/en/gb/", "/en/gb").entrySet()) { var r = get("GB", p.getKey()); assertEquals(301, r.statusCode(), p.getKey()); assertTrue(r.headers().firstValue("Location").orElse("").endsWith(p.getValue()), p.getKey()); }
    for (var p : List.of("/en/gb/nope", "/en/zz", "/en/xx", "/en/GB", "/en/gb/reviews/nope", "/en/gb/betting-sites/nope", "/en/gb/forum/999999")) { var r = get("GB", p); assertEquals(404, r.statusCode(), p); assertTrue(r.headers().firstValue("X-Robots-Tag").orElse("").startsWith("noindex"), p); }
    var x = get("GB", "/en/gb/%3Cscript%3Ealert(1)%3C/script%3E"); assertEquals(404, x.statusCode()); assertFalse(x.body().contains("<script>alert"));
    assertTrue(get("GB", "/en/gb/account").headers().firstValue("X-Robots-Tag").orElse("").startsWith("noindex"));
    assertTrue(get("GB", "/robots.txt").body().contains("Sitemap: " + SITE + "/sitemap.xml"));
  }

  @Test void 投注计算器页面在服务端就有结果() throws Exception {
    for (var p : Map.of("/en/intl/betting-calculators/accumulator", "54", "/en/intl/betting-calculators/lucky-15", "69", "/en/intl/betting-calculators/each-way", "Returns 58, profit 48", "/en/intl/betting-calculators/dutching", "138.46",
        "/es/intl/calculadoras-de-apuestas/combinada", "54", "/fr/intl/calculateurs-de-paris/systeme", "69", "/zh/intl/betting-calculators/each-way", "拿回 58，净赢 48").entrySet()) {
      var r = get("ZZ", p.getKey()); assertEquals(200, r.statusCode(), p.getKey()); assertTrue(r.body().contains("<dd>" + p.getValue() + "</dd>"), p.getKey()); assertTrue(r.body().contains("FAQPage"), p.getKey());
    }
    assertTrue(get("GB", "/en/gb/betting-calculators/lucky-15").body().contains("rel=\"canonical\" href=\"" + SITE + "/en/intl/betting-calculators/lucky-15\""), "计算器只收录国际版");
    for (var p : List.of("/en/intl/betting-calculators/nope", "/en/intl/betting-calculators/constructor")) assertEquals(404, get("ZZ", p).statusCode(), p);
    var moved = get("ZZ", "/es/intl/betting-calculators/accumulator"); assertEquals(301, moved.statusCode()); assertTrue(moved.headers().firstValue("Location").orElse("").endsWith("/es/intl/calculadoras-de-apuestas/combinada"));
    assertTrue(get("ZZ", "/sitemap-en-intl.xml").body().contains("/betting-calculators/lucky-15"));
  }

  @Test void 指南和法规投诉页有完整内容() throws Exception {
    for (var p : List.of("/en/intl/guides/account-closed", "/zh/intl/guides/asian-handicap", "/es/intl/guias/ambos-marcan", "/fr/intl/guides/compte-bloque", "/en/intl/guides/licence", "/en/gb/betting-laws", "/es/mx/reclamaciones", "/fr/fr/reclamations", "/en/intl/odds-calculator")) {
      var r = get("ZZ", p); assertEquals(200, r.statusCode(), p); assertTrue(r.headers().firstValue("X-Robots-Tag").isEmpty(), p); assertTrue(r.body().contains("FAQPage"), p);
    }
    assertTrue(get("GB", "/en/gb/complaints").body().contains("gamblingcommission.gov.uk/public-and-players/guide/complain-about-a-gambling-business"), "投诉步骤要附官方来源");
    for (var p : Map.of("/es/intl/guias/withdrawals", "/es/intl/guias/retiros", "/en/intl/guides/kyc", "/en/intl/guides/identity-checks").entrySet()) { var r = get("ZZ", p.getKey()); assertEquals(301, r.statusCode(), p.getKey()); assertTrue(r.headers().firstValue("Location").orElse("").endsWith(p.getValue()), p.getKey()); }
    assertEquals(404, get("ZZ", "/en/intl/guides/constructor").statusCode());
  }

  @Test void 网页和接口遵守同样的国家级别() throws Exception {
    var names = db.all("SELECT name FROM operators").stream().map(o -> (String) o.get("name")).toList();
    for (var lang : LANGS) for (var c : List.of("br", "gb", "fr")) for (var geo : List.of("BR", "JP", "CN")) {                   // BR 只看资讯，JP、CN 关闭
      var r = get(geo, "/" + lang + "/" + c); if (!geo.equals("BR")) assertEquals(403, r.statusCode()); for (var n : names) assertFalse(r.body().contains(n), geo + " " + lang + " " + c + " " + n);
    }
    for (var geo : List.of("BR", "JP")) assertFalse(get(geo, "/en/gb/reviews/larkfield").body().contains("Larkfield"), geo);
    assertTrue(get("GB", "/en/gb").body().contains("/go/")); assertFalse(get("ZZ", "/en/gb").body().contains("/go/"), "L2 没有商业外链");
    assertTrue(get("GB", "/en/gb/reviews/larkfield").body().contains("Larkfield")); assertTrue(get("ZZ", "/en/gb/reviews/larkfield").body().contains("Larkfield"));
    db.run("UPDATE countries SET lv=1 WHERE code='GB'"); ssr.clear(); assertFalse(get("ZZ", "/en/gb/betting-sites").body().contains("Larkfield")); assertFalse(get("ZZ", "/sitemap-en-gb.xml").body().contains("/reviews/"));
  }

  @Test void 没有正式网址或演示环境时禁止收录() {
    for (var p : List.of(new App.Props(false, true, "", "", "", ""), new App.Props(true, true, SITE, "", "", ""))) {
      var c = new PageController(ssr, view, access, db, p); assertTrue(c.robots().contains("Disallow: /\n")); assertFalse(c.robots().contains("Sitemap")); assertFalse(c.sitemap().getBody().contains("<loc>"));
    }
    for (var u : List.of("ftp://a.test", "a.test")) assertThrows(IllegalArgumentException.class, () -> new PageController(ssr, view, access, db, new App.Props(false, true, u, "", "", "")));
    assertThrows(IllegalArgumentException.class, () -> new PageController(ssr, view, access, db, new App.Props(false, true, "https://a.test/x", "", "", "")));
  }

  @Test void 导入平台资料_可重复_不覆盖后台修改_不改级别() throws Exception {
    for (var t : List.of("conversions", "clicks", "ads", "deals", "ratings", "case_events", "cases", "posts", "threads", "follows", "listings", "operators")) db.run("DELETE FROM " + t);
    var levels = db.all("SELECT code, lv FROM countries ORDER BY code").toString();
    assertTrue(data.run().contains("新增 180 条，更新 0 条")); assertTrue(data.run().contains("新增 0 条，更新 180 条"));
    for (var l : db.all("SELECT op, code, info FROM listings")) { var i = db.read(l.get("info")); String at = l.get("op") + " " + l.get("code"); assertTrue(((String) i.get("src")).startsWith("https://"), at); assertNotNull(i.get("lic"), at); for (var k : List.of("pay", "comp", "terms", "prot", "trans", "med", "vis")) assertNull(i.get(k), at + " 不应有未经核实的 " + k); }
    db.run("UPDATE listings SET info=JSON_SET(JSON_REMOVE(info,'$.auto'),'$.lic','EDITED') WHERE op='bet365' AND code='GB'");
    db.run("INSERT INTO operators VALUES('gone','Gone','gone.example','{\"auto\":true}')"); db.run("INSERT INTO listings VALUES('gone','GB',true,0,'{\"auto\":true}')");
    var msg = data.run(); assertTrue(msg.contains("更新 179 条，保留后台修改 1 条") && msg.contains("已下架 gone GB"), msg);
    assertEquals("EDITED", db.read(db.one("SELECT info FROM listings WHERE op='bet365' AND code='GB'").get("info")).get("lic")); assertEquals(false, db.one("SELECT valid FROM listings WHERE op='gone'").get("valid"));
    assertEquals(levels, db.all("SELECT code, lv FROM countries ORDER BY code").toString()); ssr.clear();
    var h = get("ZZ", "/en/gb/reviews/bet365").body(); assertTrue(h.contains("EDITED")); assertFalse(h.contains("aggregateRating"), "没有真实评分就不能输出评分标记");
    assertTrue(h.contains("regulatory-action/detail/224"), "处罚记录要附官方链接"); assertFalse(h.contains("apps.apple.com"), "L2 国家不放应用下载链接"); assertTrue(h.contains("App Store"));
    var fines = get("ZZ", "/en/gb/fines"); assertEquals(200, fines.statusCode()); assertTrue(fines.headers().firstValue("X-Robots-Tag").isEmpty()); assertTrue(fines.body().contains("£10,000,000")); assertTrue(get("ZZ", "/sitemap-en-gb.xml").body().contains("/en/gb/fines"));
    assertEquals(404, get("ZZ", "/en/ie/fines").statusCode(), "只有英国有处罚记录");
    db.run("UPDATE countries SET lv=2 WHERE code='PE'"); ssr.clear(); var pe = get("ZZ", "/es/pe/casas-de-apuestas"); assertEquals(200, pe.statusCode()); assertTrue(pe.body().contains("Apuesta Total")); assertFalse(pe.body().contains("bacanbet"), "被暂停授权的平台不收录");
    assertTrue(get("ZZ", "/es/pe/reclamaciones").body().contains("DS_N005_2023_MINCETUR.pdf")); db.run("UPDATE countries SET lv=1 WHERE code='PE'"); ssr.clear();
  }
}
