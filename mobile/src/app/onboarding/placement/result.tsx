/** Placeholder after the last question (M7.7c Pha A): Pha B puts the real result here. */
import { useEffect, useRef, type ComponentRef } from 'react';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { resetTo } from '../../../auth/reset-stack';
import { font, fontSize, space } from '../../../theme/tokens';
import { DoneButton, DoneScreen } from '../../../ui/done-screen';
import { focusForScreenReader } from '../../../ui/screen-reader-focus';

export default function PlacementResultPlaceholder() {
  const heading = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => focusForScreenReader(heading.current), []);
  return (
    // DoneScreen fills the safe areas itself and expects this padding around it.
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <DoneScreen>
        <Text ref={heading} accessibilityRole="header" style={styles.title}>
          Đã xong, xem kết quả
        </Text>
        <Text style={styles.text}>Bạn đã làm xong bài kiểm tra xếp trình độ. Màn kết quả sẽ có ở bản cập nhật tiếp theo.</Text>
        <DoneButton label="Về trang chủ" onPress={() => resetTo('/home')} />
      </DoneScreen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  title: { marginTop: space[8], fontFamily: font.serifBold, fontSize: 26, lineHeight: 34, color: '#ffffff', textAlign: 'center' },
  text: { marginVertical: space[5], fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 23, color: '#ffffff', textAlign: 'center' },
});
