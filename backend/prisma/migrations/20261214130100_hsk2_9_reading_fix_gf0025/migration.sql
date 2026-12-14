-- GĐ4-CLOSE M1.1 (Q180, Q493): HSK2–HSK7_9 theo GF0025-2021: sửa dấu thanh, gỡ cấp của cách đọc
-- hay chữ không thuộc cấp, gán cấp cho Word đã có mà trước đây bỏ sót. Không thêm, không xoá dòng Word.
-- Sinh bởi scripts/dictionary/audit-gf0025-levels.ts; danh sách và người duyệt: docs/content/gf0025-level-audit.md.
-- DB chưa seed từ điển: mọi lệnh không khớp dòng nào.

-- gỡ HSK2: 万 mo4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '万' AND w."pinyin" = 'mo' AND w."pinyinTone" = 'mo4';
-- gỡ HSK2: 便宜 bian4 yi2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '便宜' AND w."pinyin" = 'bian yi' AND w."pinyinTone" = 'bian4 yi2';
-- gỡ HSK2: 假 gei1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '假' AND w."pinyin" = 'gei' AND w."pinyinTone" = 'gei1';
-- gỡ HSK2: 卡 qia3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '卡' AND w."pinyin" = 'qia' AND w."pinyinTone" = 'qia3';
-- gỡ HSK2: 句 gou1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '句' AND w."pinyin" = 'gou' AND w."pinyinTone" = 'gou1';
-- gỡ HSK2: 咱 za2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '咱' AND w."pinyin" = 'za' AND w."pinyinTone" = 'za2';
-- gỡ HSK2: 度 duo2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '度' AND w."pinyin" = 'duo' AND w."pinyinTone" = 'duo2';
-- gỡ HSK2: 弄 long4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '弄' AND w."pinyin" = 'long' AND w."pinyinTone" = 'long4';
-- gỡ HSK2: 得 dei3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '得' AND w."pinyin" = 'dei' AND w."pinyinTone" = 'dei3';
-- gỡ HSK2: 提 di1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '提' AND w."pinyin" = 'di' AND w."pinyinTone" = 'di1';
-- gỡ HSK2: 数 shuo4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '数' AND w."pinyin" = 'shuo' AND w."pinyinTone" = 'shuo4';
-- gỡ HSK2: 查 zha1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '查' AND w."pinyin" = 'zha' AND w."pinyinTone" = 'zha1';
-- gỡ HSK2: 省 xing3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '省' AND w."pinyin" = 'xing' AND w."pinyinTone" = 'xing3';
-- gỡ HSK2: 示 shi4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '示' AND w."pinyin" = 'shi' AND w."pinyinTone" = 'shi4';
-- gỡ HSK2: 离 chi1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '离' AND w."pinyin" = 'chi' AND w."pinyinTone" = 'chi1';
-- gỡ HSK2: 称 chen4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '称' AND w."pinyin" = 'chen' AND w."pinyinTone" = 'chen4';
-- gỡ HSK2: 红 gong1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '红' AND w."pinyin" = 'gong' AND w."pinyinTone" = 'gong1';
-- gỡ HSK2: 绿 lu4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '绿' AND w."pinyin" = 'lu' AND w."pinyinTone" = 'lu4';
-- gỡ HSK2: 脚 jue2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '脚' AND w."pinyin" = 'jue' AND w."pinyinTone" = 'jue2';
-- gỡ HSK2: 角 jue2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '角' AND w."pinyin" = 'jue' AND w."pinyinTone" = 'jue2';
-- gỡ HSK2: 重点 chong2 dian3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '重点' AND w."pinyin" = 'chong dian' AND w."pinyinTone" = 'chong2 dian3';
-- gỡ HSK2: 骑 ji4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '骑' AND w."pinyin" = 'ji' AND w."pinyinTone" = 'ji4';
-- gỡ HSK2: 鸟 diao3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK2' AND w."hanzi" = '鸟' AND w."pinyin" = 'diao' AND w."pinyinTone" = 'diao3';
-- gỡ HSK3: 传 zhuan4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '传' AND w."pinyin" = 'zhuan' AND w."pinyinTone" = 'zhuan4';
-- gỡ HSK3: 区 ou1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '区' AND w."pinyin" = 'ou' AND w."pinyinTone" = 'ou1';
-- gỡ HSK3: 厂 han3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '厂' AND w."pinyin" = 'han' AND w."pinyinTone" = 'han3';
-- gỡ HSK3: 合 ge3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '合' AND w."pinyin" = 'ge' AND w."pinyinTone" = 'ge3';
-- gỡ HSK3: 大夫 da4 fu1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '大夫' AND w."pinyin" = 'da fu' AND w."pinyinTone" = 'da4 fu1';
-- gỡ HSK3: 属 zhu3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '属' AND w."pinyin" = 'zhu' AND w."pinyinTone" = 'zhu3';
-- gỡ HSK3: 强 jiang4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '强' AND w."pinyin" = 'jiang' AND w."pinyinTone" = 'jiang4';
-- gỡ HSK3: 所长 suo3 chang2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '所长' AND w."pinyin" = 'suo chang' AND w."pinyinTone" = 'suo3 chang2';
-- gỡ HSK3: 朝 zhao1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '朝' AND w."pinyin" = 'zhao' AND w."pinyinTone" = 'zhao1';
-- gỡ HSK3: 乐 yue4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '乐' AND w."pinyin" = 'yue' AND w."pinyinTone" = 'yue4';
-- gỡ HSK3: 乐 lao4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '乐' AND w."pinyin" = 'lao' AND w."pinyinTone" = 'lao4';
-- gỡ HSK3: 派 pa1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '派' AND w."pinyin" = 'pa' AND w."pinyinTone" = 'pa1';
-- gỡ HSK3: 汤 shang1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '汤' AND w."pinyin" = 'shang' AND w."pinyinTone" = 'shang1';
-- gỡ HSK3: 约 yao1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '约' AND w."pinyin" = 'yao' AND w."pinyinTone" = 'yao1';
-- gỡ HSK3: 系 ji4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '系' AND w."pinyin" = 'ji' AND w."pinyinTone" = 'ji4';
-- gỡ HSK3: 胖 pan2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '胖' AND w."pinyin" = 'pan' AND w."pinyinTone" = 'pan2';
-- gỡ HSK3: 血 xue4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '血' AND w."pinyin" = 'xue' AND w."pinyinTone" = 'xue4';
-- gỡ HSK3: 亲 qing4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '亲' AND w."pinyin" = 'qing' AND w."pinyinTone" = 'qing4';
-- gỡ HSK3: 转 zhuai3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '转' AND w."pinyin" = 'zhuai' AND w."pinyinTone" = 'zhuai3';
-- gỡ HSK3: 追 dui1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '追' AND w."pinyin" = 'dui' AND w."pinyinTone" = 'dui1';
-- gỡ HSK3: 板 pan4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK3' AND w."hanzi" = '板' AND w."pinyin" = 'pan' AND w."pinyinTone" = 'pan4';
-- gỡ HSK4: 俩 liang3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '俩' AND w."pinyin" = 'liang' AND w."pinyinTone" = 'liang3';
-- gỡ HSK4: 单 shan4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '单' AND w."pinyin" = 'shan' AND w."pinyinTone" = 'shan4';
-- gỡ HSK4: 单 chan2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '单' AND w."pinyin" = 'chan' AND w."pinyinTone" = 'chan2';
-- gỡ HSK4: 圈 juan1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '圈' AND w."pinyin" = 'juan' AND w."pinyinTone" = 'juan1';
-- gỡ HSK4: 尺 che3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '尺' AND w."pinyin" = 'che' AND w."pinyinTone" = 'che3';
-- gỡ HSK4: 底 de5
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '底' AND w."pinyin" = 'de' AND w."pinyinTone" = 'de5';
-- gỡ HSK4: 折 she2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '折' AND w."pinyin" = 'she' AND w."pinyinTone" = 'she2';
-- gỡ HSK4: 曾 zeng1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '曾' AND w."pinyin" = 'zeng' AND w."pinyinTone" = 'zeng1';
-- gỡ HSK4: 末 me5
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '末' AND w."pinyin" = 'me' AND w."pinyinTone" = 'me5';
-- gỡ HSK4: 浅 jian1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '浅' AND w."pinyin" = 'jian' AND w."pinyinTone" = 'jian1';
-- gỡ HSK4: 无 mo2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '无' AND w."pinyin" = 'mo' AND w."pinyinTone" = 'mo2';
-- gỡ HSK4: 耕 geng1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '耕' AND w."pinyin" = 'geng' AND w."pinyinTone" = 'geng1';
-- gỡ HSK4: 色 shai3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '色' AND w."pinyin" = 'shai' AND w."pinyinTone" = 'shai3';
-- gỡ HSK4: 落 la4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '落' AND w."pinyin" = 'la' AND w."pinyinTone" = 'la4';
-- gỡ HSK4: 落 lao4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '落' AND w."pinyin" = 'lao' AND w."pinyinTone" = 'lao4';
-- gỡ HSK4: 盖 ge3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '盖' AND w."pinyin" = 'ge' AND w."pinyinTone" = 'ge3';
-- gỡ HSK4: 薄 bo2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '薄' AND w."pinyin" = 'bo' AND w."pinyinTone" = 'bo2';
-- gỡ HSK4: 降 xiang2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK4' AND w."hanzi" = '降' AND w."pinyin" = 'xiang' AND w."pinyinTone" = 'xiang2';
-- gỡ HSK5: 乘 sheng4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK5' AND w."hanzi" = '乘' AND w."pinyin" = 'sheng' AND w."pinyinTone" = 'sheng4';
-- gỡ HSK5: 乙 zhe2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK5' AND w."hanzi" = '乙' AND w."pinyin" = 'zhe' AND w."pinyinTone" = 'zhe2';
-- gỡ HSK5: 价 jie4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK5' AND w."hanzi" = '价' AND w."pinyin" = 'jie' AND w."pinyinTone" = 'jie4';
-- gỡ HSK5: 咳 hai1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK5' AND w."hanzi" = '咳' AND w."pinyin" = 'hai' AND w."pinyinTone" = 'hai1';
-- gỡ HSK5: 吓 he4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK5' AND w."hanzi" = '吓' AND w."pinyin" = 'he' AND w."pinyinTone" = 'he4';
-- gỡ HSK5: 大都 da4 dou1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK5' AND w."hanzi" = '大都' AND w."pinyin" = 'da dou' AND w."pinyinTone" = 'da4 dou1';
-- gỡ HSK5: 夹 ga1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK5' AND w."hanzi" = '夹' AND w."pinyin" = 'ga' AND w."pinyinTone" = 'ga1';
-- gỡ HSK5: 将 qiang1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK5' AND w."hanzi" = '将' AND w."pinyin" = 'qiang' AND w."pinyinTone" = 'qiang1';
-- gỡ HSK5: 广 yan3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK5' AND w."hanzi" = '广' AND w."pinyin" = 'yan' AND w."pinyinTone" = 'yan3';
-- gỡ HSK5: 弹 dan4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK5' AND w."hanzi" = '弹' AND w."pinyin" = 'dan' AND w."pinyinTone" = 'dan4';
-- gỡ HSK5: 得了 de2 liao3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK5' AND w."hanzi" = '得了' AND w."pinyin" = 'de liao' AND w."pinyinTone" = 'de2 liao3';
-- gỡ HSK5: 拾 she4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK5' AND w."hanzi" = '拾' AND w."pinyin" = 'she' AND w."pinyinTone" = 'she4';
-- gỡ HSK5: 洞 tong2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK5' AND w."hanzi" = '洞' AND w."pinyin" = 'tong' AND w."pinyinTone" = 'tong2';
-- gỡ HSK5: 温和 wen1 huo5
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK5' AND w."hanzi" = '温和' AND w."pinyin" = 'wen huo' AND w."pinyinTone" = 'wen1 huo5';
-- gỡ HSK5: 臭 xiu4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK5' AND w."hanzi" = '臭' AND w."pinyin" = 'xiu' AND w."pinyinTone" = 'xiu4';
-- gỡ HSK5: 蛇 yi2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK5' AND w."hanzi" = '蛇' AND w."pinyin" = 'yi' AND w."pinyinTone" = 'yi2';
-- gỡ HSK6: 佛 fu2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '佛' AND w."pinyin" = 'fu' AND w."pinyinTone" = 'fu2';
-- gỡ HSK6: 便 pian2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '便' AND w."pinyin" = 'pian' AND w."pinyinTone" = 'pian2';
-- gỡ HSK6: 侧 zhai1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '侧' AND w."pinyin" = 'zhai' AND w."pinyinTone" = 'zhai1';
-- gỡ HSK6: 同行 tong2 xing2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '同行' AND w."pinyin" = 'tong xing' AND w."pinyinTone" = 'tong2 xing2';
-- gỡ HSK6: 埋 man2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '埋' AND w."pinyin" = 'man' AND w."pinyinTone" = 'man2';
-- gỡ HSK6: 塞 se4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '塞' AND w."pinyin" = 'se' AND w."pinyinTone" = 'se4';
-- gỡ HSK6: 扁 pian1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '扁' AND w."pinyin" = 'pian' AND w."pinyinTone" = 'pian1';
-- gỡ HSK6: 炮 bao1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '炮' AND w."pinyin" = 'bao' AND w."pinyinTone" = 'bao1';
-- gỡ HSK6: 番 pan1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '番' AND w."pinyin" = 'pan' AND w."pinyinTone" = 'pan1';
-- gỡ HSK6: 粥 yu4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '粥' AND w."pinyin" = 'yu' AND w."pinyinTone" = 'yu4';
-- gỡ HSK6: 扎 za1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '扎' AND w."pinyin" = 'za' AND w."pinyinTone" = 'za1';
-- gỡ HSK6: 罢了 ba4 liao3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '罢了' AND w."pinyin" = 'ba liao' AND w."pinyinTone" = 'ba4 liao3';
-- gỡ HSK6: 若 re3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '若' AND w."pinyin" = 're' AND w."pinyinTone" = 're3';
-- gỡ HSK6: 藏 zang4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '藏' AND w."pinyin" = 'zang' AND w."pinyinTone" = 'zang4';
-- gỡ HSK6: 觉 jue2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '觉' AND w."pinyin" = 'jue' AND w."pinyinTone" = 'jue2';
-- gỡ HSK6: 解 xie4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '解' AND w."pinyin" = 'xie' AND w."pinyinTone" = 'xie4';
-- gỡ HSK6: 识 zhi4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '识' AND w."pinyin" = 'zhi' AND w."pinyinTone" = 'zhi4';
-- gỡ HSK6: 赚 zuan4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '赚' AND w."pinyin" = 'zuan' AND w."pinyinTone" = 'zuan4';
-- gỡ HSK6: 足 ju4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '足' AND w."pinyin" = 'ju' AND w."pinyinTone" = 'ju4';
-- gỡ HSK6: 蹲 cun2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK6' AND w."hanzi" = '蹲' AND w."pinyin" = 'cun' AND w."pinyinTone" = 'cun2';
-- gỡ HSK7_9: 丁 zheng1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '丁' AND w."pinyin" = 'zheng' AND w."pinyinTone" = 'zheng1';
-- gỡ HSK7_9: 下调 xia4 diao4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '下调' AND w."pinyin" = 'xia diao' AND w."pinyinTone" = 'xia4 diao4';
-- gỡ HSK7_9: 仇 qiu2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '仇' AND w."pinyin" = 'qiu' AND w."pinyinTone" = 'qiu2';
-- gỡ HSK7_9: 俊 zun4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '俊' AND w."pinyin" = 'zun' AND w."pinyinTone" = 'zun4';
-- gỡ HSK7_9: 免 wen4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '免' AND w."pinyin" = 'wen' AND w."pinyinTone" = 'wen4';
-- gỡ HSK7_9: 凹 wa1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '凹' AND w."pinyin" = 'wa' AND w."pinyinTone" = 'wa1';
-- gỡ HSK7_9: 刨 bao4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '刨' AND w."pinyin" = 'bao' AND w."pinyinTone" = 'bao4';
-- gỡ HSK7_9: 削 xue1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '削' AND w."pinyin" = 'xue' AND w."pinyinTone" = 'xue1';
-- gỡ HSK7_9: 剥 bo1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '剥' AND w."pinyin" = 'bo' AND w."pinyinTone" = 'bo1';
-- gỡ HSK7_9: 勒 le4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '勒' AND w."pinyin" = 'le' AND w."pinyinTone" = 'le4';
-- gỡ HSK7_9: 咽 ye4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '咽' AND w."pinyin" = 'ye' AND w."pinyinTone" = 'ye4';
-- gỡ HSK7_9: 哦 e2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '哦' AND w."pinyin" = 'e' AND w."pinyinTone" = 'e2';
-- gỡ HSK7_9: 哼 hng5
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '哼' AND w."pinyin" = 'hng' AND w."pinyinTone" = 'hng5';
-- gỡ HSK7_9: 宙 zhou4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '宙' AND w."pinyin" = 'zhou' AND w."pinyinTone" = 'zhou4';
-- gỡ HSK7_9: 尿 sui1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '尿' AND w."pinyin" = 'sui' AND w."pinyinTone" = 'sui1';
-- gỡ HSK7_9: 屯 zhun1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '屯' AND w."pinyin" = 'zhun' AND w."pinyinTone" = 'zhun1';
-- gỡ HSK7_9: 幢 chuang2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '幢' AND w."pinyin" = 'chuang' AND w."pinyinTone" = 'chuang2';
-- gỡ HSK7_9: 恶 wu4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '恶' AND w."pinyin" = 'wu' AND w."pinyinTone" = 'wu4';
-- gỡ HSK7_9: 扒 pa2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '扒' AND w."pinyin" = 'pa' AND w."pinyinTone" = 'pa2';
-- gỡ HSK7_9: 扛 gang1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '扛' AND w."pinyin" = 'gang' AND w."pinyinTone" = 'gang1';
-- gỡ HSK7_9: 扳 pan1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '扳' AND w."pinyin" = 'pan' AND w."pinyinTone" = 'pan1';
-- gỡ HSK7_9: 抹 ma1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '抹' AND w."pinyin" = 'ma' AND w."pinyinTone" = 'ma1';
-- gỡ HSK7_9: 拽 ye4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '拽' AND w."pinyin" = 'ye' AND w."pinyinTone" = 'ye4';
-- gỡ HSK7_9: 掺 shan3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '掺' AND w."pinyin" = 'shan' AND w."pinyinTone" = 'shan3';
-- gỡ HSK7_9: 攒 cuan2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '攒' AND w."pinyin" = 'cuan' AND w."pinyinTone" = 'cuan2';
-- gỡ HSK7_9: 本色 ben3 shai3
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '本色' AND w."pinyin" = 'ben shai' AND w."pinyinTone" = 'ben3 shai3';
-- gỡ HSK7_9: 壳 qiao4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '壳' AND w."pinyin" = 'qiao' AND w."pinyinTone" = 'qiao4';
-- gỡ HSK7_9: 涌 chong1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '涌' AND w."pinyin" = 'chong' AND w."pinyinTone" = 'chong1';
-- gỡ HSK7_9: 澄清 deng4 qing1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '澄清' AND w."pinyin" = 'deng qing' AND w."pinyinTone" = 'deng4 qing1';
-- gỡ HSK7_9: 琢磨 zhuo2 mo2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '琢磨' AND w."pinyin" = 'zhuo mo' AND w."pinyinTone" = 'zhuo2 mo2';
-- gỡ HSK7_9: 盛 sheng4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '盛' AND w."pinyin" = 'sheng' AND w."pinyinTone" = 'sheng4';
-- gỡ HSK7_9: 省事 xing3 shi4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '省事' AND w."pinyin" = 'xing shi' AND w."pinyinTone" = 'xing3 shi4';
-- gỡ HSK7_9: 磅 pang2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '磅' AND w."pinyin" = 'pang' AND w."pinyinTone" = 'pang2';
-- gỡ HSK7_9: 祭 zhai4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '祭' AND w."pinyin" = 'zhai' AND w."pinyinTone" = 'zhai4';
-- gỡ HSK7_9: 粘 nian2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '粘' AND w."pinyin" = 'nian' AND w."pinyinTone" = 'nian2';
-- gỡ HSK7_9: 兹 ci2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '兹' AND w."pinyin" = 'ci' AND w."pinyinTone" = 'ci2';
-- gỡ HSK7_9: 虾 ha2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '虾' AND w."pinyin" = 'ha' AND w."pinyinTone" = 'ha2';
-- gỡ HSK7_9: 谜 mei4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '谜' AND w."pinyin" = 'mei' AND w."pinyinTone" = 'mei4';
-- gỡ HSK7_9: 豁 hua2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '豁' AND w."pinyin" = 'hua' AND w."pinyinTone" = 'hua2';
-- gỡ HSK7_9: 铅 yan2
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '铅' AND w."pinyin" = 'yan' AND w."pinyinTone" = 'yan2';
-- gỡ HSK7_9: 驮 duo4
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '驮' AND w."pinyin" = 'duo' AND w."pinyinTone" = 'duo4';
-- gỡ HSK7_9: 龟 jun1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '龟' AND w."pinyin" = 'jun' AND w."pinyinTone" = 'jun1';
-- gỡ HSK7_9: 龟 qiu1
DELETE FROM "WordLevel" wl USING "Word" w, "Level" l WHERE wl."wordId" = w."id" AND wl."levelId" = l."id" AND l."code" = 'HSK7_9' AND w."hanzi" = '龟' AND w."pinyin" = 'qiu' AND w."pinyinTone" = 'qiu1';

-- L2-0183 刚刚: gang1 gang5 -> gang1 gang1
UPDATE "Word" SET "pinyinTone" = 'gang1 gang1', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '刚刚' AND "pinyin" = 'gang gang' AND "pinyinTone" = 'gang1 gang5';
-- L2-0730 只: zhi1 -> zhi3
UPDATE "Word" SET "pinyinTone" = 'zhi3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '只' AND "pinyin" = 'zhi' AND "pinyinTone" = 'zhi1';
-- L2-0573 味道: wei4 dao5 -> wei4 dao4
UPDATE "Word" SET "pinyinTone" = 'wei4 dao4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '味道' AND "pinyin" = 'wei dao' AND "pinyinTone" = 'wei4 dao5';
-- L2-0001 啊: a1 -> a5
UPDATE "Word" SET "pinyinTone" = 'a5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '啊' AND "pinyin" = 'a' AND "pinyinTone" = 'a1';
-- L2-0574 喂: wei2 -> wei4
UPDATE "Word" SET "pinyinTone" = 'wei4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '喂' AND "pinyin" = 'wei' AND "pinyinTone" = 'wei2';
-- L2-0058 场: chang2 -> chang3
UPDATE "Word" SET "pinyinTone" = 'chang3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '场' AND "pinyin" = 'chang' AND "pinyinTone" = 'chang2';
-- L2-0237 坏处: huai4 chu5 -> huai4 chu4
UPDATE "Word" SET "pinyinTone" = 'huai4 chu4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '坏处' AND "pinyin" = 'huai chu' AND "pinyinTone" = 'huai4 chu5';
-- L2-0645 夜里: ye4 li5 -> ye4 li3
UPDATE "Word" SET "pinyinTone" = 'ye4 li3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '夜里' AND "pinyin" = 'ye li' AND "pinyinTone" = 'ye4 li5';
-- L2-0518 太阳: tai4 yang5 -> tai4 yang2
UPDATE "Word" SET "pinyinTone" = 'tai4 yang2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '太阳' AND "pinyin" = 'tai yang' AND "pinyinTone" = 'tai4 yang5';
-- L2-0215 好处: hao3 chu3 -> hao3 chu4
UPDATE "Word" SET "pinyinTone" = 'hao3 chu4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '好处' AND "pinyin" = 'hao chu' AND "pinyinTone" = 'hao3 chu3';
-- L2-0613 心里: xin1 li5 -> xin1 li3
UPDATE "Word" SET "pinyinTone" = 'xin1 li3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '心里' AND "pinyin" = 'xin li' AND "pinyinTone" = 'xin1 li5';
-- L2-0519 态度: tai4 du5 -> tai4 du4
UPDATE "Word" SET "pinyinTone" = 'tai4 du4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '态度' AND "pinyin" = 'tai du' AND "pinyinTone" = 'tai4 du5';
-- L2-0017 背: bei1 -> bei4
UPDATE "Word" SET "pinyinTone" = 'bei4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '背' AND "pinyin" = 'bei' AND "pinyinTone" = 'bei1';
-- L2-0162 放下: fang4 xia4 -> fang4 xia5
UPDATE "Word" SET "pinyinTone" = 'fang4 xia5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '放下' AND "pinyin" = 'fang xia' AND "pinyinTone" = 'fang4 xia4';
-- L2-0198 故事: gu4 shi4 -> gu4 shi5
UPDATE "Word" SET "pinyinTone" = 'gu4 shi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '故事' AND "pinyin" = 'gu shi' AND "pinyinTone" = 'gu4 shi4';
-- L2-0280 教学: jiao1 xue2 -> jiao4 xue2
UPDATE "Word" SET "pinyinTone" = 'jiao4 xue2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '教学' AND "pinyin" = 'jiao xue' AND "pinyinTone" = 'jiao1 xue2';
-- L2-0707 早晨: zao3 chen2 -> zao3 chen5
UPDATE "Word" SET "pinyinTone" = 'zao3 chen5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '早晨' AND "pinyin" = 'zao chen' AND "pinyinTone" = 'zao3 chen2';
-- L2-0187 更: geng1 -> geng4
UPDATE "Word" SET "pinyinTone" = 'geng4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '更' AND "pinyin" = 'geng' AND "pinyinTone" = 'geng1';
-- L2-0570 为: wei2 -> wei4
UPDATE "Word" SET "pinyinTone" = 'wei4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '为' AND "pinyin" = 'wei' AND "pinyinTone" = 'wei2';
-- L2-0718 照顾: zhao4 gu5 -> zhao4 gu4
UPDATE "Word" SET "pinyinTone" = 'zhao4 gu4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '照顾' AND "pinyin" = 'zhao gu' AND "pinyinTone" = 'zhao4 gu5';
-- L2-0415 片: pian1 -> pian4
UPDATE "Word" SET "pinyinTone" = 'pian4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '片' AND "pinyin" = 'pian' AND "pinyinTone" = 'pian1';
-- L2-0361 留下: liu2 xia4 -> liu2 xia5
UPDATE "Word" SET "pinyinTone" = 'liu2 xia5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '留下' AND "pinyin" = 'liu xia' AND "pinyinTone" = 'liu2 xia4';
-- L2-0288 节: jie1 -> jie2
UPDATE "Word" SET "pinyinTone" = 'jie2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '节' AND "pinyin" = 'jie' AND "pinyinTone" = 'jie1';
-- L2-0291 结果: jie1 guo3 -> jie2 guo3
UPDATE "Word" SET "pinyinTone" = 'jie2 guo3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '结果' AND "pinyin" = 'jie guo' AND "pinyinTone" = 'jie1 guo3';
-- L2-0343 老是: lao3 shi5 -> lao3 shi4
UPDATE "Word" SET "pinyinTone" = 'lao3 shi4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '老是' AND "pinyin" = 'lao shi' AND "pinyinTone" = 'lao3 shi5';
-- L2-0705 脏: zang4 -> zang1
UPDATE "Word" SET "pinyinTone" = 'zang1', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '脏' AND "pinyin" = 'zang' AND "pinyinTone" = 'zang4';
-- L2-0113 道理: dao4 li5 -> dao4 li3
UPDATE "Word" SET "pinyinTone" = 'dao4 li3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '道理' AND "pinyin" = 'dao li' AND "pinyinTone" = 'dao4 li5';
-- L3-0773 下来: xia4 lai5 -> xia4 lai2
UPDATE "Word" SET "pinyinTone" = 'xia4 lai2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '下来' AND "pinyin" = 'xia lai' AND "pinyinTone" = 'xia4 lai5';
-- L3-0659 事实上: shi4 shi2 shang4 -> shi4 shi2 shang5
UPDATE "Word" SET "pinyinTone" = 'shi4 shi2 shang5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '事实上' AND "pinyin" = 'shi shi shang' AND "pinyinTone" = 'shi4 shi2 shang4';
-- L3-0598 任: ren2 -> ren4
UPDATE "Word" SET "pinyinTone" = 'ren4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '任' AND "pinyin" = 'ren' AND "pinyinTone" = 'ren2';
-- L3-0910 值得: zhi2 de5 -> zhi2 de2
UPDATE "Word" SET "pinyinTone" = 'zhi2 de2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '值得' AND "pinyin" = 'zhi de' AND "pinyinTone" = 'zhi2 de5';
-- L3-0335 价钱: jia4 qian5 -> jia4 qian2
UPDATE "Word" SET "pinyinTone" = 'jia4 qian2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '价钱' AND "pinyin" = 'jia qian' AND "pinyinTone" = 'jia4 qian5';
-- L3-0444 力量: li4 liang5 -> li4 liang4
UPDATE "Word" SET "pinyinTone" = 'li4 liang4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '力量' AND "pinyin" = 'li liang' AND "pinyinTone" = 'li4 liang5';
-- L3-0301 化: hua1 -> hua4
UPDATE "Word" SET "pinyinTone" = 'hua4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '化' AND "pinyin" = 'hua' AND "pinyinTone" = 'hua1';
-- L3-0315 基本上: ji1 ben3 shang5 -> ji1 ben3 shang4
UPDATE "Word" SET "pinyinTone" = 'ji1 ben3 shang4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '基本上' AND "pinyin" = 'ji ben shang' AND "pinyinTone" = 'ji1 ben3 shang5';
-- L3-0241 工夫: gong1 fu1 -> gong1 fu5
UPDATE "Word" SET "pinyinTone" = 'gong1 fu5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '工夫' AND "pinyin" = 'gong fu' AND "pinyinTone" = 'gong1 fu1';
-- L3-0295 后面: hou4 mian5 -> hou4 mian4
UPDATE "Word" SET "pinyinTone" = 'hou4 mian4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '后面' AND "pinyin" = 'hou mian' AND "pinyinTone" = 'hou4 mian5';
-- L3-0036 本事: ben3 shi4 -> ben3 shi5
UPDATE "Word" SET "pinyinTone" = 'ben3 shi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '本事' AND "pinyin" = 'ben shi' AND "pinyinTone" = 'ben3 shi4';
-- L3-0633 生意: sheng1 yi4 -> sheng1 yi5
UPDATE "Word" SET "pinyinTone" = 'sheng1 yi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '生意' AND "pinyin" = 'sheng yi' AND "pinyinTone" = 'sheng1 yi4';
-- L3-0412 看上去: kan4 shang5 qu5 -> kan4 shang4 qu4
UPDATE "Word" SET "pinyinTone" = 'kan4 shang4 qu4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '看上去' AND "pinyin" = 'kan shang qu' AND "pinyinTone" = 'kan4 shang5 qu5';
-- L3-0411 看起来: kan4 qi3 lai5 -> kan4 qi3 lai2
UPDATE "Word" SET "pinyinTone" = 'kan4 qi3 lai2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '看起来' AND "pinyin" = 'kan qi lai' AND "pinyinTone" = 'kan4 qi3 lai5';
-- L3-0359 结实: jie1 shi2 -> jie1 shi5
UPDATE "Word" SET "pinyinTone" = 'jie1 shi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '结实' AND "pinyin" = 'jie shi' AND "pinyinTone" = 'jie1 shi2';
-- L3-0195 费用: fei4 yong4 -> fei4 yong5
UPDATE "Word" SET "pinyinTone" = 'fei4 yong5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '费用' AND "pinyin" = 'fei yong' AND "pinyinTone" = 'fei4 yong4';
-- L3-0260 关系: guan1 xi5 -> guan1 xi4
UPDATE "Word" SET "pinyinTone" = 'guan1 xi4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '关系' AND "pinyin" = 'guan xi' AND "pinyinTone" = 'guan1 xi5';
-- L4-0621 上个月: shang4 ge4 yue4 -> shang4 ge5 yue4
UPDATE "Word" SET "pinyinTone" = 'shang4 ge5 yue4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '上个月' AND "pinyin" = 'shang ge yue' AND "pinyinTone" = 'shang4 ge4 yue4';
-- L4-0785 下个月: xia4 ge4 yue4 -> xia4 ge5 yue4
UPDATE "Word" SET "pinyinTone" = 'xia4 ge5 yue4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '下个月' AND "pinyin" = 'xia ge yue' AND "pinyinTone" = 'xia4 ge4 yue4';
-- L4-0788 下载: xia4 zai3 -> xia4 zai4
UPDATE "Word" SET "pinyinTone" = 'xia4 zai4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '下载' AND "pinyin" = 'xia zai' AND "pinyinTone" = 'xia4 zai3';
-- L4-0602 人家: ren2 jia1 -> ren2 jia5
UPDATE "Word" SET "pinyinTone" = 'ren2 jia5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '人家' AND "pinyin" = 'ren jia' AND "pinyinTone" = 'ren2 jia1';
-- L4-0758 位置: wei4 zhi5 -> wei4 zhi4
UPDATE "Word" SET "pinyinTone" = 'wei4 zhi4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '位置' AND "pinyin" = 'wei zhi' AND "pinyinTone" = 'wei4 zhi5';
-- L4-0717 停下: ting2 xia4 -> ting2 xia5
UPDATE "Word" SET "pinyinTone" = 'ting2 xia5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '停下' AND "pinyin" = 'ting xia' AND "pinyinTone" = 'ting2 xia4';
-- L4-0125 刺: ci1 -> ci4
UPDATE "Word" SET "pinyinTone" = 'ci4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '刺' AND "pinyin" = 'ci' AND "pinyinTone" = 'ci1';
-- L4-0661 受不了: shou4 bu4 liao3 -> shou4 bu5 liao3
UPDATE "Word" SET "pinyinTone" = 'shou4 bu5 liao3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '受不了' AND "pinyin" = 'shou bu liao' AND "pinyinTone" = 'shou4 bu4 liao3';
-- L4-0442 口袋: kou3 dai4 -> kou3 dai5
UPDATE "Word" SET "pinyinTone" = 'kou3 dai5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '口袋' AND "pinyin" = 'kou dai' AND "pinyinTone" = 'kou3 dai4';
-- L4-0318 合同: he2 tong5 -> he2 tong2
UPDATE "Word" SET "pinyinTone" = 'he2 tong2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '合同' AND "pinyin" = 'he tong' AND "pinyinTone" = 'he2 tong5';
-- L4-0840 呀: ya1 -> ya5
UPDATE "Word" SET "pinyinTone" = 'ya5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '呀' AND "pinyin" = 'ya' AND "pinyinTone" = 'ya1';
-- L4-0213 恶心: e3 xin1 -> e3 xin5
UPDATE "Word" SET "pinyinTone" = 'e3 xin5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '恶心' AND "pinyin" = 'e xin' AND "pinyinTone" = 'e3 xin1';
-- L4-0143 大方: da4 fang1 -> da4 fang5
UPDATE "Word" SET "pinyinTone" = 'da4 fang5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '大方' AND "pinyin" = 'da fang' AND "pinyinTone" = 'da4 fang1';
-- L4-0152 大爷: da4 ye2 -> da4 ye5
UPDATE "Word" SET "pinyinTone" = 'da4 ye5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '大爷' AND "pinyin" = 'da ye' AND "pinyinTone" = 'da4 ye2';
-- L4-0252 夫人: fu1 ren5 -> fu1 ren2
UPDATE "Word" SET "pinyinTone" = 'fu1 ren2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '夫人' AND "pinyin" = 'fu ren' AND "pinyinTone" = 'fu1 ren5';
-- L4-0565 妻子: qi1 zi3 -> qi1 zi5
UPDATE "Word" SET "pinyinTone" = 'qi1 zi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '妻子' AND "pinyin" = 'qi zi' AND "pinyinTone" = 'qi1 zi3';
-- L4-0691 孙子: sun1 zi3 -> sun1 zi5
UPDATE "Word" SET "pinyinTone" = 'sun1 zi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '孙子' AND "pinyin" = 'sun zi' AND "pinyinTone" = 'sun1 zi3';
-- L4-0834 学问: xue2 wen4 -> xue2 wen5
UPDATE "Word" SET "pinyinTone" = 'xue2 wen5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '学问' AND "pinyin" = 'xue wen' AND "pinyinTone" = 'xue2 wen4';
-- L4-0790 鲜: xian3 -> xian1
UPDATE "Word" SET "pinyinTone" = 'xian1', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '鲜' AND "pinyin" = 'xian' AND "pinyinTone" = 'xian3';
-- L4-0097 尺寸: chi3 cun5 -> chi3 cun4
UPDATE "Word" SET "pinyinTone" = 'chi3 cun4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '尺寸' AND "pinyin" = 'chi cun' AND "pinyinTone" = 'chi3 cun5';
-- L4-0656 手里: shou3 li3 -> shou3 li5
UPDATE "Word" SET "pinyinTone" = 'shou3 li5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '手里' AND "pinyin" = 'shou li' AND "pinyinTone" = 'shou3 li3';
-- L4-0939 折: zhe1 -> zhe2
UPDATE "Word" SET "pinyinTone" = 'zhe2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '折' AND "pinyin" = 'zhe' AND "pinyinTone" = 'zhe1';
-- L4-0398 教训: jiao4 xun5 -> jiao4 xun4
UPDATE "Word" SET "pinyinTone" = 'jiao4 xun4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '教训' AND "pinyin" = 'jiao xun' AND "pinyinTone" = 'jiao4 xun5';
-- L4-0434 看来: kan4 lai5 -> kan4 lai2
UPDATE "Word" SET "pinyinTone" = 'kan4 lai2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '看来' AND "pinyin" = 'kan lai' AND "pinyinTone" = 'kan4 lai5';
-- L4-0402 结: jie1 -> jie2
UPDATE "Word" SET "pinyinTone" = 'jie2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '结' AND "pinyin" = 'jie' AND "pinyinTone" = 'jie1';
-- L4-0461 老婆: lao3 po2 -> lao3 po5
UPDATE "Word" SET "pinyinTone" = 'lao3 po5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '老婆' AND "pinyin" = 'lao po' AND "pinyinTone" = 'lao3 po2';
-- L4-0112 处: chu3 -> chu4
UPDATE "Word" SET "pinyinTone" = 'chu4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '处' AND "pinyin" = 'chu' AND "pinyinTone" = 'chu3';
-- L5-0482 令: ling2 -> ling4
UPDATE "Word" SET "pinyinTone" = 'ling4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '令' AND "pinyin" = 'ling' AND "pinyinTone" = 'ling2';
-- L5-0188 倒是: dao4 shi5 -> dao4 shi4
UPDATE "Word" SET "pinyinTone" = 'dao4 shi4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '倒是' AND "pinyin" = 'dao shi' AND "pinyinTone" = 'dao4 shi5';
-- L5-0406 尽可能: jin3 ke3 neng2 -> jin4 ke3 neng2
UPDATE "Word" SET "pinyinTone" = 'jin4 ke3 neng2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '尽可能' AND "pinyin" = 'jin ke neng' AND "pinyinTone" = 'jin3 ke3 neng2';
-- L5-0677 剩下: sheng4 xia4 -> sheng4 xia5
UPDATE "Word" SET "pinyinTone" = 'sheng4 xia5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '剩下' AND "pinyin" = 'sheng xia' AND "pinyinTone" = 'sheng4 xia4';
-- L5-0691 势力: shi4 li5 -> shi4 li4
UPDATE "Word" SET "pinyinTone" = 'shi4 li4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '势力' AND "pinyin" = 'shi li' AND "pinyinTone" = 'shi4 li5';
-- L5-1011 只不过: zhi3 bu5 guo4 -> zhi3 bu4 guo4
UPDATE "Word" SET "pinyinTone" = 'zhi3 bu4 guo4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '只不过' AND "pinyin" = 'zhi bu guo' AND "pinyinTone" = 'zhi3 bu5 guo4';
-- L5-0003 岸上: an4 shang4 -> an4 shang5
UPDATE "Word" SET "pinyinTone" = 'an4 shang5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '岸上' AND "pinyin" = 'an shang' AND "pinyinTone" = 'an4 shang4';
-- L5-0997 挣: zheng1 -> zheng4
UPDATE "Word" SET "pinyinTone" = 'zheng4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '挣' AND "pinyin" = 'zheng' AND "pinyinTone" = 'zheng1';
-- L5-0591 抢: qiang1 -> qiang3
UPDATE "Word" SET "pinyinTone" = 'qiang3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '抢' AND "pinyin" = 'qiang' AND "pinyinTone" = 'qiang1';
-- L5-0945 月饼: yue4 bing3 -> yue4 bing5
UPDATE "Word" SET "pinyinTone" = 'yue4 bing5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '月饼' AND "pinyin" = 'yue bing' AND "pinyinTone" = 'yue4 bing3';
-- L5-0314 汗: han2 -> han4
UPDATE "Word" SET "pinyinTone" = 'han4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '汗' AND "pinyin" = 'han' AND "pinyinTone" = 'han2';
-- L5-0349 活泼: huo2 po5 -> huo2 po1
UPDATE "Word" SET "pinyinTone" = 'huo2 po1', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '活泼' AND "pinyin" = 'huo po' AND "pinyinTone" = 'huo2 po5';
-- L5-0708 熟悉: shu2 xi1 -> shu2 xi5
UPDATE "Word" SET "pinyinTone" = 'shu2 xi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '熟悉' AND "pinyin" = 'shu xi' AND "pinyinTone" = 'shu2 xi1';
-- L5-0489 码头: ma3 tou5 -> ma3 tou2
UPDATE "Word" SET "pinyinTone" = 'ma3 tou2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '码头' AND "pinyin" = 'ma tou' AND "pinyinTone" = 'ma3 tou5';
-- L5-0151 答: da1 -> da2
UPDATE "Word" SET "pinyinTone" = 'da2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '答' AND "pinyin" = 'da' AND "pinyinTone" = 'da1';
-- L5-0144 聪明: cong1 ming5 -> cong1 ming2
UPDATE "Word" SET "pinyinTone" = 'cong1 ming2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '聪明' AND "pinyin" = 'cong ming' AND "pinyinTone" = 'cong1 ming5';
-- L5-0491 买卖: mai3 mai4 -> mai3 mai5
UPDATE "Word" SET "pinyinTone" = 'mai3 mai5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '买卖' AND "pinyin" = 'mai mai' AND "pinyinTone" = 'mai3 mai4';
-- L5-0487 逻辑: luo2 ji5 -> luo2 ji2
UPDATE "Word" SET "pinyinTone" = 'luo2 ji2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '逻辑' AND "pinyin" = 'luo ji' AND "pinyinTone" = 'luo2 ji5';
-- L6-0787 趟: tang1 -> tang4
UPDATE "Word" SET "pinyinTone" = 'tang4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '趟' AND "pinyin" = 'tang' AND "pinyinTone" = 'tang1';
-- L6-0953 一路上: yi1 lu4 shang4 -> yi1 lu4 shang5
UPDATE "Word" SET "pinyinTone" = 'yi1 lu4 shang5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '一路上' AND "pinyin" = 'yi lu shang' AND "pinyinTone" = 'yi1 lu4 shang4';
-- L6-1137 作: zuo1 -> zuo4
UPDATE "Word" SET "pinyinTone" = 'zuo4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '作' AND "pinyin" = 'zuo' AND "pinyinTone" = 'zuo1';
-- L6-0458 尽: jin3 -> jin4
UPDATE "Word" SET "pinyinTone" = 'jin4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '尽' AND "pinyin" = 'jin' AND "pinyinTone" = 'jin3';
-- L6-0834 哇: wa1 -> wa5
UPDATE "Word" SET "pinyinTone" = 'wa5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '哇' AND "pinyin" = 'wa' AND "pinyinTone" = 'wa1';
-- L6-0521 啦: la1 -> la5
UPDATE "Word" SET "pinyinTone" = 'la5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '啦' AND "pinyin" = 'la' AND "pinyinTone" = 'la1';
-- L6-0566 嘛: ma2 -> ma5
UPDATE "Word" SET "pinyinTone" = 'ma5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '嘛' AND "pinyin" = 'ma' AND "pinyinTone" = 'ma2';
-- L6-0371 好学: hao3 xue2 -> hao4 xue2
UPDATE "Word" SET "pinyinTone" = 'hao4 xue2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '好学' AND "pinyin" = 'hao xue' AND "pinyinTone" = 'hao3 xue2';
-- L6-0002 挨: ai1 -> ai2
UPDATE "Word" SET "pinyinTone" = 'ai2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '挨' AND "pinyin" = 'ai' AND "pinyinTone" = 'ai1';
-- L6-0297 杆: gan1 -> gan3
UPDATE "Word" SET "pinyinTone" = 'gan3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '杆' AND "pinyin" = 'gan' AND "pinyinTone" = 'gan1';
-- L6-0203 档: dang3 -> dang4
UPDATE "Word" SET "pinyinTone" = 'dang4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '档' AND "pinyin" = 'dang' AND "pinyinTone" = 'dang3';
-- L6-1059 正当: zheng4 dang1 -> zheng4 dang4
UPDATE "Word" SET "pinyinTone" = 'zheng4 dang4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '正当' AND "pinyin" = 'zheng dang' AND "pinyinTone" = 'zheng4 dang1';
-- L6-0616 泡: pao1 -> pao4
UPDATE "Word" SET "pinyinTone" = 'pao4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '泡' AND "pinyin" = 'pao' AND "pinyinTone" = 'pao1';
-- L6-0400 混: hun2 -> hun4
UPDATE "Word" SET "pinyinTone" = 'hun4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '混' AND "pinyin" = 'hun' AND "pinyinTone" = 'hun2';
-- L6-0617 炮: pao2 -> pao4
UPDATE "Word" SET "pinyinTone" = 'pao4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '炮' AND "pinyin" = 'pao' AND "pinyinTone" = 'pao2';
-- L6-1032 炸: zha2 -> zha4
UPDATE "Word" SET "pinyinTone" = 'zha4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '炸' AND "pinyin" = 'zha' AND "pinyinTone" = 'zha2';
-- L6-0983 用处: yong4 chu5 -> yong4 chu4
UPDATE "Word" SET "pinyinTone" = 'yong4 chu4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '用处' AND "pinyin" = 'yong chu' AND "pinyinTone" = 'yong4 chu5';
-- L6-0201 当天: dang1 tian1 -> dang4 tian1
UPDATE "Word" SET "pinyinTone" = 'dang4 tian1', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '当天' AND "pinyin" = 'dang tian' AND "pinyinTone" = 'dang1 tian1';
-- L6-0503 看好: kan1 hao3 -> kan4 hao3
UPDATE "Word" SET "pinyinTone" = 'kan4 hao3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '看好' AND "pinyin" = 'kan hao' AND "pinyinTone" = 'kan1 hao3';
-- L6-0027 背着: bei1 zhe5 -> bei4 zhe5
UPDATE "Word" SET "pinyinTone" = 'bei4 zhe5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '背着' AND "pinyin" = 'bei zhe' AND "pinyinTone" = 'bei1 zhe5';
-- L6-0999 与: yu2 -> yu3
UPDATE "Word" SET "pinyinTone" = 'yu3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '与' AND "pinyin" = 'yu' AND "pinyinTone" = 'yu2';
-- L6-0634 铺: pu4 -> pu1
UPDATE "Word" SET "pinyinTone" = 'pu1', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '铺' AND "pinyin" = 'pu' AND "pinyinTone" = 'pu4';
-- L6-0906 薪水: xin1 shui3 -> xin1 shui5
UPDATE "Word" SET "pinyinTone" = 'xin1 shui5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '薪水' AND "pinyin" = 'xin shui' AND "pinyinTone" = 'xin1 shui3';
-- L6-0298 赶不上: gan3 bu4 shang4 -> gan3 bu5 shang4
UPDATE "Word" SET "pinyinTone" = 'gan3 bu5 shang4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '赶不上' AND "pinyin" = 'gan bu shang' AND "pinyinTone" = 'gan3 bu4 shang4';
-- L6-0781 踏: ta1 -> ta4
UPDATE "Word" SET "pinyinTone" = 'ta4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '踏' AND "pinyin" = 'ta' AND "pinyinTone" = 'ta1';
-- L6-1132 钻: zuan4 -> zuan1
UPDATE "Word" SET "pinyinTone" = 'zuan1', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '钻' AND "pinyin" = 'zuan' AND "pinyinTone" = 'zuan4';
-- L6-0238 队伍: dui4 wu3 -> dui4 wu5
UPDATE "Word" SET "pinyinTone" = 'dui4 wu5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '队伍' AND "pinyin" = 'dui wu' AND "pinyinTone" = 'dui4 wu3';
-- L7-4884 一个劲儿: yi1 ge4 jin4 r5 -> yi1 ge5 jin4 r5
UPDATE "Word" SET "pinyinTone" = 'yi1 ge5 jin4 r5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '一个劲儿' AND "pinyin" = 'yi ge jin r' AND "pinyinTone" = 'yi1 ge4 jin4 r5';
-- L7-4939 一塌糊涂: yi1 ta1 hu2 tu5 -> yi1 ta1 hu2 tu2
UPDATE "Word" SET "pinyinTone" = 'yi1 ta1 hu2 tu2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '一塌糊涂' AND "pinyin" = 'yi ta hu tu' AND "pinyinTone" = 'yi1 ta1 hu2 tu5';
-- L7-4885 一晃: yi1 huang3 -> yi1 huang4
UPDATE "Word" SET "pinyinTone" = 'yi1 huang4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '一晃' AND "pinyin" = 'yi huang' AND "pinyinTone" = 'yi1 huang3';
-- L7-3576 上头: shang4 tou2 -> shang4 tou5
UPDATE "Word" SET "pinyinTone" = 'shang4 tou5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '上头' AND "pinyin" = 'shang tou' AND "pinyinTone" = 'shang4 tou2';
-- L7-0252 不见得: bu4 jian4 de5 -> bu4 jian4 de2
UPDATE "Word" SET "pinyinTone" = 'bu4 jian4 de2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '不见得' AND "pinyin" = 'bu jian de' AND "pinyinTone" = 'bu4 jian4 de5';
-- L7-3726 世故: shi4 gu4 -> shi4 gu5
UPDATE "Word" SET "pinyinTone" = 'shi4 gu5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '世故' AND "pinyin" = 'shi gu' AND "pinyinTone" = 'shi4 gu4';
-- L7-0779 倒下: dao3 xia4 -> dao3 xia5
UPDATE "Word" SET "pinyinTone" = 'dao3 xia5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '倒下' AND "pinyin" = 'dao xia' AND "pinyinTone" = 'dao3 xia4';
-- L7-2315 倔: jue2 -> jue4
UPDATE "Word" SET "pinyinTone" = 'jue4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '倔' AND "pinyin" = 'jue' AND "pinyinTone" = 'jue2';
-- L7-5635 做生意: zuo4 sheng1 yi4 -> zuo4 sheng1 yi5
UPDATE "Word" SET "pinyinTone" = 'zuo4 sheng1 yi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '做生意' AND "pinyin" = 'zuo sheng yi' AND "pinyinTone" = 'zuo4 sheng1 yi4';
-- L7-2866 免不了: mian3 bu4 liao3 -> mian3 bu5 liao3
UPDATE "Word" SET "pinyinTone" = 'mian3 bu5 liao3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '免不了' AND "pinyin" = 'mian bu liao' AND "pinyinTone" = 'mian3 bu4 liao3';
-- L7-1345 公道: gong1 dao4 -> gong1 dao5
UPDATE "Word" SET "pinyinTone" = 'gong1 dao5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '公道' AND "pinyin" = 'gong dao' AND "pinyinTone" = 'gong1 dao4';
-- L7-0551 出息: chu1 xi1 -> chu1 xi5
UPDATE "Word" SET "pinyinTone" = 'chu1 xi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '出息' AND "pinyin" = 'chu xi' AND "pinyinTone" = 'chu1 xi1';
-- L7-1135 分量: fen1 liang4 -> fen4 liang4
UPDATE "Word" SET "pinyinTone" = 'fen4 liang4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '分量' AND "pinyin" = 'fen liang' AND "pinyinTone" = 'fen1 liang4';
-- L7-0917 动静: dong4 jing4 -> dong4 jing5
UPDATE "Word" SET "pinyinTone" = 'dong4 jing5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '动静' AND "pinyin" = 'dong jing' AND "pinyinTone" = 'dong4 jing4';
-- L7-3732 势头: shi4 tou2 -> shi4 tou5
UPDATE "Word" SET "pinyinTone" = 'shi4 tou5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '势头' AND "pinyin" = 'shi tou' AND "pinyinTone" = 'shi4 tou2';
-- L7-3322 勤快: qin2 kuai4 -> qin2 kuai5
UPDATE "Word" SET "pinyinTone" = 'qin2 kuai5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '勤快' AND "pinyin" = 'qin kuai' AND "pinyinTone" = 'qin2 kuai4';
-- L7-2302 卷子: juan3 zi5 -> juan4 zi5
UPDATE "Word" SET "pinyinTone" = 'juan4 zi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '卷子' AND "pinyin" = 'juan zi' AND "pinyinTone" = 'juan3 zi5';
-- L7-1054 反过来: fan3 guo5 lai2 -> fan3 guo4 lai2
UPDATE "Word" SET "pinyinTone" = 'fan3 guo4 lai2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '反过来' AND "pinyin" = 'fan guo lai' AND "pinyinTone" = 'fan3 guo5 lai2';
-- L7-2381 可不是: ke3 bu5 shi4 -> ke3 bu4 shi5
UPDATE "Word" SET "pinyinTone" = 'ke3 bu4 shi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '可不是' AND "pinyin" = 'ke bu shi' AND "pinyinTone" = 'ke3 bu5 shi4';
-- L7-1127 吩咐: fen1 fu5 -> fen1 fu4
UPDATE "Word" SET "pinyinTone" = 'fen1 fu4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '吩咐' AND "pinyin" = 'fen fu' AND "pinyinTone" = 'fen1 fu5';
-- L7-4805 咽: yan1 -> yan4
UPDATE "Word" SET "pinyinTone" = 'yan4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '咽' AND "pinyin" = 'yan' AND "pinyinTone" = 'yan1';
-- L7-3040 哦: o2 -> o4
UPDATE "Word" SET "pinyinTone" = 'o4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '哦' AND "pinyin" = 'o' AND "pinyinTone" = 'o2';
-- L7-0009 唉: ai1 -> ai4
UPDATE "Word" SET "pinyinTone" = 'ai4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '唉' AND "pinyin" = 'ai' AND "pinyinTone" = 'ai1';
-- L7-4761 哑: ya1 -> ya3
UPDATE "Word" SET "pinyinTone" = 'ya3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '哑' AND "pinyin" = 'ya' AND "pinyinTone" = 'ya1';
-- L7-5463 嘱咐: zhu3 fu5 -> zhu3 fu4
UPDATE "Word" SET "pinyinTone" = 'zhu3 fu4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '嘱咐' AND "pinyin" = 'zhu fu' AND "pinyinTone" = 'zhu3 fu5';
-- L7-1423 固执: gu4 zhi2 -> gu4 zhi5
UPDATE "Word" SET "pinyinTone" = 'gu4 zhi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '固执' AND "pinyin" = 'gu zhi' AND "pinyinTone" = 'gu4 zhi2';
-- L7-0694 大大咧咧: da4 da4 lie1 lie1 -> da4 da5 lie1 lie1
UPDATE "Word" SET "pinyinTone" = 'da4 da5 lie1 lie1', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '大大咧咧' AND "pinyin" = 'da da lie lie' AND "pinyinTone" = 'da4 da4 lie1 lie1';
-- L7-0714 大体上: da4 ti3 shang4 -> da4 ti3 shang5
UPDATE "Word" SET "pinyinTone" = 'da4 ti3 shang5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '大体上' AND "pinyin" = 'da ti shang' AND "pinyinTone" = 'da4 ti3 shang4';
-- L7-0149 奔: ben1 -> ben4
UPDATE "Word" SET "pinyinTone" = 'ben4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '奔' AND "pinyin" = 'ben' AND "pinyinTone" = 'ben1';
-- L7-4219 妥当: tuo3 dang5 -> tuo3 dang4
UPDATE "Word" SET "pinyinTone" = 'tuo3 dang4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '妥当' AND "pinyin" = 'tuo dang' AND "pinyinTone" = 'tuo3 dang5';
-- L7-4429 媳妇: xi2 fu4 -> xi2 fu5
UPDATE "Word" SET "pinyinTone" = 'xi2 fu5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '媳妇' AND "pinyin" = 'xi fu' AND "pinyinTone" = 'xi2 fu4';
-- L7-4566 小气: xiao3 qi4 -> xiao3 qi5
UPDATE "Word" SET "pinyinTone" = 'xiao3 qi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '小气' AND "pinyin" = 'xiao qi' AND "pinyinTone" = 'xiao3 qi4';
-- L7-0038 巴不得: ba1 bu5 de5 -> ba1 bu5 de2
UPDATE "Word" SET "pinyinTone" = 'ba1 bu5 de2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '巴不得' AND "pinyin" = 'ba bu de' AND "pinyinTone" = 'ba1 bu5 de5';
-- L7-4604 心里话: xin1 li5 hua4 -> xin1 li3 hua4
UPDATE "Word" SET "pinyinTone" = 'xin1 li3 hua4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '心里话' AND "pinyin" = 'xin li hua' AND "pinyinTone" = 'xin1 li5 hua4';
-- L7-1384 恭维: gong1 wei5 -> gong1 wei2
UPDATE "Word" SET "pinyinTone" = 'gong1 wei2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '恭维' AND "pinyin" = 'gong wei' AND "pinyinTone" = 'gong1 wei5';
-- L7-0995 恶: e3 -> e4
UPDATE "Word" SET "pinyinTone" = 'e4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '恶' AND "pinyin" = 'e' AND "pinyinTone" = 'e3';
-- L7-1741 怀里: huai2 li3 -> huai2 li5
UPDATE "Word" SET "pinyinTone" = 'huai2 li5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '怀里' AND "pinyin" = 'huai li' AND "pinyinTone" = 'huai2 li3';
-- L7-0681 打交道: da3 jiao1 dao4 -> da3 jiao1 dao5
UPDATE "Word" SET "pinyinTone" = 'da3 jiao1 dao5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '打交道' AND "pinyin" = 'da jiao dao' AND "pinyinTone" = 'da3 jiao1 dao4';
-- L7-0043 把手: ba3 shou3 -> ba3 shou5
UPDATE "Word" SET "pinyinTone" = 'ba3 shou5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '把手' AND "pinyin" = 'ba shou' AND "pinyinTone" = 'ba3 shou3';
-- L7-3403 拳头: quan2 tou5 -> quan2 tou2
UPDATE "Word" SET "pinyinTone" = 'quan2 tou2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '拳头' AND "pinyin" = 'quan tou' AND "pinyinTone" = 'quan2 tou5';
-- L7-5477 拽: zhuai1 -> zhuai4
UPDATE "Word" SET "pinyinTone" = 'zhuai4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '拽' AND "pinyin" = 'zhuai' AND "pinyinTone" = 'zhuai1';
-- L7-4226 挖苦: wa1 ku3 -> wa1 ku5
UPDATE "Word" SET "pinyinTone" = 'wa1 ku5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '挖苦' AND "pinyin" = 'wa ku' AND "pinyinTone" = 'wa1 ku3';
-- L7-2708 搂: lou1 -> lou3
UPDATE "Word" SET "pinyinTone" = 'lou3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '搂' AND "pinyin" = 'lou' AND "pinyinTone" = 'lou1';
-- L7-2907 摸索: mo1 suo5 -> mo1 suo3
UPDATE "Word" SET "pinyinTone" = 'mo1 suo3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '摸索' AND "pinyin" = 'mo suo' AND "pinyinTone" = 'mo1 suo5';
-- L7-3123 撇: pie1 -> pie3
UPDATE "Word" SET "pinyinTone" = 'pie3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '撇' AND "pinyin" = 'pie' AND "pinyinTone" = 'pie1';
-- L7-0057 摆设: bai3 she4 -> bai3 she5
UPDATE "Word" SET "pinyinTone" = 'bai3 she5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '摆设' AND "pinyin" = 'bai she' AND "pinyinTone" = 'bai3 she4';
-- L7-0932 斗: dou3 -> dou4
UPDATE "Word" SET "pinyinTone" = 'dou4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '斗' AND "pinyin" = 'dou' AND "pinyinTone" = 'dou3';
-- L7-0026 暗地里: an4 di4 li5 -> an4 di4 li3
UPDATE "Word" SET "pinyinTone" = 'an4 di4 li3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '暗地里' AND "pinyin" = 'an di li' AND "pinyinTone" = 'an4 di4 li5';
-- L7-3375 曲: qu1 -> qu3
UPDATE "Word" SET "pinyinTone" = 'qu3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '曲' AND "pinyin" = 'qu' AND "pinyinTone" = 'qu1';
-- L7-3803 书记: shu1 ji5 -> shu1 ji4
UPDATE "Word" SET "pinyinTone" = 'shu1 ji4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '书记' AND "pinyin" = 'shu ji' AND "pinyinTone" = 'shu1 ji5';
-- L7-1314 格: ge1 -> ge2
UPDATE "Word" SET "pinyinTone" = 'ge2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '格' AND "pinyin" = 'ge' AND "pinyinTone" = 'ge1';
-- L7-1317 格式: ge2 shi4 -> ge2 shi5
UPDATE "Word" SET "pinyinTone" = 'ge2 shi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '格式' AND "pinyin" = 'ge shi' AND "pinyinTone" = 'ge2 shi4';
-- L7-2864 棉花: mian2 hua5 -> mian2 hua1
UPDATE "Word" SET "pinyinTone" = 'mian2 hua1', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '棉花' AND "pinyin" = 'mian hua' AND "pinyinTone" = 'mian2 hua5';
-- L7-0161 比不上: bi3 bu4 shang4 -> bi3 bu5 shang4
UPDATE "Word" SET "pinyinTone" = 'bi3 bu5 shang4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '比不上' AND "pinyin" = 'bi bu shang' AND "pinyinTone" = 'bi3 bu4 shang4';
-- L7-0163 比试: bi3 shi4 -> bi3 shi5
UPDATE "Word" SET "pinyinTone" = 'bi3 shi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '比试' AND "pinyin" = 'bi shi' AND "pinyinTone" = 'bi3 shi4';
-- L7-0031 熬: ao1 -> ao2
UPDATE "Word" SET "pinyinTone" = 'ao2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '熬' AND "pinyin" = 'ao' AND "pinyinTone" = 'ao1';
-- L7-0801 灯笼: deng1 long2 -> deng1 long5
UPDATE "Word" SET "pinyinTone" = 'deng1 long5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '灯笼' AND "pinyin" = 'deng long' AND "pinyinTone" = 'deng1 long2';
-- L7-5513 状元: zhuang4 yuan2 -> zhuang4 yuan5
UPDATE "Word" SET "pinyinTone" = 'zhuang4 yuan5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '状元' AND "pinyin" = 'zhuang yuan' AND "pinyinTone" = 'zhuang4 yuan2';
-- L7-3690 狮子: shi1 zi3 -> shi1 zi5
UPDATE "Word" SET "pinyinTone" = 'shi1 zi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '狮子' AND "pinyin" = 'shi zi' AND "pinyinTone" = 'shi1 zi3';
-- L7-2812 玫瑰: mei2 gui1 -> mei2 gui5
UPDATE "Word" SET "pinyinTone" = 'mei2 gui5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '玫瑰' AND "pinyin" = 'mei gui' AND "pinyinTone" = 'mei2 gui1';
-- L7-0765 当晚: dang1 wan3 -> dang4 wan3
UPDATE "Word" SET "pinyinTone" = 'dang4 wan3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '当晚' AND "pinyin" = 'dang wan' AND "pinyinTone" = 'dang1 wan3';
-- L7-3814 疏散: shu1 san3 -> shu1 san4
UPDATE "Word" SET "pinyinTone" = 'shu1 san4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '疏散' AND "pinyin" = 'shu san' AND "pinyinTone" = 'shu1 san3';
-- L7-1024 发脾气: fa1 pi2 qi4 -> fa1 pi2 qi5
UPDATE "Word" SET "pinyinTone" = 'fa1 pi2 qi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '发脾气' AND "pinyin" = 'fa pi qi' AND "pinyinTone" = 'fa1 pi2 qi4';
-- L7-4970 益处: yi4 chu5 -> yi4 chu4
UPDATE "Word" SET "pinyinTone" = 'yi4 chu4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '益处' AND "pinyin" = 'yi chu' AND "pinyinTone" = 'yi4 chu5';
-- L7-3057 盘算: pan2 suan4 -> pan2 suan5
UPDATE "Word" SET "pinyinTone" = 'pan2 suan5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '盘算' AND "pinyin" = 'pan suan' AND "pinyinTone" = 'pan2 suan4';
-- L7-3294 瞧不起: qiao2 bu4 qi3 -> qiao2 bu5 qi3
UPDATE "Word" SET "pinyinTone" = 'qiao2 bu5 qi3', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '瞧不起' AND "pinyin" = 'qiao bu qi' AND "pinyinTone" = 'qiao2 bu4 qi3';
-- L7-5026 硬朗: ying4 lang3 -> ying4 lang5
UPDATE "Word" SET "pinyinTone" = 'ying4 lang5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '硬朗' AND "pinyin" = 'ying lang' AND "pinyinTone" = 'ying4 lang3';
-- L7-3092 碰上: peng4 shang4 -> peng4 shang5
UPDATE "Word" SET "pinyinTone" = 'peng4 shang5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '碰上' AND "pinyin" = 'peng shang' AND "pinyinTone" = 'peng4 shang4';
-- L7-5613 祖宗: zu3 zong1 -> zu3 zong5
UPDATE "Word" SET "pinyinTone" = 'zu3 zong5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '祖宗' AND "pinyin" = 'zu zong' AND "pinyinTone" = 'zu3 zong1';
-- L7-1845 祸害: huo4 hai4 -> huo4 hai5
UPDATE "Word" SET "pinyinTone" = 'huo4 hai5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '祸害' AND "pinyin" = 'huo hai' AND "pinyinTone" = 'huo4 hai4';
-- L7-0471 秤: cheng1 -> cheng4
UPDATE "Word" SET "pinyinTone" = 'cheng4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '秤' AND "pinyin" = 'cheng' AND "pinyinTone" = 'cheng1';
-- L7-2418 空地: kong1 di4 -> kong4 di4
UPDATE "Word" SET "pinyinTone" = 'kong4 di4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '空地' AND "pinyin" = 'kong di' AND "pinyinTone" = 'kong1 di4';
-- L7-3954 算计: suan4 ji5 -> suan4 ji4
UPDATE "Word" SET "pinyinTone" = 'suan4 ji4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '算计' AND "pinyin" = 'suan ji' AND "pinyinTone" = 'suan4 ji5';
-- L7-1470 管子: guan3 zi3 -> guan3 zi5
UPDATE "Word" SET "pinyinTone" = 'guan3 zi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '管子' AND "pinyin" = 'guan zi' AND "pinyinTone" = 'guan3 zi3';
-- L7-2106 节气: jie2 qi5 -> jie2 qi4
UPDATE "Word" SET "pinyinTone" = 'jie2 qi4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '节气' AND "pinyin" = 'jie qi' AND "pinyinTone" = 'jie2 qi5';
-- L7-3117 篇幅: pian1 fu5 -> pian1 fu2
UPDATE "Word" SET "pinyinTone" = 'pian1 fu2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '篇幅' AND "pinyin" = 'pian fu' AND "pinyinTone" = 'pian1 fu5';
-- L7-1663 红火: hong2 huo3 -> hong2 huo5
UPDATE "Word" SET "pinyinTone" = 'hong2 huo5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '红火' AND "pinyin" = 'hong huo' AND "pinyinTone" = 'hong2 huo3';
-- L7-3297 翘: qiao2 -> qiao4
UPDATE "Word" SET "pinyinTone" = 'qiao4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '翘' AND "pinyin" = 'qiao' AND "pinyinTone" = 'qiao2';
-- L7-2536 老人家: lao3 ren2 jia1 -> lao3 ren5 jia5
UPDATE "Word" SET "pinyinTone" = 'lao3 ren5 jia5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '老人家' AND "pinyin" = 'lao ren jia' AND "pinyinTone" = 'lao3 ren2 jia1';
-- L7-2539 老字号: lao3 zi4 hao4 -> lao3 zi4 hao5
UPDATE "Word" SET "pinyinTone" = 'lao3 zi4 hao5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '老字号' AND "pinyin" = 'lao zi hao' AND "pinyinTone" = 'lao3 zi4 hao4';
-- L7-2537 老实说: lao3 shi2 shuo1 -> lao3 shi5 shuo1
UPDATE "Word" SET "pinyinTone" = 'lao3 shi5 shuo1', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '老实说' AND "pinyin" = 'lao shi shuo' AND "pinyinTone" = 'lao3 shi2 shuo1';
-- L7-2989 能耐: neng2 nai4 -> neng2 nai5
UPDATE "Word" SET "pinyinTone" = 'neng2 nai5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '能耐' AND "pinyin" = 'neng nai' AND "pinyinTone" = 'neng2 nai4';
-- L7-2760 落下: luo4 xia4 -> luo4 xia5
UPDATE "Word" SET "pinyinTone" = 'luo4 xia5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '落下' AND "pinyin" = 'luo xia' AND "pinyinTone" = 'luo4 xia4';
-- L7-1575 行家: hang2 jia1 -> hang2 jia5
UPDATE "Word" SET "pinyinTone" = 'hang2 jia5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '行家' AND "pinyin" = 'hang jia' AND "pinyinTone" = 'hang2 jia1';
-- L7-4840 要不是: yao4 bu5 shi4 -> yao4 bu4 shi4
UPDATE "Word" SET "pinyinTone" = 'yao4 bu4 shi4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '要不是' AND "pinyin" = 'yao bu shi' AND "pinyinTone" = 'yao4 bu5 shi4';
-- L7-3740 试探: shi4 tan4 -> shi4 tan5
UPDATE "Word" SET "pinyinTone" = 'shi4 tan5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '试探' AND "pinyin" = 'shi tan' AND "pinyinTone" = 'shi4 tan4';
-- L7-3889 说道: shuo1 dao4 -> shuo1 dao5
UPDATE "Word" SET "pinyinTone" = 'shuo1 dao5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '说道' AND "pinyin" = 'shuo dao' AND "pinyinTone" = 'shuo1 dao4';
-- L7-1329 跟上: gen1 shang4 -> gen1 shang5
UPDATE "Word" SET "pinyinTone" = 'gen1 shang5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '跟上' AND "pinyin" = 'gen shang' AND "pinyinTone" = 'gen1 shang4';
-- L7-3983 踏上: ta4 shang4 -> ta4 shang5
UPDATE "Word" SET "pinyinTone" = 'ta4 shang5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '踏上' AND "pinyin" = 'ta shang' AND "pinyinTone" = 'ta4 shang4';
-- L7-2846 迷惑: mi2 huo5 -> mi2 huo4
UPDATE "Word" SET "pinyinTone" = 'mi2 huo4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '迷惑' AND "pinyin" = 'mi huo' AND "pinyinTone" = 'mi2 huo5';
-- L7-5124 遇上: yu4 shang4 -> yu4 shang5
UPDATE "Word" SET "pinyinTone" = 'yu4 shang5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '遇上' AND "pinyin" = 'yu shang' AND "pinyinTone" = 'yu4 shang4';
-- L7-2699 遛: liu2 -> liu4
UPDATE "Word" SET "pinyinTone" = 'liu4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '遛' AND "pinyin" = 'liu' AND "pinyinTone" = 'liu2';
-- L7-4647 醒来: xing3 lai2 -> xing3 lai5
UPDATE "Word" SET "pinyinTone" = 'xing3 lai5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '醒来' AND "pinyin" = 'xing lai' AND "pinyinTone" = 'xing3 lai2';
-- L7-2146 金子: jin1 zi3 -> jin1 zi5
UPDATE "Word" SET "pinyinTone" = 'jin1 zi5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '金子' AND "pinyin" = 'jin zi' AND "pinyinTone" = 'jin1 zi3';
-- L7-0892 钉: ding1 -> ding4
UPDATE "Word" SET "pinyinTone" = 'ding4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '钉' AND "pinyin" = 'ding' AND "pinyinTone" = 'ding1';
-- L7-2297 锯: ju1 -> ju4
UPDATE "Word" SET "pinyinTone" = 'ju4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '锯' AND "pinyin" = 'ju' AND "pinyinTone" = 'ju1';
-- L7-2835 门路: men2 lu4 -> men2 lu5
UPDATE "Word" SET "pinyinTone" = 'men2 lu5', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '门路' AND "pinyin" = 'men lu' AND "pinyinTone" = 'men2 lu4';
-- L7-2964 难处: nan2 chu5 -> nan2 chu4
UPDATE "Word" SET "pinyinTone" = 'nan2 chu4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '难处' AND "pinyin" = 'nan chu' AND "pinyinTone" = 'nan2 chu5';
-- L7-1425 顾不得: gu4 bu5 de5 -> gu4 bu5 de2
UPDATE "Word" SET "pinyinTone" = 'gu4 bu5 de2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '顾不得' AND "pinyin" = 'gu bu de' AND "pinyinTone" = 'gu4 bu5 de5';
-- L4-0935 着: zhao1 -> zhao2
UPDATE "Word" SET "pinyinTone" = 'zhao2', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '着' AND "pinyin" = 'zhao' AND "pinyinTone" = 'zhao1';
-- L7-2303 圈: juan1 -> juan4
UPDATE "Word" SET "pinyinTone" = 'juan4', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '圈' AND "pinyin" = 'juan' AND "pinyinTone" = 'juan1';

-- Chữ phồn thể theo cách đọc vừa sửa (CC-CEDICT).
UPDATE "Word" SET "traditional" = '幾', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '几' AND "pinyinTone" = 'ji3' AND "traditional" = '几';
UPDATE "Word" SET "traditional" = '背', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '背' AND "pinyinTone" = 'bei4' AND "traditional" = '揹';
UPDATE "Word" SET "traditional" = '髒', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '脏' AND "pinyinTone" = 'zang1' AND "traditional" = '臟';
UPDATE "Word" SET "traditional" = '鮮', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '鲜' AND "pinyinTone" = 'xian1' AND "traditional" = '尟';
UPDATE "Word" SET "traditional" = '盡可能', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '尽可能' AND "pinyinTone" = 'jin4 ke3 neng2' AND "traditional" = '儘可能';
UPDATE "Word" SET "traditional" = '盡', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '尽' AND "pinyinTone" = 'jin4' AND "traditional" = '儘';
UPDATE "Word" SET "traditional" = '桿', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '杆' AND "pinyinTone" = 'gan3' AND "traditional" = '杆';
UPDATE "Word" SET "traditional" = '鋪', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '铺' AND "pinyinTone" = 'pu1' AND "traditional" = '舖';
UPDATE "Word" SET "traditional" = '趟', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '趟' AND "pinyinTone" = 'tang4' AND "traditional" = '䠀';
UPDATE "Word" SET "traditional" = '鑽', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '钻' AND "pinyinTone" = 'zuan1' AND "traditional" = '鑚';
UPDATE "Word" SET "traditional" = '鬥', "updatedAt" = CURRENT_TIMESTAMP WHERE "hanzi" = '斗' AND "pinyinTone" = 'dou4' AND "traditional" = '斗';

-- gán HSK2: L2-0029 表示 biao3 shi4
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK2' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK2' WHERE w."hanzi" = '表示' AND w."pinyin" = 'biao shi' AND w."pinyinTone" = 'biao3 shi4' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK2: L2-0722 这时 zhe4 shi2
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK2' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK2' WHERE w."hanzi" = '这时' AND w."pinyin" = 'zhe shi' AND w."pinyinTone" = 'zhe4 shi2' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK3: L3-0101 重 chong2
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK3' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK3' WHERE w."hanzi" = '重' AND w."pinyin" = 'chong' AND w."pinyinTone" = 'chong2' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK3: L3-0283 行 hang2
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK3' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK3' WHERE w."hanzi" = '行' AND w."pinyin" = 'hang' AND w."pinyinTone" = 'hang2' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK3: L3-0318 极了 ji2 le5
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK3' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK3' WHERE w."hanzi" = '极了' AND w."pinyin" = 'ji le' AND w."pinyinTone" = 'ji2 le5' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK3: L3-0455 了 liao3
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK3' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK3' WHERE w."hanzi" = '了' AND w."pinyin" = 'liao' AND w."pinyinTone" = 'liao3' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK4: L4-0172 得 dei3
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK4' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK4' WHERE w."hanzi" = '得' AND w."pinyin" = 'dei' AND w."pinyinTone" = 'dei3' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK4: L4-0242 分之 fen1 zhi1
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK4' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK4' WHERE w."hanzi" = '分之' AND w."pinyin" = 'fen zhi' AND w."pinyinTone" = 'fen1 zhi1' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK4: L4-0364 系 ji4
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK4' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK4' WHERE w."hanzi" = '系' AND w."pinyin" = 'ji' AND w."pinyinTone" = 'ji4' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK4: L4-0612 森林 sen1 lin2
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK4' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK4' WHERE w."hanzi" = '森林' AND w."pinyin" = 'sen lin' AND w."pinyinTone" = 'sen1 lin2' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK4: L4-0935 着 zhao2
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK4' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK4' WHERE w."hanzi" = '着' AND w."pinyin" = 'zhao' AND w."pinyinTone" = 'zhao2' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK5: L5-0456 落 la4
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK5' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK5' WHERE w."hanzi" = '落' AND w."pinyin" = 'la' AND w."pinyinTone" = 'la4' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK7_9: L7-2303 圈 juan4
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK7_9' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK7_9' WHERE w."hanzi" = '圈' AND w."pinyin" = 'juan' AND w."pinyinTone" = 'juan4' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK7_9: L7-3054 攀 pan1
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK7_9' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK7_9' WHERE w."hanzi" = '攀' AND w."pinyin" = 'pan' AND w."pinyinTone" = 'pan1' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK7_9: L7-3229 卡 qia3
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK7_9' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK7_9' WHERE w."hanzi" = '卡' AND w."pinyin" = 'qia' AND w."pinyinTone" = 'qia3' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK7_9: L7-3498 入手 ru4 shou3
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK7_9' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK7_9' WHERE w."hanzi" = '入手' AND w."pinyin" = 'ru shou' AND w."pinyinTone" = 'ru4 shou3' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK7_9: L7-3634 审 shen3
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK7_9' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK7_9' WHERE w."hanzi" = '审' AND w."pinyin" = 'shen' AND w."pinyinTone" = 'shen3' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK7_9: L7-4895 怡然自得 yi2 ran2 zi4 de2
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK7_9' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK7_9' WHERE w."hanzi" = '怡然自得' AND w."pinyin" = 'yi ran zi de' AND w."pinyinTone" = 'yi2 ran2 zi4 de2' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK7_9: L7-4988 引人入胜 yin3 ren2 ru4 sheng4
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK7_9' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK7_9' WHERE w."hanzi" = '引人入胜' AND w."pinyin" = 'yin ren ru sheng' AND w."pinyinTone" = 'yin3 ren2 ru4 sheng4' ON CONFLICT ("wordId", "levelId") DO NOTHING;
-- gán HSK7_9: L7-5499 传 zhuan4
INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId") SELECT w."id", l."id", ds."id" FROM "Word" w JOIN "Level" l ON l."code" = 'HSK7_9' LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_HSK7_9' WHERE w."hanzi" = '传' AND w."pinyin" = 'zhuan' AND w."pinyinTone" = 'zhuan4' ON CONFLICT ("wordId", "levelId") DO NOTHING;
