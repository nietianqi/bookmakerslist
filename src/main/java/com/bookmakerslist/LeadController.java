package com.bookmakerslist;

import static com.bookmakerslist.Fail.need;

import com.bookmakerslist.Access.Ctx;
import java.util.Map;
import java.util.Set;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** 平台方来信：订广告位、谈佣金合作、更正资料。不需要账号，管理员在「广告与佣金」里处理。 */
@RestController
public class LeadController {
  private static final long DAY = 86_400_000;
  private static final Set<String> KINDS = Set.of("ad", "aff", "fix", "other");
  private final Db db;
  private final Access access;

  LeadController(Db db, Access access) { this.db = db; this.access = access; }

  @PostMapping("/api/lead")
  @Transactional
  public Map<String, Object> send(Ctx x, @RequestBody Map<String, Object> b) {
    x.open(1); String kind = Rules.str(b, "kind", 5), company = Rules.str(b, "company", 120), site = Rules.str(b, "site", 200), email = Rules.str(b, "email", 200), body = Rules.str(b, "body", 3000);
    need(KINDS.contains(kind) && !company.isEmpty() && !body.isEmpty(), "required"); need(Rules.EMAIL.matcher(email).matches(), "eEmail"); need(!Rules.sensitive(body), "sensitive", 422);
    access.limit("lead:" + x.ip(), 5, DAY);
    db.run("INSERT INTO leads(kind,company,site,email,body,code,lang,at) VALUES(?,?,?,?,?,?,?,?)", kind, company, site, email, body, x.page(), x.lang(), access.now());
    return Access.ok();
  }

  /** 标记已处理，或直接删除。 */
  @PostMapping("/api/admin/lead")
  @Transactional
  public Map<String, Object> handle(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.admin(); long id = Rules.whole(b, "id"); String to = Rules.str(b, "do", 5); need(Set.of("done", "del").contains(to), "required");
    int n = to.equals("done") ? db.run("UPDATE leads SET done=? WHERE id=? AND done IS NULL", access.now(), id) : db.run("DELETE FROM leads WHERE id=?", id);
    need(n == 1, "eState", 409); access.log(u.name(), (to.equals("done") ? "处理来信 L" : "删除来信 L") + id);
    return Access.ok();
  }

  @Scheduled(initialDelay = 60_000, fixedDelay = 6 * 3_600_000)
  @Transactional
  public void purge() { db.run("DELETE FROM leads WHERE done<?", access.now() - 90 * DAY); }
}
