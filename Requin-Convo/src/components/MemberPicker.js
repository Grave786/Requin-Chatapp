import React, { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { useAlert } from "./AppAlert";
import { getFriendlyError } from "../api/client";
import { fetchOrgDirectory, MAX_GROUP_MEMBERS } from "../api/groups";
import Avatar from "./Avatar";
import { SkeletonList } from "./Skeleton";

const ROW_HEIGHT = 64;

const MemberRow = memo(function MemberRow({ item, selected, onToggle }) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={() => onToggle(item)}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? theme.surfaceAlt : theme.background,
          borderBottomColor: theme.border,
        },
      ]}
    >
      <Avatar name={item.name} uri={item.avatar} size={42} />
      <View style={styles.rowBody}>
        <Text numberOfLines={1} style={[styles.rowName, { color: theme.text }]}>
          {item.name}
        </Text>
        {item.roleLabel ? (
          <Text
            numberOfLines={1}
            style={[styles.rowRole, { color: theme.textSecondary }]}
          >
            {item.roleLabel}
          </Text>
        ) : null}
      </View>
      <Ionicons
        name={selected ? "checkmark-circle" : "ellipse-outline"}
        size={24}
        color={selected ? theme.primary : theme.textSecondary}
      />
    </Pressable>
  );
});

export default function MemberPicker({
  userId,
  selectedIds = [],
  excludeIds = [],
  onChangeSelected,
  maxSelected = MAX_GROUP_MEMBERS - 1,
}) {
  const { theme } = useTheme();
  const { showAlert } = useAlert();

  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const loadPeople = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError("");
    try {
      const list = await fetchOrgDirectory({ userId });
      setPeople(list);
    } catch (err) {
      setError(getFriendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadPeople();
  }, [loadPeople]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const selectedUsers = useMemo(() => {
    const byId = new Map(people.map((p) => [p.id, p]));
    return selectedIds.map((id) => byId.get(id)).filter(Boolean);
  }, [people, selectedIds]);

  const excludeSet = useMemo(() => new Set(excludeIds.map(String)), [excludeIds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people.filter((p) => {
      if (excludeSet.has(p.id)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.roleLabel.toLowerCase().includes(q)
      );
    });
  }, [people, excludeSet, search]);

  const handleToggle = useCallback(
    (person) => {
      if (!person?.id) return;
      if (selectedSet.has(person.id)) {
        onChangeSelected?.(selectedIds.filter((id) => id !== person.id));
        return;
      }
      if (selectedIds.length >= maxSelected) {
        showAlert({
          type: "warning",
          title: "Member limit reached",
          message: `You can select up to ${maxSelected} members.`,
        });
        return;
      }
      onChangeSelected?.([...selectedIds, person.id]);
    },
    [selectedSet, selectedIds, maxSelected, onChangeSelected, showAlert]
  );

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.searchWrap,
          { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
        ]}
      >
        <Ionicons name="search-outline" size={18} color={theme.textSecondary} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search people"
          placeholderTextColor={theme.textSecondary}
          style={[styles.searchInput, { color: theme.text }]}
          autoCorrect={false}
        />
        {search.length > 0 ? (
          <Pressable onPress={() => setSearch("")} hitSlop={8}>
            <Ionicons
              name="close-circle"
              size={18}
              color={theme.textSecondary}
            />
          </Pressable>
        ) : null}
      </View>

      {selectedUsers.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
          style={[styles.chipsScroll, { borderBottomColor: theme.border }]}
        >
          {selectedUsers.map((u) => (
            <Pressable
              key={u.id}
              onPress={() => handleToggle(u)}
              style={[
                styles.chip,
                { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
              ]}
            >
              <Avatar name={u.name} uri={u.avatar} size={22} />
              <Text
                numberOfLines={1}
                style={[styles.chipText, { color: theme.text }]}
              >
                {u.name}
              </Text>
              <Ionicons
                name="close"
                size={14}
                color={theme.textSecondary}
              />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {loading ? (
        <SkeletonList count={8} />
      ) : error ? (
        <View style={styles.center}>
          <Text style={[styles.errorText, { color: theme.danger }]}>
            {error}
          </Text>
          <Pressable
            onPress={loadPeople}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <MemberRow
              item={item}
              selected={selectedSet.has(item.id)}
              onToggle={handleToggle}
            />
          )}
          getItemLayout={(_, index) => ({
            length: ROW_HEIGHT,
            offset: ROW_HEIGHT * index,
            index,
          })}
          keyboardShouldPersistTaps="handled"
          windowSize={7}
          initialNumToRender={12}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                {search.trim() ? "No matching people" : "No members available"}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  searchWrap: {
    height: 42,
    marginHorizontal: 14,
    marginVertical: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  chipsScroll: {
    maxHeight: 50,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chipsRow: {
    paddingHorizontal: 14,
    paddingBottom: 10,
    gap: 8,
    alignItems: "center",
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingLeft: 4,
    paddingRight: 8,
    paddingVertical: 4,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 160,
  },
  chipText: {
    fontSize: 12,
    fontWeight: "600",
    flexShrink: 1,
  },
  row: {
    height: ROW_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  rowName: {
    fontSize: 15,
    fontWeight: "600",
  },
  rowRole: {
    fontSize: 12,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  errorText: {
    fontSize: 14,
    textAlign: "center",
  },
  emptyText: {
    fontSize: 14,
    textAlign: "center",
  },
  retryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 9,
    borderRadius: 10,
  },
  retryText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
});
