-- 用户评分：每人每个平台一份，审核通过后才计入
CREATE TABLE ratings(
  id bigint AUTO_INCREMENT PRIMARY KEY, user_id bigint, by_name varchar(60), op varchar(60) NOT NULL, code char(2) NOT NULL, lang varchar(5) NOT NULL,
  stars int NOT NULL CHECK(stars BETWEEN 1 AND 5), s1 int, s2 int, s3 int, s4 int, s5 int, body text,
  st varchar(4) NOT NULL CHECK(st IN ('wait','ok','no')), at bigint NOT NULL,
  UNIQUE KEY(user_id, op), INDEX(op, st), INDEX(st, id),
  FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(op) REFERENCES operators(id), FOREIGN KEY(code) REFERENCES countries(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
-- 佣金合作：按平台和国家分开。三种计费可以同时使用
CREATE TABLE deals(
  op varchar(60) NOT NULL, code char(2) NOT NULL, url varchar(1000) NOT NULL, per_reg decimal(12,2) NOT NULL DEFAULT 0, per_ftd decimal(12,2) NOT NULL DEFAULT 0,
  pct decimal(5,2) NOT NULL DEFAULT 0, cur char(3) NOT NULL, active boolean NOT NULL DEFAULT true, post_key varchar(43) NOT NULL UNIQUE,
  PRIMARY KEY(op, code), FOREIGN KEY(op, code) REFERENCES listings(op, code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
-- 广告位订单：收到款才上线，同一国家同一位置的日期不能重叠。ends 为不含当刻的结束时间
CREATE TABLE ads(
  id bigint AUTO_INCREMENT PRIMARY KEY, op varchar(60) NOT NULL, code char(2) NOT NULL, slot varchar(10) NOT NULL CHECK(slot IN ('top','mid','home1','home2','home3')),
  starts bigint NOT NULL, ends bigint NOT NULL, fee decimal(12,2) NOT NULL, cur char(3) NOT NULL, paid boolean NOT NULL DEFAULT false, paused boolean NOT NULL DEFAULT false,
  note varchar(300) NOT NULL DEFAULT '', views bigint NOT NULL DEFAULT 0, clicks bigint NOT NULL DEFAULT 0,
  CHECK(ends > starts), INDEX(code, slot, starts), FOREIGN KEY(op, code) REFERENCES listings(op, code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
-- 外链点击，不保存 IP 和账号。dup 表示同一访客 24 小时内重复点击
CREATE TABLE clicks(
  id char(22) PRIMARY KEY, at bigint NOT NULL, op varchar(60) NOT NULL, code char(2) NOT NULL, src varchar(10) NOT NULL, ad bigint, dup boolean NOT NULL, deal boolean NOT NULL,
  INDEX(at), FOREIGN KEY(op) REFERENCES operators(id), FOREIGN KEY(ad) REFERENCES ads(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
-- 注册、首存、净收入。commission 按入账时的合作条件算好存下，以后改条件不影响旧账
CREATE TABLE conversions(
  id bigint AUTO_INCREMENT PRIMARY KEY, click char(22), op varchar(60) NOT NULL, code char(2) NOT NULL, event varchar(4) NOT NULL CHECK(event IN ('reg','ftd','rev')),
  tx varchar(100) NOT NULL, qty int NOT NULL DEFAULT 1, amount decimal(14,2) NOT NULL DEFAULT 0, commission decimal(14,2) NOT NULL, cur char(3) NOT NULL,
  st varchar(4) NOT NULL DEFAULT 'wait' CHECK(st IN ('wait','ok','paid','no')), at bigint NOT NULL,
  UNIQUE KEY(op, code, event, tx), INDEX(at), FOREIGN KEY(click) REFERENCES clicks(id), FOREIGN KEY(op) REFERENCES operators(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
