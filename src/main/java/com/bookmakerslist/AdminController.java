package com.bookmakerslist;

import static com.bookmakerslist.Db.num;
import static com.bookmakerslist.Fail.need;

import com.bookmakerslist.Access.Ctx;
import java.util.Map;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** 国家开关和牌照状态。降级一人立即生效，升级要另一位管理员批准。 */
@RestController
public class AdminController {
  private final Db db;
  private final Access access;

  AdminController(Db db, Access access) { this.db = db; this.access = access; }

  // 级别相关的写操作排队执行，避免紧急降级和批准升级互相穿插
  private void lock() { db.all("SELECT code FROM countries ORDER BY code FOR UPDATE"); }

  @PostMapping("/api/admin/level")
  @Transactional
  public Map<String, Object> level(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.admin(); lock();
    String code = Rules.str(b, "code", 2); Integer was = access.level(code); long to = Rules.whole(b, "lv");
    need(was != null && to >= 0 && to <= 3, "required");
    db.run("DELETE FROM level_requests WHERE code=?", code);
    if (to < was) { db.run("UPDATE countries SET lv=? WHERE code=?", to, code); access.log(u.name(), access.nameOf(code) + " 降为 L" + to + "，立即生效"); }
    else if (to > was) { db.run("INSERT INTO level_requests VALUES(?,?,?,?)", code, to, u.id(), access.now()); access.log(u.name(), "申请将 " + access.nameOf(code) + " 升为 L" + to); }
    return Access.ok();
  }

  @PostMapping("/api/admin/approve")
  @Transactional
  public Map<String, Object> approve(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.admin(); lock();
    String code = Rules.str(b, "code", 2); boolean yes = Rules.yes(b, "yes");
    var r = db.one("SELECT * FROM level_requests WHERE code=?", code); need(r != null, "notFound", 404);
    need(!yes || num(r, "by_user") != u.id(), "eTwo", 403);
    if (yes) db.run("UPDATE countries SET lv=? WHERE code=?", r.get("lv"), code);
    db.run("DELETE FROM level_requests WHERE code=?", code);
    access.log(u.name(), yes ? "批准 " + access.nameOf(code) + " 升为 L" + r.get("lv") : "撤销 " + access.nameOf(code) + " 的升级申请");
    return Access.ok();
  }

  @PostMapping("/api/admin/kill")
  @Transactional
  public Map<String, Object> kill(Ctx x) {
    var u = x.admin(); lock();
    int n = db.run("UPDATE countries SET lv=1 WHERE lv>1"); db.run("DELETE FROM level_requests");
    access.log(u.name(), "紧急降级：" + n + " 个国家降为 L1");
    return Map.of("ok", 1, "n", n);
  }

  @PostMapping("/api/admin/licence")
  @Transactional
  public Map<String, Object> licence(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.admin(); String op = Rules.str(b, "op", 60);
    var r = db.one("SELECT l.valid, o.name FROM listings l JOIN operators o ON o.id=l.op WHERE l.op=? AND l.code=? FOR UPDATE", op, x.page()); need(r != null, "notFound", 404);
    boolean valid = !Boolean.TRUE.equals(r.get("valid"));
    db.run("UPDATE listings SET valid=? WHERE op=? AND code=?", valid, op, x.page());
    access.log(u.name(), r.get("name") + " 在" + access.nameOf(x.page()) + "的牌照标记为" + (valid ? "有效，已恢复" : "失效，已下架"));
    return Access.ok();
  }
}
