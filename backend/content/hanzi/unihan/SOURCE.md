# Unicode Unihan – bộ thủ của chữ Hán (M3.4d)

- Nguồn: Unicode Character Database 17.0.0, tải 12/12/2026 từ `https://www.unicode.org/Public/17.0.0/ucd/`.
  - `Unihan.zip`: sha256 `f7a48b2b545acfaa77b2d607ae28747404ce02baefee16396c5d2d7a8ef34b5e`; trong đó dùng
    `Unihan_IRGSources.txt` (`kRSUnicode`, `kTotalStrokes`): sha256
    `d1c817dd7db84295dab0643c277d97c2fa742c245f8824e6736c2a0935095325`.
  - `CJKRadicals.txt`: sha256 `826f83be25cd18fb8a5015a514704504e1982e840ea14d058bf583e1cc620c83`.
- Giấy phép: **Unicode License v3** (`LICENSE.txt`, giữ nguyên văn). PO duyệt nguồn 12/12/2026 (Q494).

`characters.tsv`: `chữ<TAB>mã bộ` cho đúng 2970 chữ của từ vựng HSK 3.0 cấp 1–9 (cùng tập với dữ liệu nét). Chữ có
nhiều giá trị `kRSUnicode` thì lấy giá trị đầu (UAX #38). Mã có dấu nháy là dạng giản thể của bộ (`149'` = 讠).

`radicals.tsv`: `mã bộ<TAB>chữ của bộ<TAB>số nét` cho 209 bộ (kể cả dạng giản thể) mà các chữ trên dùng.
Mười một bộ được đổi sang chữ và số nét của chữ giản thể (Unihan cho dạng truyền thống): 23 匸 → 匚, 35 夊 → 夂, 54 廴 3 → 2 nét, 63 戶 → 户 4 nét,
140 艸 → 艹 3 nét, 162 辵 → 辶 3 nét, 163 邑 → 阝 2 nét, 170 阜 → 阝 2 nét, 174 靑 → 青 8 nét, 188 骨 10 → 9 nét,
201 黃 12 → 黄 11 nét. Bộ có nhiều dạng tuỳ chữ (手/扌, 心/忄) nằm ở `../radical-forms.tsv`.

Không đưa tệp Unihan gốc vào repo. `kVietnamese` trộn âm Nôm và thiếu 1503/2970 chữ giản thể, nên chỉ làm gợi ý khi
soạn âm Hán Việt (`../han-viet/`), không nhập thẳng. Không dùng `dictionary.txt` của Make Me a Hanzi (LGPL).

Tạo lại đúng từng byte (dừng nếu sha256 của tệp tải về khác):

```bash
npm run dictionary:build:unihan -- /đường/dẫn/Unihan_IRGSources.txt /đường/dẫn/CJKRadicals.txt
```

Nạp: `npm run dictionary:import:hanzi-info` (idempotent).
