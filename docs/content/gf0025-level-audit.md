# Đối chiếu từ HSK2–HSK7–9 với GF0025-2021 (M1.1)

So `Word`/`WordLevel` với `backend/scripts/dictionary/raw/gf0025-hsk*.csv` bằng
`backend/scripts/dictionary/audit-gf0025-levels.ts`. HSK1 đã làm 17/11/2026 (`hsk1-audit.md`).

## Duyệt (Q493)

- Soạn: Claude (script ở trên), 12/12/2026.
- Duyệt: 3 agent Claude độc lập, mỗi agent một lô (HSK2–4, HSK5–6, HSK7–9), viết script kiểm riêng, không dùng code của
  script soạn; 12/12/2026. Kiểm 381 dòng thay đổi: 0 dòng bị loại.
- Sau khi duyệt, 3 dòng "gỡ cấp" (出血, 献血, 泄露) được bỏ khỏi bản sửa vì gỡ thì từ mất hẳn khỏi HSK7–9; còn 378 dòng.
- Vòng review đối kháng cùng ngày thêm 11 dòng chữ phồn thể (cuối danh sách): chữ phồn thể vẫn theo cách đọc cũ sau khi sửa thanh.
  Hai agent độc lập với người soạn (một tìm, một kiểm lại) xác nhận 10 dòng với CC-CEDICT; dòng 几 (HSK1, sót từ 17/11) do test
  tìm ra, chỉ có test xác nhận.
- SHA-256 phần danh sách (từ `### HSK2` tới hết file): `1dc1b1b5f64aadc0885510a3f9b29131bf5c4887dcf33df560a6ae8991985a08`.
- SHA-256 migration `20261214130100_hsk2_9_reading_fix_gf0025`: `8f1541c96526951c44e4b16ecd9ff735f97bca1f65e8dd86acb979b444e58428`.
- PO xem mẫu ngẫu nhiên và có quyền huỷ lô.

## Luật

| Loại | Việc làm | Số dòng |
| --- | --- | --- |
| sửa thanh | `Word.pinyinTone` theo chuẩn, kể cả khi từ điển hiện đại đọc khác (như HSK1) | 217 |
| gỡ cấp | bỏ `WordLevel` của cách đọc hay chữ không thuộc cấp; không xoá `Word` | 141 |
| gán cấp | thêm `WordLevel` cho `Word` đã có mà chưa thuộc cấp nào | 20 |
| phồn thể | `Word.traditional` theo CC-CEDICT của cách đọc vừa sửa | 11 |
| chỉ báo | không đổi dữ liệu, lý do ở cột "Hiện tại" | 148 |

Thứ tự áp dụng là gỡ, sửa thanh, gán: một cách đọc có thể rời cấp thấp để sang cấp cao (圈 juàn: HSK4 → HSK7–9).

Việc còn lại ngoài bản sửa này: 47 cách đọc cần dòng `Word` riêng theo thanh (只 zhī cạnh 只 zhǐ, 为 wéi, 得 de, …, cách làm như
干 ở Q358), 27 mục không có trong CC-CEDICT, và 3 từ chỉ có cách đọc khác (出血, 献血, 泄露).

## Nguồn sự thật

| Việc | Script | Phạm vi |
| --- | --- | --- |
| Cấp và thanh | `audit-gf0025-levels.ts` | HSK2–HSK7–9; danh sách bên dưới |
| Cấp và thanh | `audit-hsk1-readings.ts` | HSK1 (17/11/2026) |
| Tách dòng `Word` theo thanh | `split-gf0025-readings.ts` | chỉ HSK2–HSK3, đọc mục `needs_split` của `audit-gf0025-levels.ts`, không tự so lại cấp |

15/12/2026: 8 trong 9 mục HSK2–HSK3 cần tách đã có dòng riêng (migration `20261215100000_hsk2_hsk3_reading_split`, runbook P0 §57):
倒 dào, 得 de, 过 guo, 头 tou, 背 bēi, 为 wéi, 只 zhī, 精神 jīngshen. Còn 实在 shízai (CC-CEDICT không có) và các mục
HSK4–HSK7–9, làm khi soạn nghĩa các cấp đó. Danh sách bên dưới giữ nguyên như lúc duyệt 12/12/2026.

## Danh sách

### HSK2

| Loại | Mã GF | Chữ | Hiện tại | Theo GF0025 |
| --- | --- | --- | --- | --- |
| sửa thanh | L2-0183 | 刚刚 | gang1 gang5 | gang1 gang1 |
| sửa thanh | L2-0730 | 只 | zhi1 | zhi3 |
| sửa thanh | L2-0573 | 味道 | wei4 dao5 | wei4 dao4 |
| sửa thanh | L2-0001 | 啊 | a1 | a5 |
| sửa thanh | L2-0574 | 喂 | wei2 | wei4 |
| sửa thanh | L2-0058 | 场 | chang2 | chang3 |
| sửa thanh | L2-0237 | 坏处 | huai4 chu5 | huai4 chu4 |
| sửa thanh | L2-0645 | 夜里 | ye4 li5 | ye4 li3 |
| sửa thanh | L2-0518 | 太阳 | tai4 yang5 | tai4 yang2 |
| sửa thanh | L2-0215 | 好处 | hao3 chu3 | hao3 chu4 |
| sửa thanh | L2-0613 | 心里 | xin1 li5 | xin1 li3 |
| sửa thanh | L2-0519 | 态度 | tai4 du5 | tai4 du4 |
| sửa thanh | L2-0017 | 背 | bei1 | bei4 |
| sửa thanh | L2-0162 | 放下 | fang4 xia4 | fang4 xia5 |
| sửa thanh | L2-0198 | 故事 | gu4 shi4 | gu4 shi5 |
| sửa thanh | L2-0280 | 教学 | jiao1 xue2 | jiao4 xue2 |
| sửa thanh | L2-0707 | 早晨 | zao3 chen2 | zao3 chen5 |
| sửa thanh | L2-0187 | 更 | geng1 | geng4 |
| sửa thanh | L2-0570 | 为 | wei2 | wei4 |
| sửa thanh | L2-0718 | 照顾 | zhao4 gu5 | zhao4 gu4 |
| sửa thanh | L2-0415 | 片 | pian1 | pian4 |
| sửa thanh | L2-0361 | 留下 | liu2 xia4 | liu2 xia5 |
| sửa thanh | L2-0288 | 节 | jie1 | jie2 |
| sửa thanh | L2-0291 | 结果 | jie1 guo3 | jie2 guo3 |
| sửa thanh | L2-0343 | 老是 | lao3 shi5 | lao3 shi4 |
| sửa thanh | L2-0705 | 脏 | zang4 | zang1 |
| sửa thanh | L2-0113 | 道理 | dao4 li5 | dao4 li3 |
| gỡ cấp | — | 万 | mo4 | không thuộc cấp |
| gỡ cấp | — | 便宜 | bian4 yi2 | không thuộc cấp |
| gỡ cấp | — | 假 | gei1 | không thuộc cấp |
| gỡ cấp | — | 卡 | qia3 | không thuộc cấp |
| gỡ cấp | — | 句 | gou1 | không thuộc cấp |
| gỡ cấp | — | 咱 | za2 | không thuộc cấp |
| gỡ cấp | — | 度 | duo2 | không thuộc cấp |
| gỡ cấp | — | 弄 | long4 | không thuộc cấp |
| gỡ cấp | — | 得 | dei3 | không thuộc cấp |
| gỡ cấp | — | 提 | di1 | không thuộc cấp |
| gỡ cấp | — | 数 | shuo4 | không thuộc cấp |
| gỡ cấp | — | 查 | zha1 | không thuộc cấp |
| gỡ cấp | — | 省 | xing3 | không thuộc cấp |
| gỡ cấp | — | 示 | shi4 | không thuộc cấp |
| gỡ cấp | — | 离 | chi1 | không thuộc cấp |
| gỡ cấp | — | 称 | chen4 | không thuộc cấp |
| gỡ cấp | — | 红 | gong1 | không thuộc cấp |
| gỡ cấp | — | 绿 | lu4 | không thuộc cấp |
| gỡ cấp | — | 脚 | jue2 | không thuộc cấp |
| gỡ cấp | — | 角 | jue2 | không thuộc cấp |
| gỡ cấp | — | 重点 | chong2 dian3 | không thuộc cấp |
| gỡ cấp | — | 骑 | ji4 | không thuộc cấp |
| gỡ cấp | — | 鸟 | diao3 | không thuộc cấp |
| gán cấp | L2-0029 | 表示 | chưa có cấp | biao3 shi4 |
| gán cấp | L2-0722 | 这时 | chưa có cấp | zhe4 shi2 |
| chỉ báo | L2-0034 | 不太 | CC-CEDICT không có | bù tài |
| chỉ báo | L2-0044 | 不一会儿 | CC-CEDICT không có | bù yīhuìr |
| chỉ báo | L2-0111 | 倒 | cần dòng `Word` riêng theo thanh | dào |
| chỉ báo | L2-0118 | 得 | cần dòng `Word` riêng theo thanh | de |
| chỉ báo | L2-0120 | 等 | đã thuộc cấp thấp hơn | děng |
| chỉ báo | L2-0145 | 对 | đã thuộc cấp thấp hơn | duì |
| chỉ báo | L2-0148 | 多 | đã thuộc cấp thấp hơn | duō |
| chỉ báo | L2-0164 | 分 | đã thuộc cấp thấp hơn | fēn |
| chỉ báo | L2-0210 | 过 | cần dòng `Word` riêng theo thanh | guo |
| chỉ báo | L2-0214 | 好 | đã thuộc cấp thấp hơn | hǎo |
| chỉ báo | L2-0232 | 花 | đã thuộc cấp thấp hơn | huā |
| chỉ báo | L2-0243 | 回 | đã thuộc cấp thấp hơn | huí |
| chỉ báo | L2-0245 | 会 | đã thuộc cấp thấp hơn | huì |
| chỉ báo | L2-0257 | 家 | đã thuộc cấp thấp hơn | jiā |
| chỉ báo | L2-0264 | 见过 | CC-CEDICT không có | jiànguo |
| chỉ báo | L2-0339 | 老 | đã thuộc cấp thấp hơn | lǎo |
| chỉ báo | L2-0356 | 两 | đã thuộc cấp thấp hơn | liǎng |
| chỉ báo | L2-0387 | 那 | đã thuộc cấp thấp hơn | nà |
| chỉ báo | L2-0390 | 那时 | biến thể của mục đã có | nà shí |
| chỉ báo | L2-0488 | 实在 | cần dòng `Word` riêng theo thanh | shízai |
| chỉ báo | L2-0500 | 熟 | biến thể của mục đã có | shóu |
| chỉ báo | L2-0507 | 送到 | CC-CEDICT không có | sòngdào |
| chỉ báo | L2-0550 | 头 | cần dòng `Word` riêng theo thanh | tou |
| chỉ báo | L2-0589 | 下 | đã thuộc cấp thấp hơn | xià |
| chỉ báo | L2-0602 | 小 | đã thuộc cấp thấp hơn | xiǎo |
| chỉ báo | L2-0649 | 一会儿 | đã thuộc cấp thấp hơn | yīhuìr |
| chỉ báo | L2-0686 | 有一点儿 | biến thể của mục đã có | yǒuyīdiǎnr |
| chỉ báo | L2-0713 | 站 | đã thuộc cấp thấp hơn | zhàn |
| chỉ báo | L2-0722 | 这时候 | CC-CEDICT không có | zhè shíhou |

### HSK3

| Loại | Mã GF | Chữ | Hiện tại | Theo GF0025 |
| --- | --- | --- | --- | --- |
| sửa thanh | L3-0773 | 下来 | xia4 lai5 | xia4 lai2 |
| sửa thanh | L3-0659 | 事实上 | shi4 shi2 shang4 | shi4 shi2 shang5 |
| sửa thanh | L3-0598 | 任 | ren2 | ren4 |
| sửa thanh | L3-0910 | 值得 | zhi2 de5 | zhi2 de2 |
| sửa thanh | L3-0335 | 价钱 | jia4 qian5 | jia4 qian2 |
| sửa thanh | L3-0444 | 力量 | li4 liang5 | li4 liang4 |
| sửa thanh | L3-0301 | 化 | hua1 | hua4 |
| sửa thanh | L3-0315 | 基本上 | ji1 ben3 shang5 | ji1 ben3 shang4 |
| sửa thanh | L3-0241 | 工夫 | gong1 fu1 | gong1 fu5 |
| sửa thanh | L3-0295 | 后面 | hou4 mian5 | hou4 mian4 |
| sửa thanh | L3-0036 | 本事 | ben3 shi4 | ben3 shi5 |
| sửa thanh | L3-0633 | 生意 | sheng1 yi4 | sheng1 yi5 |
| sửa thanh | L3-0412 | 看上去 | kan4 shang5 qu5 | kan4 shang4 qu4 |
| sửa thanh | L3-0411 | 看起来 | kan4 qi3 lai5 | kan4 qi3 lai2 |
| sửa thanh | L3-0359 | 结实 | jie1 shi2 | jie1 shi5 |
| sửa thanh | L3-0195 | 费用 | fei4 yong4 | fei4 yong5 |
| sửa thanh | L3-0260 | 关系 | guan1 xi5 | guan1 xi4 |
| gỡ cấp | — | 传 | zhuan4 | không thuộc cấp |
| gỡ cấp | — | 区 | ou1 | không thuộc cấp |
| gỡ cấp | — | 厂 | han3 | không thuộc cấp |
| gỡ cấp | — | 合 | ge3 | không thuộc cấp |
| gỡ cấp | — | 大夫 | da4 fu1 | không thuộc cấp |
| gỡ cấp | — | 属 | zhu3 | không thuộc cấp |
| gỡ cấp | — | 强 | jiang4 | không thuộc cấp |
| gỡ cấp | — | 所长 | suo3 chang2 | không thuộc cấp |
| gỡ cấp | — | 朝 | zhao1 | không thuộc cấp |
| gỡ cấp | — | 乐 | yue4 | không thuộc cấp |
| gỡ cấp | — | 乐 | lao4 | không thuộc cấp |
| gỡ cấp | — | 派 | pa1 | không thuộc cấp |
| gỡ cấp | — | 汤 | shang1 | không thuộc cấp |
| gỡ cấp | — | 约 | yao1 | không thuộc cấp |
| gỡ cấp | — | 系 | ji4 | không thuộc cấp |
| gỡ cấp | — | 胖 | pan2 | không thuộc cấp |
| gỡ cấp | — | 血 | xue4 | không thuộc cấp |
| gỡ cấp | — | 亲 | qing4 | không thuộc cấp |
| gỡ cấp | — | 转 | zhuai3 | không thuộc cấp |
| gỡ cấp | — | 追 | dui1 | không thuộc cấp |
| gỡ cấp | — | 板 | pan4 | không thuộc cấp |
| gán cấp | L3-0101 | 重 | chưa có cấp | chong2 |
| gán cấp | L3-0283 | 行 | chưa có cấp | hang2 |
| gán cấp | L3-0318 | 极了 | chưa có cấp | ji2 le5 |
| gán cấp | L3-0455 | 了 | chưa có cấp | liao3 |
| chỉ báo | L3-0009 | 白 | đã thuộc cấp thấp hơn | bái |
| chỉ báo | L3-0028 | 背 | cần dòng `Word` riêng theo thanh | bēi |
| chỉ báo | L3-0192 | 放到 | CC-CEDICT không có | fàngdào |
| chỉ báo | L3-0279 | 过去 | đã thuộc cấp thấp hơn | guòqù |
| chỉ báo | L3-0301 | 现代化 | biến thể của mục đã có | xiàndàihuà |
| chỉ báo | L3-0355 | 叫 | đã thuộc cấp thấp hơn | jiào |
| chỉ báo | L3-0387 | 精神 | cần dòng `Word` riêng theo thanh | jīngshen |
| chỉ báo | L3-0475 | 毛 | đã thuộc cấp thấp hơn | máo |
| chỉ báo | L3-0487 | 米 | đã thuộc cấp thấp hơn | mǐ |
| chỉ báo | L3-0508 | 能不能 | CC-CEDICT không có | néng bu néng |
| chỉ báo | L3-0521 | 怕 | đã thuộc cấp thấp hơn | pà |
| chỉ báo | L3-0523 | 排 | đã thuộc cấp thấp hơn | pái |
| chỉ báo | L3-0628 | 生 | đã thuộc cấp thấp hơn | shēng |
| chỉ báo | L3-0724 | 头 | đã thuộc cấp thấp hơn | tóu |
| chỉ báo | L3-0751 | 为 | cần dòng `Word` riêng theo thanh | wéi |
| chỉ báo | L3-0800 | 信 | đã thuộc cấp thấp hơn | xìn |
| chỉ báo | L3-0896 | 正 | đã thuộc cấp thấp hơn | zhèng |
| chỉ báo | L3-0905 | 只 | cần dòng `Word` riêng theo thanh | zhī |

### HSK4

| Loại | Mã GF | Chữ | Hiện tại | Theo GF0025 |
| --- | --- | --- | --- | --- |
| sửa thanh | L4-0621 | 上个月 | shang4 ge4 yue4 | shang4 ge5 yue4 |
| sửa thanh | L4-0785 | 下个月 | xia4 ge4 yue4 | xia4 ge5 yue4 |
| sửa thanh | L4-0788 | 下载 | xia4 zai3 | xia4 zai4 |
| sửa thanh | L4-0602 | 人家 | ren2 jia1 | ren2 jia5 |
| sửa thanh | L4-0758 | 位置 | wei4 zhi5 | wei4 zhi4 |
| sửa thanh | L4-0717 | 停下 | ting2 xia4 | ting2 xia5 |
| sửa thanh | L4-0125 | 刺 | ci1 | ci4 |
| sửa thanh | L4-0661 | 受不了 | shou4 bu4 liao3 | shou4 bu5 liao3 |
| sửa thanh | L4-0442 | 口袋 | kou3 dai4 | kou3 dai5 |
| sửa thanh | L4-0318 | 合同 | he2 tong5 | he2 tong2 |
| sửa thanh | L4-0840 | 呀 | ya1 | ya5 |
| sửa thanh | L4-0213 | 恶心 | e3 xin1 | e3 xin5 |
| sửa thanh | L4-0143 | 大方 | da4 fang1 | da4 fang5 |
| sửa thanh | L4-0152 | 大爷 | da4 ye2 | da4 ye5 |
| sửa thanh | L4-0252 | 夫人 | fu1 ren5 | fu1 ren2 |
| sửa thanh | L4-0565 | 妻子 | qi1 zi3 | qi1 zi5 |
| sửa thanh | L4-0691 | 孙子 | sun1 zi3 | sun1 zi5 |
| sửa thanh | L4-0834 | 学问 | xue2 wen4 | xue2 wen5 |
| sửa thanh | L4-0790 | 鲜 | xian3 | xian1 |
| sửa thanh | L4-0097 | 尺寸 | chi3 cun5 | chi3 cun4 |
| sửa thanh | L4-0656 | 手里 | shou3 li3 | shou3 li5 |
| sửa thanh | L4-0939 | 折 | zhe1 | zhe2 |
| sửa thanh | L4-0398 | 教训 | jiao4 xun5 | jiao4 xun4 |
| sửa thanh | L4-0434 | 看来 | kan4 lai5 | kan4 lai2 |
| sửa thanh | L4-0402 | 结 | jie1 | jie2 |
| sửa thanh | L4-0461 | 老婆 | lao3 po2 | lao3 po5 |
| sửa thanh | L4-0112 | 处 | chu3 | chu4 |
| sửa thanh | L4-0935 | 着 | zhao1 | zhao2 |
| gỡ cấp | — | 俩 | liang3 | không thuộc cấp |
| gỡ cấp | — | 单 | shan4 | không thuộc cấp |
| gỡ cấp | — | 单 | chan2 | không thuộc cấp |
| gỡ cấp | — | 圈 | juan1 | không thuộc cấp |
| gỡ cấp | — | 尺 | che3 | không thuộc cấp |
| gỡ cấp | — | 底 | de5 | không thuộc cấp |
| gỡ cấp | — | 折 | she2 | không thuộc cấp |
| gỡ cấp | — | 曾 | zeng1 | không thuộc cấp |
| gỡ cấp | — | 末 | me5 | không thuộc cấp |
| gỡ cấp | — | 浅 | jian1 | không thuộc cấp |
| gỡ cấp | — | 无 | mo2 | không thuộc cấp |
| gỡ cấp | — | 耕 | geng1 | không thuộc cấp |
| gỡ cấp | — | 色 | shai3 | không thuộc cấp |
| gỡ cấp | — | 落 | la4 | không thuộc cấp |
| gỡ cấp | — | 落 | lao4 | không thuộc cấp |
| gỡ cấp | — | 盖 | ge3 | không thuộc cấp |
| gỡ cấp | — | 薄 | bo2 | không thuộc cấp |
| gỡ cấp | — | 降 | xiang2 | không thuộc cấp |
| gán cấp | L4-0172 | 得 | chưa có cấp | dei3 |
| gán cấp | L4-0242 | 分之 | chưa có cấp | fen1 zhi1 |
| gán cấp | L4-0364 | 系 | chưa có cấp | ji4 |
| gán cấp | L4-0612 | 森林 | chưa có cấp | sen1 lin2 |
| gán cấp | L4-0935 | 着 | chưa có cấp | zhao2 |
| chỉ báo | L4-0002 | 啊 | cần dòng `Word` riêng theo thanh | ā |
| chỉ báo | L4-0046 | 别 | đã thuộc cấp thấp hơn | bié |
| chỉ báo | L4-0051 | 并 | đã thuộc cấp thấp hơn | bìng |
| chỉ báo | L4-0059 | 才 | đã thuộc cấp thấp hơn | cái |
| chỉ báo | L4-0107 | 出口 | đã thuộc cấp thấp hơn | chūkǒu |
| chỉ báo | L4-0124 | 次 | đã thuộc cấp thấp hơn | cì |
| chỉ báo | L4-0134 | 打 | cần dòng `Word` riêng theo thanh | dá |
| chỉ báo | L4-0170 | 倒车 | cần dòng `Word` riêng theo thanh | dàochē |
| chỉ báo | L4-0181 | 地方 | cần dòng `Word` riêng theo thanh | dìfāng |
| chỉ báo | L4-0288 | 关 | đã thuộc cấp thấp hơn | guān |
| chỉ báo | L4-0317 | 好 | cần dòng `Word` riêng theo thanh | hào |
| chỉ báo | L4-0327 | 花 | đã thuộc cấp thấp hơn | huā |
| chỉ báo | L4-0329 | 划 | cần dòng `Word` riêng theo thanh | huà |
| chỉ báo | L4-0340 | 火 | đã thuộc cấp thấp hơn | huǒ |
| chỉ báo | L4-0429 | 卷 | cần dòng `Word` riêng theo thanh | juàn |
| chỉ báo | L4-0441 | 空 | cần dòng `Word` riêng theo thanh | kòng |
| chỉ báo | L4-0531 | 哪 | cần dòng `Word` riêng theo thanh | na |
| chỉ báo | L4-0714 | 挑 | cần dòng `Word` riêng theo thanh | tiǎo |
| chỉ báo | L4-0718 | 挺 | đã thuộc cấp thấp hơn | tǐng |
| chỉ báo | L4-0760 | 喂 | đã thuộc cấp thấp hơn | wèi |
| chỉ báo | L4-0853 | 眼里 | CC-CEDICT không có | yǎnli |
| chỉ báo | L4-0860 | 要 | đã thuộc cấp thấp hơn | yào |
| chỉ báo | L4-0897 | 有劲儿 | CC-CEDICT không có | yǒujìnr |
| chỉ báo | L4-0952 | 支 | đã thuộc cấp thấp hơn | zhī |
| chỉ báo | L4-0964 | 种 | cần dòng `Word` riêng theo thanh | zhòng |

### HSK5

| Loại | Mã GF | Chữ | Hiện tại | Theo GF0025 |
| --- | --- | --- | --- | --- |
| sửa thanh | L5-0482 | 令 | ling2 | ling4 |
| sửa thanh | L5-0188 | 倒是 | dao4 shi5 | dao4 shi4 |
| sửa thanh | L5-0406 | 尽可能 | jin3 ke3 neng2 | jin4 ke3 neng2 |
| sửa thanh | L5-0677 | 剩下 | sheng4 xia4 | sheng4 xia5 |
| sửa thanh | L5-0691 | 势力 | shi4 li5 | shi4 li4 |
| sửa thanh | L5-1011 | 只不过 | zhi3 bu5 guo4 | zhi3 bu4 guo4 |
| sửa thanh | L5-0003 | 岸上 | an4 shang4 | an4 shang5 |
| sửa thanh | L5-0997 | 挣 | zheng1 | zheng4 |
| sửa thanh | L5-0591 | 抢 | qiang1 | qiang3 |
| sửa thanh | L5-0945 | 月饼 | yue4 bing3 | yue4 bing5 |
| sửa thanh | L5-0314 | 汗 | han2 | han4 |
| sửa thanh | L5-0349 | 活泼 | huo2 po5 | huo2 po1 |
| sửa thanh | L5-0708 | 熟悉 | shu2 xi1 | shu2 xi5 |
| sửa thanh | L5-0489 | 码头 | ma3 tou5 | ma3 tou2 |
| sửa thanh | L5-0151 | 答 | da1 | da2 |
| sửa thanh | L5-0144 | 聪明 | cong1 ming5 | cong1 ming2 |
| sửa thanh | L5-0491 | 买卖 | mai3 mai4 | mai3 mai5 |
| sửa thanh | L5-0487 | 逻辑 | luo2 ji5 | luo2 ji2 |
| gỡ cấp | — | 乘 | sheng4 | không thuộc cấp |
| gỡ cấp | — | 乙 | zhe2 | không thuộc cấp |
| gỡ cấp | — | 价 | jie4 | không thuộc cấp |
| gỡ cấp | — | 咳 | hai1 | không thuộc cấp |
| gỡ cấp | — | 吓 | he4 | không thuộc cấp |
| gỡ cấp | — | 大都 | da4 dou1 | không thuộc cấp |
| gỡ cấp | — | 夹 | ga1 | không thuộc cấp |
| gỡ cấp | — | 将 | qiang1 | không thuộc cấp |
| gỡ cấp | — | 广 | yan3 | không thuộc cấp |
| gỡ cấp | — | 弹 | dan4 | không thuộc cấp |
| gỡ cấp | — | 得了 | de2 liao3 | không thuộc cấp |
| gỡ cấp | — | 拾 | she4 | không thuộc cấp |
| gỡ cấp | — | 洞 | tong2 | không thuộc cấp |
| gỡ cấp | — | 温和 | wen1 huo5 | không thuộc cấp |
| gỡ cấp | — | 臭 | xiu4 | không thuộc cấp |
| gỡ cấp | — | 蛇 | yi2 | không thuộc cấp |
| gán cấp | L5-0456 | 落 | chưa có cấp | la4 |
| chỉ báo | L5-0036 | 编辑 | cần dòng `Word` riêng theo thanh | biānji |
| chỉ báo | L5-0087 | 差一点儿 | biến thể của mục đã có | chàyīdiǎnr |
| chỉ báo | L5-0101 | 称 | đã thuộc cấp thấp hơn | chēng |
| chỉ báo | L5-0108 | 城里 | CC-CEDICT không có | chénglǐ |
| chỉ báo | L5-0153 | 打 | đã thuộc cấp thấp hơn | dǎ |
| chỉ báo | L5-0246 | 封 | đã thuộc cấp thấp hơn | fēng |
| chỉ báo | L5-0295 | 怪 | đã thuộc cấp thấp hơn | guài |
| chỉ báo | L5-0441 | 刻 | đã thuộc cấp thấp hơn | kè |
| chỉ báo | L5-0530 | 牛 | đã thuộc cấp thấp hơn | niú |
| chỉ báo | L5-0637 | 散 | cần dòng `Word` riêng theo thanh | sǎn |
| chỉ báo | L5-0645 | 扇 | cần dòng `Word` riêng theo thanh | shàn |
| chỉ báo | L5-0773 | 吐 | cần dòng `Word` riêng theo thanh | tù |
| chỉ báo | L5-0893 | 一下儿 | đã thuộc cấp thấp hơn | yīxiàr |
| chỉ báo | L5-0908 | 应 | cần dòng `Word` riêng theo thanh | yìng |

### HSK6

| Loại | Mã GF | Chữ | Hiện tại | Theo GF0025 |
| --- | --- | --- | --- | --- |
| sửa thanh | L6-0787 | 趟 | tang1 | tang4 |
| sửa thanh | L6-0953 | 一路上 | yi1 lu4 shang4 | yi1 lu4 shang5 |
| sửa thanh | L6-1137 | 作 | zuo1 | zuo4 |
| sửa thanh | L6-0458 | 尽 | jin3 | jin4 |
| sửa thanh | L6-0834 | 哇 | wa1 | wa5 |
| sửa thanh | L6-0521 | 啦 | la1 | la5 |
| sửa thanh | L6-0566 | 嘛 | ma2 | ma5 |
| sửa thanh | L6-0371 | 好学 | hao3 xue2 | hao4 xue2 |
| sửa thanh | L6-0002 | 挨 | ai1 | ai2 |
| sửa thanh | L6-0297 | 杆 | gan1 | gan3 |
| sửa thanh | L6-0203 | 档 | dang3 | dang4 |
| sửa thanh | L6-1059 | 正当 | zheng4 dang1 | zheng4 dang4 |
| sửa thanh | L6-0616 | 泡 | pao1 | pao4 |
| sửa thanh | L6-0400 | 混 | hun2 | hun4 |
| sửa thanh | L6-0617 | 炮 | pao2 | pao4 |
| sửa thanh | L6-1032 | 炸 | zha2 | zha4 |
| sửa thanh | L6-0983 | 用处 | yong4 chu5 | yong4 chu4 |
| sửa thanh | L6-0201 | 当天 | dang1 tian1 | dang4 tian1 |
| sửa thanh | L6-0503 | 看好 | kan1 hao3 | kan4 hao3 |
| sửa thanh | L6-0027 | 背着 | bei1 zhe5 | bei4 zhe5 |
| sửa thanh | L6-0999 | 与 | yu2 | yu3 |
| sửa thanh | L6-0634 | 铺 | pu4 | pu1 |
| sửa thanh | L6-0906 | 薪水 | xin1 shui3 | xin1 shui5 |
| sửa thanh | L6-0298 | 赶不上 | gan3 bu4 shang4 | gan3 bu5 shang4 |
| sửa thanh | L6-0781 | 踏 | ta1 | ta4 |
| sửa thanh | L6-1132 | 钻 | zuan4 | zuan1 |
| sửa thanh | L6-0238 | 队伍 | dui4 wu3 | dui4 wu5 |
| gỡ cấp | — | 佛 | fu2 | không thuộc cấp |
| gỡ cấp | — | 便 | pian2 | không thuộc cấp |
| gỡ cấp | — | 侧 | zhai1 | không thuộc cấp |
| gỡ cấp | — | 同行 | tong2 xing2 | không thuộc cấp |
| gỡ cấp | — | 埋 | man2 | không thuộc cấp |
| gỡ cấp | — | 塞 | se4 | không thuộc cấp |
| gỡ cấp | — | 扁 | pian1 | không thuộc cấp |
| gỡ cấp | — | 炮 | bao1 | không thuộc cấp |
| gỡ cấp | — | 番 | pan1 | không thuộc cấp |
| gỡ cấp | — | 粥 | yu4 | không thuộc cấp |
| gỡ cấp | — | 扎 | za1 | không thuộc cấp |
| gỡ cấp | — | 罢了 | ba4 liao3 | không thuộc cấp |
| gỡ cấp | — | 若 | re3 | không thuộc cấp |
| gỡ cấp | — | 藏 | zang4 | không thuộc cấp |
| gỡ cấp | — | 觉 | jue2 | không thuộc cấp |
| gỡ cấp | — | 解 | xie4 | không thuộc cấp |
| gỡ cấp | — | 识 | zhi4 | không thuộc cấp |
| gỡ cấp | — | 赚 | zuan4 | không thuộc cấp |
| gỡ cấp | — | 足 | ju4 | không thuộc cấp |
| gỡ cấp | — | 蹲 | cun2 | không thuộc cấp |
| chỉ báo | L6-0030 | 本 | đã thuộc cấp thấp hơn | běn |
| chỉ báo | L6-0123 | 成 | đã thuộc cấp thấp hơn | chéng |
| chỉ báo | L6-0136 | 冲 | cần dòng `Word` riêng theo thanh | chòng |
| chỉ báo | L6-0199 | 当 | cần dòng `Word` riêng theo thanh | dàng |
| chỉ báo | L6-0368 | 好不容易 | biến thể của mục đã có | hǎobùróngyì |
| chỉ báo | L6-0376 | 很难说 | CC-CEDICT không có | hěn nánshuō |
| chỉ báo | L6-0443 | 节 | đã thuộc cấp thấp hơn | jié |
| chỉ báo | L6-0479 | 局 | đã thuộc cấp thấp hơn | jú |
| chỉ báo | L6-0499 | 看 | cần dòng `Word` riêng theo thanh | kān |
| chỉ báo | L6-0536 | 力 | đã thuộc cấp thấp hơn | lì |
| chỉ báo | L6-0573 | 蒙 | cần dòng `Word` riêng theo thanh | mēng |
| chỉ báo | L6-0752 | 首 | đã thuộc cấp thấp hơn | shǒu |
| chỉ báo | L6-0778 | 所 | đã thuộc cấp thấp hơn | suǒ |
| chỉ báo | L6-0824 | 土 | đã thuộc cấp thấp hơn | tǔ |
| chỉ báo | L6-0957 | 一番 | CC-CEDICT không có | yīfān |
| chỉ báo | L6-1043 | 长 | đã thuộc cấp thấp hơn | zhǎng |
| chỉ báo | L6-1047 | 涨 | cần dòng `Word` riêng theo thanh | zhàng |
| chỉ báo | L6-1079 | 指着 | CC-CEDICT không có | zhǐzhe |
| chỉ báo | L6-1103 | 转 | cần dòng `Word` riêng theo thanh | zhuàn |
| chỉ báo | L6-1104 | 转动 | cần dòng `Word` riêng theo thanh | zhuàndòng |

### HSK7-9

| Loại | Mã GF | Chữ | Hiện tại | Theo GF0025 |
| --- | --- | --- | --- | --- |
| sửa thanh | L7-4884 | 一个劲儿 | yi1 ge4 jin4 r5 | yi1 ge5 jin4 r5 |
| sửa thanh | L7-4939 | 一塌糊涂 | yi1 ta1 hu2 tu5 | yi1 ta1 hu2 tu2 |
| sửa thanh | L7-4885 | 一晃 | yi1 huang3 | yi1 huang4 |
| sửa thanh | L7-3576 | 上头 | shang4 tou2 | shang4 tou5 |
| sửa thanh | L7-0252 | 不见得 | bu4 jian4 de5 | bu4 jian4 de2 |
| sửa thanh | L7-3726 | 世故 | shi4 gu4 | shi4 gu5 |
| sửa thanh | L7-0779 | 倒下 | dao3 xia4 | dao3 xia5 |
| sửa thanh | L7-2315 | 倔 | jue2 | jue4 |
| sửa thanh | L7-5635 | 做生意 | zuo4 sheng1 yi4 | zuo4 sheng1 yi5 |
| sửa thanh | L7-2866 | 免不了 | mian3 bu4 liao3 | mian3 bu5 liao3 |
| sửa thanh | L7-1345 | 公道 | gong1 dao4 | gong1 dao5 |
| sửa thanh | L7-0551 | 出息 | chu1 xi1 | chu1 xi5 |
| sửa thanh | L7-1135 | 分量 | fen1 liang4 | fen4 liang4 |
| sửa thanh | L7-0917 | 动静 | dong4 jing4 | dong4 jing5 |
| sửa thanh | L7-3732 | 势头 | shi4 tou2 | shi4 tou5 |
| sửa thanh | L7-3322 | 勤快 | qin2 kuai4 | qin2 kuai5 |
| sửa thanh | L7-2302 | 卷子 | juan3 zi5 | juan4 zi5 |
| sửa thanh | L7-1054 | 反过来 | fan3 guo5 lai2 | fan3 guo4 lai2 |
| sửa thanh | L7-2381 | 可不是 | ke3 bu5 shi4 | ke3 bu4 shi5 |
| sửa thanh | L7-1127 | 吩咐 | fen1 fu5 | fen1 fu4 |
| sửa thanh | L7-4805 | 咽 | yan1 | yan4 |
| sửa thanh | L7-3040 | 哦 | o2 | o4 |
| sửa thanh | L7-0009 | 唉 | ai1 | ai4 |
| sửa thanh | L7-4761 | 哑 | ya1 | ya3 |
| sửa thanh | L7-5463 | 嘱咐 | zhu3 fu5 | zhu3 fu4 |
| sửa thanh | L7-1423 | 固执 | gu4 zhi2 | gu4 zhi5 |
| sửa thanh | L7-0694 | 大大咧咧 | da4 da4 lie1 lie1 | da4 da5 lie1 lie1 |
| sửa thanh | L7-0714 | 大体上 | da4 ti3 shang4 | da4 ti3 shang5 |
| sửa thanh | L7-0149 | 奔 | ben1 | ben4 |
| sửa thanh | L7-4219 | 妥当 | tuo3 dang5 | tuo3 dang4 |
| sửa thanh | L7-4429 | 媳妇 | xi2 fu4 | xi2 fu5 |
| sửa thanh | L7-4566 | 小气 | xiao3 qi4 | xiao3 qi5 |
| sửa thanh | L7-0038 | 巴不得 | ba1 bu5 de5 | ba1 bu5 de2 |
| sửa thanh | L7-4604 | 心里话 | xin1 li5 hua4 | xin1 li3 hua4 |
| sửa thanh | L7-1384 | 恭维 | gong1 wei5 | gong1 wei2 |
| sửa thanh | L7-0995 | 恶 | e3 | e4 |
| sửa thanh | L7-1741 | 怀里 | huai2 li3 | huai2 li5 |
| sửa thanh | L7-0681 | 打交道 | da3 jiao1 dao4 | da3 jiao1 dao5 |
| sửa thanh | L7-0043 | 把手 | ba3 shou3 | ba3 shou5 |
| sửa thanh | L7-3403 | 拳头 | quan2 tou5 | quan2 tou2 |
| sửa thanh | L7-5477 | 拽 | zhuai1 | zhuai4 |
| sửa thanh | L7-4226 | 挖苦 | wa1 ku3 | wa1 ku5 |
| sửa thanh | L7-2708 | 搂 | lou1 | lou3 |
| sửa thanh | L7-2907 | 摸索 | mo1 suo5 | mo1 suo3 |
| sửa thanh | L7-3123 | 撇 | pie1 | pie3 |
| sửa thanh | L7-0057 | 摆设 | bai3 she4 | bai3 she5 |
| sửa thanh | L7-0932 | 斗 | dou3 | dou4 |
| sửa thanh | L7-0026 | 暗地里 | an4 di4 li5 | an4 di4 li3 |
| sửa thanh | L7-3375 | 曲 | qu1 | qu3 |
| sửa thanh | L7-3803 | 书记 | shu1 ji5 | shu1 ji4 |
| sửa thanh | L7-1314 | 格 | ge1 | ge2 |
| sửa thanh | L7-1317 | 格式 | ge2 shi4 | ge2 shi5 |
| sửa thanh | L7-2864 | 棉花 | mian2 hua5 | mian2 hua1 |
| sửa thanh | L7-0161 | 比不上 | bi3 bu4 shang4 | bi3 bu5 shang4 |
| sửa thanh | L7-0163 | 比试 | bi3 shi4 | bi3 shi5 |
| sửa thanh | L7-0031 | 熬 | ao1 | ao2 |
| sửa thanh | L7-0801 | 灯笼 | deng1 long2 | deng1 long5 |
| sửa thanh | L7-5513 | 状元 | zhuang4 yuan2 | zhuang4 yuan5 |
| sửa thanh | L7-3690 | 狮子 | shi1 zi3 | shi1 zi5 |
| sửa thanh | L7-2812 | 玫瑰 | mei2 gui1 | mei2 gui5 |
| sửa thanh | L7-0765 | 当晚 | dang1 wan3 | dang4 wan3 |
| sửa thanh | L7-3814 | 疏散 | shu1 san3 | shu1 san4 |
| sửa thanh | L7-1024 | 发脾气 | fa1 pi2 qi4 | fa1 pi2 qi5 |
| sửa thanh | L7-4970 | 益处 | yi4 chu5 | yi4 chu4 |
| sửa thanh | L7-3057 | 盘算 | pan2 suan4 | pan2 suan5 |
| sửa thanh | L7-3294 | 瞧不起 | qiao2 bu4 qi3 | qiao2 bu5 qi3 |
| sửa thanh | L7-5026 | 硬朗 | ying4 lang3 | ying4 lang5 |
| sửa thanh | L7-3092 | 碰上 | peng4 shang4 | peng4 shang5 |
| sửa thanh | L7-5613 | 祖宗 | zu3 zong1 | zu3 zong5 |
| sửa thanh | L7-1845 | 祸害 | huo4 hai4 | huo4 hai5 |
| sửa thanh | L7-0471 | 秤 | cheng1 | cheng4 |
| sửa thanh | L7-2418 | 空地 | kong1 di4 | kong4 di4 |
| sửa thanh | L7-3954 | 算计 | suan4 ji5 | suan4 ji4 |
| sửa thanh | L7-1470 | 管子 | guan3 zi3 | guan3 zi5 |
| sửa thanh | L7-2106 | 节气 | jie2 qi5 | jie2 qi4 |
| sửa thanh | L7-3117 | 篇幅 | pian1 fu5 | pian1 fu2 |
| sửa thanh | L7-1663 | 红火 | hong2 huo3 | hong2 huo5 |
| sửa thanh | L7-3297 | 翘 | qiao2 | qiao4 |
| sửa thanh | L7-2536 | 老人家 | lao3 ren2 jia1 | lao3 ren5 jia5 |
| sửa thanh | L7-2539 | 老字号 | lao3 zi4 hao4 | lao3 zi4 hao5 |
| sửa thanh | L7-2537 | 老实说 | lao3 shi2 shuo1 | lao3 shi5 shuo1 |
| sửa thanh | L7-2989 | 能耐 | neng2 nai4 | neng2 nai5 |
| sửa thanh | L7-2760 | 落下 | luo4 xia4 | luo4 xia5 |
| sửa thanh | L7-1575 | 行家 | hang2 jia1 | hang2 jia5 |
| sửa thanh | L7-4840 | 要不是 | yao4 bu5 shi4 | yao4 bu4 shi4 |
| sửa thanh | L7-3740 | 试探 | shi4 tan4 | shi4 tan5 |
| sửa thanh | L7-3889 | 说道 | shuo1 dao4 | shuo1 dao5 |
| sửa thanh | L7-1329 | 跟上 | gen1 shang4 | gen1 shang5 |
| sửa thanh | L7-3983 | 踏上 | ta4 shang4 | ta4 shang5 |
| sửa thanh | L7-2846 | 迷惑 | mi2 huo5 | mi2 huo4 |
| sửa thanh | L7-5124 | 遇上 | yu4 shang4 | yu4 shang5 |
| sửa thanh | L7-2699 | 遛 | liu2 | liu4 |
| sửa thanh | L7-4647 | 醒来 | xing3 lai2 | xing3 lai5 |
| sửa thanh | L7-2146 | 金子 | jin1 zi3 | jin1 zi5 |
| sửa thanh | L7-0892 | 钉 | ding1 | ding4 |
| sửa thanh | L7-2297 | 锯 | ju1 | ju4 |
| sửa thanh | L7-2835 | 门路 | men2 lu4 | men2 lu5 |
| sửa thanh | L7-2964 | 难处 | nan2 chu5 | nan2 chu4 |
| sửa thanh | L7-1425 | 顾不得 | gu4 bu5 de5 | gu4 bu5 de2 |
| sửa thanh | L7-2303 | 圈 | juan1 | juan4 |
| gỡ cấp | — | 丁 | zheng1 | không thuộc cấp |
| gỡ cấp | — | 下调 | xia4 diao4 | không thuộc cấp |
| gỡ cấp | — | 仇 | qiu2 | không thuộc cấp |
| gỡ cấp | — | 俊 | zun4 | không thuộc cấp |
| gỡ cấp | — | 免 | wen4 | không thuộc cấp |
| gỡ cấp | — | 凹 | wa1 | không thuộc cấp |
| gỡ cấp | — | 刨 | bao4 | không thuộc cấp |
| gỡ cấp | — | 削 | xue1 | không thuộc cấp |
| gỡ cấp | — | 剥 | bo1 | không thuộc cấp |
| gỡ cấp | — | 勒 | le4 | không thuộc cấp |
| gỡ cấp | — | 咽 | ye4 | không thuộc cấp |
| gỡ cấp | — | 哦 | e2 | không thuộc cấp |
| gỡ cấp | — | 哼 | hng5 | không thuộc cấp |
| gỡ cấp | — | 宙 | zhou4 | không thuộc cấp |
| gỡ cấp | — | 尿 | sui1 | không thuộc cấp |
| gỡ cấp | — | 屯 | zhun1 | không thuộc cấp |
| gỡ cấp | — | 幢 | chuang2 | không thuộc cấp |
| gỡ cấp | — | 恶 | wu4 | không thuộc cấp |
| gỡ cấp | — | 扒 | pa2 | không thuộc cấp |
| gỡ cấp | — | 扛 | gang1 | không thuộc cấp |
| gỡ cấp | — | 扳 | pan1 | không thuộc cấp |
| gỡ cấp | — | 抹 | ma1 | không thuộc cấp |
| gỡ cấp | — | 拽 | ye4 | không thuộc cấp |
| gỡ cấp | — | 掺 | shan3 | không thuộc cấp |
| gỡ cấp | — | 攒 | cuan2 | không thuộc cấp |
| gỡ cấp | — | 本色 | ben3 shai3 | không thuộc cấp |
| gỡ cấp | — | 壳 | qiao4 | không thuộc cấp |
| gỡ cấp | — | 涌 | chong1 | không thuộc cấp |
| gỡ cấp | — | 澄清 | deng4 qing1 | không thuộc cấp |
| gỡ cấp | — | 琢磨 | zhuo2 mo2 | không thuộc cấp |
| gỡ cấp | — | 盛 | sheng4 | không thuộc cấp |
| gỡ cấp | — | 省事 | xing3 shi4 | không thuộc cấp |
| gỡ cấp | — | 磅 | pang2 | không thuộc cấp |
| gỡ cấp | — | 祭 | zhai4 | không thuộc cấp |
| gỡ cấp | — | 粘 | nian2 | không thuộc cấp |
| gỡ cấp | — | 兹 | ci2 | không thuộc cấp |
| gỡ cấp | — | 虾 | ha2 | không thuộc cấp |
| gỡ cấp | — | 谜 | mei4 | không thuộc cấp |
| gỡ cấp | — | 豁 | hua2 | không thuộc cấp |
| gỡ cấp | — | 铅 | yan2 | không thuộc cấp |
| gỡ cấp | — | 驮 | duo4 | không thuộc cấp |
| gỡ cấp | — | 龟 | jun1 | không thuộc cấp |
| gỡ cấp | — | 龟 | qiu1 | không thuộc cấp |
| gán cấp | L7-2303 | 圈 | chưa có cấp | juan4 |
| gán cấp | L7-3054 | 攀 | chưa có cấp | pan1 |
| gán cấp | L7-3229 | 卡 | chưa có cấp | qia3 |
| gán cấp | L7-3498 | 入手 | chưa có cấp | ru4 shou3 |
| gán cấp | L7-3634 | 审 | chưa có cấp | shen3 |
| gán cấp | L7-4895 | 怡然自得 | chưa có cấp | yi2 ran2 zi4 de2 |
| gán cấp | L7-4988 | 引人入胜 | chưa có cấp | yin3 ren2 ru4 sheng4 |
| gán cấp | L7-5499 | 传 | chưa có cấp | zhuan4 |
| chỉ báo | L7-0109 | 报 | đã thuộc cấp thấp hơn | bào |
| chỉ báo | L7-0253 | 不利于 | CC-CEDICT không có | bùlì yú |
| chỉ báo | L7-0283 | 不肯 | CC-CEDICT không có | bù kěn |
| chỉ báo | L7-0286 | 不难 | CC-CEDICT không có | bù nán |
| chỉ báo | L7-0290 | 不如说 | CC-CEDICT không có | bùrú shuō |
| chỉ báo | L7-0300 | 不予 | CC-CEDICT không có | bù yǔ |
| chỉ báo | L7-0443 | 趁着 | CC-CEDICT không có | chènzhe |
| chỉ báo | L7-0552 | 出血 | giữ cấp: `Word` chỉ có cách đọc khác | chūxiě |
| chỉ báo | L7-0720 | 大意 | cần dòng `Word` riêng theo thanh | dàyi |
| chỉ báo | L7-0732 | 待 | cần dòng `Word` riêng theo thanh | dài |
| chỉ báo | L7-0748 | 担 | cần dòng `Word` riêng theo thanh | dàn |
| chỉ báo | L7-0831 | 地道 | cần dòng `Word` riêng theo thanh | dìdao |
| chỉ báo | L7-0896 | 定为 | CC-CEDICT không có | dìngwéi |
| chỉ báo | L7-0948 | 度 | đã thuộc cấp thấp hơn | dù |
| chỉ báo | L7-1092 | 飞往 | CC-CEDICT không có | fēiwǎng |
| chỉ báo | L7-1095 | 非 | đã thuộc cấp thấp hơn | fēi |
| chỉ báo | L7-1179 | 缝 | cần dòng `Word` riêng theo thanh | fèng |
| chỉ báo | L7-1233 | 该 | đã thuộc cấp thấp hơn | gāi |
| chỉ báo | L7-1362 | 公益性 | CC-CEDICT không có | gōngyìxìng |
| chỉ báo | L7-1653 | 横 | cần dòng `Word` riêng theo thanh | hèng |
| chỉ báo | L7-1671 | 哄 | cần dòng `Word` riêng theo thanh | hǒng |
| chỉ báo | L7-1672 | 哄 | cần dòng `Word` riêng theo thanh | hòng |
| chỉ báo | L7-1743 | 怀着 | CC-CEDICT không có | huáizhe |
| chỉ báo | L7-1784 | 晃 | cần dòng `Word` riêng theo thanh | huàng |
| chỉ báo | L7-2086 | 结 | cần dòng `Word` riêng theo thanh | jiē |
| chỉ báo | L7-2087 | 结果 | cần dòng `Word` riêng theo thanh | jiēguǒ |
| chỉ báo | L7-2153 | 尽 | cần dòng `Word` riêng theo thanh | jǐn |
| chỉ báo | L7-2799 | 茅台酒 | biến thể của mục đã có | Máotáijiǔ |
| chỉ báo | L7-2836 | 闷 | cần dòng `Word` riêng theo thanh | mèn |
| chỉ báo | L7-2904 | 命 | đã thuộc cấp thấp hơn | mìng |
| chỉ báo | L7-2972 | 难以想象 | CC-CEDICT không có | nányǐ-xiǎngxiàng |
| chỉ báo | L7-3017 | 拧 | cần dòng `Word` riêng theo thanh | nǐng |
| chỉ báo | L7-3056 | 盘 | đã thuộc cấp thấp hơn | pán |
| chỉ báo | L7-3251 | 签 | đã thuộc cấp thấp hơn | qiān |
| chỉ báo | L7-3893 | 说起来 | CC-CEDICT không có | shuō qǐlái |
| chỉ báo | L7-4145 | 痛 | đã thuộc cấp thấp hơn | tòng |
| chỉ báo | L7-4508 | 献血 | giữ cấp: `Word` chỉ có cách đọc khác | xiànxiě |
| chỉ báo | L7-4547 | 像 | đã thuộc cấp thấp hơn | xiàng |
| chỉ báo | L7-4592 | 泄露 | giữ cấp: `Word` chỉ có cách đọc khác | xièlòu |
| chỉ báo | L7-5226 | 炸 | cần dòng `Word` riêng theo thanh | zhá |
| chỉ báo | L7-5399 | 致力于 | CC-CEDICT không có | zhìlì yú |
| chỉ báo | L7-5538 | 着眼于 | CC-CEDICT không có | zhuóyǎn yú |

### Chữ phồn thể

| Chữ | Cách đọc đã sửa | Hiện tại | Theo CC-CEDICT |
| --- | --- | --- | --- |
| 几 | ji3 | 几 | 幾 |
| 背 | bei4 | 揹 | 背 |
| 脏 | zang1 | 臟 | 髒 |
| 鲜 | xian1 | 尟 | 鮮 |
| 尽可能 | jin4 ke3 neng2 | 儘可能 | 盡可能 |
| 尽 | jin4 | 儘 | 盡 |
| 杆 | gan3 | 杆 | 桿 |
| 铺 | pu1 | 舖 | 鋪 |
| 趟 | tang4 | 䠀 | 趟 |
| 钻 | zuan1 | 鑚 | 鑽 |
| 斗 | dou4 | 斗 | 鬥 |
