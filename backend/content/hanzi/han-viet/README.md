# Âm Hán Việt đã duyệt (M3.4d, Q493)

`lot-01.tsv` … `lot-10.tsv`: `chữ<TAB>các âm` cho 2970 chữ HSK 1–9, theo cấp rồi theo mã Unicode, khoảng 300 chữ một
lô. `radicals.tsv`: tên Hán Việt của 209 bộ thủ theo mã bộ của Unihan. Phần đầu mỗi tệp ghi người soạn, người duyệt,
ngày duyệt và sha256 của phần dữ liệu; importer từ chối tệp có dữ liệu khác bản đã duyệt.

Cách làm: một agent soạn (gợi ý: `kVietnamese`, chữ phồn thể, CC-CEDICT), một agent khác duyệt từng chữ, một agent thứ
ba đọc **mù** cả lô (không thấy hai bản trước), rồi phân xử mọi chỗ lệch. 137 chữ lệch ở lượt đọc mù, 77 chữ đổi (kể cả thứ tự âm của 丑).
Lượt review phản biện cuối sửa chính tả hai chữ 或, 惑 (`hoặc`); `han-viet.ts` nay từ chối dấu thanh đặt sai chỗ.

Quy ước:

- Âm thường dùng nhất đứng trước; chữ đa âm ghi đủ các âm còn dùng (`好` = hảo, hiếu). Bỏ âm Nôm, âm cổ hiếm gặp và biến
  thể chính tả.
- Dấu thanh kiểu cũ (hóa, thủy); i/y viết `kỷ, lý, mỹ, tỷ`.
- `-` = không ai xác nhận được (咱 嗦 垮 掰 沏 涮 盹 瞅 趴 踹 蹦): không nhập, giao diện ẩn dòng.
- `Word.hanViet` được ghép máy, chỉ khi mọi chữ của từ có đúng một âm. Từ có chữ đa âm để trống, không đoán.

Sửa một âm: sửa dòng, cho duyệt lại, cập nhật người duyệt, ngày và sha256, rồi chạy `npm run dictionary:import:hanzi-info`.
