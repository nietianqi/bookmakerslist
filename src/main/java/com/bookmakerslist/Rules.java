package com.bookmakerslist;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Map;
import java.util.regex.Pattern;

/** 内容规则与输入校验。 */
public final class Rules {
  private Rules() {}

  private static Pattern p(String re) { return Pattern.compile(re, Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE); }
  private static final Pattern RECOVER = p("代充|代投|代追|recover (your|lost) (money|losses|funds)|recupero tu dinero|récupère (votre|ton) argent|bet for you");
  private static final Pattern SURE = p("稳赚|包赢|必赢|sure win|guaranteed (win|profit)|ganancias? seguras?|gains? garantis?");
  private static final Pattern PROMO = p("推荐码|邀请码|优惠码|promo\\s?code|bonus code|referral|c[oó]digo (promo|de referido)|code (promo|de parrainage)");
  private static final Pattern CONTACT = p("telegram|whats\\s?app|we\\s?chat|微\\s*信|加\\s*v|qq\\s*群|群号|t\\.me|@\\w{4,}|\\+\\d[\\d\\s-]{7,}");
  private static final Pattern LINK = p("https?:|www\\.|\\b[\\w-]+\\.(com|net|org|bet|io|me|cc|vip|top|app|xyz|casino|example)\\b");
  private static final Pattern CARD = Pattern.compile("(\\d[ -]?){12,}");
  static final Pattern RESERVED = p("admin|moderat|editor|redacci|r[ée]daction|support|official|bookmakerslist|编辑|管理员|版主|客服|官方|站长");
  static final Pattern EMAIL = Pattern.compile("[^\\s@]+@[^\\s@]+\\.[^\\s@]+");

  /** 返回拦截原因，空串表示通过。求助板块允许讨论「代追款」骗局。 */
  public static String check(String txt, String board) {
    if (!"bHelp".equals(board) && RECOVER.matcher(txt).find()) return "rRecover";
    if (SURE.matcher(txt).find()) return "rSure";
    if (PROMO.matcher(txt).find()) return "rPromo";
    if (CONTACT.matcher(txt).find()) return "rContact";
    return LINK.matcher(txt).find() ? "rLink" : "";
  }
  public static boolean sensitive(String s) { return CARD.matcher(s).find(); }

  /** 取出文本字段：去首尾空白，限制长度，拒绝其他类型。 */
  public static String str(Map<String, Object> body, String key, int max) {
    Object v = body.get(key);
    Fail.need(v == null || v instanceof String, "required");
    String s = v == null ? "" : ((String) v).strip();
    Fail.need(s.length() <= max, "eLong");
    Fail.need(s.indexOf('\0') < 0, "required");
    return s;
  }
  public static boolean yes(Map<String, Object> body, String key) { return Boolean.TRUE.equals(body.get(key)); }
  /** 整数字段，缺失或格式不对时返回 -1。 */
  public static long whole(Map<String, Object> body, String key) {
    return body.get(key) instanceof Number n && n.doubleValue() == Math.rint(n.doubleValue()) && Math.abs(n.doubleValue()) <= 1e15 ? n.longValue() : -1;
  }

  /** 金额字段：非负，最多两位小数。 */
  public static BigDecimal money(Map<String, Object> body, String key) { var v = signed(body, key); Fail.need(v.signum() >= 0, "eAmount"); return v; }
  public static BigDecimal signed(Map<String, Object> body, String key) {
    Fail.need(body.get(key) instanceof Number n && Math.abs(n.doubleValue()) < 1e9, "eAmount");
    var v = new BigDecimal(body.get(key).toString()).stripTrailingZeros(); Fail.need(v.scale() <= 2, "eAmount");
    return v.setScale(2);
  }

  private static final SecureRandom RANDOM = new SecureRandom();
  public static String token() { return token(32); }
  public static String token(int bytes) { var b = new byte[bytes]; RANDOM.nextBytes(b); return Base64.getUrlEncoder().withoutPadding().encodeToString(b); }
  public static String sha(String s) {
    try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))); }
    catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
  }
}
