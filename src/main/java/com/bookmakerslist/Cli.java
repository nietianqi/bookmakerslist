package com.bookmakerslist;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/** 一次性命令：role 邮箱 角色；password 邮箱；import；demo（仅演示配置可用）。 */
@Component
public class Cli {
  private final Db db;
  private final Access access;
  private final Demo demo;
  private final Import data;
  private final App.Props props;
  private final PasswordEncoder passwords;

  Cli(Db db, Access access, Demo demo, Import data, App.Props props, PasswordEncoder passwords) { this.db = db; this.access = access; this.demo = demo; this.data = data; this.props = props; this.passwords = passwords; }

  private static int say(int code, String msg) { System.out.println(msg); return code; }

  int run(String[] a) {
    String email = a.length > 1 ? a[1].toLowerCase() : "";
    switch (a[0]) {
      case "role" -> {
        String role = a.length > 2 ? a[2] : "";
        if (!Set.of("member", "trusted", "mod", "admin").contains(role)) return say(1, "角色只能是 member、trusted、mod、admin");
        if (db.run("UPDATE users SET role=? WHERE email=?", role, email) == 0) return say(1, "没有这个邮箱，请先在网站注册");
        access.log("命令行", "一个账号的角色改为 " + role);
        return say(0, "已更新");
      }
      case "password" -> {
        String pw = Rules.token().substring(0, 20);
        var u = db.one("SELECT id FROM users WHERE email=?", email);
        if (u == null) return say(1, "没有这个邮箱");
        db.run("UPDATE users SET pw=? WHERE id=?", passwords.encode(pw), u.get("id"));
        db.run("DELETE FROM sessions WHERE user_id=?", u.get("id"));
        return say(0, "新密码：" + pw);
      }
      case "import" -> {
        if (props.demo()) return say(1, "演示配置只用虚构数据，不能导入真实平台");
        try { return say(0, data.run()); } catch (IOException e) { return say(1, "读取失败：" + e.getMessage()); }
      }
      default -> {
        if (!props.demo()) return say(1, "只有演示配置可以写入演示数据：加上 --spring.profiles.active=demo");
        try {
          if (!demo.seed()) return say(0, "演示数据已存在");
          var out = new StringBuilder();
          for (var r : new String[][] {{"admin-a@demo.test", "演示甲", "admin"}, {"admin-b@demo.test", "演示乙", "admin"}, {"player@demo.test", "演示玩家", "member"}}) {
            String pw = Rules.token().substring(0, 14);
            db.run("INSERT INTO users(email,name,pw,country,role,at) VALUES(?,?,?,'GB',?,?)", r[0], r[1], passwords.encode(pw), r[2], access.now());
            out.append(r[2]).append('\t').append(r[0]).append('\t').append(pw).append('\n');
          }
          Files.createDirectories(Path.of("data")); Files.writeString(Path.of("data/demo-accounts.txt"), out);
          return say(0, "演示数据已写入，账号在 data/demo-accounts.txt");
        } catch (IOException e) { return say(1, "写入失败：" + e.getMessage()); }
      }
    }
  }
}
