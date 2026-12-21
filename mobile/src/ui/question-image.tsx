import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Text, View } from 'react-native';

import { requestJson } from '../api/client';
import { parseMediaGrant } from '../api/lesson-content-contract';
import { useSession } from '../auth/session-context';
import { getApiBaseUrl } from '../config';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, radius, space } from '../theme/tokens';
import { Button } from './button';
import { useAnnounce } from './use-announce';

const IMAGE_FAILED = 'Không tải được hình của câu này.';

/** A picture through a fresh media grant (A.11); a failure says so and offers another grant. */
export function QuestionImage({ mediaId, alt }: { mediaId: number; alt: string }) {
  const styles = useStyles();
  const { color } = useTheme();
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
      <ImageFailed
        onRetry={() => {
          setPicture('loading');
          setTries((count) => count + 1);
        }}
      />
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

/**
 * A picture whose signed uri the screen already holds (exam media-grants; `/media/:id/access` does
 * not serve exam media). A failure says so; "Tải lại hình" asks the screen for fresh grants and tries again.
 */
export function ReadyQuestionImage({ uri, alt, onRetry }: { uri: string; alt: string; onRetry: () => void }) {
  const styles = useStyles();
  // The uri that failed: a fresh one from the next grant shows again by itself.
  const [failed, setFailed] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  useAnnounce(failed === uri ? IMAGE_FAILED : null);
  if (failed === uri) {
    return (
      <ImageFailed
        onRetry={() => {
          setFailed(null);
          setTries((count) => count + 1);
          onRetry();
        }}
      />
    );
  }
  return <Image key={tries} source={{ uri }} accessible accessibilityLabel={alt} onError={() => setFailed(uri)} style={styles.image} resizeMode="contain" />;
}

function ImageFailed({ onRetry }: { onRetry: () => void }) {
  const styles = useStyles();
  return (
    <View style={styles.imageFailed}>
      <Text accessible accessibilityRole="alert" style={styles.imageFailedText}>
        {IMAGE_FAILED}
      </Text>
      <Button label="Tải lại hình" size="md" variant="outline" onPress={onRetry} />
    </View>
  );
}

const useStyles = makeStyles(({ color }) => ({
  image: { width: '100%', height: 180, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  imageFailed: { gap: space[2], padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: color.alertErrorBorder, backgroundColor: color.red100 },
  imageFailedText: { fontFamily: font.sans, fontSize: fontSize.sm, color: color.alertErrorText },
}));
