// Privacy page "Các tính năng xử lý dữ liệu" (PO Q442-Q445, M7.4d4). No Zod:
// mobile copies these strings word for word (M7.5b Pha B).
import { AI_CHAT } from '@/features/learner-ai/ai-values';

export const PRIVACY_FEATURES_LEAD =
  'Chính sách bảo mật đầy đủ đang được hoàn thiện. Dưới đây là cách một số tính năng xử lý dữ liệu của bạn.';
export const PRIVACY_FEATURES_TITLE = 'Các tính năng xử lý dữ liệu';

export const PRIVACY_AI_NOTES = {
  title: 'Trợ lý AI',
  items: [
    'Trợ lý AI hiện chỉ mở cho tài khoản thử nội bộ và tài khoản demo của người lớn, do quản trị viên cấp quyền từng tài khoản. Tài khoản khác không dùng được và không có dữ liệu nào ở mục này.',
    'Khi bạn gửi một câu hỏi, chúng tôi gửi tới Google (Gemini API) câu hỏi đó, tối đa 6 tin nhắn gần nhất trong cuộc trò chuyện và, khi cần, đoạn nội dung bài học liên quan. Khi nhập vai, chúng tôi gửi thêm tình huống bạn nhập ở mọi lượt của cuộc trò chuyện đó.',
    'Khi bạn bấm "Hỏi AI" ở một câu đã làm, chúng tôi gửi thêm đề, các lựa chọn, đáp án bạn chọn, đáp án đúng và lời giải của câu đó.',
    'Khi bạn bấm "Nhận xét" và công tắc "Giảng viên AI" đang bật, chúng tôi gửi thêm số liệu học đã khử định danh (cấp đang học, số bài đã xong, điểm theo kỹ năng, số thẻ đến hạn, vài từ hay quên). Bạn tắt công tắc này trong Hồ sơ bất cứ lúc nào; mặc định là bật.',
    'Chúng tôi không gửi tên, email hay mã tài khoản của bạn. Email và số điện thoại bạn tự gõ được thay bằng [email], [phone] trước khi gửi, nhưng việc này không bảo đảm che hết.',
    AI_CHAT.note, // Q404
    // Q442
    'Google có thể dùng nội dung này để cải thiện sản phẩm và giữ nó ít nhất 55 ngày để phát hiện lạm dụng; dữ liệu có thể được xử lý ở ngoài Việt Nam.',
    'Lịch sử trò chuyện được lưu trên máy chủ của Hán Lộ cho tới khi bạn xoá; nó có trong tệp xuất dữ liệu của bạn.',
    // Q443
    'Bạn xoá được từng cuộc trò chuyện trong danh sách, hoặc xoá toàn bộ ở Hồ sơ, mục "Xoá lịch sử chat AI"; mục ở Hồ sơ vẫn dùng được khi trợ lý đã bị tắt. Khi bạn xoá, Hán Lộ xoá ngay khỏi dữ liệu đang dùng và không khôi phục lại được; bản đã gửi tới Google không xoá được từ Hán Lộ.',
    'Khi tài khoản bị xoá, toàn bộ hội thoại, tin nhắn, đánh giá và hạn mức trợ lý AI của bạn bị xoá hẳn, không giữ ở dạng ẩn danh; nhật ký quản trị về việc cấp hay thu hồi quyền vẫn được giữ theo quy định chung.',
    'Khi bạn đánh giá một câu trả lời ("Hữu ích", "Chưa rõ", "Báo cáo"), câu hỏi và câu trả lời được lưu kèm để quản trị viên xem; quản trị viên không thấy email hay tên của bạn.',
    'Chúng tôi có thể tắt trợ lý bất cứ lúc nào; khi đó lịch sử cũ vẫn được giữ và bạn vẫn xoá được ở Hồ sơ.',
  ],
};

// Q446 (PO 11/12/2026, M7.5b B2), sentence 7 Q466 (M7.5a). Sentence 1 is Q441, the iPhone camera dialog:
// the web has no constant of it, a test keeps it equal to mobile/app.json.
export const PRIVACY_CAMERA_NOTES = {
  title: 'Tra từ bằng camera',
  items: [
    'Hán Lộ dùng camera để chụp chữ Hán rồi nhận chữ ngay trên máy. Ảnh không được gửi đi.',
    'Bạn cũng có thể chọn một ảnh có sẵn bằng trình chọn ảnh của máy; app không xin quyền vào thư viện ảnh và chỉ đọc đúng ảnh bạn chọn.',
    'Ảnh chỉ nằm tạm trên máy trong lúc nhận chữ rồi bị xoá ngay; ảnh không được lưu vào thư viện ảnh và không được gửi đi. Chỉ chữ bạn chọn rồi bấm "Tra cứu từ điển" mới được gửi tới từ điển của Hán Lộ, như khi bạn gõ tìm.',
    'Trên Android, việc nhận chữ dùng Google ML Kit chạy trên máy. ML Kit gửi cho Google số liệu kỹ thuật (loại máy, phiên bản app, hiệu năng, mã lỗi) kèm một mã theo lượt cài app; không gửi ảnh hay chữ nhận được.',
    'Trên iPhone, việc nhận chữ dùng Apple Vision có sẵn trong máy.',
    'Trên Android, khi máy còn cho hỏi quyền camera, app giải thích bằng tiếng Việt trước khi hệ thống xin quyền; trên iPhone, hộp xin quyền của hệ thống hiện câu ở trên. Bạn tắt quyền camera trong cài đặt của máy bất cứ lúc nào.',
    // Q466 (M7.5a): the handwriting tab of the same screen.
    'Nét bạn viết chỉ được dùng trên máy để nhận chữ, không được lưu hay gửi đi.',
  ],
};

// Q487 (PO 11/12/2026, M7.3): the study reminder is scheduled on the phone.
export const PRIVACY_REMINDER_NOTES = {
  title: 'Nhắc học',
  items: [
    'Nhắc học được đặt lịch ngay trên máy bạn; Hán Lộ không gửi mã thiết bị lên máy chủ.',
  ],
};

/** The sections of the page, in order (Q445: the camera follows the AI; M7.3: then the reminder). */
export const PRIVACY_FEATURE_NOTES = [
  PRIVACY_AI_NOTES,
  PRIVACY_CAMERA_NOTES,
  PRIVACY_REMINDER_NOTES,
];
