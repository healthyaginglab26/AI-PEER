import React, { useState, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { usePrefs } from "../../src/prefs-context";
import { getExerciseVideos } from "@/src/video";
import { getExercisesByCategory, type ExerciseRule } from "@/src/vision/exercises";
import { getExerciseCategoryTitleKey, OTAGO_CATEGORIES } from "@/src/exercise-categories";
import { useTranslation } from "react-i18next";
import { type ContrastPalette } from "../../src/theme";

const PEER_CATEGORIES = [
  { key: "upperBody", icon: "barbell-outline", iconBg: "#E8F0FF" },
  { key: "lowerBody", icon: "fitness-outline", iconBg: "#DDF5E6" },
  { key: "core", icon: "body-outline", iconBg: "#FFE9DA" },
  { key: "dynamicBalance", icon: "walk-outline", iconBg: "#F0E9FF" },
] as const;

type PeerCategory = (typeof PEER_CATEGORIES)[number]["key"];

const OTAGO_VIDEOS = OTAGO_CATEGORIES.flatMap((cat) =>
  getExerciseVideos(cat).map((video) => ({ ...video, cat }))
);

function groupExerciseLevels(rules: ExerciseRule[]) {
  const rightSideIds = new Set(rules.map((rule) => rule.rightSideExerciseId));
  const exercises = new Map<string, ExerciseRule[]>();

  for (const rule of rules) {
    if (rightSideIds.has(rule.id)) continue;
    const levels = exercises.get(rule.name) ?? [];
    levels.push(rule);
    exercises.set(rule.name, levels);
  }

  return Array.from(exercises.values(), (levels) =>
    levels.sort((a, b) => (a.level ?? 0) - (b.level ?? 0))
  );
}

const PEER_EXERCISE_CATEGORIES = PEER_CATEGORIES.map((category) => ({
  ...category,
  exercises: groupExerciseLevels(getExercisesByCategory(category.key)),
}));

export default function ExercisePage() {
  const router = useRouter();
  const { scaled, colors } = usePrefs();
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [expandedExerciseId, setExpandedExerciseId] = useState<string | null>(null);
  const [showOtagoVideos, setShowOtagoVideos] = useState(false);

  const startExerciseSession = (cat: PeerCategory, video: string) => {
    router.replace({
      pathname: "/(tabs)/exercise-session",
      params: { cat, video },
    });
  };

  const openVideo = (cat: (typeof OTAGO_CATEGORIES)[number], exerciseId: string, name: string) => {
    router.replace({
      pathname: "/(tabs)/video-confirm",
      params: {
        cat,
        video: exerciseId,
        label: name,
      },
    });
  };

  const renderExerciseRow = (id: string, name: string, onPress: () => void, expanded?: boolean) => {
    const opensLevels = expanded !== undefined;
    const levelChevron = expanded ? "chevron-up-outline" : "chevron-down-outline";

    return (
      <TouchableOpacity
        key={id}
        accessibilityRole="button"
        accessibilityState={opensLevels ? { expanded } : undefined}
        activeOpacity={0.85}
        onPress={onPress}
        style={styles.exerciseRow}
      >
        <Ionicons name={opensLevels ? "list-outline" : "play-circle-outline"} size={26} color={colors.accent} />
        <Text style={styles.exerciseName}>{name}</Text>
        <Ionicons name={opensLevels ? levelChevron : "chevron-forward-outline"} size={18} color={colors.muted} />
      </TouchableOpacity>
    );
  };

  const renderExercise = (category: PeerCategory, levels: ExerciseRule[]) => {
    const [first] = levels;
    if (levels.length === 1 && first.level == null) {
      return renderExerciseRow(first.id, first.name, () => startExerciseSession(category, first.id));
    }

    const expanded = expandedExerciseId === first.id;
    return (
      <View key={first.id}>
        {renderExerciseRow(
          first.id,
          first.name,
          () => setExpandedExerciseId((current) => current === first.id ? null : first.id),
          expanded
        )}
        {expanded && (
          <View style={[styles.exerciseList, styles.levelList]}>
            {levels.map(({ id, name, level }) => renderExerciseRow(
              id,
              level == null ? name : t("exercise.level", { level }),
              () => startExerciseSession(category, id)
            ))}
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons
              name="shield-checkmark-outline"
              size={20}
              color={colors.accent}
            />
            <View>
              <Text style={[styles.brand, { fontSize: scaled.h3 }]}>AI PEER</Text>
              <Text style={[styles.subtitle, { fontSize: scaled.h2/2 }]}>{t("exercise.exercisePage")}</Text>
            </View>
          </View>
        </View>

        {/* Segmented */}
        <View style={styles.segmentOuter}>
          <TouchableOpacity
            style={styles.segmentBtn}
            activeOpacity={0.85}
            onPress={() => router.replace("/(tabs)")}
          >
            <Ionicons name="home-outline" size={14} />
            <Text style={[styles.segmentText, { fontSize: scaled.base }]}>{t("exercise.overview")}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.segmentBtn, styles.segmentActive]}
          >
            <Ionicons name="barbell-outline" size={14} color="#FFF" />
            <Text style={[styles.segmentText, styles.segmentTextActive, { fontSize: scaled.base }]}>
              {t("exercise.exercise")}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Center heading */}
        <View style={styles.centerHead}>
          <Text style={styles.centerTitle}>{t("exercise.exerciseCategories")}</Text>
          <Text style={styles.centerSub}>{t("exercise.categoriesDescription")}</Text>
        </View>

        {PEER_EXERCISE_CATEGORIES.map(({ key, icon, iconBg, exercises }) => (
          <View key={key} style={styles.categoryCard}>
            <View style={styles.catTopRow}>
              <View style={[styles.iconCircle, { backgroundColor: iconBg }]}>
                <Ionicons name={icon} size={18} color="#8A5A3C" />
              </View>
              <Text accessibilityRole="header" style={styles.catTitle}>
                {t(getExerciseCategoryTitleKey(key))}
              </Text>
            </View>
            {exercises.length > 0 ? (
              <View style={styles.exerciseList}>
                {exercises.map((levels) => renderExercise(key, levels))}
              </View>
            ) : (
              <Text style={styles.emptyCategory}>{t("exercise.noExercisesYet")}</Text>
            )}
          </View>
        ))}

        <View style={styles.categoryCard}>
          <View style={styles.catTopRow}>
            <View style={[styles.iconCircle, { backgroundColor: "#FFE9DA" }]}>
              <Ionicons name="archive-outline" size={18} color="#8A5A3C" />
            </View>
            <Text accessibilityRole="header" style={styles.catTitle}>
              {t("exercise.otagoTitle")}
            </Text>
          </View>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ expanded: showOtagoVideos }}
            activeOpacity={0.85}
            onPress={() => setShowOtagoVideos((show) => !show)}
            style={styles.folderTab}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="folder-open-outline" size={18} color={colors.text} />
              <Text style={styles.folderTitle}>{t("exercise.videos")}</Text>
              <View style={styles.countPill}>
                <Text style={styles.countText}>{OTAGO_VIDEOS.length}</Text>
              </View>
            </View>
            <Ionicons
              name={showOtagoVideos ? "chevron-up-outline" : "chevron-down-outline"}
              size={18}
              color={colors.muted}
            />
          </TouchableOpacity>

          {showOtagoVideos && (
            <View style={styles.exerciseList}>
              {OTAGO_VIDEOS.map(({ cat, exerciseId, name }) =>
                renderExerciseRow(exerciseId, name, () => openVideo(cat, exerciseId, name))
              )}
            </View>
          )}
        </View>

        <View style={{ height: 28 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ContrastPalette) => {
  const beige = colors.background;
  const beigeTrack = colors.bgTile;
  const warmRed = colors.accent;

  return StyleSheet.create({
  safe: { flex: 1, backgroundColor: beige },
  container: { paddingHorizontal: 16, paddingBottom: 12, gap: 14 },

  header: { paddingTop: 6, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { fontSize: 16, fontWeight: "800", letterSpacing: 0.3, color: colors.text },
  subtitle: { marginTop: 3, marginBottom: 6, color: colors.muted },

  segmentOuter: {
    backgroundColor: beigeTrack,
    borderRadius: 999,
    padding: 4,
    flexDirection: "row",
    gap: 6,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
  },
  segmentActive: { backgroundColor: warmRed },
  segmentText: { fontWeight: "800", color: colors.muted },
  segmentTextActive: { color: "#FFF" },

  centerHead: { alignItems: "center", marginBottom: 16 },
  centerTitle: { fontSize: 16, fontWeight: "900", color: colors.text },
  centerSub: { marginTop: 4, color: colors.muted, fontWeight: "600" },

  categoryCard: {
    backgroundColor: colors.bgTile,
    borderRadius: 12,
    padding: 14,
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOpacity: 0.06,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 },
      },
      android: { elevation: 1.5 },
    }),
  },

  catTopRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  catTitle: { fontSize: 14, fontWeight: "900", color: colors.text },
  emptyCategory: { marginTop: 8, color: colors.muted },

  /** Folder tab + list */
  folderTab: {
    marginTop: 12,
    backgroundColor: "#FFF7F1",
    borderWidth: 1,
    borderColor: "#F0E0D4",
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  folderTitle: { fontWeight: "900", color: colors.text },
  countPill: {
    backgroundColor: "#EDE3D9",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: "#E0D3C7",
  },
  countText: { fontWeight: "900", color: colors.muted, fontSize: 12 },

  exerciseList: { marginTop: 10, gap: 10 },
  levelList: { marginStart: 16 },
  exerciseRow: {
    backgroundColor: colors.bgTile,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#EEE",
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  exerciseName: { flex: 1, fontWeight: "900", color: colors.text },
  });
};
