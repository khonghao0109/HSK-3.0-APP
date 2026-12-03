import { router } from 'expo-router';
import { Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { color, LEARNER_MAX_WIDTH, semantic, font } from '../theme/tokens';
import { Button } from '../ui/button';

/** docs/ui_reference/mobile/welcome.html; positions are the mockup's `cqw` values. */
export default function WelcomeScreen() {
  const { width: windowWidth } = useWindowDimensions();
  const cqw = Math.min(windowWidth, LEARNER_MAX_WIDTH) / 100;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.screen}>
        <View style={{ marginTop: 9.7 * cqw }}>
          <Image
            source={require('../../assets/welcome-illustration.png')}
            style={{ width: 100 * cqw, height: (100 * cqw * 492) / 310 }}
            accessibilityIgnoresInvertColors
            importantForAccessibility="no"
          />
          <Text
            accessibilityRole="header"
            style={[styles.brand, { left: 7.2 * cqw, top: 32.1 * cqw, fontSize: 16 * cqw }]}
          >
            Hán Lộ
          </Text>
          <Text style={[styles.tagline, { left: 7.2 * cqw, top: 56.3 * cqw, fontSize: 4.2 * cqw }]}>
            {'Con đường chinh phục\n tiếng Trung'}
          </Text>
          <Text
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={[styles.hanzi, { left: 7.9 * cqw, top: 75.6 * cqw, fontSize: 10.6 * cqw }]}
          >
            {'汉\n路'}
          </Text>
        </View>
        <View
          accessibilityLabel="Bắt đầu"
          style={[styles.actions, { gap: 4.9 * cqw, paddingHorizontal: 5.5 * cqw }]}
        >
          <Button label="Bắt đầu học" trailing="chevron-right" onPress={() => router.push('/sign-up')} />
          <Button label="Đăng nhập" variant="outline-navy" onPress={() => router.push('/sign-in')} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  screen: { flexGrow: 1, width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center' },
  brand: { position: 'absolute', fontFamily: font.cnSerif, color: color.navy900 },
  tagline: { position: 'absolute', lineHeight: undefined, color: color.stone700 },
  hanzi: { position: 'absolute', color: color.cinnabar600, lineHeight: undefined },
  actions: { marginTop: 'auto', paddingTop: 10, paddingBottom: 24 },
});
