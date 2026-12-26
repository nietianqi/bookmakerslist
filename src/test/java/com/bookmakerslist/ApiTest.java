package com.bookmakerslist;

import static org.junit.jupiter.api.Assertions.*;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.core.env.Environment;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.mysql.MySQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** 通过真实 HTTP 和真实 MySQL 检查权限与流程。 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {"app.geo-header=x-geo", "server.address=127.0.0.1"})
class ApiTest {
  static final MySQLContainer MY = new MySQLContainer(System.getProperty("mysql.image", "mysql:8.4"));
  static { MY.start(); }

  @DynamicPropertySource
  static void db(DynamicPropertyRegistry r) { r.add("spring.datasource.url", MY::getJdbcUrl); r.add("spring.datasource.username", MY::getUsername); r.add("spring.datasource.password", MY::getPassword); }

  static class Ticker extends Clock {
    long shift = 0;
    @Override public ZoneId getZone() { return ZoneOffset.UTC; }
    @Override public Clock withZone(ZoneId z) { return this; }
    @Override public Instant instant() { return Instant.now().plusMillis(shift); }
  }
  @TestConfiguration
  static class Conf { @Bean @Primary Ticker ticker() { return new Ticker(); } }

  static final String PW = "test-password-1";
  static final long HOUR = 3_600_000;
  final HttpClient http = HttpClient.newHttpClient();
  final JsonMapper json = JsonMapper.builder().build();
  @Autowired Db db;
  @Autowired Demo demo;
  @Autowired Ticker clock;
  @Autowired CaseController cases;
  @Autowired LeadController leads;
  @Autowired Environment env;
  String base;

  @BeforeEach
  void reset() throws Exception {
    base = "http://127.0.0.1:" + env.getProperty("local.server.port"); clock.shift = 0;
    for (var t : List.of("conversions", "clicks", "ads", "deals", "ratings", "case_events", "cases", "posts", "threads", "follows", "level_requests", "sessions", "users", "corrections", "fakes", "listings", "operators", "audit", "hits", "leads")) db.run("DELETE FROM " + t);
    assertTrue(demo.seed());
  }

  record Res(int code, JsonNode body, String cookie) { String err() { return body.path("error").asString(""); } }

  class Client {
    final String geo; String cookie = "";
    Client(String geo) { this.geo = geo; }
    Res send(String path, Object body, String c, String lang, Map<String, String> extra) {
      try {
        var h = new HashMap<>(Map.of("x-geo", geo, "Cookie", cookie));
        if (body != null) { h.put("Origin", base); h.put("Content-Type", "application/json"); }
        h.putAll(extra);
        var b = HttpRequest.newBuilder(URI.create(base + "/api/" + path + (path.contains("?") ? "&" : "?") + "c=" + c + "&lang=" + lang));
        h.forEach(b::header);
        if (body != null) b.POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)));
        var r = http.send(b.build(), HttpResponse.BodyHandlers.ofString());
        String s = r.headers().firstValue("set-cookie").orElse(null); if (s != null) cookie = s.split(";")[0];
        return new Res(r.statusCode(), json.readTree(r.body()), s);
      } catch (Exception e) { throw new RuntimeException(e); }
    }
    Res get(String path) { return send(path, null, geo, "en", Map.of()); }
    Res post(String path, Object body) { return send(path, body, geo, "en", Map.of()); }
    JsonNode boot() { return get("bootstrap").body; }
    Client join(String name, String role, String country) {
      var r = post("register", Map.of("email", name + "@x.test", "name", name, "password", PW, "country", country, "age", true)); assertEquals(200, r.code, r.body.toString());
      if (role != null) db.run("UPDATE users SET role=? WHERE name=?", role, name);
      return this;
    }
    Client join(String name, String role) { return join(name, role, geo); }
  }
  static Map<String, Object> with(Map<String, ?> m, String k, Object v) { var n = new HashMap<String, Object>(m); n.put(k, v); return n; }
  static boolean any(JsonNode arr, String k, String v) { for (var x : arr) if (x.path(k).asString().equals(v)) return true; return false; }

  @Test void 各国家级别只返回允许的数据() {
    for (var e : Map.of("GB", 3, "FR", 2, "BR", 1, "ZZ", 1, "CN", 0, "JP", 0).entrySet()) for (var lang : List.of("zh", "en", "es", "fr")) {
      var b = new Client(e.getKey()).send("bootstrap", null, e.getKey(), lang, Map.of()).body; String txt = b.toString(); int lv = e.getValue();
      assertEquals(lv, b.get("lv").asInt(), e.getKey());
      if (lv >= 2) assertTrue(b.get("ops").size() > 0);
      if (lv < 2) { assertEquals(0, b.get("ops").size() + b.get("cases").size()); for (var o : db.all("SELECT name FROM operators")) assertFalse(txt.contains((String) o.get("name")), e.getKey() + lang + o); }
      if (lv < 3) for (var s : List.of("\"partner\":", "\"bonus\":", "chWager", "\"slot\":")) assertFalse(txt.contains(s), e.getKey() + s);
      if (lv == 0) assertEquals(0, b.get("threads").size() + b.get("guides").size());
      if (lang.equals("zh")) assertFalse(b.get("boards").toString().contains("bRate"));
    }
  }

  @Test void 访问地最严_选别的国家不能提升级别() {
    for (var g : List.of("JP", "CN")) { var b = new Client(g).send("bootstrap", null, "GB", "en", Map.of()).body; assertEquals(0, b.get("lv").asInt()); assertEquals(0, b.get("ops").size()); }
    assertEquals(1, new Client("BR").send("bootstrap", null, "GB", "en", Map.of()).body.get("lv").asInt());
    assertEquals(1, new Client("GB").join("Brazilian", null, "BR").boot().get("lv").asInt());
    assertEquals(403, new Client("JP").send("register", Map.of("email", "a@x.test", "name", "abc", "password", PW, "country", "GB", "age", true), "GB", "en", Map.of()).code);
  }

  @Test void 新装站点的初始级别不超过L1() throws Exception {
    var sql = Files.readString(Path.of("src/main/resources/db/migration/V2__countries_and_guides.sql"));
    var m = java.util.regex.Pattern.compile("INTO countries VALUES\\('\\w\\w', \\d+, (\\d)").matcher(sql); int n = 0;
    while (m.find()) { n++; assertTrue(Integer.parseInt(m.group(1)) <= 1); } assertEquals(10, n);
  }

  @Test void 跨站请求_错误类型_超大内容和越权路径被拒绝() throws Exception {
    var c = new Client("GB");
    assertEquals(403, c.send("login", Map.of(), "GB", "en", Map.of("Origin", "https://evil.test")).code);
    assertEquals(403, c.send("login", Map.of(), "GB", "en", Map.of("Origin", "null")).code);
    assertEquals(415, c.send("login", Map.of(), "GB", "en", Map.of("Content-Type", "text/plain")).code);
    assertEquals(413, c.post("login", Map.of("email", "a".repeat(70000))).code);
    assertEquals(400, c.post("login", List.of(1)).code);
    assertEquals(404, c.post("constructor", Map.of()).code);
    for (var p : List.of("/..%2fapplication.yml", "/%2e%2e/application.yml", "/application.yml", "/demo/demo.json", "/data/operators.json", "/page.html", "/db/migration/V1__schema.sql", "/actuator")) {
      int code = http.send(HttpRequest.newBuilder(URI.create(base + p)).build(), HttpResponse.BodyHandlers.discarding()).statusCode(); assertTrue(code == 404 || code == 400, p + code);
    }
    var home = http.send(HttpRequest.newBuilder(URI.create(base + "/en/gb")).header("x-geo", "GB").build(), HttpResponse.BodyHandlers.ofString());
    assertEquals(200, home.statusCode()); assertTrue(home.body().contains("app.js")); assertTrue(home.headers().firstValue("content-security-policy").isPresent());
  }

  @Test void 注册校验() {
    var ok = Map.of("email", "u@x.test", "name", "Una", "password", PW, "country", "GB", "age", true);
    for (Object[] t : new Object[][] {{"email", "x", "eEmail"}, {"name", "Admin", "eName"}, {"name", "编辑部", "eName"}, {"name", "RÉDACTION", "eName"}, {"password", "short", "ePw"}, {"age", false, "eAge"}, {"country", "JP", "eClosed"}, {"country", "??", "eClosed"}, {"email", Map.of("a", 1), "required"}})
      assertEquals(t[2], new Client("GB").post("register", with(ok, (String) t[0], t[1])).err(), t[0] + " " + t[1]);
    assertEquals(200, new Client("GB").post("register", ok).code);
    assertEquals("eTaken", new Client("GB").post("register", with(with(ok, "email", "U@X.test"), "name", "Other")).err());
    assertEquals("eTaken", new Client("GB").post("register", with(with(ok, "email", "v@x.test"), "name", "UNA")).err());
  }

  @Test void 会话与登录限流() {
    var c = new Client("GB").join("Una", null); assertEquals("Una", c.boot().get("me").get("name").asString());
    String old = c.cookie; c.post("logout", Map.of()); c.cookie = old; assertTrue(c.boot().get("me").isNull(), "退出后旧令牌失效");
    var l = c.post("login", Map.of("email", "UNA@x.test", "password", PW)); assertEquals(200, l.code);
    for (var s : List.of("HttpOnly", "Secure", "SameSite=Lax")) assertTrue(l.cookie.contains(s), l.cookie);
    assertFalse(db.has("SELECT 1 FROM users WHERE pw LIKE ?", "%" + PW + "%")); assertFalse(db.has("SELECT 1 FROM sessions WHERE token=?", c.cookie.substring(4)));
    var d = new Client("GB"); for (int i = 0; i < 9; i++) assertEquals("eLogin", d.post("login", Map.of("email", "una@x.test", "password", "wrong")).err());
    assertEquals(429, d.post("login", Map.of("email", "una@x.test", "password", "wrong")).code);
    clock.shift = 31 * 24 * HOUR; assertTrue(c.boot().get("me").isNull());
  }

  @Test void 发帖_先审后发_规则拦截_板块限制() {
    var u = new Client("GB").join("Una", null); var v = new Client("GB"); var m = new Client("GB").join("Modo", "mod");
    var p0 = Map.of("board", "bPolicy", "title", "hi", "body", "y");
    assertEquals(401, v.post("post", p0).code);
    for (var t : List.of(List.of("sure win for all", "rSure"), List.of("join Telegram", "rContact"), List.of("see foo.com", "rLink"), List.of("稳赚", "rSure"), List.of("GAIN GARANTI", "rSure"), List.of("代充", "rRecover"))) assertEquals(t.get(1), u.post("post", with(p0, "body", t.get(0))).err());
    var rate = Map.of("board", "bRate", "op", "larkfield", "title", "x", "body", "y");
    assertEquals(403, u.send("post", rate, "GB", "zh", Map.of()).code); assertEquals("required", u.post("post", with(rate, "op", "cap-verdier")).err());
    var p = u.post("post", Map.of("board", "bPolicy", "title", "My <b>topic", "body", "Hello")).body; assertEquals("wait", p.get("st").asString()); String tid = p.get("thread").asString();
    assertTrue(any(u.boot().get("threads"), "id", tid)); assertFalse(any(v.boot().get("threads"), "id", tid));
    assertEquals(404, m.post("post", Map.of("thread", tid, "body", "early")).code);
    assertEquals(403, u.post("admin/moderate", Map.of("id", 1, "ok", true)).code); assertTrue(u.boot().get("admin").isNull());
    var q = m.boot().get("admin").get("queue"); assertEquals(1, q.size()); long pid = q.get(0).get("id").asLong();
    assertEquals(200, m.post("admin/moderate", Map.of("id", pid, "ok", true)).code); assertEquals(409, m.post("admin/moderate", Map.of("id", pid, "ok", false)).code);
    assertTrue(any(v.boot().get("threads"), "id", tid));
    for (int i = 0; i < 2; i++) { u.post("post", Map.of("thread", tid, "body", "again " + i)); m.post("admin/moderate", Map.of("id", m.boot().get("admin").get("queue").get(0).get("id").asLong(), "ok", true)); }
    assertEquals("ok", u.post("post", Map.of("thread", tid, "body", "fourth")).body.get("st").asString());
    var z = u.send("post", Map.of("board", "bPolicy", "title", "你好", "body", "内容"), "GB", "zh", Map.of()).body; assertEquals("wait", z.get("st").asString());
    m.post("admin/moderate", Map.of("id", m.boot().get("admin").get("queue").get(0).get("id").asLong(), "ok", false));
    assertFalse(any(u.send("bootstrap", null, "GB", "zh", Map.of()).body.get("threads"), "id", z.get("thread").asString()));
  }

  @Test void 投诉_私密_流转_公开与撤回() throws Exception {
    var u = new Client("GB").join("Una", null); var o = new Client("GB").join("Other", null); var m = new Client("GB").join("Modo", "mod");
    var body = new HashMap<String, Object>(Map.of("op", "larkfield", "q1", true, "q2", true, "q3", true, "type", "tyDelay", "amount", 50, "story", "SECRETSTORY", "want", "pay", "pub", false));
    assertEquals("needAll", u.post("complaint", with(body, "q2", false)).err()); assertEquals("sensitive", u.post("complaint", with(body, "story", "4111 1111 1111 1111")).err());
    assertEquals(403, u.post("complaint", with(body, "op", "cap-verdier")).code); for (Object bad : new Object[] {-1, 1.5, "50"}) assertEquals("eAmount", u.post("complaint", with(body, "amount", bad)).err());
    // 同时提交两次只能成功一件
    try (var ex = Executors.newFixedThreadPool(4)) { var jobs = new ArrayList<Callable<Integer>>(); for (int i = 0; i < 4; i++) jobs.add(() -> u.post("complaint", body).code); int ok = 0; for (var f : ex.invokeAll(jobs)) if (f.get() == 200) ok++; else assertEquals(409, f.get()); assertEquals(1, ok); }
    long n = Db.num(db.one("SELECT id FROM cases WHERE user_id IS NOT NULL"), "id"); String id = "C" + n;
    assertFalse(any(o.boot().get("cases"), "id", id)); assertTrue(u.boot().toString().contains("SECRETSTORY"));
    assertEquals(404, o.post("mycase", Map.of("id", id, "do", "pub")).code); assertEquals(409, m.post("admin/case", Map.of("id", n, "st", 3)).code);
    u.post("mycase", Map.of("id", id, "do", "pub")); assertFalse(any(o.boot().get("cases"), "id", id), "初审前不公开");
    assertEquals(200, m.post("admin/case", Map.of("id", n, "st", 1)).code); assertTrue(any(o.boot().get("cases"), "id", id)); assertFalse(o.boot().toString().contains("SECRETSTORY"));
    u.post("mycase", Map.of("id", id, "do", "pub")); assertFalse(any(o.boot().get("cases"), "id", id));
    assertEquals(409, u.post("mycase", Map.of("id", id, "do", "yes")).code); m.post("admin/case", Map.of("id", n, "st", 2)); assertEquals(200, u.post("mycase", Map.of("id", id, "do", "yes")).code);
    assertEquals(3, db.one("SELECT st FROM cases WHERE id=?", n).get("st"));
  }

  @Test void 平台超时_先提醒再记为未回应() {
    cases.sweep(); assertEquals(1, st()); clock.shift = 97 * HOUR; cases.sweep(); assertEquals(1, st());
    assertEquals(1, db.all("SELECT 1 FROM case_events WHERE case_id=115 AND kind='evRem'").size());
    cases.sweep(); assertEquals(1, st()); clock.shift = 194 * HOUR; cases.sweep(); assertEquals(5, st());
  }
  private Object st() { return db.one("SELECT st FROM cases WHERE id=115").get("st"); }

  @Test void 国家开关_降级立即_升级两人_牌照失效下架() {
    var a = new Client("GB").join("Ana", "admin"); var b = new Client("GB").join("Bea", "admin"); var m = new Client("GB").join("Modo", "mod"); var v = new Client("GB");
    assertEquals(403, m.post("admin/level", Map.of("code", "GB", "lv", 1)).code); assertEquals(401, v.post("admin/kill", Map.of()).code);
    a.post("admin/level", Map.of("code", "GB", "lv", 1)); assertEquals(0, v.boot().get("ops").size());
    a.post("admin/level", Map.of("code", "GB", "lv", 3)); assertEquals(1, v.boot().get("lv").asInt()); assertEquals("eTwo", a.post("admin/approve", Map.of("code", "GB", "yes", true)).err());
    assertEquals(200, b.post("admin/approve", Map.of("code", "GB", "yes", true)).code); assertEquals(3, v.boot().get("lv").asInt());
    assertEquals(200, a.post("admin/licence", Map.of("op", "larkfield")).code); assertFalse(v.boot().toString().contains("Larkfield")); assertTrue(any(new Client("IE").boot().get("ops"), "id", "larkfield"));
    assertEquals(6, a.post("admin/kill", Map.of()).body.get("n").asInt()); assertEquals(1, v.boot().get("lv").asInt()); assertTrue(a.boot().get("admin").get("log").size() >= 5);
  }

  /** 访问外链，返回跳转地址。 */
  String go(Client c, String path) {
    try { return HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create(base + "/go/" + path)).header("x-geo", c.geo).header("Cookie", c.cookie).build(), HttpResponse.BodyHandlers.discarding()).headers().firstValue("location").orElse(""); } catch (Exception e) { throw new RuntimeException(e); }
  }
  static final java.util.regex.Pattern SUB = java.util.regex.Pattern.compile("^https://track\\.larkfield\\.example/\\?ref=bookmakerslist&subid=([\\w-]{22})$");
  long count(String sql, Object... a) { return Db.num(db.one("SELECT COUNT(*) AS n FROM " + sql, a), "n"); }
  JsonNode op(Client c, String id) { for (var o : c.boot().get("ops")) if (o.get("id").asString().equals(id)) return o; return null; }

  @Test void 外链_只在L3放行_带点击编号_重复点击只计一次() {
    db.run("DELETE FROM conversions"); db.run("DELETE FROM clicks"); var v = new Client("GB");
    var m = SUB.matcher(go(v, "larkfield?c=GB&src=list")); assertTrue(m.find());
    assertEquals(1, count("clicks WHERE id=? AND deal AND NOT dup AND src='list'", m.group(1))); go(v, "larkfield?c=GB"); assertEquals(1, count("clicks WHERE NOT dup"));
    assertEquals("https://quillon.example", go(v, "quillon?c=GB"));   // 没有佣金合作时直达官网，仍然计数
    for (var t : List.of(List.of("IE", "larkfield?c=IE"), List.of("IE", "larkfield?c=GB"), List.of("JP", "larkfield?c=GB"), List.of("GB", "cap-verdier?c=GB"), List.of("GB", "none?c=GB"))) assertEquals("/", go(new Client(t.get(0)), t.get(1)), t.toString());
    db.run("UPDATE listings SET valid=false WHERE op='larkfield' AND code='GB'"); assertEquals("/", go(v, "larkfield?c=GB")); assertEquals(3, count("clicks"));
  }

  @Test void 回传_算佣金_去重_对账流转() {
    var a = new Client("GB").join("Ana", "admin"); var v = new Client("GB"); assertEquals(403, new Client("GB").join("Modo", "mod").get("admin/biz?month=2026-01").code);
    var d = new HashMap<String, Object>(Map.of("op", "larkfield", "url", "https://track.larkfield.example/?ref=bookmakerslist&subid={click}", "reg", 2.5, "ftd", 60, "pct", 25, "cur", "GBP", "active", true));
    for (var bad : List.of("http://a.example/{click}", "https://a.example/", "javascript:{click}", "https://x@a.example/{click}")) assertEquals("eUrl", a.post("admin/deal", with(d, "url", bad)).err(), bad);
    assertEquals("eAmount", a.post("admin/deal", with(d, "pct", 101)).err()); assertEquals("eAmount", a.post("admin/deal", with(d, "ftd", -1)).err());
    String key = (String) db.one("SELECT post_key FROM deals WHERE op='larkfield' AND code='GB'").get("post_key"); assertEquals(200, a.post("admin/deal", d).code); assertEquals(1, count("deals WHERE post_key=?", key), "改条件不换密钥");
    db.run("DELETE FROM conversions"); var m = SUB.matcher(go(v, "larkfield?c=GB")); assertTrue(m.find()); String q = "postback?key=" + key + "&click=" + m.group(1);
    assertEquals(403, v.get("postback?key=wrong&click=" + m.group(1) + "&event=reg").code); assertEquals(404, v.get("postback?key=" + key + "&click=nope&event=reg").code); assertEquals(400, v.get(q + "&event=bogus").code);
    String other = (String) db.one("SELECT post_key FROM deals WHERE op='tamberline' AND code='GB'").get("post_key"); assertEquals(404, v.get("postback?key=" + other + "&click=" + m.group(1) + "&event=ftd").code, "别家的密钥不能用");
    assertTrue(v.get(q + "&event=reg").body.get("new").asBoolean()); assertTrue(v.get(q + "&event=ftd&tx=1").body.get("new").asBoolean()); assertFalse(v.get(q + "&event=ftd&tx=2").body.get("new").asBoolean(), "同一次点击只算一次首存");
    v.get(q + "&event=rev&amount=100.10&tx=m1"); v.get(q + "&event=rev&amount=100.10&tx=m1"); v.get(q + "&event=rev&amount=-20&tx=m2"); assertEquals(400, v.get(q + "&event=rev&amount=9").code, "净收入必须有流水号");
    assertEquals("82.53", db.one("SELECT SUM(commission) AS s FROM conversions").get("s").toString());   // 2.50 + 60 + 25.03 − 5
    a.post("admin/deal", with(d, "ftd", 1)); assertEquals("82.53", db.one("SELECT SUM(commission) AS s FROM conversions").get("s").toString(), "改条件不影响旧账");
    String month = java.time.YearMonth.now(ZoneOffset.UTC).toString(); var bulk = Map.of("op", "larkfield", "month", month);
    assertEquals(409, a.post("admin/conv", with(bulk, "to", "paid")).code, "未确认不能收款"); assertEquals(4, a.post("admin/conv", with(bulk, "to", "ok")).body.get("n").asInt()); assertEquals(4, a.post("admin/conv", with(bulk, "to", "paid")).body.get("n").asInt());
    long id = Db.num(db.one("SELECT MIN(id) AS i FROM conversions"), "i"); assertEquals(409, a.post("admin/conv", Map.of("id", id, "to", "no")).code, "已收款不能作废");
    var add = Map.of("op", "larkfield", "event", "ftd", "qty", 3, "tx", "2026-01"); assertEquals(200, a.post("admin/convadd", add).code); assertEquals("eTx", a.post("admin/convadd", add).err()); assertEquals("eNoDeal", a.post("admin/convadd", with(add, "op", "quillon")).err());
    var sums = a.get("admin/biz?month=" + month).body.get("sums"); for (var s : sums) if (s.get("op").asString().equals("larkfield")) { assertEquals(4, s.get("ftds").asInt()); assertEquals(3.0, s.get("wait").asDouble()); assertEquals(82.53, s.get("paid").asDouble()); }
  }

  @Test void 广告_付款后上线_档期不重叠_不影响排名数据() {
    var a = new Client("MX").join("Ana", "admin"); var v = new Client("MX"); db.run("DELETE FROM ads"); var before = v.boot().get("ops").toString();
    var today = java.time.LocalDate.now(ZoneOffset.UTC); var o = Map.of("op", "casa-alondra", "slot", "top", "from", today.toString(), "to", today.plusDays(6).toString(), "fee", 500, "cur", "MXN", "note", "");
    assertFalse(op(v, "casa-alondra").get("com").asBoolean()); assertEquals(403, new Client("MX").join("Modo", "mod").post("admin/ad", o).code);
    long id = a.post("admin/ad", o).body.get("id").asLong(); assertEquals("eSlot", a.post("admin/ad", with(o, "from", today.plusDays(6).toString())).err()); assertEquals(200, a.post("admin/ad", with(with(o, "from", today.plusDays(7).toString()), "to", today.plusDays(8).toString())).code);
    assertEquals("eDates", a.post("admin/ad", with(o, "to", today.minusDays(1).toString())).err()); assertEquals(404, a.post("admin/ad", with(o, "op", "larkfield")).code);
    assertEquals(0, v.boot().get("ads").size(), "未付款不上线"); a.post("admin/adset", Map.of("id", id, "do", "paid")); assertEquals(1, v.boot().get("ads").size()); assertEquals(409, a.post("admin/adset", Map.of("id", id, "do", "del")).code);
    assertTrue(op(v, "casa-alondra").get("m").get("partner").asBoolean(), "投广告也要披露"); assertEquals(before.replaceAll("\"(partner|com)\":(true|false)", ""), v.boot().get("ops").toString().replaceAll("\"(partner|com)\":(true|false)", ""), "广告不改变平台数据");
    for (int i = 0; i < 2; i++) v.post("seen", Map.of("ids", List.of(id))); a.post("seen", Map.of("ids", List.of(id))); go(v, "casa-alondra?c=MX&src=ad&ad=" + id); go(v, "pico-rojo?c=MX&src=ad&ad=" + id);
    var r = db.one("SELECT views, clicks FROM ads WHERE id=?", id); assertEquals(1L, r.get("views")); assertEquals(1L, r.get("clicks"));
    a.post("admin/adset", Map.of("id", id, "do", "pause")); assertEquals(0, v.boot().get("ads").size()); a.post("admin/adset", Map.of("id", id, "do", "pause")); assertEquals(1, v.boot().get("ads").size());
    a.post("admin/licence", Map.of("op", "casa-alondra")); assertEquals(0, v.boot().get("ads").size(), "牌照失效自动下线"); a.post("admin/licence", Map.of("op", "casa-alondra")); a.post("admin/level", Map.of("code", "MX", "lv", 2)); assertEquals(0, v.boot().get("ads").size());
  }

  @Test void 用户评分_审核_满十份才显示_半年内一次() {
    var u = new Client("GB").join("Una", null); var m = new Client("GB").join("Modo", "mod"); var v = new Client("GB"); var b = Map.of("op", "larkfield", "stars", 1, "s1", 2, "body", "Slow but fine");
    assertEquals(401, v.post("rate", b).code); assertEquals("eStars", u.post("rate", with(b, "stars", 6)).err()); assertEquals("rContact", u.post("rate", with(b, "body", "join telegram")).err()); assertEquals(403, u.send("rate", b, "GB", "zh", Map.of()).code); assertEquals(403, u.post("rate", with(b, "op", "cap-verdier")).code);
    long n = op(v, "larkfield").get("r").get("n").asLong(); assertEquals("wait", u.post("rate", b).body.get("st").asString()); assertEquals("eRated", u.post("rate", b).err()); assertEquals(n, op(v, "larkfield").get("r").get("n").asLong(), "待审不计入");
    assertTrue(u.boot().get("reviews").toString().contains("Slow but fine")); assertFalse(v.boot().get("reviews").toString().contains("Slow but fine"));
    long id = m.boot().get("admin").get("rates").get(0).get("id").asLong(); assertEquals(403, u.post("admin/rate", Map.of("id", id, "ok", true)).code); assertEquals(200, m.post("admin/rate", Map.of("id", id, "ok", true)).code); assertEquals(409, m.post("admin/rate", Map.of("id", id, "ok", false)).code);
    assertEquals(n + 1, op(v, "larkfield").get("r").get("n").asLong()); assertTrue(v.boot().get("reviews").toString().contains("Slow but fine"));
    assertEquals(6, op(v, "ostrel").get("r").get("n").asInt()); assertFalse(op(v, "ostrel").get("r").has("avg"), "不足 10 份不给平均分"); clock.shift = 181 * 24 * HOUR; db.run("UPDATE sessions SET expires=expires+?", clock.shift); assertEquals("wait", u.post("rate", b).body.get("st").asString());
  }

  @Test void 录入平台_新增_修改留痕_校验() {
    var a = new Client("GB").join("Ana", "admin"); var v = new Client("GB");
    var b = new HashMap<String, Object>(Map.of("name", "Brindle & Co", "domain", "brindle.example", "ent", "Brindle Ltd", "lic", "DEMO-GB-9001", "year", 2020, "med", 12, "np", 40, "nc", 6, "prom", 24, "max", 5000)); b.putAll(Map.of("min", 5, "vis", 1000, "nofee", true, "tools", List.of("l"), "prod", List.of("sports"), "pays", List.of("visa"), "langs", List.of("en"), "curs", List.of("GBP"))); for (var k : List.of("pay", "comp", "terms", "prot", "trans")) b.put(k, 70);
    assertEquals(403, new Client("GB").join("Modo", "mod").post("admin/op", b).code); assertEquals("eProd", a.post("admin/op", with(b, "prod", List.of("lottery"))).err()); assertEquals("eUrl", a.post("admin/op", with(b, "domain", "https://x")).err()); assertEquals("eAmount", a.post("admin/op", with(b, "pay", 101)).err());
    assertEquals("eTx", a.post("admin/op", with(b, "domain", "larkfield.example")).err()); assertEquals("Larkfield", db.one("SELECT name FROM operators WHERE id='larkfield'").get("name"));
    assertEquals("brindle-co", a.post("admin/op", b).body.get("id").asString()); assertEquals("Brindle & Co", op(v, "brindle-co").get("name").asString()); assertNull(op(new Client("IE"), "brindle-co"), "只在录入的国家上架");
    b.put("id", "brindle-co"); assertEquals(200, a.post("admin/op", with(with(b, "max", 3000), "bonus", List.of(20, 5, 7, 5, 100))).code); var o = op(v, "brindle-co"); assertTrue(o.get("ch").toString().contains("chLimit")); assertEquals(20, o.get("m").get("bonus").get(0).asInt());
  }

  @Test void 合作来信_校验_限流_只有管理员可见() {
    var v = new Client("GB"); var ok = Map.<String, Object>of("kind", "ad", "company", "Acme <b>", "site", "acme.example", "email", "ads@acme.example", "body", "Top row in October, please.");
    assertEquals(200, v.post("lead", ok).code);
    assertEquals("eEmail", v.post("lead", with(ok, "email", "nope")).err()); for (var k : List.of("company", "body", "kind")) assertEquals("required", v.post("lead", with(ok, k, "")).err(), k); assertEquals("required", v.post("lead", with(ok, "kind", "spam")).err());
    assertEquals("sensitive", v.post("lead", with(ok, "body", "card 4111 1111 1111 1111")).err()); assertEquals(403, new Client("CN").post("lead", ok).code);
    var adm = new Client("GB").join("lena", "admin"); var list = adm.get("admin/biz?month=2026-01").body.get("leads"); assertEquals(1, list.size()); long id = list.get(0).get("id").asLong();
    assertEquals(401, v.post("admin/lead", Map.of("id", id, "do", "del")).code); assertEquals(403, new Client("GB").join("mona", "mod").post("admin/lead", Map.of("id", id, "do", "done")).code);
    assertEquals(200, adm.post("admin/lead", Map.of("id", id, "do", "done")).code); assertEquals("eState", adm.post("admin/lead", Map.of("id", id, "do", "done")).err());
    clock.shift = 91 * 86_400_000L; leads.purge(); assertEquals(0, db.all("SELECT id FROM leads").size(), "处理完 90 天后自动删除"); clock.shift = 0;
    for (int i = 0; i < 4; i++) v.post("lead", ok); assertEquals(429, v.post("lead", ok).code);
  }

  @Test void 搜索识别仿冒域名() {
    var v = new Client("GB"); java.util.function.Function<String, JsonNode> f = q -> v.get("lookup?q=" + URLEncoder.encode(q, StandardCharsets.UTF_8)).body;
    assertTrue(f.apply("https://www.larkfield-vip.example/x").get("fake").asBoolean()); assertEquals("larkfield", f.apply("larkfield.example").get("own").asString());
    assertTrue(f.apply("hexaturf").get("away").asBoolean()); assertTrue(f.apply("hexaturf.example").get("own").isNull()); assertTrue(f.apply("unknown.example").get("fake").asBoolean());
    assertEquals(403, new Client("JP").get("lookup?q=larkfield").code);
  }

  @Test void IP国家表(@TempDir Path dir) throws Exception {
    var p = dir.resolve("g.csv"); Files.writeString(p, "\"192.0.2.0\",\"192.0.2.255\",\"GB\"\r\n198.51.100.0,198.51.100.255,JP\n2001:db8::,2001:db8::ffff,FR\n");
    var g = new Geo(new App.Props(false, true, "", "", "", p.toString())); String[][] t = {{"192.0.2.7", "GB"}, {"::ffff:198.51.100.1", "JP"}, {"2001:db8::5", "FR"}, {"203.0.113.1", null}, {"2001:db9::1", null}, {"dead.beef", null}};
    for (var x : t) assertEquals(x[1], g.lookup(x[0]), x[0]);
  }
}
