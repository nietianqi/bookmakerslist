package com.bookmakerslist;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** 写入虚构的平台、投诉和帖子，只用于演示和测试。 */
@Component
@SuppressWarnings("unchecked")
public class Demo {
  private final Db db;
  private final Access access;

  Demo(Db db, Access access) { this.db = db; this.access = access; }

  private long ago(Object days) { return access.now() - Math.round(((Number) days).doubleValue() * 86_400_000); }
  private static List<Map<String, Object>> list(Map<String, Object> m, String k) { return (List<Map<String, Object>>) m.get(k); }

  @Transactional
  public boolean seed() throws IOException {
    if (db.has("SELECT 1 FROM operators LIMIT 1")) return false;
    Map<String, Object> d; try (var in = new ClassPathResource("demo/demo.json").getInputStream()) { d = db.read(new String(in.readAllBytes(), "UTF-8")); }
    ((Map<String, Object>) d.get("levels")).forEach((c, lv) -> db.run("UPDATE countries SET lv=? WHERE code=?", lv, c));
    for (var o : list(d, "operators")) {
      var info = (Map<String, Object>) o.get("info");
      info.put("ch", ((List<List<Object>>) o.get("changes")).stream().map(c -> { var n = new ArrayList<>(c); n.set(1, ago(c.get(1))); return n; }).toList());
      db.run("INSERT INTO operators VALUES(?,?,?,?)", o.get("id"), o.get("name"), o.get("domain"), db.write(info));
      for (var l : list(o, "listings")) db.run("INSERT INTO listings VALUES(?,?,true,?,?)", o.get("id"), l.get("code"), ago(l.get("checked")), db.write(l.get("info")));
    }
    business(d);
    for (var f : (List<String>) d.get("fakes")) db.run("INSERT INTO fakes VALUES(?)", f);
    for (var c : list(d, "corrections")) db.run("INSERT INTO corrections(at,code,info) VALUES(?,?,?)", ago(c.get("days")), c.get("code"), db.write(c.get("info")));
    for (var c : list(d, "cases")) {
      db.run("INSERT INTO cases(id,op,code,type,amount,pub,st) VALUES(?,?,?,?,?,true,?)", c.get("id"), c.get("op"), c.get("code"), c.get("type"), c.get("amount"), c.get("st"));
      for (var e : (List<List<Object>>) c.get("events")) db.run("INSERT INTO case_events(case_id,kind,at) VALUES(?,?,?)", c.get("id"), e.get(0), ago(e.get(1)));
    }
    for (var t : list(d, "threads")) {
      var posts = (List<List<Object>>) t.get("posts");
      long id = db.insert("INSERT INTO threads(lang,board,op,title,at) VALUES(?,?,?,?,?)", t.get("lang"), t.get("board"), t.get("op"), t.get("title"), ago(posts.getFirst().get(2)));
      for (int i = 0; i < posts.size(); i++) { var p = posts.get(i); db.run("INSERT INTO posts(thread,by_name,by_role,body,st,at) VALUES(?,?,?,?,'ok',?)", id, p.get(0), p.get(1), p.get(3), ago(p.get(2)) + i * 1_800_000L); }
    }
    return true;
  }

  /** 评分、合作、广告，以及最近 40 天的点击和佣金。随机数固定，每次结果相同。 */
  private void business(Map<String, Object> d) {
    var rnd = new Random(7); String sql = "INSERT INTO ratings(by_name,op,code,lang,stars,s1,s2,s3,s4,s5,body,st,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,'ok',?)";
    for (var r : list(d, "reviews")) db.run(sql, r.get("by"), r.get("op"), r.get("code"), r.get("lang"), r.get("stars"), null, null, null, null, null, r.get("body"), ago(r.get("days")));
    for (var o : list(d, "operators")) {
      var spec = (List<Number>) o.get("ratings"); double avg = spec.get(1).doubleValue(); var code = list(o, "listings").getFirst().get("code");
      long have = list(d, "reviews").stream().filter(r -> r.get("op").equals(o.get("id"))).count();
      for (long i = have; i < spec.get(0).intValue(); i++) {
        var s = new Object[6]; for (int k = 0; k < 6; k++) s[k] = (int) Math.max(1, Math.min(5, Math.round(avg + rnd.nextGaussian() * 1.1)));
        db.run(sql, "", o.get("id"), code, "en", s[0], s[1], s[2], s[3], s[4], s[5], "", ago(rnd.nextInt(300) + 1));
      }
      for (var l : list(o, "listings")) if (l.get("deal") instanceof List<?> t) {
        String op = (String) o.get("id"), c = (String) l.get("code"), cur = (String) ((Map<String, Object>) db.read(db.one("SELECT info FROM countries WHERE code=?", c).get("info"))).get("cur");
        db.run("INSERT INTO deals VALUES(?,?,?,?,?,?,?,true,?)", op, c, "https://track." + o.get("domain") + "/?ref=bookmakerslist&subid={click}", t.get(0), t.get(1), t.get(2), cur, Rules.token(32));
        for (int day = 40; day > 0; day--) for (int k = rnd.nextInt(6); k > 0; k--) {
          String id = Rules.token(16); long at = ago(day - rnd.nextDouble()); String[] src = {"list", "home", "op", "ad"};
          db.run("INSERT INTO clicks VALUES(?,?,?,?,?,null,?,true)", id, at, op, c, src[rnd.nextInt(4)], rnd.nextInt(5) == 0);
          if (rnd.nextInt(5) > 0) continue;
          String st = day > 30 ? "paid" : day > 15 ? "ok" : "wait"; paid(id, op, c, "reg", id, 0, t.get(0), cur, st, at + 600_000);
          if (rnd.nextInt(2) == 0) { paid(id, op, c, "ftd", id, 0, t.get(1), cur, st, at + 1_200_000); double net = Math.round((rnd.nextDouble() * 220 - 40) * 100) / 100.0; if (((Number) t.get(2)).intValue() > 0) paid(id, op, c, "rev", "NET-" + id.substring(0, 6), net, net * ((Number) t.get(2)).doubleValue() / 100, cur, st, at + 1_800_000); }
        }
      }
    }
    for (var a : (List<List<Object>>) d.get("ads")) {
      long from = ago(a.get(3)) / 86_400_000 * 86_400_000; boolean on = Boolean.TRUE.equals(a.get(7)) && from < access.now(); int views = on ? 900 + rnd.nextInt(2600) : 0;
      db.run("INSERT INTO ads(op,code,slot,starts,ends,fee,cur,paid,note,views,clicks) VALUES(?,?,?,?,?,?,?,?,?,?,?)", a.get(0), a.get(1), a.get(2), from, from + ((Number) a.get(4)).longValue() * 86_400_000, a.get(5), a.get(6), a.get(7), a.get(8), views, views / (18 + rnd.nextInt(14)));
    }
  }
  private void paid(String click, String op, String code, String event, String tx, double amount, Object commission, String cur, String st, long at) {
    db.run("INSERT INTO conversions(click,op,code,event,tx,amount,commission,cur,st,at) VALUES(?,?,?,?,?,?,ROUND(?,2),?,?,?)", click, op, code, event, tx, amount, commission, cur, st, Math.min(at, access.now()));
  }
}
