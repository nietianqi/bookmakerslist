package com.bookmakerslist;

import static com.bookmakerslist.Db.num;
import static com.bookmakerslist.Fail.need;

import com.bookmakerslist.Access.Ctx;
import jakarta.servlet.http.HttpServletRequest;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 两种收入：广告位费用和推广佣金。都不参与排名和评分。 */
@RestController
public class BizController {
  static final Set<String> SLOTS = Set.of("top", "mid", "home1", "home2", "home3");
  private static final Set<String> SOURCES = Set.of("list", "home", "op", "ad", "cmp", "search");
  private static final long DAY = 86_400_000;
  private final Db db;
  private final Access access;
  private final App.Props props;

  BizController(Db db, Access access, App.Props props) { this.db = db; this.access = access; this.props = props; }

  // ---------- 访客 ----------

  /** 跳转到平台：只在 L3 国家、牌照有效时放行，记录点击，并把点击编号带给平台用于归因。 */
  @GetMapping("/go/{op}")
  @Transactional
  public ResponseEntity<Void> go(Ctx x, @PathVariable String op, @RequestParam(defaultValue = "") String src, @RequestParam(defaultValue = "0") long ad, HttpServletRequest q) {
    if (x.lv() < 3 || !access.listed(op, x.page())) return to("/");
    access.limit("go:" + x.ip(), 120, DAY / 24);
    var deal = db.one("SELECT url FROM deals WHERE op=? AND code=? AND active", op, x.page());
    String agent = Objects.requireNonNullElse(q.getHeader("User-Agent"), "").toLowerCase();
    boolean robot = q.getMethod().equals("HEAD") || q.getHeader("Sec-Purpose") != null || agent.matches(".*(bot|crawl|spider|preview).*");
    String id = Rules.token(16);
    if (!robot) {
      boolean dup = !access.first("go:" + op + x.page() + x.ip(), DAY), byAd = ad > 0 && live(x.page()).stream().anyMatch(a -> num(a, "id") == ad && op.equals(a.get("op")));
      db.run("INSERT INTO clicks VALUES(?,?,?,?,?,?,?,?)", id, access.now(), op, x.page(), SOURCES.contains(src) ? src : "list", byAd ? ad : null, dup, deal != null);
      if (byAd && !dup) db.run("UPDATE ads SET clicks=clicks+1 WHERE id=?", ad);
    }
    if (props.demo()) return to("/" + x.lang() + "/" + (x.page().equals("XX") ? "intl" : x.page().toLowerCase()) + "/demo-signup/" + id);   // 演示环境跳到模拟页，不离开本站
    return to(deal != null ? ((String) deal.get("url")).replace("{click}", id) : "https://" + db.one("SELECT COALESCE(NULLIF(l.info->>'$.dom',''), o.domain) AS d FROM operators o JOIN listings l ON l.op=o.id WHERE o.id=? AND l.code=?", op, x.page()).get("d"));
  }
  private static ResponseEntity<Void> to(String url) { return ResponseEntity.status(302).location(URI.create(url)).build(); }

  /** 当前在线的广告。牌照失效、未收款、暂停或过期都会自动下线。 */
  List<Map<String, Object>> live(String code) {
    long now = access.now();
    return db.all("SELECT a.id, a.slot, a.op FROM ads a JOIN listings l ON l.op=a.op AND l.code=a.code WHERE a.code=? AND a.paid AND NOT a.paused AND a.starts<=? AND a.ends>? AND l.valid ORDER BY a.slot", code, now, now);
  }

  /** 广告曝光：同一访客每小时只计一次，工作人员不计。 */
  @PostMapping("/api/seen")
  @Transactional
  public Map<String, Object> seen(Ctx x, @RequestBody Map<String, Object> b) {
    if (x.lv() == 3 && b.get("ids") instanceof List<?> ids && (x.user() == null || !x.user().staff()))
      for (var a : live(x.page())) if (ids.stream().anyMatch(i -> i instanceof Number n && n.longValue() == num(a, "id")) && access.first("ad:" + a.get("id") + ":" + x.ip(), DAY / 24)) db.run("UPDATE ads SET views=views+1 WHERE id=?", a.get("id"));
    return Access.ok();
  }

  // ---------- 平台回传 ----------

  /** 平台或联盟系统回传注册、首存、净收入。密钥对应一项合作，重复回传不会重复入账。 */
  @GetMapping("/api/postback")
  @Transactional
  public Map<String, Object> postback(@RequestParam(defaultValue = "") String key, @RequestParam(defaultValue = "") String click, @RequestParam(defaultValue = "") String event,
      @RequestParam(defaultValue = "0") String amount, @RequestParam(defaultValue = "") String tx) {
    var d = key.length() < 20 ? null : db.one("SELECT * FROM deals WHERE post_key=?", key); need(d != null, "eDenied", 403);
    need(db.has("SELECT 1 FROM clicks WHERE id=? AND op=? AND code=?", click, d.get("op"), d.get("code")), "notFound", 404);
    need(amount.matches("-?\\d{1,10}(\\.\\d{1,4})?"), "eAmount");
    return Map.of("ok", 1, "new", book(d, click, event, 1, new BigDecimal(amount), tx));
  }

  /** 入账。注册和首存每次点击只算一次；净收入可以多次，靠流水号去重，允许负数冲减。 */
  private boolean book(Map<String, Object> d, String click, String event, long qty, BigDecimal amount, String tx) {
    need(Set.of("reg", "ftd", "rev").contains(event), "required"); boolean rev = event.equals("rev");
    if (!rev && click != null) tx = click;
    need(!tx.isBlank() && tx.length() <= 100, "required");
    var rate = (BigDecimal) d.get(rev ? "pct" : event.equals("reg") ? "per_reg" : "per_ftd");
    var due = rev ? amount.multiply(rate).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP) : rate.multiply(BigDecimal.valueOf(qty));
    try { db.run("INSERT INTO conversions(click,op,code,event,tx,qty,amount,commission,cur,at) VALUES(?,?,?,?,?,?,?,?,?,?)", click, d.get("op"), d.get("code"), event, tx, qty, amount.setScale(2, RoundingMode.HALF_UP), due, d.get("cur"), access.now()); return true; }
    catch (DuplicateKeyException e) { return false; }
  }

  // ---------- 仅演示环境：模拟平台的注册页 ----------

  @GetMapping("/api/demo/click")
  public Map<String, Object> click(@RequestParam(defaultValue = "") String id) {
    need(props.demo(), "notFound", 404);
    var c = db.one("SELECT c.op, o.name, c.code, c.deal FROM clicks c JOIN operators o ON o.id=c.op WHERE c.id=?", id); need(c != null, "notFound", 404);
    c.put("done", db.all("SELECT event FROM conversions WHERE click=?", id).stream().map(r -> r.get("event")).toList());
    return c;
  }
  @PostMapping("/api/demo/convert")
  @Transactional
  public Map<String, Object> convert(@RequestBody Map<String, Object> b) {
    need(props.demo(), "notFound", 404); String id = Rules.str(b, "click", 22);
    var d = db.one("SELECT d.* FROM clicks c JOIN deals d ON d.op=c.op AND d.code=c.code WHERE c.id=?", id); need(d != null, "notFound", 404);
    return Map.of("ok", 1, "new", book(d, id, Rules.str(b, "event", 3), 1, BigDecimal.valueOf(100), Rules.token(8)));
  }

  // ---------- 商业后台 ----------

  private long[] month(String m) {
    try { var y = YearMonth.parse(m); return new long[] {ms(y.atDay(1)), ms(y.plusMonths(1).atDay(1))}; } catch (DateTimeException e) { throw new Fail("required", 400); }
  }
  private static long ms(LocalDate d) { return d.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli(); }
  private static LocalDate day(Map<String, Object> b, String k) { try { return LocalDate.parse(Rules.str(b, k, 10)); } catch (DateTimeException e) { throw new Fail("required", 400); } }
  private static String currency(Map<String, Object> b) { String c = Rules.str(b, "cur", 3); need(c.matches("[A-Z]{3}"), "required"); return c; }

  @GetMapping("/api/admin/biz")
  @Transactional(readOnly = true)
  public Map<String, Object> biz(Ctx x, @RequestParam(defaultValue = "") String month) {
    x.admin(); var r = month(month); String c = x.page();
    return Map.of(
        "leads", db.all("SELECT * FROM leads ORDER BY done IS NOT NULL, id DESC LIMIT 100"),
        "ops", db.all("SELECT o.id, o.name, l.valid FROM listings l JOIN operators o ON o.id=l.op WHERE l.code=? ORDER BY o.name", c),
        "ads", db.all("SELECT a.*, o.name FROM ads a JOIN operators o ON o.id=a.op WHERE a.code=? AND a.ends>? ORDER BY a.starts DESC, a.id DESC LIMIT 200", c, r[0]),
        "deals", db.all("SELECT d.*, o.name FROM deals d JOIN operators o ON o.id=d.op WHERE d.code=? ORDER BY o.name", c),
        "conv", db.all("SELECT v.id, v.op, o.name, v.event, v.tx, v.qty, v.amount, v.commission, v.cur, v.st, v.at FROM conversions v JOIN operators o ON o.id=v.op WHERE v.code=? AND v.at>=? AND v.at<? ORDER BY v.id DESC LIMIT 300", c, r[0], r[1]),
        "clicks", db.all("SELECT c.op, o.name, c.code, COUNT(*) AS n, CAST(SUM(NOT c.dup) AS SIGNED) AS u, MAX(c.deal) AS deal FROM clicks c JOIN operators o ON o.id=c.op WHERE c.at>=? AND c.at<? GROUP BY c.op, o.name, c.code", r[0], r[1]),
        "sums", db.all("SELECT v.op, o.name, v.code, v.cur, CAST(SUM(IF(event='reg',qty,0)) AS SIGNED) AS regs, CAST(SUM(IF(event='ftd',qty,0)) AS SIGNED) AS ftds, SUM(IF(st='wait',commission,0)) AS wait, SUM(IF(st='ok',commission,0)) AS ok, SUM(IF(st='paid',commission,0)) AS paid FROM conversions v JOIN operators o ON o.id=v.op WHERE st<>'no' AND v.at>=? AND v.at<? GROUP BY v.op, o.name, v.code, v.cur", r[0], r[1]),
        "fees", db.all("SELECT cur, SUM(IF(paid,fee,0)) AS paid, SUM(IF(paid,0,fee)) AS wait FROM ads WHERE starts>=? AND starts<? GROUP BY cur", r[0], r[1]));
  }

  /** 新建广告订单。日期含首尾两天，按 UTC 计算。 */
  @PostMapping("/api/admin/ad")
  @Transactional
  public Map<String, Object> ad(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.admin(); String op = Rules.str(b, "op", 60), slot = Rules.str(b, "slot", 10), cur = currency(b); var fee = Rules.money(b, "fee");
    long from = ms(day(b, "from")), to = ms(day(b, "to")) + DAY;
    need(SLOTS.contains(slot) && to > from && to > access.now(), "eDates"); need(access.listed(op, x.page()), "notFound", 404);
    db.one("SELECT code FROM countries WHERE code=? FOR UPDATE", x.page());   // 同一国家的订单排队，避免同时订下同一位置
    need(!db.has("SELECT 1 FROM ads WHERE code=? AND slot=? AND starts<? AND ends>?", x.page(), slot, to, from), "eSlot", 409);
    long id = db.insert("INSERT INTO ads(op,code,slot,starts,ends,fee,cur,note) VALUES(?,?,?,?,?,?,?,?)", op, x.page(), slot, from, to, fee, cur, Rules.str(b, "note", 300));
    access.log(u.name(), "新建广告 A" + id + "：" + op + "，" + x.page() + " " + slot + "，" + fee + " " + cur);
    return Map.of("ok", 1, "id", id);
  }

  @PostMapping("/api/admin/adset")
  @Transactional
  public Map<String, Object> adset(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.admin(); long id = Rules.whole(b, "id"); String what = Rules.str(b, "do", 10);
    var a = db.one("SELECT paid, paused FROM ads WHERE id=? FOR UPDATE", id); need(a != null, "notFound", 404); boolean paid = Boolean.TRUE.equals(a.get("paid"));
    switch (what) {
      case "paid" -> { need(!paid, "eState", 409); db.run("UPDATE ads SET paid=true WHERE id=?", id); }
      case "pause" -> db.run("UPDATE ads SET paused=NOT paused WHERE id=?", id);
      case "del" -> { need(!paid, "eState", 409); db.run("DELETE FROM ads WHERE id=?", id); }
      default -> throw new Fail("required", 400);
    }
    access.log(u.name(), "广告 A" + id + "：" + switch (what) { case "paid" -> "已收款"; case "del" -> "取消未付款订单"; default -> Boolean.TRUE.equals(a.get("paused")) ? "恢复投放" : "暂停投放"; });
    return Access.ok();
  }

  /** 保存佣金合作。推广链接必须是 https，并包含 {click}，否则无法对账。 */
  @PostMapping("/api/admin/deal")
  @Transactional
  public Map<String, Object> deal(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.admin(); String op = Rules.str(b, "op", 60), url = Rules.str(b, "url", 1000), cur = currency(b);
    need(db.has("SELECT 1 FROM listings WHERE op=? AND code=?", op, x.page()), "notFound", 404); need(url.contains("{click}") && web(url.replace("{click}", "x")), "eUrl");
    var reg = Rules.money(b, "reg"); var ftd = Rules.money(b, "ftd"); var pct = Rules.money(b, "pct"); need(pct.compareTo(BigDecimal.valueOf(100)) <= 0, "eAmount"); boolean on = Rules.yes(b, "active");
    db.run("INSERT INTO deals VALUES(?,?,?,?,?,?,?,?,?) AS n ON DUPLICATE KEY UPDATE url=n.url, per_reg=n.per_reg, per_ftd=n.per_ftd, pct=n.pct, cur=n.cur, active=n.active", op, x.page(), url, reg, ftd, pct, cur, on, Rules.token(32));
    if (Rules.yes(b, "newKey")) db.run("UPDATE deals SET post_key=? WHERE op=? AND code=?", Rules.token(32), op, x.page());
    access.log(u.name(), "佣金合作 " + op + "，" + x.page() + "：注册 " + reg + "，首存 " + ftd + "，分成 " + pct + "%，" + cur + (on ? "" : "，已停用") + (Rules.yes(b, "newKey") ? "，已更换回传密钥" : ""));
    return Access.ok();
  }
  static boolean web(String url) { try { var i = URI.create(url); return "https".equals(i.getScheme()) && i.getHost() != null && i.getHost().contains(".") && i.getUserInfo() == null; } catch (IllegalArgumentException e) { return false; } }

  /** 手工补录：平台不支持回传时，按对方月报录入。 */
  @PostMapping("/api/admin/convadd")
  @Transactional
  public Map<String, Object> add(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.admin(); String op = Rules.str(b, "op", 60), event = Rules.str(b, "event", 3), tx = Rules.str(b, "tx", 100); long qty = event.equals("rev") ? 1 : Rules.whole(b, "qty");
    var d = db.one("SELECT * FROM deals WHERE op=? AND code=?", op, x.page()); need(d != null, "eNoDeal", 404); need(qty >= 1 && qty <= 100_000, "eAmount"); need(!tx.isEmpty(), "required");
    var amount = event.equals("rev") ? Rules.signed(b, "amount") : BigDecimal.ZERO;
    need(book(d, null, event, qty, amount, tx), "eTx", 409);
    access.log(u.name(), "补录 " + op + "，" + x.page() + "：" + event + " × " + qty + "，金额 " + amount + "，流水 " + tx);
    return Access.ok();
  }

  /** 对账：待确认 → 已确认 → 已收款；未收款前可以作废。给 id 处理一条，给 op 和 month 处理整批。 */
  @PostMapping("/api/admin/conv")
  @Transactional
  public Map<String, Object> conv(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.admin(); String to = Rules.str(b, "to", 4); String from = Map.of("ok", "'wait'", "paid", "'ok'", "no", "'wait','ok'").get(to); need(from != null, "required");
    int n; String what;
    if (b.get("id") != null) { long id = Rules.whole(b, "id"); what = "佣金记录 " + id; n = db.run("UPDATE conversions SET st=? WHERE id=? AND st IN (" + from + ")", to, id); }
    else {
      need(!to.equals("no"), "required"); String op = Rules.str(b, "op", 60); String m = Rules.str(b, "month", 7); var r = month(m); what = op + "，" + x.page() + "，" + m + " 的佣金";
      n = db.run("UPDATE conversions SET st=? WHERE op=? AND code=? AND at>=? AND at<? AND st IN (" + from + ")", to, op, x.page(), r[0], r[1]);
    }
    need(n > 0, "eState", 409);
    access.log(u.name(), what + "标记为" + Map.of("ok", "已确认", "paid", "已收款", "no", "作废").get(to) + "，共 " + n + " 条");
    return Map.of("ok", 1, "n", n);
  }
}
