import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';

import { LEARNER_MAX_WIDTH, font } from '../theme/tokens';
import { makeStyles, useTheme } from '../theme/theme';
import { Button } from '../ui/button';
import { HanLoInk } from '../ui/han-lo-ink';
import { Rise } from '../ui/rise';
import { WELCOME_ART } from '../ui/welcome-art';

/** docs/ui_reference/mobile/welcome.html; positions are the mockup's `cqw` values. */
export default function WelcomeScreen() {
  const styles = useStyles();
  const { welcomeArt } = useTheme();
  // The drawing brings its own cream sky (a box on the mint canvas) and light inks: swap them for this side.
  const art = Object.entries(welcomeArt).reduce((svg, [from, to]) => svg.replaceAll(from, to), WELCOME_ART);
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const cqw = Math.min(windowWidth, LEARNER_MAX_WIDTH) / 100;
  const brandSize = 16 * cqw;
  const taglineSize = 4.2 * cqw;
  // Mockup line-height is 1em; RN's natural line box is taller, so lift the row by half the extra.
  const [brandBox, setBrandBox] = useState(0);
  const brandLift = brandBox > brandSize ? (brandBox - brandSize) / 2 : 0;

  return (
    // Like the mockup the art starts under the status bar (its sky is pale, so the dark icons
    // stay legible); a top inset pushed "Đăng nhập" off a 440×956 screen (M7.7b-UI).
    <View testID="welcome-root" style={[styles.safe, { paddingLeft: insets.left, paddingRight: insets.right }]}>
      <ScrollView contentContainerStyle={styles.screen}>
        <View style={{ marginTop: 9.7 * cqw }}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            accessibilityIgnoresInvertColors
          >
            <SvgXml xml={art} width={100 * cqw} height={(100 * cqw * 492) / 310} />
          </View>
          <Rise
            accessible
            accessibilityRole="header"
            accessibilityLabel="Hán Lộ"
            onLayout={(event) => setBrandBox(event.nativeEvent.layout.height)}
            style={[styles.brandRow, { left: 7.2 * cqw, top: 32.1 * cqw - brandLift }]}
          >
            <BrandText size={brandSize}>H</BrandText>
            <AccentA size={brandSize} />
            <BrandText size={brandSize}>n Lộ</BrandText>
          </Rise>
          {/* HTML collapses the space after <br>; RN would render it, so the line starts bare. */}
          <Rise index={1} style={[styles.placed, { left: 7.2 * cqw, top: 56.3 * cqw }]}>
            <Text style={[styles.tagline, { fontSize: taglineSize, lineHeight: 1.38 * taglineSize }]}>
              {'Con đường chinh phục\ntiếng Trung'}
            </Text>
          </Rise>
          <View
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={[styles.placed, { left: 7.2 * cqw, top: 75.6 * cqw }]}
          >
            <HanLoInk size={12 * cqw} lineHeight={12.2 * cqw} />
          </View>
        </View>
        <Rise
          index={2}
          accessibilityLabel="Bắt đầu"
          style={[
            styles.actions,
            {
              gap: 4.9 * cqw,
              paddingHorizontal: 5.5 * cqw,
              paddingTop: 2.6 * cqw,
              // Mockup max(24px, 12.5vh) assumes no home indicator; on a phone only the inset fits.
              paddingBottom: Math.max(24, insets.bottom),
            },
          ]}
        >
          <Button
            label="Bắt đầu học"
            trailing="chevron-right"
            trailingInset={5.4 * cqw}
            style={{ minHeight: 17.1 * cqw, borderRadius: 3.3 * cqw }}
            labelStyle={{ fontSize: 5.2 * cqw }}
            onPress={() => router.push('/sign-up')}
          />
          <Button
            label="Đăng nhập"
            variant="outline-navy"
            style={{ minHeight: 16.2 * cqw, borderRadius: 3.3 * cqw }}
            labelStyle={{ fontSize: 4.4 * cqw, fontFamily: font.sansSemiBold }}
            onPress={() => router.push('/sign-in')}
          />
        </Rise>
      </ScrollView>
    </View>
  );
}

function BrandText({ size, children }: { size: number; children: string }) {
  const styles = useStyles();
  return <Text style={[styles.brand, { fontSize: size }]}>{children}</Text>;
}

/** welcome.html `.acute`: the "á" is jade, its body is overdrawn in navy below 33.5% of its box. */
function AccentA({ size }: { size: number }) {
  const styles = useStyles();
  const { color } = useTheme();
  // Mockup box is 1em (line-height 1); RN uses the natural line box, so cut from its em top.
  const [boxHeight, setBoxHeight] = useState(0);
  const cut = (boxHeight - size) / 2 + size * 0.335;
  return (
    <View>
      <Text
        onLayout={(event) => setBoxHeight(event.nativeEvent.layout.height)}
        style={[styles.brand, { fontSize: size, color: color.jade600 }]}
      >
        á
      </Text>
      {boxHeight > 0 ? (
        <View style={[styles.acuteBody, { top: cut }]}>
          <Text style={[styles.brand, { fontSize: size, marginTop: -cut }]}>á</Text>
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  screen: { flexGrow: 1, width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center' },
  placed: { position: 'absolute' },
  brandRow: { position: 'absolute', flexDirection: 'row' },
  brand: { fontFamily: font.serifBold, color: semantic.textStrong, letterSpacing: -0.08 },
  acuteBody: { position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  tagline: { color: semantic.textMuted, fontFamily: font.sans },
  actions: { marginTop: 'auto', paddingTop: 10, paddingBottom: 24 },
}));
