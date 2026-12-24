package com.bookmakerslist;

import static com.bookmakerslist.Fail.need;

import com.bookmakerslist.Access.Ctx;
import java.time.Duration;
import java.util.Locale;
import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** 注册、登录、退出、关注。数据库只存会话令牌的散列值。 */
@RestController
public class AccountController {
  private static final Duration LIFE = Duration.ofDays(30);
  private final Db db;
  private final Access access;
  private final App.Props props;
  private final PasswordEncoder passwords;
  private final String dummy;

  AccountController(Db db, Access access, App.Props props, PasswordEncoder passwords) { this.db = db; this.access = access; this.props = props; this.passwords = passwords; this.dummy = passwords.encode(Rules.token()); }

  private ResponseEntity<Map<String, Object>> cookie(String sid, Duration age) {
    var c = ResponseCookie.from("sid", sid).path("/").httpOnly(true).sameSite("Lax").secure(props.secureCookie()).maxAge(age).build();
    return ResponseEntity.ok().header("Set-Cookie", c.toString()).body(Access.ok());
  }
  private ResponseEntity<Map<String, Object>> start(long user) {
    String s = Rules.token();
    db.run("INSERT INTO sessions VALUES(?,?,?)", Rules.sha(s), user, access.now() + LIFE.toMillis());
    return cookie(s, LIFE);
  }

  // 不加事务：失败的尝试也要计入限流
  @PostMapping("/api/register")
  public ResponseEntity<Map<String, Object>> register(Ctx x, @RequestBody Map<String, Object> b) {
    x.open(1);
    String email = Rules.str(b, "email", 200).toLowerCase(Locale.ROOT), name = Rules.str(b, "name", 24), country = Rules.str(b, "country", 2);
    need(Rules.EMAIL.matcher(email).matches(), "eEmail");
    need(name.length() >= 2 && !Rules.RESERVED.matcher(name).find() && Rules.check(name, "").isEmpty(), "eName");
    need(b.get("password") instanceof String p && p.length() >= 10 && p.length() <= 200, "ePw");
    need(Rules.yes(b, "age"), "eAge");
    Integer lv = access.level(country); need(lv != null && lv >= 1, "eClosed", 403);
    access.limit("reg:" + x.ip(), 5, 3_600_000);
    try { return start(db.insert("INSERT INTO users(email,name,pw,country,at) VALUES(?,?,?,?,?)", email, name, passwords.encode((String) b.get("password")), country, access.now())); }
    catch (DuplicateKeyException e) { throw new Fail("eTaken", 409); }
  }

  @PostMapping("/api/login")
  public ResponseEntity<Map<String, Object>> login(Ctx x, @RequestBody Map<String, Object> b) {
    String email = Rules.str(b, "email", 200).toLowerCase(Locale.ROOT), pw = b.get("password") instanceof String p && p.length() <= 200 ? p : "";
    access.limit("login:" + x.ip(), 30, 900_000); access.limit("login:" + Rules.sha(email), 10, 900_000);
    var u = db.one("SELECT id, pw FROM users WHERE email=?", email);
    // 邮箱不存在时也做一次校验，避免用响应时间猜邮箱
    need(passwords.matches(pw, u == null ? dummy : (String) u.get("pw")) && u != null, "eLogin", 401);
    return start(Db.num(u, "id"));
  }

  @PostMapping("/api/logout")
  public ResponseEntity<Map<String, Object>> logout(Ctx x) {
    if (x.sid() != null) db.run("DELETE FROM sessions WHERE token=?", Rules.sha(x.sid()));
    return cookie("", Duration.ZERO);
  }

  @PostMapping("/api/follow")
  public Map<String, Object> follow(Ctx x, @RequestBody Map<String, Object> b) {
    var u = x.me(); x.open(2); String op = Rules.str(b, "op", 60); need(access.listed(op, x.page()), "eClosed", 403);
    if (db.run("DELETE FROM follows WHERE user_id=? AND op=?", u.id(), op) == 0) db.run("INSERT INTO follows VALUES(?,?) ON DUPLICATE KEY UPDATE op=op", u.id(), op);
    return Access.ok();
  }
}
