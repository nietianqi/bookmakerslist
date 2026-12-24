package com.bookmakerslist;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URI;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.LoggerFactory;
import org.springframework.core.MethodParameter;
import org.springframework.core.annotation.Order;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.stereotype.Component;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** 安全响应头、跨站请求检查、统一错误格式，以及把 Ctx 注入接口方法。 */
public final class Web {
  private Web() {}
  private static final int MAX_BODY = 65536;

  @Component
  @Order(0)
  static class Guard extends OncePerRequestFilter {
    private static final Set<String> QUIET = Set.of("/api/seen", "/api/login", "/api/logout");       // 不改变公开内容的写操作
    private final Ssr ssr;
    Guard(Ssr ssr) { this.ssr = ssr; }
    @Override
    protected void doFilterInternal(HttpServletRequest q, HttpServletResponse s, FilterChain next) throws ServletException, IOException {
      String path = q.getRequestURI();
      s.setHeader("X-Content-Type-Options", "nosniff");
      s.setHeader("X-Frame-Options", "DENY");
      s.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
      if (path.startsWith("/api/") || path.startsWith("/go/")) s.setHeader("X-Robots-Tag", "noindex, nofollow");
      s.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
      s.setHeader("Cache-Control", path.startsWith("/fonts/") || ssr.version.equals(q.getParameter("v")) ? "public, max-age=31536000, immutable" : path.startsWith("/api/") || path.startsWith("/go/") ? "no-store" : "private, no-cache");
      if (!q.getMethod().equals("GET") && !q.getMethod().equals("HEAD")) {
        String type = q.getContentType();
        if (!sameOrigin(q)) { deny(s, 403, "eDenied"); return; }
        if (type == null || !type.toLowerCase().startsWith("application/json")) { deny(s, 415, "eDenied"); return; }
        if (q.getContentLengthLong() < 0 || q.getContentLengthLong() > MAX_BODY) { deny(s, 413, "eLong"); return; }
      }
      next.doFilter(q, s);
      if (!q.getMethod().equals("GET") && s.getStatus() < 400 && !QUIET.contains(path)) ssr.clear();
    }
    private static boolean sameOrigin(HttpServletRequest q) {
      try { String o = q.getHeader("Origin"); return o != null && URI.create(o).getAuthority() != null && URI.create(o).getAuthority().equalsIgnoreCase(q.getHeader("Host")); }
      catch (IllegalArgumentException e) { return false; }
    }
    private static void deny(HttpServletResponse s, int code, String key) throws IOException {
      s.setStatus(code); s.setContentType("application/json"); s.getWriter().write("{\"error\":\"" + key + "\"}");
    }
  }

  @RestControllerAdvice
  static class Errors {
    private static ResponseEntity<Map<String, String>> out(int code, String key) { return ResponseEntity.status(code).body(Map.of("error", key)); }
    @ExceptionHandler ResponseEntity<?> fail(Fail e) { return out(e.status, e.getMessage()); }
    @ExceptionHandler ResponseEntity<?> json(HttpMessageNotReadableException e) { return out(400, "required"); }
    @ExceptionHandler ResponseEntity<?> other(Exception e) {
      if (e instanceof ErrorResponse r && r.getStatusCode().is4xxClientError()) return out(r.getStatusCode().value() == 405 ? 404 : r.getStatusCode().value(), "notFound");
      LoggerFactory.getLogger(Web.class).error("接口出错", e);
      return out(500, "eServer");
    }
  }

  @Component
  static class Mvc implements WebMvcConfigurer, HandlerMethodArgumentResolver {
    private final Access access;
    Mvc(Access access) { this.access = access; }
    @Override public void addArgumentResolvers(List<HandlerMethodArgumentResolver> l) { l.add(this); }
    @Override public boolean supportsParameter(MethodParameter p) { return p.getParameterType() == Access.Ctx.class; }
    @Override public Object resolveArgument(MethodParameter p, ModelAndViewContainer m, NativeWebRequest r, WebDataBinderFactory f) { return access.context(r.getNativeRequest(HttpServletRequest.class)); }
  }
}
