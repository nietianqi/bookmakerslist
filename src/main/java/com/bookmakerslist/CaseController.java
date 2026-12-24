package com.bookmakerslist;

import static com.bookmakerslist.Db.num;
import static com.bookmakerslist.Fail.need;

import com.bookmakerslist.Access.Ctx;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** 投诉。状态：0 待初审，1 等待平台，2 等待用户，3 已解决，4 未解决，5 平台未回应。 */
@RestController
public class CaseController {
  private static final long HOUR = 3_600_000, ROUND = 96 * HOUR;
  private static final Set<String> TYPES = Set.of("tyDelay", "tyKyc", "tyTerms", "tyExcl");
  private static final List<String> NAMES = List.of("待初审", "等待平台", "等待用户", "已解决", "未解决", "平台未回应");
  private static final Map<Integer, Set<Integer>> FLOW = Map.of(0, Set.of(1, 4), 1, Set.of(2, 5), 2, Set.of(1, 3, 4));
  private static final Map<Integer, List<String>> EVENTS = Map.of(1, List.of("evAcc", "evSent"), 2, List.of("evRep"), 3, List.of("evRes"), 4, List.of("evUn"), 5, List.of("evNo"));
  private final Db db;
  private final Access access;

  CaseController(Db db, Access access) { this.db = db; this.access = access; }

  private void event(long id, String kind) { db.run("INSERT INTO case_events(case_id,kind,at) VALUES(?,?,?)", id, kind, access.now()); }

  private void move(long id, int to, String who) {
    var c = db.one("SELECT st FROM cases WHERE id=? FOR UPDATE", id); need(c != null, "notFound", 404);
    int from = (Integer) c.get("st");
    need(FLOW.getOrDefault(from, Set.of()).contains(to), "eState", 409);
    db.run("UPDATE cases SET st=? WHERE id=?", to, id);
    for (var k : from == 2 && to == 1 ? List.of("evSent") : EVENTS.get(to)) event(id, k);
    access.log(who, "C" + id + " 更新为「" + NAMES.get(to) + "」");
  }

  @PostMapping("/api/complaint")
  @Transactional
  public Map<String, Object> file(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.me(); x.open(2); String op = Rules.str(b, "op", 60), type = Rules.str(b, "type", 20);
    need(access.listed(op, x.page()), "eClosed", 403);
    need(Rules.yes(b, "q1") && Rules.yes(b, "q2") && Rules.yes(b, "q3"), "needAll"); need(TYPES.contains(type), "required");
    String story = Rules.str(b, "story", 5000), want = Rules.str(b, "want", 500);
    long amount = b.get("amount") == null ? 0 : Rules.whole(b, "amount");
    need(!story.isEmpty() && !want.isEmpty(), "required"); need(amount >= 0 && amount <= 1_000_000_000_000L, "eAmount");
    need(!Rules.sensitive(story) && !Rules.sensitive(want), "sensitive", 422);
    access.limit("case:" + u.id(), 5, 24 * HOUR);
    long id;
    try { id = db.insert("INSERT INTO cases(user_id,op,code,type,amount,story,want,pub) VALUES(?,?,?,?,?,?,?,?)", u.id(), op, x.page(), type, amount, story, want, Rules.yes(b, "pub")); }
    catch (DuplicateKeyException e) { throw new Fail("eDup", 409); }
    event(id, "evSub");
    return Map.of("ok", 1, "id", "C" + id);
  }

  /** 用户对自己投诉的操作：公开或撤回摘要、确认结果。 */
  @PostMapping("/api/mycase")
  @Transactional
  public Map<String, Object> mine(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.me(); String ref = Rules.str(b, "id", 20), what = Rules.str(b, "do", 10);
    need(ref.matches("C\\d{1,15}"), "notFound", 404); long id = Long.parseLong(ref.substring(1));
    var c = db.one("SELECT st FROM cases WHERE id=? AND user_id=? FOR UPDATE", id, u.id()); need(c != null, "notFound", 404);
    if (what.equals("pub")) db.run("UPDATE cases SET pub=NOT pub WHERE id=?", id);
    else { need((Integer) c.get("st") == 2 && (what.equals("yes") || what.equals("no")), "eState", 409); move(id, what.equals("yes") ? 3 : 4, u.name()); }
    return Access.ok();
  }

  @PostMapping("/api/admin/case")
  @Transactional
  public Map<String, Object> work(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.team(); move(Rules.whole(b, "id"), (int) Rules.whole(b, "st"), u.name()); return Access.ok();
  }

  /** 平台超过 96 小时先提醒，再超时记为未回应；顺带清理过期会话和限流计数。 */
  @Scheduled(initialDelay = 10_000, fixedDelay = 600_000)
  @Transactional
  public void sweep() {
    for (var c : db.all("SELECT id FROM cases WHERE st=1 ORDER BY id FOR UPDATE")) {
      long id = num(c, "id"); var last = db.one("SELECT kind, at FROM case_events WHERE case_id=? ORDER BY at DESC, id DESC LIMIT 1", id);
      if (last == null || access.now() - num(last, "at") < ROUND) continue;
      if (last.get("kind").equals("evRem")) move(id, 5, "系统"); else event(id, "evRem");
    }
    db.run("DELETE FROM sessions WHERE expires<?", access.now());
    db.run("DELETE FROM hits WHERE expires<?", access.now());
  }
}
