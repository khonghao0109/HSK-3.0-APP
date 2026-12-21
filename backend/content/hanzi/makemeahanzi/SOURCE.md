# Make Me a Hanzi – dữ liệu nét chữ (graphics.txt)

- Nguồn: https://github.com/skishore/makemeahanzi, commit `bddc96d41bef78427ed0e034e9f7e31d71fd1b92`.
- File gốc `graphics.txt`: sha256 `a28c478b5178e98f67f510b2d52fde08a69dc664654ef43498253b9b764d46ee`, 9574 dòng.
- Giấy phép: **Arphic Public License** (`ARPHICPL.TXT` trong thư mục này, giữ nguyên văn theo điều 1–2).
  `graphics.txt` dựng từ font Arphic PL KaitiM GB và Arphic PL UKai của Arphic Technology Co., Ltd.
- Ghi nguồn hiển thị: "Dữ liệu nét chữ: Make Me a Hanzi (Shaunak Kishore), từ font Arphic PL KaitiM GB / UKai, Arphic Public License".
- Không dùng `dictionary.txt` (LGPL, giấy phép khác) – pinyin, Hán Việt của `Character` không lấy từ đây.

`graphics-hsk1-9/`: các dòng **giữ nguyên** của `graphics.txt` cho 2970 chữ Hán xuất hiện trong từ vựng HSK 3.0
cấp 1–9 (`scripts/dictionary/raw/hsk{1,2,3,4,5,6,7-9}.json`, trường `hanzi`), sắp theo mã Unicode. Mỗi dòng
`{character, strokes[], medians[]}` (SVG path và trung tuyến nét, hệ toạ độ 1024×1024, trục y lật – xem README của dự
án nguồn). Đây là dữ liệu nét chữ duy nhất của dự án (M7.5a, Q465); nó thay `graphics-hsk1.jsonl` (300 chữ HSK1,
18/11/2026), mà 300 dòng đều nằm nguyên trong dữ liệu mới.

Dữ liệu chia thành các phần `part-01.jsonl` … `part-05.jsonl`, mỗi phần tối đa 600 dòng theo đúng thứ tự trên, vì
quét secret của CI từ chối tệp văn bản lớn hơn 2 MiB (M7.5a Z2). `manifest.json` ghi thứ tự, số dòng và sha256 từng
phần, cùng sha256 của bản ghép các phần theo thứ tự:
`be8eb754acae772bf9da47465bb03ed5eb5754d4394b4ccd338cfa0a51f47952` (2970 dòng; bằng tệp liền một khối trước Z2).
Importer chỉ đọc các phần manifest ghi, kiểm sha256 từng phần và bản ghép; thiếu hay lệch phần nào thì dừng.

PO đồng ý dùng 19/11/2026 (Q357). Nạp: `npm run dictionary:import:strokes -- --manifest content/hanzi/makemeahanzi/graphics-hsk1-9/manifest.json`.
App mobile đóng gói thêm trung tuyến đã lấy mẫu lại của cùng tệp này cho bộ so nét viết tay (M7.5a, Q419); xem
`mobile/src/handwriting/`.
Màn chào của app mobile còn đóng gói nguyên văn nét (`strokes`, `medians`) của hai chữ 汉 và 路 lấy từ cùng tệp này để vẽ chữ 汉路
(M-P1, 20/12/2026); xem `mobile/src/ui/han-lo-strokes.ts`, test so với dữ liệu gốc ở `mobile/src/__tests__/welcome-art.test.js`.

## Thay đổi so với bản gốc (Arphic Public License §2a)

- Tệp gốc: `graphics.txt` ở commit `bddc96d41bef78427ed0e034e9f7e31d71fd1b92` của skishore/makemeahanzi (sha256 ở trên).
- `graphics-hsk1-9/` là **tập con**: chỉ giữ 2970 dòng có `character` thuộc từ vựng HSK 3.0 cấp 1–9, sắp theo mã
  Unicode. **Không sửa nội dung dòng nào**: mỗi dòng giống hệt một dòng của `graphics.txt`; chỉ bỏ các dòng khác và đổi
  thứ tự, rồi cắt thành các phần (ghép lại theo manifest ra đúng từng byte bản tập con).
- Ngày tạo: 11/12/2026 (M7.5a; chia phần ở Z2). Tạo lại đúng từng byte bằng script có test
  (`src/modules/dictionary-data/hanzi-graphics-subset.ts`), từ một bản `graphics.txt` tải ở commit trên; script dừng
  nếu sha256 của bản tải về khác giá trị ở trên hoặc thiếu nét của chữ nào:

```bash
npm run dictionary:build:strokes -- --graphics /đường/dẫn/graphics.txt
```

- `ARPHICPL.TXT` giống từng byte bản `APL/english/ARPHICPL.TXT` ở cùng commit upstream (kiểm 01/12/2026).
- Favicon web (`frontend/src/app/icon.svg`, chữ 汉) và ảnh chia sẻ web (`frontend/src/app/han-lo-strokes.ts`, 汉路) dùng nguyên các dòng nét của hai chữ này, không sửa (L-P17, 21/12/2026), như màn chào của app mobile.
