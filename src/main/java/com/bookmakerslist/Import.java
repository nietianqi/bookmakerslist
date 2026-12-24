package com.bookmakerslist;

import java.io.IOException;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** 导入官方名册整理出的平台资料。可以反复运行：后台改过的资料不覆盖，名册里消失的自动下架。不改国家级别。 */
@Component
@SuppressWarnings("unchecked")
public class Import {
  private final Db db;
  private final Access access;
  Import(Db db, Access access) { this.db = db; this.access = access; }

  /** 平台识别图案：由编号算出，同一平台永远相同，不使用真实标志。 */
  static Object silk(String id) { int h = Math.floorMod(id.hashCode() * 31, 1 << 20), n = OperatorController.SILKS.length; var c = OperatorController.SILKS[h / n % n]; return List.of(OperatorController.SILKS[h % n][0], c[1], c[2], c[3]); }

  @Transactional
  public String run() throws IOException {
    Map<String, Object> d; try (var in = new ClassPathResource("data/operators.json").getInputStream()) { d = db.read(new String(in.readAllBytes(), "UTF-8")); }
    long checked = LocalDate.parse((String) d.get("checked")).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli(); int added = 0, updated = 0, kept = 0; var gone = new ArrayList<String>(); var clash = new ArrayList<String>(); var seen = new HashSet<String>();
    for (var o : (List<Map<String, Object>>) d.get("operators")) {
      String id = (String) o.get("id"); var info = new LinkedHashMap<>((Map<String, Object>) o.get("info")); info.put("silk", silk(id)); info.put("ch", List.of()); info.put("auto", true);
      var old = db.one("SELECT info FROM operators WHERE id=?", id);
      try {
        if (old == null) db.run("INSERT INTO operators VALUES(?,?,?,?)", id, o.get("name"), o.get("domain"), db.write(info));
        else if (Boolean.TRUE.equals(db.read(old.get("info")).get("auto"))) db.run("UPDATE operators SET name=?, domain=?, info=? WHERE id=?", o.get("name"), o.get("domain"), db.write(info), id);
      } catch (DuplicateKeyException e) { clash.add(id); if (old == null) continue; }
      for (var l : (List<Map<String, Object>>) o.get("listings")) {
        String code = (String) l.get("code"); var m = new LinkedHashMap<>((Map<String, Object>) l.get("info")); m.put("ch", List.of(List.of("chLic", checked))); m.put("auto", true); seen.add(id + " " + code);
        var was = db.one("SELECT info FROM listings WHERE op=? AND code=?", id, code);
        if (was == null) { db.run("INSERT INTO listings VALUES(?,?,true,?,?)", id, code, checked, db.write(m)); added++; }
        else if (Boolean.TRUE.equals(db.read(was.get("info")).get("auto"))) { db.run("UPDATE listings SET info=?, checked=? WHERE op=? AND code=?", db.write(m), checked, id, code); updated++; }
        else kept++;
      }
    }
    for (var l : db.all("SELECT op, code FROM listings WHERE valid AND info->>'$.auto'='true'")) if (!seen.contains(l.get("op") + " " + l.get("code"))) { db.run("UPDATE listings SET valid=false WHERE op=? AND code=?", l.get("op"), l.get("code")); gone.add(l.get("op") + " " + l.get("code")); }
    String msg = "导入平台资料：新增 " + added + " 条，更新 " + updated + " 条，保留后台修改 " + kept + " 条" + (gone.isEmpty() ? "" : "，已下架 " + String.join("、", gone)) + (clash.isEmpty() ? "" : "，域名冲突未写入 " + String.join("、", clash));
    access.log("命令行", msg.length() > 500 ? msg.substring(0, 500) : msg); return msg;
  }
}
