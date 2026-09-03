import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  createContest,
  deleteContest as deleteContestRequest,
  fetchContests,
  updateContest as updateContestRequest,
} from "@/lib/api";
import {
  combineLocalDateTime,
  formatCountdown,
  formatDateTime,
  todayString,
  toDateString,
  toTimeString,
} from "@/lib/dates";
import type { Contest } from "@/lib/types";

const STALE_AFTER_MS = 4 * 60 * 60 * 1000;

type ContestFormState = {
  title: string;
  platform: string;
  url: string;
  date: string;
  time: string;
  notes: string;
};

function emptyForm(): ContestFormState {
  const now = new Date();
  return {
    title: "",
    platform: "",
    url: "",
    date: todayString(),
    time: toTimeString(now),
    notes: "",
  };
}

function contestToForm(contest: Contest): ContestFormState {
  const start = new Date(contest.startsAt);
  return {
    title: contest.title,
    platform: contest.platform ?? "",
    url: contest.url ?? "",
    date: toDateString(start),
    time: toTimeString(start),
    notes: contest.notes ?? "",
  };
}

export function UpcomingContests({ token }: { token: string }) {
  const [contests, setContests] = useState<Contest[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ContestFormState>(emptyForm);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchContests(token).then(setContests).catch(() => {
      Alert.alert("Error", "Failed to load contests");
    });
  }, [token]);

  const upcoming = useMemo(() => {
    const cutoff = Date.now() - STALE_AFTER_MS;
    return contests.filter((contest) => {
      const start = new Date(contest.startsAt).getTime();
      return !Number.isNaN(start) && start >= cutoff;
    });
  }, [contests]);

  const resetForm = () => {
    setForm(emptyForm());
    setEditingId(null);
    setFormOpen(false);
  };

  const save = async () => {
    if (!form.title.trim()) {
      Alert.alert("Missing title", "Please enter a contest title.");
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        title: form.title.trim(),
        platform: form.platform.trim() || undefined,
        url: form.url.trim() || undefined,
        startsAt: combineLocalDateTime(form.date, form.time),
        notes: form.notes.trim() || undefined,
      };
      if (editingId) {
        const updated = await updateContestRequest(token, editingId, payload);
        setContests((current) =>
          current
            .map((item) => (item.id === editingId ? updated : item))
            .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
        );
      } else {
        const created = await createContest(token, payload);
        setContests((current) =>
          [...current, created].sort((a, b) =>
            a.startsAt.localeCompare(b.startsAt),
          ),
        );
      }
      resetForm();
    } catch (error) {
      Alert.alert(
        "Error",
        error instanceof Error ? error.message : "Failed to save contest",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const remove = (contest: Contest) => {
    Alert.alert("Delete contest", `Remove "${contest.title}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteContestRequest(token, contest.id);
            setContests((current) =>
              current.filter((item) => item.id !== contest.id),
            );
          } catch {
            Alert.alert("Error", "Failed to delete contest");
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.heading}>Upcoming Contests</Text>
        <Pressable
          onPress={() => {
            if (formOpen && !editingId) resetForm();
            else {
              setForm(emptyForm());
              setEditingId(null);
              setFormOpen(true);
            }
          }}
        >
          <Text style={styles.addText}>
            {formOpen && !editingId ? "Cancel" : "Add"}
          </Text>
        </Pressable>
      </View>

      {formOpen ? (
        <View style={styles.form}>
          <TextInput
            style={styles.input}
            placeholder="Contest title"
            placeholderTextColor="#9ca3af"
            value={form.title}
            onChangeText={(title) => setForm((current) => ({ ...current, title }))}
          />
          <TextInput
            style={styles.input}
            placeholder="Platform (Codeforces, LeetCode…)"
            placeholderTextColor="#9ca3af"
            value={form.platform}
            onChangeText={(platform) =>
              setForm((current) => ({ ...current, platform }))
            }
          />
          <TextInput
            style={styles.input}
            placeholder="Contest URL (optional)"
            placeholderTextColor="#9ca3af"
            autoCapitalize="none"
            value={form.url}
            onChangeText={(url) => setForm((current) => ({ ...current, url }))}
          />
          <View style={styles.row}>
            <TextInput
              style={[styles.input, styles.rowInput]}
              placeholder="YYYY-MM-DD"
              placeholderTextColor="#9ca3af"
              value={form.date}
              onChangeText={(date) => setForm((current) => ({ ...current, date }))}
            />
            <TextInput
              style={[styles.input, styles.rowInput]}
              placeholder="HH:MM"
              placeholderTextColor="#9ca3af"
              value={form.time}
              onChangeText={(time) => setForm((current) => ({ ...current, time }))}
            />
          </View>
          <TextInput
            style={styles.input}
            placeholder="Notes (optional)"
            placeholderTextColor="#9ca3af"
            value={form.notes}
            onChangeText={(notes) => setForm((current) => ({ ...current, notes }))}
          />
          <Pressable
            style={[styles.saveButton, submitting && styles.disabled]}
            onPress={save}
            disabled={submitting}
          >
            <Text style={styles.saveText}>
              {editingId ? "Save changes" : "Save contest"}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {upcoming.length === 0 ? (
        <Text style={styles.empty}>No upcoming contests yet.</Text>
      ) : (
        upcoming.map((contest) => (
          <View key={contest.id} style={styles.item}>
            <View style={styles.itemHeader}>
              <Text style={styles.itemTitle}>{contest.title}</Text>
              <Text style={styles.countdown}>
                {formatCountdown(contest.startsAt)}
              </Text>
            </View>
            {contest.platform ? (
              <Text style={styles.meta}>{contest.platform}</Text>
            ) : null}
            <Text style={styles.meta}>{formatDateTime(contest.startsAt)}</Text>
            {contest.url ? (
              <Pressable onPress={() => Linking.openURL(contest.url!)}>
                <Text style={styles.link}>Open contest</Text>
              </Pressable>
            ) : null}
            <View style={styles.actions}>
              <Pressable
                onPress={() => {
                  setForm(contestToForm(contest));
                  setEditingId(contest.id);
                  setFormOpen(true);
                }}
              >
                <Text style={styles.editText}>Edit</Text>
              </Pressable>
              <Pressable onPress={() => remove(contest)}>
                <Text style={styles.deleteText}>Delete</Text>
              </Pressable>
            </View>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e4e4e7",
    marginBottom: 20,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  heading: { fontSize: 18, fontWeight: "700", color: "#18181b" },
  addText: { fontSize: 13, fontWeight: "700", color: "#b45309" },
  form: { gap: 8, marginBottom: 12 },
  input: {
    borderWidth: 1,
    borderColor: "#d4d4d8",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: "#18181b",
  },
  row: { flexDirection: "row", gap: 8 },
  rowInput: { flex: 1 },
  saveButton: {
    backgroundColor: "#f59e0b",
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
  },
  saveText: { color: "#fff", fontWeight: "700" },
  disabled: { opacity: 0.7 },
  empty: { color: "#a1a1aa", fontSize: 14 },
  item: {
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "#f4f4f5",
  },
  itemHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  itemTitle: { flex: 1, fontSize: 15, fontWeight: "600", color: "#18181b" },
  countdown: { fontSize: 12, fontWeight: "700", color: "#b45309" },
  meta: { marginTop: 2, fontSize: 12, color: "#71717a" },
  link: { marginTop: 6, color: "#2563eb", fontSize: 13, fontWeight: "600" },
  actions: { flexDirection: "row", gap: 12, marginTop: 8 },
  editText: { color: "#3f3f46", fontSize: 13, fontWeight: "600" },
  deleteText: { color: "#dc2626", fontSize: 13, fontWeight: "600" },
});
