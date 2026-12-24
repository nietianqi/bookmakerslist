package com.bookmakerslist;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;

/** 判断访客 IP 和所在国家：优先用反向代理写入的请求头，其次查本地 IP 国家表。 */
@Component
public class Geo {
  private record Ip(long hi, long lo) implements Comparable<Ip> {
    public int compareTo(Ip o) { int c = Long.compareUnsigned(hi, o.hi); return c != 0 ? c : Long.compareUnsigned(lo, o.lo); }
  }
  private record Range(Ip from, Ip to, String code) {}

  private final App.Props props;
  private final List<Range> table = new ArrayList<>();

  Geo(App.Props props) throws IOException {
    this.props = props;
    if (props.geoCsv() == null || props.geoCsv().isBlank()) return;
    try (var lines = Files.lines(Path.of(props.geoCsv()))) {
      lines.forEach(line -> {
        var f = line.replace("\"", "").strip().split(",");
        if (f.length < 3 || !f[2].matches("[A-Z]{2}")) return;
        Ip a = parse(f[0]), b = parse(f[1]);
        if (a != null && b != null) table.add(new Range(a, b, f[2].intern()));
      });
    }
    if (table.isEmpty()) throw new IllegalStateException("GEO_CSV 没有可用数据：" + props.geoCsv());
    table.sort((x, y) -> x.from.compareTo(y.from));
  }

  // 只接受 IP 字面量，避免触发域名查询
  private static Ip parse(String s) {
    s = s.replaceFirst("%.*$", "");
    if (s.indexOf(':') < 0 && !s.matches("\\d{1,3}(\\.\\d{1,3}){3}")) return null;
    try {
      byte[] b = InetAddress.getByName(s).getAddress();
      if (b.length == 4) return new Ip(0, 0xffff00000000L | (ByteBuffer.wrap(b).getInt() & 0xffffffffL));
      var x = ByteBuffer.wrap(b);
      return new Ip(x.getLong(), x.getLong());
    } catch (UnknownHostException e) { return null; }
  }

  String lookup(String ip) {
    Ip n = parse(ip);
    if (n == null) return null;
    int lo = 0, hi = table.size() - 1;
    while (lo <= hi) {
      int m = (lo + hi) >>> 1; var r = table.get(m);
      if (n.compareTo(r.from) < 0) hi = m - 1; else if (n.compareTo(r.to) > 0) lo = m + 1; else return r.code;
    }
    return null;
  }

  private static boolean set(String s) { return s != null && !s.isBlank(); }
  public boolean configured() { return set(props.geoHeader()) || !table.isEmpty(); }

  public String ip(HttpServletRequest r) {
    String v = set(props.ipHeader()) ? r.getHeader(props.ipHeader()) : null;
    // 多级代理时最后一段由离我们最近的代理写入
    return set(v) ? v.substring(v.lastIndexOf(',') + 1).strip() : r.getRemoteAddr();
  }
  public String country(HttpServletRequest r) {
    if (!set(props.geoHeader())) return lookup(ip(r));
    String v = r.getHeader(props.geoHeader());
    return v == null ? null : v.strip().toUpperCase(Locale.ROOT);
  }
}
