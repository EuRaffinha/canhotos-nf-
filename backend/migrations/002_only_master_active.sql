UPDATE users
SET active = CASE
  WHEN role = 'master' THEN 1
  ELSE 0
END;
