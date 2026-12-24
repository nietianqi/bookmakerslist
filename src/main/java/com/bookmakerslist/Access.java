package com.bookmakerslist;

import static com.bookmakerslist.Db.num;
import static com.bookmakerslist.Fail.need;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;

/** 国家级别、登录身份和限流。所有接口都先经过这里得到 Ctx。 */
@Component
public class Access {
  public record User(long id, String name, String country, String role) {
    boolean staff() { return role.equals("mod") || role.equals("admin"); }
  }
  /** here 访问地，page 页面选择的国家，lv 生效级别，sim 是否可以用选择器代替访问地。 */
  public record Ctx(User user, String here, String page, String lang, boolean sim, int lv, String ip, String sid) {
    User me() { need(user != null, "needSign", 401); return user; }
    User team() { need(me().staff(), "eDenied", 403); return user; }
    User admin() { need(me().role().equals("admin"), "eDenied", 403); return user; }
    /** 同一级别的未登录访客，用来生成可缓存的网页。 */
    Ctx anonymous() { return new Ctx(null, here, page, lang, sim, lv, "", null); }
    long uid() { return user == null ? -1 : user.id(); }
    void open(int level) { need(lv >= level, "eClosed", 403); }
    /** 平台评价只在 L2 以上开放，中文区不设。 */
    List<String> boards() {
      if (lv < 1) return List.of();
      var b = new ArrayList<>(List.of("bHelp", "bPolicy", "bSafe", "bSite"));
      if (lv >= 2 && !lang.equals("zh")) b.addFirst("bRate");
      return b;
    }
  }
  private static final Set<String> LANGS = Set.of("zh", "en", "es", "fr");

  private final Db db;
  private final Geo geo;
  private final App.Props props;
  private final Clock clock;

  Access(Db db, Geo geo, App.Props props, Clock clock) { this.db = db; this.geo = geo; this.props = props; this.clock = clock; }

  public long now() { return clock.millis(); }
  public Integer level(String code) { var r = code == null ? null : db.one("SELECT lv FROM countries WHERE code=?", code); return r == null ? null : (Integer) r.get("lv"); }
  public boolean listed(String op, String code) { return db.has("SELECT 1 FROM listings WHERE op=? AND code=? AND valid", op, code); }
  public String nameOf(String code) { return (String) db.one("SELECT info->>'$.n.zh' AS n FROM countries WHERE code=?", code).get("n"); }
  public void log(String who, String msg) { db.run("INSERT INTO audit(at,who,msg) VALUES(?,?,?)", now(), who, msg); }

  /** 计一次数，返回这是不是本时段的第一次。 */
  public boolean first(String key, long windowMs) { return db.run("INSERT INTO hits VALUES(?,?,1) ON DUPLICATE KEY UPDATE n=n+1", key, (now() / windowMs + 1) * windowMs) == 1; }

  public void limit(String key, int max, long windowMs) {
    first(key, windowMs); long expires = (now() / windowMs + 1) * windowMs;
    need(num(db.one("SELECT n FROM hits WHERE k=? AND expires=?", key, expires), "n") <= max, "eMany", 429);
  }

  /** 访问地、账户国家、页面国家取最严。工作人员和演示模式用选择器代替访问地。 */
  public Ctx context(HttpServletRequest r) { return context(r, r.getParameter("c"), r.getParameter("lang")); }
  /** 直接指定访问地和页面国家的访客，用于站点地图。 */
  Ctx guest(String here, String page, String lang, boolean sim) { return new Ctx(null, here, page, lang, sim, sim ? level(page) : Math.min(level(page), level(here)), "", null); }
  Ctx context(HttpServletRequest r, String code, String lang) {
    String sid = null;
    if (r.getCookies() != null) for (Cookie c : r.getCookies()) if (c.getName().equals("sid") && !c.getValue().isEmpty()) sid = c.getValue();
    var u = sid == null ? null : db.one("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?", Rules.sha(sid), now());
    var user = u == null ? null : new User(num(u, "id"), (String) u.get("name"), (String) u.get("country"), (String) u.get("role"));
    String visit = geo.country(r), here = level(visit) != null ? visit : props.demo() ? "GB" : "XX";
    String c = clean(code), page = level(c) != null ? c : here;
    boolean staff = user != null && user.staff(), sim = props.demo() || staff;
    int lv = level(page);
    if (!sim) lv = Math.min(lv, level(here));
    if (user != null && !staff) lv = Math.min(lv, level(user.country()));
    return new Ctx(user, here, page, lang != null && LANGS.contains(lang) ? lang : "en", sim, lv, geo.ip(r), sid);
  }
  private static String clean(String s) { return s != null && s.matches("[A-Z]{2}") ? s : null; }

  public static Map<String, Object> ok() { return Map.of("ok", 1); }
}
