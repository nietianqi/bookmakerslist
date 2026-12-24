package com.bookmakerslist;

import static com.bookmakerslist.Db.num;
import static com.bookmakerslist.Fail.need;

import com.bookmakerslist.Access.Ctx;
import java.util.Map;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** 发主题、回复和审核。 */
@RestController
public class ForumController {
  private final Db db;
  private final Access access;

  ForumController(Db db, Access access) { this.db = db; this.access = access; }

  @PostMapping("/api/post")
  @Transactional
  public Map<String, Object> post(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.me(); x.open(1);
    var boards = x.boards();
    String body = Rules.str(b, "body", 5000), title = "", op = null, board;
    Long thread = null;
    if (b.get("thread") != null) {
      long id; try { id = Long.parseLong(String.valueOf(b.get("thread"))); } catch (NumberFormatException e) { throw new Fail("notFound", 404); }
      var t = db.one("SELECT t.*, (SELECT st FROM posts WHERE thread=t.id ORDER BY at, id LIMIT 1) AS first FROM threads t WHERE t.id=?", id);
      need(t != null && t.get("lang").equals(x.lang()) && boards.contains((String) t.get("board")) && "ok".equals(t.get("first")) && (t.get("op") == null || (x.lv() >= 2 && access.listed((String) t.get("op"), x.page()))), "notFound", 404);
      thread = id; board = (String) t.get("board");
    } else {
      title = Rules.str(b, "title", 120); board = Rules.str(b, "board", 20);
      need(boards.contains(board), "eClosed", 403); need(!title.isEmpty(), "required");
      if (board.equals("bRate")) { op = Rules.str(b, "op", 60); need(access.listed(op, x.page()), "required"); }
    }
    need(!body.isEmpty(), "required");
    String why = Rules.check(title + " " + body, board); need(why.isEmpty() || u.staff(), why, 422);
    access.limit("post:" + u.id(), 20, 3_600_000);
    // 中文区只有可信成员免审，其他语言通过三条后免审
    boolean free = u.staff() || u.role().equals("trusted") || (!x.lang().equals("zh") && num(db.one("SELECT count(*) AS n FROM posts WHERE user_id=? AND st='ok'", u.id()), "n") >= 3);
    String st = free ? "ok" : "wait";
    if (thread == null) thread = db.insert("INSERT INTO threads(lang,board,op,title,at) VALUES(?,?,?,?,?)", x.lang(), board, op, title, access.now());
    db.run("INSERT INTO posts(thread,user_id,body,st,at) VALUES(?,?,?,?,?)", thread, u.id(), body, st, access.now());
    return Map.of("ok", 1, "thread", thread, "st", st);
  }

  @PostMapping("/api/admin/moderate")
  @Transactional
  public Map<String, Object> moderate(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.team(); boolean ok = Rules.yes(b, "ok"); long id = Rules.whole(b, "id");
    need(db.run("UPDATE posts SET st=? WHERE id=? AND st='wait'", ok ? "ok" : "no", id) == 1, "eState", 409);
    access.log(u.name(), (ok ? "通过" : "拒绝") + "帖子 " + id);
    return Access.ok();
  }
}
