package com.bookmakerslist;

import com.bookmakerslist.Access.Ctx;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** 网页、robots.txt 和站点地图。网页内容一律按未登录访客生成，个人内容由前端随后加载。 */
@RestController
public class PageController {
  private static final Logger LOG = LoggerFactory.getLogger(PageController.class);
  private static final List<String> LANGS = List.of("en", "es", "fr", "zh");
  private static final MediaType HTML = MediaType.parseMediaType("text/html;charset=UTF-8"), XML = MediaType.parseMediaType("application/xml;charset=UTF-8");
  private final Ssr ssr;
  private final ViewController view;
  private final Access access;
  private final Db db;
  private final App.Props props;
  private final String base;
  private final boolean open;       // 配置了正式网址且不是演示环境，才允许搜索引擎收录

  PageController(Ssr ssr, ViewController view, Access access, Db db, App.Props props) {
    this.ssr = ssr; this.view = view; this.access = access; this.db = db; this.props = props;
    base = props.baseUrl() == null ? "" : props.baseUrl().strip().replaceAll("/+$", ""); open = !base.isEmpty() && !props.demo();
    if (!base.isEmpty() && !base.matches("https?://[\\w.-]+(:\\d+)?")) throw new IllegalArgumentException("BASE_URL 要写成 https://你的域名，不带路径");
  }

  @EventListener(ApplicationReadyEvent.class)
  void warm(ApplicationReadyEvent e) { if (e.getArgs().length > 0 && !e.getArgs()[0].startsWith("--")) return;   // 一次性命令不需要预热
    Thread.ofVirtual().start(() -> { try { for (var l : LANGS) for (var c : List.of("XX", "GB")) render("/" + l + "/" + cc(c), access.guest(c, c, l, false)); } catch (RuntimeException x) { LOG.error("页面预热失败", x); } }); }

  private static String cc(String code) { return code.equals("XX") ? "intl" : code.toLowerCase(Locale.ROOT); }

  /** 首页按访客上次手动选的语言、浏览器语言和访问地转到对应版本。带语言的网址不自动跳转，由前端提示切换，否则搜索引擎抓不到其他语言。 */
  @GetMapping("/")
  public ResponseEntity<Void> root(HttpServletRequest q) { return ResponseEntity.status(302).header("Vary", "Accept-Language, Cookie").header("Cache-Control", "no-store").location(URI.create("/" + lang(q) + "/" + cc(access.context(q).here()))).build(); }
  private static String lang(HttpServletRequest q) {
    if (q.getCookies() != null) for (var c : q.getCookies()) if (c.getName().equals("lang") && LANGS.contains(c.getValue())) return c.getValue();
    if (q.getHeader("Accept-Language") != null) for (var l : java.util.Collections.list(q.getLocales())) if (LANGS.contains(l.getLanguage())) return l.getLanguage();
    return "en";
  }

  @GetMapping({"/{lang:zh|en|es|fr}", "/{lang:zh|en|es|fr}/**"})
  public ResponseEntity<String> page(@PathVariable String lang, HttpServletRequest q) {
    String path = q.getRequestURI(); var part = path.split("/", 4); String here = access.context(q).here();
    if (part.length < 3 || part[2].isEmpty()) return ResponseEntity.status(302).location(URI.create("/" + lang + "/" + cc(here))).build();
    String code = part[2].equals("intl") ? "XX" : part[2].toUpperCase(Locale.ROOT); boolean known = !part[2].equals("xx") && part[2].equals(part[2].toLowerCase(Locale.ROOT)) && access.level(code) != null && path.length() < 300;
    Ctx x = access.context(q, known ? code : here, lang);
    Ssr.Page p; String key = path + "|" + x.lv() + "|" + x.page();
    try { p = known ? ssr.cached(key, () -> render(path, x)) : render("/" + lang + "/" + cc(here) + "/404", x); }
    catch (RuntimeException e) { LOG.error("页面渲染失败：{}", path, e); return ResponseEntity.status(500).contentType(HTML).header("X-Robots-Tag", "noindex").body(ssr.fill(Map.of("lang", lang, "head", "<title>BookmakersList</title>"))); }
    if (p.location() != null) return ResponseEntity.status(301).location(URI.create(p.location())).build();
    var r = ResponseEntity.status(p.status()).contentType(HTML); if (!p.index()) r.header("X-Robots-Tag", "noindex, follow"); return r.body(p.html());
  }

  private String input(String path, Ctx x) { return db.write(Map.of("path", path, "base", base, "index", open, "data", view.bootstrap(x.anonymous()))); }
  private Ssr.Page render(String path, Ctx x) {
    var r = db.read(ssr.call("ssrPage", input(path, x))); int status = ((Number) r.get("status")).intValue();
    return status == 301 ? new Ssr.Page(301, (String) r.get("location"), false, null) : new Ssr.Page(status, null, Boolean.TRUE.equals(r.get("index")), ssr.fill(r));
  }

  @GetMapping(value = "/robots.txt", produces = "text/plain;charset=UTF-8")
  public String robots() { return open ? "User-agent: *\nDisallow: /api/\nDisallow: /go/\n\nSitemap: " + base + "/sitemap.xml\n" : "User-agent: *\nDisallow: /\n"; }

  /** 站点地图只列出海外爬虫（按 XX 国家访问）也能看到的页面，否则爬虫会得到 403。 */
  @SuppressWarnings("unchecked")
  private List<List<Object>> urls(String lang, String code) {
    var x = access.guest("XX", code, lang, false); if (!open || x.lv() < 1) return List.of();
    return ssr.cached("map|" + lang + "|" + code + "|" + x.lv(), () -> (List<List<Object>>) db.read("{\"u\":" + ssr.call("ssrMap", input("/" + lang + "/" + cc(code), x)) + "}").get("u"));
  }
  @GetMapping("/sitemap.xml")
  public ResponseEntity<String> sitemap() {
    var out = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<sitemapindex xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n");
    for (var c : db.all("SELECT code FROM countries WHERE lv>0 ORDER BY pos")) for (var l : LANGS) { String code = (String) c.get("code"); if (!urls(l, code).isEmpty()) out.append("<sitemap><loc>").append(base).append("/sitemap-").append(l).append('-').append(cc(code)).append(".xml</loc></sitemap>\n"); }
    return ResponseEntity.ok().contentType(XML).body(out + "</sitemapindex>\n");
  }
  @GetMapping("/sitemap-{lang:zh|en|es|fr}-{cc:intl|[a-z]{2}}.xml")
  public ResponseEntity<String> sitemap(@PathVariable String lang, @PathVariable String cc) {
    String code = cc.equals("intl") ? "XX" : cc.toUpperCase(Locale.ROOT); var list = access.level(code) == null ? new ArrayList<List<Object>>() : urls(lang, code);
    if (list.isEmpty()) return ResponseEntity.notFound().build();
    var out = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n");
    for (var u : list) { long at = ((Number) u.get(1)).longValue(); out.append("<url><loc>").append(u.get(0)).append("</loc>").append(at > 0 ? "<lastmod>" + Instant.ofEpochMilli(at).toString().substring(0, 10) + "</lastmod>" : "").append("</url>\n"); }
    return ResponseEntity.ok().contentType(XML).body(out + "</urlset>\n");
  }
}
