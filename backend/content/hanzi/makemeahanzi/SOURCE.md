# Make Me a Hanzi – dữ liệu nét chữ (graphics.txt)

- Nguồn: https://github.com/skishore/makemeahanzi, commit `bddc96d41bef78427ed0e034e9f7e31d71fd1b92`.
- File gốc `graphics.txt`: sha256 `a28c478b5178e98f67f510b2d52fde08a69dc664654ef43498253b9b764d46ee`, 9574 dòng.
- Giấy phép: **Arphic Public License** (`ARPHICPL.TXT` trong thư mục này, giữ nguyên văn theo điều 1–2).
  `graphics.txt` dựng từ font Arphic PL KaitiM GB và Arphic PL UKai của Arphic Technology Co., Ltd.
- Ghi nguồn hiển thị: "Dữ liệu nét chữ: Make Me a Hanzi (Shaunak Kishore), từ font Arphic PL KaitiM GB / UKai, Arphic Public License".
- Không dùng `dictionary.txt` (LGPL, giấy phép khác) – pinyin, Hán Việt của `Character` không lấy từ đây.

`graphics-hsk1.jsonl`: các dòng **giữ nguyên** của `graphics.txt` cho 300 chữ xuất hiện trong từ vựng HSK1
(`scripts/dictionary/raw/hsk1.json`), sắp theo mã Unicode; sha256
`df3362a1b0589ef949b7a180957439126405f869a8c74b39930c5ccb5e49bb8a`. Mỗi dòng `{character, strokes[], medians[]}`
(SVG path và trung tuyến nét, hệ toạ độ 1024×1024, trục y lật – xem README của dự án nguồn).

PO đồng ý dùng 19/11/2026 (Q357). Nạp: `npm run dictionary:import:strokes -- --file content/hanzi/makemeahanzi/graphics-hsk1.jsonl`.

## Thay đổi so với bản gốc (Arphic Public License §2a)

- Tệp gốc: `graphics.txt` ở commit `bddc96d41bef78427ed0e034e9f7e31d71fd1b92` của skishore/makemeahanzi (sha256 ở trên).
- `graphics-hsk1.jsonl` là **tập con**: chỉ giữ 300 dòng có `character` thuộc chữ Hán (U+4E00–U+9FFF) trong
  `scripts/dictionary/raw/hsk1.json`, sắp theo mã Unicode. **Không sửa nội dung dòng nào**: mỗi dòng giống hệt một
  dòng của `graphics.txt`; chỉ bỏ các dòng khác và đổi thứ tự.
- Ngày tạo: 18/11/2026, commit `8a514a4` (feat(dictionary): stroke data for HSK1 characters…). Không có script tạo
  tệp được commit; lệnh dưới đây tái tạo đúng từng byte (kiểm 01/12/2026: 300 dòng, sha256
  `df3362a1…bb8a` trùng, mọi dòng có trong bản gốc):

```bash
python3 -I - graphics.txt scripts/dictionary/raw/hsk1.json > graphics-hsk1.jsonl <<'PY'
import sys, json
g, hsk = sys.argv[1:]
lines = open(g, encoding='utf-8').read().splitlines()
chars = {c for c in json.dumps(json.load(open(hsk, encoding='utf-8')), ensure_ascii=False) if '\u4e00' <= c <= '\u9fff'}
by = {json.loads(l)['character']: l for l in lines}
print('\n'.join(by[c] for c in sorted(chars) if c in by))
PY
```

- `ARPHICPL.TXT` giống từng byte bản `APL/english/ARPHICPL.TXT` ở cùng commit upstream (kiểm 01/12/2026).
