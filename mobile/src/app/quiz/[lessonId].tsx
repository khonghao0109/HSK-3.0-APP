import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { semantic } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { StateBlock } from '../../ui/screen-state';

/**
 * Kiểm tra of a lesson (every exercise of its topics).
 * shortcut: Pha 2b: exercises and attempts are not on mobile yet; this screen only says so.
 */
export default function QuizScreen() {
  const { lessonId } = useLocalSearchParams<{ lessonId: string }>();
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.body}>
        <StateBlock icon="file-text" title="Kiểm tra" text="Bài kiểm tra sẽ có trên ứng dụng trong bản cập nhật tới. Bạn có thể làm trên web.">
          <Button
            label="Về bài"
            variant="outline"
            size="md"
            onPress={() => (router.canGoBack() ? router.back() : router.replace({ pathname: '/lesson/[id]', params: { id: lessonId } }))}
          />
        </StateBlock>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, justifyContent: 'center', padding: 20 },
});
