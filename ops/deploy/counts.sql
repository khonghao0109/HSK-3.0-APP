-- Số dòng thật của mọi bảng trong schema public, dạng `count <bảng> <số>`. backup.sh ghi vào MANIFEST, restore.sh so lại.
SELECT format('count %s %s', table_name,
  (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', table_name), false, true, '')))[1])
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY table_name COLLATE "C";
