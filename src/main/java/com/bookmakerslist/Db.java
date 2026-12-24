package com.bookmakerslist;

import java.sql.Statement;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.jdbc.core.ArgumentPreparedStatementSetter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/** 薄薄一层 JDBC 封装，SQL 直接写在用到的地方。 */
@Component
public class Db {
  private final JdbcTemplate jdbc;
  private final JsonMapper json;

  Db(JdbcTemplate jdbc, JsonMapper json) { this.jdbc = jdbc; this.json = json; }

  public List<Map<String, Object>> all(String sql, Object... a) { return jdbc.queryForList(sql, a); }
  public Map<String, Object> one(String sql, Object... a) { var r = all(sql, a); return r.isEmpty() ? null : r.getFirst(); }
  public boolean has(String sql, Object... a) { return one(sql, a) != null; }
  public int run(String sql, Object... a) { return jdbc.update(sql, a); }
  /** 插入一行并取回自增编号。 */
  public long insert(String sql, Object... a) {
    var key = new GeneratedKeyHolder();
    jdbc.update(c -> { var s = c.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS); new ArgumentPreparedStatementSetter(a).setValues(s); return s; }, key);
    return Objects.requireNonNull(key.getKey()).longValue();
  }

  public Map<String, Object> read(Object text) { return json.readValue((String) text, new TypeReference<>() {}); }
  public String write(Object v) { return json.writeValueAsString(v); }

  public static long num(Map<String, Object> row, String k) { return ((Number) row.get(k)).longValue(); }
}
