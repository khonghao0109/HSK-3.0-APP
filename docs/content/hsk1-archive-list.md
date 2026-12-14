# Danh sách archive placeholder HSK1 (PO duyệt 18/11/2026)

PO đã duyệt 18/11/2026: lưu trữ 10 topic và 5 bài dưới đây ngay sau khi bài pilot 1–10 đã xuất bản. Chạy bằng script
gọi API lưu trữ của CMS (có AuditLog, không hard delete, ADR-001); script chạy lại không đổi gì thêm:

```bash
cd backend
API_BASE_URL=… ADMIN_TOKEN=… npm run content:archive:placeholders -- --levels HSK1 --dry-run
API_BASE_URL=… ADMIN_TOKEN=… npm run content:archive:placeholders -- --levels HSK1
```

Script nhận diện bằng dấu của `seed:learning` (slug `hsk1-lesson-1..5` **và** mô tả bắt đầu bằng "Temporary lesson for
testing"), không theo id, nên bài đã được viết lại nội dung thật thì không bị động tới. Các cấp khác:
`placeholder-archive-list.md`.

Nguồn: script seed placeholder `backend/scripts/learning/seed-learning.ts` (M1.3) và số liệu DB dev ghi ở
`docs/content/hsk1-audit.md` mục 7. Id lesson theo audit Pha 1, chỉ để tham khảo.

## Lesson placeholder HSK1

| Lesson id (audit) | Slug | Tiêu đề | Trạng thái | orderIndex | Nội dung |
|---|---|---|---|---|---|
| 1 | `hsk1-lesson-1` | HSK1 - Lesson 1 | published | 1 | 2 topic, 20 `LessonWord`, 0 bài tập |
| 2 | `hsk1-lesson-2` | HSK1 - Lesson 2 | published | 2 | 2 topic, 20 `LessonWord`, 0 bài tập |
| 3 | `hsk1-lesson-3` | HSK1 - Lesson 3 | published | 3 | 2 topic, 20 `LessonWord`, 0 bài tập |
| 4 | `hsk1-lesson-4` | HSK1 - Lesson 4 | published | 4 | 2 topic, 20 `LessonWord`, 0 bài tập |
| 5 | `hsk1-lesson-5` | HSK1 - Lesson 5 | published | 5 | 2 topic, 20 `LessonWord`, 0 bài tập |

## Topic placeholder HSK1

Mỗi lesson placeholder có 2 topic do seed tạo (10 topic):

| Lesson | Topic (orderIndex) | Tiêu đề | Trạng thái |
|---|---|---|---|
| `hsk1-lesson-1` … `hsk1-lesson-5` | 1 | Vocabulary Overview | published |
| `hsk1-lesson-1` … `hsk1-lesson-5` | 2 | Practice Notes | published |

## Không nằm trong danh sách

- 14 `Story` placeholder: script không đụng tới; lưu trữ từng truyện ở màn Truyện của CMS (M5.4) khi phát hành (Q177).
- Lesson pilot HSK1 `hsk1-pilot-l01` … `l10` (orderIndex 1001–1010) và topic/bài tập của chúng.
- Placeholder HSK2–HSK7_9: `placeholder-archive-list.md`, PO duyệt Q503.

## Thứ tự đề xuất

1. Xuất bản đủ bài pilot 1–10 (Topic → Exercise → Lesson, TL-221) và kiểm lộ trình HSK1 hiển thị đúng.
2. Archive 10 topic placeholder, rồi 5 lesson placeholder.
3. Kiểm lại lộ trình HSK1 phía người học: chỉ còn bài pilot.

PO chốt 18/11/2026: archive ngay sau bước 1,
vì `LessonWord` của placeholder là 100 từ đầu danh sách, không theo chủ đề.
