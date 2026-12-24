-- 需要 MySQL 8.0.17 以上。时间一律是毫秒时间戳。
-- 默认排序规则区分大小写；邮箱和昵称单独用不区分大小写的规则，保证唯一。
CREATE TABLE countries(
  code char(2) PRIMARY KEY, pos int NOT NULL, lv int NOT NULL CHECK(lv BETWEEN 0 AND 3), info json NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE operators(
  id varchar(60) PRIMARY KEY, name varchar(120) NOT NULL, domain varchar(200) NOT NULL UNIQUE, info json NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE listings(
  op varchar(60) NOT NULL, code char(2) NOT NULL, valid boolean NOT NULL DEFAULT true, checked bigint NOT NULL, info json NOT NULL,
  PRIMARY KEY(op, code), FOREIGN KEY(op) REFERENCES operators(id), FOREIGN KEY(code) REFERENCES countries(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE fakes(domain varchar(200) PRIMARY KEY) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE guides(id varchar(60) PRIMARY KEY, pos int NOT NULL, info json NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE corrections(
  id bigint AUTO_INCREMENT PRIMARY KEY, at bigint NOT NULL, code char(2), info json NOT NULL, FOREIGN KEY(code) REFERENCES countries(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE users(
  id bigint AUTO_INCREMENT PRIMARY KEY,
  email varchar(200) COLLATE utf8mb4_0900_as_ci NOT NULL UNIQUE,
  name varchar(24) COLLATE utf8mb4_0900_as_ci NOT NULL UNIQUE,
  pw varchar(255) NOT NULL, country char(2) NOT NULL,
  role varchar(10) NOT NULL DEFAULT 'member' CHECK(role IN ('member','trusted','mod','admin')), at bigint NOT NULL,
  FOREIGN KEY(country) REFERENCES countries(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE sessions(
  token char(64) PRIMARY KEY, user_id bigint NOT NULL, expires bigint NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE level_requests(
  code char(2) PRIMARY KEY, lv int NOT NULL CHECK(lv BETWEEN 0 AND 3), by_user bigint NOT NULL, at bigint NOT NULL,
  FOREIGN KEY(code) REFERENCES countries(code), FOREIGN KEY(by_user) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE follows(
  user_id bigint NOT NULL, op varchar(60) NOT NULL, PRIMARY KEY(user_id, op),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE, FOREIGN KEY(op) REFERENCES operators(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE threads(
  id bigint AUTO_INCREMENT PRIMARY KEY, lang varchar(5) NOT NULL, board varchar(20) NOT NULL, op varchar(60), title varchar(120) NOT NULL, at bigint NOT NULL,
  INDEX(lang, at DESC), FOREIGN KEY(op) REFERENCES operators(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE posts(
  id bigint AUTO_INCREMENT PRIMARY KEY, thread bigint NOT NULL, user_id bigint, by_name varchar(60), by_role varchar(20), body text NOT NULL,
  st varchar(4) NOT NULL CHECK(st IN ('wait','ok','no')), at bigint NOT NULL,
  INDEX(st, id), FOREIGN KEY(thread) REFERENCES threads(id) ON DELETE CASCADE, FOREIGN KEY(user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
-- open_op 只在处理中有值，配合唯一索引，保证同一用户对同一平台只有一件处理中的投诉
CREATE TABLE cases(
  id bigint AUTO_INCREMENT PRIMARY KEY, user_id bigint, op varchar(60) NOT NULL, code char(2) NOT NULL, type varchar(20) NOT NULL, amount bigint NOT NULL DEFAULT 0,
  story text, want varchar(500), pub boolean NOT NULL DEFAULT false, st int NOT NULL DEFAULT 0 CHECK(st BETWEEN 0 AND 5),
  open_op varchar(60) GENERATED ALWAYS AS (IF(st < 3, op, NULL)) VIRTUAL,
  UNIQUE KEY cases_open(user_id, open_op),
  FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(op) REFERENCES operators(id), FOREIGN KEY(code) REFERENCES countries(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE case_events(
  id bigint AUTO_INCREMENT PRIMARY KEY, case_id bigint NOT NULL, kind varchar(10) NOT NULL, at bigint NOT NULL, FOREIGN KEY(case_id) REFERENCES cases(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE audit(id bigint AUTO_INCREMENT PRIMARY KEY, at bigint NOT NULL, who varchar(60) NOT NULL, msg varchar(500) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE hits(k varchar(120) NOT NULL, expires bigint NOT NULL, n int NOT NULL, PRIMARY KEY(k, expires)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
