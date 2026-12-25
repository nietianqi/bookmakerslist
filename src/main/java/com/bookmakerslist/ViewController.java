package com.bookmakerslist;

import static com.bookmakerslist.Db.num;

import com.bookmakerslist.Access.Ctx;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 读取接口。只返回当前国家级别允许看到的数据，前端拿不到其余内容。 */
@RestController
public class ViewController {
  private final Db db;
  private final Access access;
  private final App.Props props;
  private final BizController biz;

  ViewController(Db db, Access access, App.Props props, BizController biz) { this.db = db; this.access = access; this.props = props; this.biz = biz; }

  @GetMapping("/healthz")
  public Map<String, Object> health() { db.one("SELECT 1"); return Access.ok(); }

  @GetMapping("/api/bootstrap")
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Map<String, Object> bootstrap(Ctx x) {
    var ads = x.lv() == 3 ? biz.live(x.page()) : List.<Map<String, Object>>of();
    var ops = operators(x, ads);
    var has = new HashSet<String>();
    for (var o : ops) has.add((String) o.get("id"));
    var size = new HashMap<Object, Object>(); for (var r : db.all("SELECT code, COUNT(*) AS n FROM listings WHERE valid GROUP BY code")) size.put(r.get("code"), r.get("n"));
    var countries = new LinkedHashMap<String, Object>();
    for (var c : db.all("SELECT code, lv, info FROM countries ORDER BY pos")) { var i = db.read(c.get("info")); i.put("lv", c.get("lv")); if (x.lv() >= 1) i.put("count", size.getOrDefault(c.get("code"), 0L)); countries.put((String) c.get("code"), i); }
    var guides = new ArrayList<Map<String, Object>>();
    if (x.lv() >= 1) for (var g : db.all("SELECT id, info FROM guides ORDER BY pos")) { var i = db.read(g.get("info")); i.replaceAll((k, v) -> v instanceof Map<?, ?> m ? Map.of(x.lang(), m.get(x.lang())) : v); i.put("id", g.get("id")); guides.add(i); }
    var corrections = new ArrayList<Map<String, Object>>();
    for (var c : db.all("SELECT at, info FROM corrections WHERE code IS NULL OR (code=? AND ?>=2) ORDER BY at DESC LIMIT 50", x.page(), x.lv())) corrections.add(Map.of("at", c.get("at"), "t", db.read(c.get("info"))));

    var out = new LinkedHashMap<String, Object>();
    out.put("demo", props.demo()); out.put("sim", x.sim()); out.put("here", x.here()); out.put("page", x.page()); out.put("lv", x.lv());
    out.put("countries", countries); out.put("ops", ops); out.put("ads", ads); out.put("reviews", reviews(x, has)); out.put("cases", cases(x, has)); out.put("threads", threads(x, has)); out.put("boards", x.boards());
    out.put("guides", guides); out.put("corrections", corrections); out.put("me", me(x, has)); out.put("admin", admin(x));
    return out;
  }

  private List<Map<String, Object>> operators(Ctx x, List<Map<String, Object>> ads) {
    var out = new ArrayList<Map<String, Object>>();
    if (x.lv() < 2) return out;
    var stars = new HashMap<String, Map<String, Object>>();
    for (var r : db.all("SELECT op, COUNT(*) AS n, AVG(stars) AS avg, AVG(s1) AS s1, AVG(s2) AS s2, AVG(s3) AS s3, AVG(s4) AS s4, AVG(s5) AS s5, SUM(stars=1) AS d1, SUM(stars=2) AS d2, SUM(stars=3) AS d3, SUM(stars=4) AS d4, SUM(stars=5) AS d5 FROM ratings WHERE st='ok' GROUP BY op")) {
      String op = (String) r.remove("op"); stars.put(op, num(r, "n") < RatingController.MIN ? Map.of("n", r.get("n")) : r);
    }
    // 任何国家的商业关系都要披露，避免在本国误写成「无商业关系」
    var paid = new HashSet<Object>(); for (var r : db.all("SELECT op FROM deals WHERE active UNION SELECT op FROM ads WHERE paid AND ends>?", access.now())) paid.add(r.get("op"));
    var here = new HashSet<Object>(); if (x.lv() == 3) { for (var r : db.all("SELECT op FROM deals WHERE active AND code=?", x.page())) here.add(r.get("op")); for (var a : ads) here.add(a.get("op")); }
    // 平台在哪些已开放的国家有页面，用来标注各国版本
    var in = new HashMap<Object, List<Object>>(); for (var r : db.all("SELECT l.op, l.code FROM listings l JOIN countries c ON c.code=l.code WHERE l.valid AND c.lv>=2 ORDER BY c.pos")) in.computeIfAbsent(r.get("op"), k -> new ArrayList<>()).add(r.get("code"));
    for (var o : db.all("SELECT o.id, o.name, o.domain, o.info, l.checked, l.info AS li FROM operators o JOIN listings l ON l.op=o.id WHERE l.code=? AND l.valid ORDER BY o.name", x.page())) {
      var i = db.read(o.get("info")); var m = db.read(o.get("li"));
      m.put("chk", o.get("checked"));
      var ch = new ArrayList<Object>(i.get("ch") instanceof List<?> c ? c : List.of()); i.remove("auto"); m.remove("auto"); if (m.remove("ch") instanceof List<?> own) ch.addAll(own);
      if (x.lv() < 3) {   // 合作关系和优惠只在 L3 国家返回
        m.remove("bonus"); ch.removeIf(c -> "chWager".equals(((List<?>) c).getFirst()));
      } else m.put("partner", here.contains(o.get("id")));
      i.put("in", in.getOrDefault(o.get("id"), List.of())); i.put("ch", ch); i.put("com", paid.contains(o.get("id"))); i.put("r", stars.getOrDefault(o.get("id"), Map.of("n", 0)));
      i.put("id", o.get("id")); i.put("name", o.get("name")); i.put("domain", o.get("domain")); i.put("m", m);
      out.add(i);
    }
    return out;
  }

  private static String marks(int n) { return String.join(",", Collections.nCopies(n, "?")); }

  private Map<Long, List<List<Object>>> events(List<Map<String, Object>> cases) {
    var out = new HashMap<Long, List<List<Object>>>();
    if (cases.isEmpty()) return out;
    var ids = cases.stream().map(c -> c.get("id")).toArray();
    for (var e : db.all("SELECT case_id, kind, at FROM case_events WHERE case_id IN (" + marks(ids.length) + ") ORDER BY at, id", ids)) out.computeIfAbsent(num(e, "case_id"), k -> new ArrayList<>()).add(List.of(e.get("kind"), e.get("at")));
    return out;
  }

  private List<Map<String, Object>> cases(Ctx x, Set<String> has) {
    var out = new ArrayList<Map<String, Object>>();
    if (x.lv() < 2) return out;
    var rows = db.all("SELECT * FROM cases WHERE code=? AND ((pub AND st>=1) OR user_id=?) ORDER BY id DESC LIMIT 200", x.page(), x.uid());
    var ev = events(rows);
    for (var c : rows) {
      if (!has.contains((String) c.get("op"))) continue;
      var o = new LinkedHashMap<String, Object>();
      o.put("id", "C" + c.get("id")); o.put("op", c.get("op")); o.put("c", c.get("code")); o.put("ty", c.get("type")); o.put("amt", c.get("amount")); o.put("st", c.get("st")); o.put("ev", ev.getOrDefault(num(c, "id"), List.of()));
      // 经过和诉求只给本人
      if (c.get("user_id") != null && num(c, "user_id") == x.uid()) { o.put("mine", 1); o.put("pub", c.get("pub")); o.put("story", c.get("story")); o.put("want", c.get("want")); }
      out.add(o);
    }
    return out;
  }

  private List<Map<String, Object>> threads(Ctx x, Set<String> has) {
    var out = new ArrayList<Map<String, Object>>();
    var bs = x.boards();
    if (bs.isEmpty()) return out;
    var args = new ArrayList<Object>(List.of(x.lang())); args.addAll(bs);
    var rows = db.all("SELECT * FROM threads WHERE lang=? AND board IN (" + marks(bs.size()) + ") ORDER BY at DESC, id DESC LIMIT 200", args.toArray());
    if (rows.isEmpty()) return out;
    var posts = new HashMap<Long, List<Map<String, Object>>>();
    var ids = new ArrayList<Object>(); for (var r : rows) ids.add(r.get("id")); ids.add(x.uid());
    for (var p : db.all("SELECT p.*, u.name, u.role FROM posts p LEFT JOIN users u ON u.id=p.user_id WHERE p.thread IN (" + marks(rows.size()) + ") AND (p.st='ok' OR (p.st='wait' AND p.user_id=?)) ORDER BY p.at, p.id", ids.toArray())) posts.computeIfAbsent(num(p, "thread"), k -> new ArrayList<>()).add(p);
    // 首帖未通过时，整个主题只有作者可见
    var hidden = new HashSet<Long>();
    var tids = ids.subList(0, rows.size()).toArray();
    for (var f : db.all("SELECT thread, st, user_id FROM (SELECT thread, st, user_id, ROW_NUMBER() OVER (PARTITION BY thread ORDER BY at, id) AS r FROM posts WHERE thread IN (" + marks(tids.length) + ")) f WHERE r=1", tids))
      if (!"ok".equals(f.get("st")) && !("wait".equals(f.get("st")) && num(f, "user_id") == x.uid())) hidden.add(num(f, "thread"));
    for (var r : rows) {
      long id = num(r, "id"); var ps = posts.get(id);
      if (ps == null || hidden.contains(id) || (r.get("op") != null && !has.contains((String) r.get("op")))) continue;
      var o = new LinkedHashMap<String, Object>();
      o.put("id", String.valueOf(id)); o.put("b", r.get("board")); o.put("op", r.get("op")); o.put("t", r.get("title"));
      o.put("p", ps.stream().map(p -> {
        String role = (String) p.get("role"), by = (String) p.get("by_role");
        var m = new LinkedHashMap<String, Object>();
        m.put("by", p.get("by_name") != null ? p.get("by_name") : p.get("name"));
        m.put("role", by != null ? by : "mod".equals(role) || "admin".equals(role) ? "rEditor" : "trusted".equals(role) ? "rTrust" : "");
        m.put("at", p.get("at")); m.put("txt", p.get("body")); m.put("st", p.get("st")); m.put("mine", p.get("user_id") != null && num(p, "user_id") == x.uid());
        return m;
      }).toList());
      out.add(o);
    }
    return out;
  }

  /** 文字评价：只给已通过的，加上本人的。中文区不设平台评价。 */
  private List<Map<String, Object>> reviews(Ctx x, Set<String> has) {
    if (!x.boards().contains("bRate")) return List.of();
    var rows = db.all("SELECT r.op, r.stars, r.body, r.st, r.at, r.code, COALESCE(r.by_name, u.name) AS `by`, COALESCE(r.user_id=?, false) AS mine FROM ratings r LEFT JOIN users u ON u.id=r.user_id WHERE r.user_id=? OR (r.st='ok' AND r.lang=? AND r.body<>'') ORDER BY r.at DESC, r.id DESC LIMIT 300", x.uid(), x.uid(), x.lang());
    for (var r : rows) r.put("mine", num(r, "mine") == 1);
    return rows.stream().filter(r -> has.contains((String) r.get("op"))).toList();
  }

  private Map<String, Object> me(Ctx x, Set<String> has) {
    var u = x.user(); if (u == null) return null;
    var follows = db.all("SELECT op FROM follows WHERE user_id=? ORDER BY op", u.id()).stream().map(f -> (String) f.get("op")).filter(has::contains).toList();
    var posts = db.all("SELECT p.st, p.at, p.thread, t.title AS t, t.board, t.op FROM posts p JOIN threads t ON t.id=p.thread WHERE p.user_id=? AND t.lang=? ORDER BY p.id DESC LIMIT 50", u.id(), x.lang()).stream()
        .filter(p -> x.boards().contains((String) p.get("board")) && (p.get("op") == null || has.contains((String) p.get("op")))).toList();
    return Map.of("name", u.name(), "role", u.role(), "country", u.country(), "follows", follows, "posts", posts);
  }

  private Map<String, Object> admin(Ctx x) {
    if (x.user() == null || !x.user().staff()) return null;
    var requests = new LinkedHashMap<String, Object>();
    for (var r : db.all("SELECT r.*, u.name FROM level_requests r JOIN users u ON u.id=r.by_user")) requests.put((String) r.get("code"), Map.of("lv", r.get("lv"), "by", r.get("name"), "own", num(r, "by_user") == x.uid()));
    var cases = db.all("SELECT c.id, o.name AS op, u.name AS `by`, c.code, c.type AS ty, c.amount AS amt, c.story, c.want, c.st FROM cases c JOIN operators o ON o.id=c.op LEFT JOIN users u ON u.id=c.user_id WHERE c.st<3 ORDER BY c.id LIMIT 100");
    var ev = events(cases);
    for (var c : cases) c.put("ev", ev.getOrDefault(num(c, "id"), List.of()));
    return Map.of("full", x.user().role().equals("admin"), "requests", requests,
        "listings", db.all("SELECT o.id, o.name, l.valid FROM listings l JOIN operators o ON o.id=l.op WHERE l.code=? ORDER BY o.name", x.page()),
        "queue", db.all("SELECT p.id, p.body, p.at, t.title, t.lang, u.name FROM posts p JOIN threads t ON t.id=p.thread JOIN users u ON u.id=p.user_id WHERE p.st='wait' ORDER BY p.id LIMIT 100"),
        "rates", db.all("SELECT r.id, r.stars, r.body, r.at, r.lang, r.code, o.name AS op, u.name FROM ratings r JOIN operators o ON o.id=r.op JOIN users u ON u.id=r.user_id WHERE r.st='wait' ORDER BY r.id LIMIT 100"),
        "cases", cases, "log", db.all("SELECT at, who, msg FROM audit ORDER BY id DESC LIMIT 60"));
  }

  /** 搜索补充信息：仿冒域名、本国未上架。 */
  @GetMapping("/api/lookup")
  public Map<String, Object> lookup(Ctx x, @RequestParam(defaultValue = "") String q) {
    x.open(1); access.limit("look:" + x.ip(), 120, 3_600_000);
    String k = q.strip().toLowerCase(Locale.ROOT).replace("\0", ""); if (k.length() > 200) k = k.substring(0, 200);
    k = k.replaceFirst("^https?://", "").replaceFirst("^www\\.", "").replaceFirst("[/?#].*$", "");
    boolean dom = k.matches("\\S+\\.[a-z]{2,}"), open = x.lv() >= 2;
    var own = dom ? db.one("SELECT id FROM operators WHERE domain=? UNION SELECT op FROM listings WHERE valid AND info->>'$.dom'=? LIMIT 1", k, k) : null;
    var named = !dom && k.length() > 3 ? db.all("SELECT id FROM operators WHERE locate(?, lower(name))>0", k) : own != null ? List.of(own) : List.<Map<String, Object>>of();
    boolean here = named.stream().anyMatch(o -> access.listed((String) o.get("id"), x.page()));
    var out = new HashMap<String, Object>();
    out.put("dom", dom); out.put("own", open && own != null && here ? own.get("id") : null);
    out.put("fake", db.has("SELECT 1 FROM fakes WHERE domain=?", k) || (open && dom && own == null)); out.put("away", open && !named.isEmpty() && !here);
    return out;
  }
}
