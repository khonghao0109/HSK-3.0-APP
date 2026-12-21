/** Q524: one bar per skill asked, with the right answers (never a mark out of 100, Q383). */
import { Text, View } from 'react-native';

import type { PlacementResult } from '../api/placement-result-contract';
import { SKILL_LABELS } from '../placement/placement-model';
import { skillPercent, skillSummary } from '../placement/placement-result-model';
import { makeStyles } from '../theme/theme';
import { font, fontSize, space } from '../theme/tokens';
import { ProgressBar } from './progress';

export function PlacementSkills({ skills }: { skills: PlacementResult['skills'] }) {
  const styles = useStyles();
  return (
    <View accessible accessibilityLabel={`Tỉ lệ đúng theo kỹ năng. ${skillSummary(skills)}`}>
      {/* The label above says it all; the bars are not read piece by piece. */}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.list}>
        {skills.map((skill) => (
          <View key={skill.skill} style={styles.skill}>
            <View style={styles.line}>
              <Text style={styles.name}>{SKILL_LABELS[skill.skill]}</Text>
              <Text style={styles.score}>{`${skill.correct}/${skill.answered} câu đúng`}</Text>
            </View>
            <ProgressBar label={SKILL_LABELS[skill.skill]} value={skillPercent(skill)} />
          </View>
        ))}
      </View>
    </View>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  list: { gap: space[4], marginVertical: space[4] },
  skill: { gap: space[2] },
  line: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: space[3] },
  name: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  score: { fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textStrong },
}));
