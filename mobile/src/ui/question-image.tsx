import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';

import { requestJson } from '../api/client';
import { parseMediaGrant } from '../api/lesson-content-contract';
import { useSession } from '../auth/session-context';
import { getApiBaseUrl } from '../config';
import { color, font, fontSize, radius, space } from '../theme/tokens';
import { Button } from './button';
import { useAnnounce } from './use-announce';

const IMAGE_FAILED = 'Không tải được hình của câu này.';

/** A picture through a fresh media grant (A.11); a failure says so and offers another grant. */
export function QuestionImage({ mediaId, alt }: { mediaId: number; alt: string }) {
  const session = useSession();
  const [picture, setPicture] = useState<{ uri: string } | 'loading' | 'failed'>('loading');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    requestJson(session, `/media/${mediaId}/access`, parseMediaGrant).then(
      (grant) => live && setPicture({ uri: new URL(getApiBaseUrl()).origin + grant.url }),
      () => live && setPicture('failed'),
    );
    return () => {
      live = false;
    };
  }, [mediaId, session, tries]);
  useAnnounce(picture === 'failed' ? IMAGE_FAILED : null);

  if (picture === 'failed') {
    return (
      <View style={styles.imageFailed}>
        <Text accessible accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.imageFailedText}>
          {IMAGE_FAILED}
        </Text>
        <Button
          label="Tải lại hình"
          size="md"
          variant="outline"
          onPress={() => {
            setPicture('loading');
            setTries((count) => count + 1);
          }}
        />
      </View>
    );
  }
  if (picture === 'loading') {
    return (
      <View style={styles.image} accessibilityState={{ busy: true }}>
        <ActivityIndicator color={color.jade700} />
      </View>
    );
  }
  return <Image source={picture} accessible accessibilityLabel={alt} onError={() => setPicture('failed')} style={styles.image} resizeMode="contain" />;
}

const styles = StyleSheet.create({
  image: { width: '100%', height: 180, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  imageFailed: { gap: space[2], padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: color.alertErrorBorder, backgroundColor: color.red100 },
  imageFailedText: { fontFamily: font.sans, fontSize: fontSize.sm, color: color.alertErrorText },
});
