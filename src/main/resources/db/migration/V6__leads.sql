-- 广告、推广合作和资料更正的来信。处理完 90 天后自动删除
CREATE TABLE leads(
  id bigint AUTO_INCREMENT PRIMARY KEY, kind varchar(5) NOT NULL CHECK(kind IN ('ad','aff','fix','other')), company varchar(120) NOT NULL, site varchar(200) NOT NULL DEFAULT '', email varchar(200) NOT NULL,
  body text NOT NULL, code char(2) NOT NULL, lang varchar(5) NOT NULL, at bigint NOT NULL, done bigint,
  INDEX(done, id), FOREIGN KEY(code) REFERENCES countries(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
