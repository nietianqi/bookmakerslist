package com.bookmakerslist;

import java.time.Clock;
import java.util.Set;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.context.annotation.Bean;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder;

@SpringBootApplication
@ConfigurationPropertiesScan
@EnableScheduling
public class App {
  @ConfigurationProperties("app")
  public record Props(boolean demo, boolean secureCookie, String baseUrl, String ipHeader, String geoHeader, String geoCsv) {}

  @Bean Clock clock() { return Clock.systemUTC(); }

  @Bean PasswordEncoder passwords() { return Pbkdf2PasswordEncoder.defaultsForSpringSecurity_v5_8(); }

  public static void main(String[] args) {
    // 带 role、password、import、demo 参数时执行一次性命令，不启动网站
    if (args.length > 0 && Set.of("role", "password", "demo", "import").contains(args[0])) {
      var app = new SpringApplication(App.class);
      app.setWebApplicationType(WebApplicationType.NONE);
      int code;
      try (var ctx = app.run(args)) { code = ctx.getBean(Cli.class).run(args); }
      System.exit(code);
    }
    SpringApplication.run(App.class, args);
  }
}
