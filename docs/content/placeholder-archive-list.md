# Placeholder HSK2–HSK7_9 (M1.3) — PO duyệt Q503 (12/12/2026)

`seed:learning` tạo cho mỗi cấp 5 bài và 10 topic tạm ("Temporary lesson for testing …"), gắn 100 từ đầu danh sách, không theo
chủ đề. HSK1: `hsk1-archive-list.md`. Sáu cấp dưới đây PO duyệt lưu trữ ở Q503; chạy thật làm ở TN.1.

| Cấp | Bài (slug) | Số bài | Số topic |
| --- | --- | --- | --- |
| HSK2 | `hsk2-lesson-1` … `hsk2-lesson-5` | 5 | 10 (`Vocabulary Overview`, `Practice Notes` mỗi bài) |
| HSK3 | `hsk3-lesson-1` … `hsk3-lesson-5` | 5 | 10 (`Vocabulary Overview`, `Practice Notes` mỗi bài) |
| HSK4 | `hsk4-lesson-1` … `hsk4-lesson-5` | 5 | 10 (`Vocabulary Overview`, `Practice Notes` mỗi bài) |
| HSK5 | `hsk5-lesson-1` … `hsk5-lesson-5` | 5 | 10 (`Vocabulary Overview`, `Practice Notes` mỗi bài) |
| HSK6 | `hsk6-lesson-1` … `hsk6-lesson-5` | 5 | 10 (`Vocabulary Overview`, `Practice Notes` mỗi bài) |
| HSK7_9 | `hsk79-lesson-1` … `hsk79-lesson-5` | 5 | 10 (`Vocabulary Overview`, `Practice Notes` mỗi bài) |
| **Tổng** | | **30** | **60** |

## Luật hiển thị (Q503)

Cấp nào chưa có bài đã xuất bản và sẵn sàng thì không có trong `GET /learning/path`, trang khoá chủ đề và bước chọn mục tiêu
(`GET /onboarding/levels`); bài thật đầu tiên được xuất bản thì cấp tự hiện lại. Thi, video, từ điển (`GET /levels`) và khoá
giáo trình không đổi. Người học đang có mục tiêu ở cấp bị ẩn: mục tiêu giữ nguyên trong DB, app đưa về bước chọn mục tiêu kèm câu
"Cấp độ bạn chọn hiện chưa có bài học…", chọn sẵn cấp gần nhất còn bài. Người học khoá giáo trình mà mục tiêu cũ nằm ở cấp bị ẩn cũng phải chọn lại mục tiêu một lần.

Chạy theo runbook §54.3 (đã tập dượt trên DB `_verify`):

```bash
API_BASE_URL=… ADMIN_TOKEN=… npm run content:archive:placeholders -- --levels HSK2,HSK3,HSK4,HSK5,HSK6,HSK7_9
npm run content:check:release   # DATABASE_URL của bản phát hành; exit 1 nếu còn nội dung tạm
```

14 Story tạm (2 mỗi cấp): script không đụng tới. Lưu trữ ở màn Truyện của CMS (M5.4); tới lúc đó `content:check:release` còn đỏ vì chúng.
