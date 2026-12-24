package com.bookmakerslist;

/** 可预期的失败：key 对应前端 i18n.js 里的文案。 */
public class Fail extends RuntimeException {
  public final int status;

  public Fail(String key, int status) { super(key, null, false, false); this.status = status; }

  public static void need(boolean ok, String key, int status) { if (!ok) throw new Fail(key, status); }
  public static void need(boolean ok, String key) { need(ok, key, 400); }
}
