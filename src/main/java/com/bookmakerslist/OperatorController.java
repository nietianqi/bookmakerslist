package com.bookmakerslist;

import static com.bookmakerslist.Db.num;
import static com.bookmakerslist.Fail.need;

import com.bookmakerslist.Access.Ctx;
import java.time.Year;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 录入平台资料。平台信息全站共用，牌照、限额、优惠按国家分开。 */
@RestController
@SuppressWarnings("unchecked")
public class OperatorController {
  private static final List<String> SCORES = List.of("pay", "comp", "terms", "prot", "trans");
  static final String[][] SILKS = {{"hoops", "#e4572e", "#fff3d6", "#17324d"}, {"spots", "#6b3fa0", "#ffffff", "#5b3590"}, {"chevron", "#1f6fd6", "#ffd23f", "#1a5fb8"}, {"halves", "#101828", "#f472b6", "#f472b6"},
      {"sash", "#0f9f8f", "#ffffff", "#ff7a59"}, {"cross", "#c81e3a", "#ffffff", "#8f1328"}, {"diamond", "#f2b705", "#17324d", "#17324d"}, {"stripes", "#2f855a", "#fefcbf", "#22543d"}};
  private final Db db;
  private final Access access;

  OperatorController(Db db, Access access) { this.db = db; this.access = access; }

  @GetMapping("/api/admin/op")
  public Map<String, Object> read(Ctx x, @RequestParam(defaultValue = "") String id) {
    x.admin(); var o = db.one("SELECT * FROM operators WHERE id=?", id); need(o != null, "notFound", 404);
    var l = db.one("SELECT * FROM listings WHERE op=? AND code=?", id, x.page());
    var out = new HashMap<String, Object>(Map.of("id", id, "name", o.get("name"), "domain", o.get("domain"), "info", db.read(o.get("info"))));
    if (l != null) { out.put("m", db.read(l.get("info"))); out.put("checked", l.get("checked")); }
    return out;
  }

  private static long range(Map<String, Object> b, String k, long lo, long hi) { long v = Rules.whole(b, k); need(b.get(k) instanceof Number && v >= lo && v <= hi, "eAmount"); return v; }
  /** 没有核实的数字留空。 */
  private static Long maybe(Map<String, Object> b, String k, long lo, long hi) { return b.get(k) == null ? null : range(b, k, lo, hi); }
  private static List<String> words(Map<String, Object> b, String k, String re) {
    need(b.get(k) instanceof List<?> l && l.size() <= 40 && l.stream().allMatch(v -> v instanceof String s && s.matches(re)), "required"); return ((List<String>) b.get(k)).stream().distinct().toList();
  }

  @PostMapping("/api/admin/op")
  @Transactional
  public Map<String, Object> save(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.admin(); String name = Rules.str(b, "name", 60), domain = Rules.str(b, "domain", 200).toLowerCase(), ent = Rules.str(b, "ent", 120), lic = Rules.str(b, "lic", 80), src = Rules.str(b, "src", 500), dom = Rules.str(b, "dom", 200).toLowerCase(), id = Rules.str(b, "id", 60);
    need(!name.isEmpty() && !ent.isEmpty() && !lic.isEmpty(), "required"); need(domain.matches("([a-z0-9-]+\\.)+[a-z]{2,}") && (dom.isEmpty() || dom.matches("([a-z0-9-]+\\.)+[a-z]{2,}")), "eUrl"); need(src.isEmpty() || BizController.web(src), "eUrl");
    boolean fresh = id.isEmpty(); if (fresh) id = name.toLowerCase().replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", ""); need(id.matches("[a-z0-9-]{2,60}"), "eSlug");
    var o = db.one("SELECT info FROM operators WHERE id=? FOR UPDATE", id); need(fresh == (o == null), fresh ? "eTx" : "notFound", 409);
    var l = db.one("SELECT info, checked FROM listings WHERE op=? AND code=? FOR UPDATE", id, x.page());
    var info = o == null ? new LinkedHashMap<String, Object>() : db.read(o.get("info")); var m = l == null ? new LinkedHashMap<String, Object>() : db.read(l.get("info"));
    var ch = new ArrayList<Object>((List<Object>) m.getOrDefault("ch", List.of())); long now = access.now();

    // 平台信息
    if (fresh) { info.put("silk", Import.silk(id)); info.put("ent", ent); info.put("ch", List.of()); }
    info.remove("auto"); m.remove("auto");       // 人工改过的资料，再次导入时不覆盖
    Long med = maybe(b, "med", 0, 5000), np = maybe(b, "np", 0, 100_000_000);
    if (np != null && np >= 20) need(med != null, "eAmount");
    if (np != null && np >= 20 && info.get("np") instanceof Number was && was.longValue() >= 20 && num(info, "med") != med) ch.add(List.of("chPay", now, num(info, "med"), med));
    if (Rules.yes(b, "pen") && !Boolean.TRUE.equals(info.get("pen"))) ch.add(List.of("chSanction", now));
    info.put("year", maybe(b, "year", 1800, Year.now().getValue())); info.put("med", med); info.put("np", np); info.put("nc", maybe(b, "nc", 0, 100_000_000)); info.put("prom", maybe(b, "prom", 0, 5000));
    info.put("fee", Rules.yes(b, "nofee") ? 0 : null); info.put("pen", Rules.yes(b, "pen")); for (var k : List.of("stream", "app", "chat")) info.put(k, b.get(k) instanceof Boolean v ? v : null); info.put("tools", String.join("", words(b, "tools", "[lce]")));
    var s = new LinkedHashMap<String, Object>(); if (SCORES.stream().anyMatch(k -> b.get(k) != null)) for (var k : SCORES) s.put(k, range(b, k, 0, 100)); info.put("s", s.isEmpty() ? null : s);       // 五项要么全填，要么全空
    try { if (fresh) db.run("INSERT INTO operators VALUES(?,?,?,?)", id, name, domain, db.write(info)); else db.run("UPDATE operators SET name=?, domain=?, info=? WHERE id=?", name, domain, db.write(info), id); }
    catch (DuplicateKeyException e) { throw new Fail("eTx", 409); }   // 域名已属于别的平台

    // 本国信息
    var allowed = (List<String>) db.read(db.one("SELECT info FROM countries WHERE code=?", x.page()).get("info")).get("prod");
    var prod = words(b, "prod", "[a-z]+"); need(!prod.isEmpty() && allowed.containsAll(prod), "eProd");
    Long max = maybe(b, "max", 0, 1_000_000_000_000L);
    if (max != null && m.get("max") instanceof Number was && was.longValue() != max) ch.add(List.of("chLimit", now, num(m, "max"), max));
    List<Long> bonus = null;
    if (b.get("bonus") != null) {
      need(b.get("bonus") instanceof List<?> z && z.size() == 5 && z.stream().allMatch(v -> v instanceof Number n && n.doubleValue() >= 0 && n.doubleValue() <= 1e12 && n.doubleValue() == Math.rint(n.doubleValue())), "eAmount");
      bonus = ((List<Number>) b.get("bonus")).stream().map(Number::longValue).toList(); need(bonus.getFirst() > 0, "eAmount");
      if (m.get("bonus") instanceof List<?> old && ((Number) old.get(1)).longValue() != bonus.get(1)) ch.add(List.of("chWager", now, old.get(1), bonus.get(1)));
    }
    boolean check = Rules.yes(b, "check") || l == null; if (check) ch.add(List.of("chLic", now));
    m.put("lic", lic); m.put("ent", ent); m.put("dom", dom); m.put("src", src); m.put("prod", prod); m.put("pays", words(b, "pays", "[a-z0-9]{2,20}")); m.put("langs", words(b, "langs", "[a-z]{2}")); m.put("curs", words(b, "curs", "[A-Z]{3}"));
    m.put("min", maybe(b, "min", 0, 1_000_000_000_000L)); m.put("max", max); m.put("vis", maybe(b, "vis", 0, 10_000_000_000L)); m.put("bonus", bonus); m.put("ch", ch.subList(Math.max(0, ch.size() - 30), ch.size()));
    if (l == null) db.run("INSERT INTO listings VALUES(?,?,true,?,?)", id, x.page(), now, db.write(m)); else db.run("UPDATE listings SET info=?, checked=? WHERE op=? AND code=?", db.write(m), check ? now : l.get("checked"), id, x.page());
    access.log(u.name(), (fresh ? "新增平台 " : "修改平台 ") + name + "，" + x.page() + (check ? "，已核验牌照" : ""));
    return Map.of("ok", 1, "id", id);
  }
}
