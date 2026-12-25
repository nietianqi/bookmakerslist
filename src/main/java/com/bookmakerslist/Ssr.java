package com.bookmakerslist;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import org.graalvm.polyglot.Context;
import org.graalvm.polyglot.Engine;
import org.graalvm.polyglot.Source;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

/** 在 JVM 里运行前端的页面模板，输出完整 HTML。脚本没有任何宿主权限，只收发 JSON 文本。 */
@Component
public class Ssr implements DisposableBean {
  public record Page(int status, String location, boolean index, String html) {}
  private record Cached(Object value, long until) {}
  private static final int MAX = 3000, KEEP_MS = 60_000;

  final String version;
  private final String shell;
  private final Source[] scripts;
  private final Engine engine = Engine.newBuilder("js").option("engine.WarnInterpreterOnly", "false").build();
  private final ArrayBlockingQueue<Context[]> pool;       // 每个 Context 同时只能给一个线程用
  private final ConcurrentHashMap<String, Cached> cache = new ConcurrentHashMap<>();
  private volatile long edition = 0;

  Ssr() throws IOException {
    shell = text("page.html"); String i18n = text("static/i18n.js"), seo = text("static/seo.js"), calc = text("static/calc.js"), content = text("static/content.js"), app = text("static/app.js");
    scripts = new Source[] {Source.create("js", i18n), Source.create("js", seo), Source.create("js", calc), Source.create("js", content), Source.create("js", app)};
    version = Rules.sha(i18n + seo + calc + content + app + text("static/style.css")).substring(0, 10);
    int n = Math.max(2, Math.min(4, Runtime.getRuntime().availableProcessors() / 2)); pool = new ArrayBlockingQueue<>(n); for (int i = 0; i < n; i++) pool.add(new Context[1]);
  }
  private static String text(String path) throws IOException { try (var in = new ClassPathResource(path).getInputStream()) { return new String(in.readAllBytes(), StandardCharsets.UTF_8); } }

  String call(String fn, String json) {
    Context[] slot; try { slot = pool.take(); } catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new IllegalStateException(e); }
    try {
      if (slot[0] == null) { var c = Context.newBuilder("js").engine(engine).build(); for (var s : scripts) c.eval(s); slot[0] = c; }
      return slot[0].getBindings("js").getMember(fn).execute(json).asString();
    } catch (RuntimeException e) { if (slot[0] != null) { slot[0].close(true); slot[0] = null; } throw e; }
    finally { pool.add(slot); }
  }

  /** 把各部分填进页面外壳。先切开模板再拼接，内容里出现同样的记号也不会被替换。 */
  String fill(Map<String, Object> parts) {
    var out = new StringBuilder(); int at = 0;
    for (int i; (i = shell.indexOf("{{", at)) >= 0; ) { int j = shell.indexOf("}}", i); String k = shell.substring(i + 2, j); out.append(shell, at, i).append(k.equals("v") ? version : parts.getOrDefault(k, "")); at = j + 2; }
    return out.append(shell, at, shell.length()).toString();
  }

  /** 缓存一分钟；任何写操作都会让全部缓存失效。 */
  @SuppressWarnings("unchecked")
  <T> T cached(String key, Supplier<T> make) {
    long now = System.currentTimeMillis(), e = edition; var c = cache.get(key); if (c != null && c.until > now) return (T) c.value;
    T v = make.get(); if (cache.size() >= MAX) cache.clear(); if (e == edition) cache.put(key, new Cached(v, now + KEEP_MS)); return v;
  }
  void clear() { edition++; cache.clear(); }

  @Override public void destroy() { engine.close(true); }
}
