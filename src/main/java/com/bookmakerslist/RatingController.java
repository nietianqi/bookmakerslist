package com.bookmakerslist;

import static com.bookmakerslist.Db.num;
import static com.bookmakerslist.Fail.need;

import com.bookmakerslist.Access.Ctx;
import java.util.List;
import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** 用户评分：1 到 5 星，每人每个平台一份，180 天后可以重评。满 10 份才显示平均分。 */
@RestController
public class RatingController {
  static final int MIN = 10;
  private static final long AGAIN = 180L * 86_400_000;
  private static final List<String> PARTS = List.of("s1", "s2", "s3", "s4", "s5");
  private final Db db;
  private final Access access;

  RatingController(Db db, Access access) { this.db = db; this.access = access; }

  @PostMapping("/api/rate")
  @Transactional
  public Map<String, Object> rate(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.me(); String op = Rules.str(b, "op", 60), body = Rules.str(b, "body", 1500); long stars = Rules.whole(b, "stars");
    need(x.boards().contains("bRate") && access.listed(op, x.page()), "eClosed", 403);   // 与「平台评价」板块同一规则
    need(stars >= 1 && stars <= 5, "eStars"); need(!Rules.sensitive(body), "sensitive", 422);
    String why = Rules.check(body, "bRate"); need(why.isEmpty(), why, 422);
    access.limit("rate:" + u.id(), 20, 86_400_000);
    var old = db.one("SELECT id, st, at FROM ratings WHERE user_id=? AND op=? FOR UPDATE", u.id(), op);
    need(old == null || old.get("st").equals("no") || access.now() - num(old, "at") >= AGAIN, "eRated", 409);
    String st = u.staff() || u.role().equals("trusted") ? "ok" : "wait";
    var s = PARTS.stream().map(k -> { long v = b.get(k) == null ? 0 : Rules.whole(b, k); need(v >= 0 && v <= 5, "eStars"); return v == 0 ? null : (Object) v; }).toArray();
    if (old != null) db.run("DELETE FROM ratings WHERE id=?", old.get("id"));
    try { db.run("INSERT INTO ratings(user_id,op,code,lang,stars,s1,s2,s3,s4,s5,body,st,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", u.id(), op, x.page(), x.lang(), stars, s[0], s[1], s[2], s[3], s[4], body, st, access.now()); }
    catch (DuplicateKeyException e) { throw new Fail("eRated", 409); }
    return Map.of("ok", 1, "st", st);
  }

  @PostMapping("/api/admin/rate")
  @Transactional
  public Map<String, Object> moderate(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.team(); long id = Rules.whole(b, "id"); boolean ok = Rules.yes(b, "ok");
    need(db.run("UPDATE ratings SET st=? WHERE id=? AND st='wait' AND user_id<>?", ok ? "ok" : "no", id, u.id()) == 1, "eState", 409);
    access.log(u.name(), (ok ? "通过" : "拒绝") + "用户评分 " + id);
    return Access.ok();
  }
}
