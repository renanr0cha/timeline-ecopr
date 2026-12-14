import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Easing,
  Modal,
  Platform,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import { DateInput } from '../components/date-input';
import { ScreenContent } from '../components/screen-content';
import { SectionHeader } from '../components/section-header';
import { ThemedButton } from '../components/themed-button';
import { ThemedCard } from '../components/themed-card';
import { ThemedInput } from '../components/themed-input';
import { ApiError } from '../lib/api';
import { logger } from '../lib/logger';
import { timelineService } from '../services/timeline-service';
import { getMilestoneName } from '../constants/milestone-utils';
import { DuplicateEntryError, EntryType, RootStackParamList, TimelineEntry } from '../types';
import {
  formatDateOnly,
  formatDisplayDate,
  parseDateOnly,
  toDateOnly,
  todayDateOnly,
} from '../utils/dates';

type AddEntryScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, 'AddEntry'>;

interface AddEntryScreenProps {
  route: {
    params: {
      entryType?: EntryType;
      entryId?: string;
      onComplete?: () => void;
      existingEntries?: TimelineEntry[];
      mode?: 'create' | 'edit';
    };
  };
}

/**
 * Entry type options and display information
 */
const ENTRY_TYPE_OPTIONS: {
  value: EntryType;
  label: string;
  icon: string;
  color: string;
  description: string;
}[] = [
  {
    value: 'submission',
    label: 'Submission',
    icon: 'paper-plane-outline',
    color: 'bg-purple-500',
    description: 'Application submission date',
  },
  {
    value: 'aor',
    label: 'AOR',
    icon: 'document-text-outline',
    color: 'bg-maple-red',
    description: 'Acknowledgement of Receipt',
  },
  {
    value: 'biometrics_request',
    label: 'Biometrics Request',
    icon: 'finger-print-outline',
    color: 'bg-teal-500',
    description: 'Biometrics request received',
  },
  {
    value: 'biometrics_complete',
    label: 'Biometrics Complete',
    icon: 'checkmark-circle-outline',
    color: 'bg-teal-600',
    description: 'Biometrics appointment completed',
  },
  {
    value: 'medicals_request',
    label: 'Medicals Request',
    icon: 'medical-outline',
    color: 'bg-blue-500',
    description: 'Medical examination request',
  },
  {
    value: 'medicals_complete',
    label: 'Medicals Complete',
    icon: 'medkit-outline',
    color: 'bg-blue-600',
    description: 'Medical examination passed',
  },
  {
    value: 'background_start',
    label: 'Background Check',
    icon: 'shield-outline',
    color: 'bg-yellow-500',
    description: 'Background check started',
  },
  {
    value: 'background_complete',
    label: 'Background Cleared',
    icon: 'shield-checkmark-outline',
    color: 'bg-yellow-600',
    description: 'Background check completed',
  },
  {
    value: 'additional_docs',
    label: 'Additional Docs',
    icon: 'folder-open-outline',
    color: 'bg-orange-500',
    description: 'Additional documents submitted',
  },
  {
    value: 'p1',
    label: 'P1',
    icon: 'person-outline',
    color: 'bg-hope-red',
    description: 'First PR portal email: confirm you are in Canada',
  },
  {
    value: 'p2',
    label: 'P2',
    icon: 'people-outline',
    color: 'bg-hope-red',
    description: 'Second PR portal email: upload photo and address',
  },
  {
    value: 'ecopr',
    label: 'eCOPR',
    icon: 'mail-outline',
    color: 'bg-success',
    description: 'Electronic Confirmation of PR',
  },
  {
    value: 'pr_card',
    label: 'PR card',
    icon: 'card-outline',
    color: 'bg-waiting',
    description: 'Permanent Resident Card received',
  },
];

/**
 * Steps that always happen in this order. Any two of them must be dated in
 * order, even when the ones between are not recorded. Medicals, biometrics
 * and background checks are deliberately left out: they finish in different
 * orders on real files.
 */
const MAIN_SEQUENCE: EntryType[] = ['submission', 'aor', 'p1', 'p2', 'ecopr', 'pr_card'];

/** The server rejects longer notes */
const MAX_NOTES_LENGTH = 500;

/** Request/completion pairs: the first cannot be dated after the second. */
const REQUEST_PAIRS: [EntryType, EntryType][] = [
  ['biometrics_request', 'biometrics_complete'],
  ['medicals_request', 'medicals_complete'],
  ['background_start', 'background_complete'],
];

/** Every [earlier, later] pair whose dates must be in order */
const ORDERED_PAIRS: [EntryType, EntryType][] = [
  ...MAIN_SEQUENCE.flatMap((earlier, i) =>
    MAIN_SEQUENCE.slice(i + 1).map((later): [EntryType, EntryType] => [earlier, later])
  ),
  ...REQUEST_PAIRS,
];

/**
 * Screen for adding or editing a timeline entry
 * Enhanced with animations and improved UI
 */
export default function AddEntryScreen({ route }: AddEntryScreenProps) {
  const {
    entryType: initialEntryType,
    entryId,
    onComplete,
    existingEntries = [],
    mode = 'create', // Default to create mode if not specified
  } = route.params;

  const isEditing = mode === 'edit';
  // In edit mode the form starts from the entry passed by the previous screen
  const existingEntry = isEditing ? existingEntries.find((entry) => entry.id === entryId) : null;
  const initialDate = parseDateOnly(existingEntry?.entry_date) ?? new Date();

  const [entryType, setEntryType] = useState<EntryType>(
    existingEntry?.entry_type || initialEntryType || 'aor'
  );
  const [date, setDate] = useState(initialDate);
  const [dateText, setDateText] = useState(() => formatDateOnly(initialDate));
  const [showDatePicker, setShowDatePicker] = useState(false);
  // iOS spinner value while the picker is open; only committed on Done
  const [pickerDate, setPickerDate] = useState(new Date());
  const [notes, setNotes] = useState(existingEntry?.notes ?? '');
  const [submitting, setSubmitting] = useState(false);
  const savingRef = useRef(false);
  const [showEntryTypeSelection, setShowEntryTypeSelection] = useState(false);
  const navigation = useNavigation<AddEntryScreenNavigationProp>();

  // Animation values
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(50)).current;

  // Use effect to set up the screen based on mode
  useEffect(() => {
    // Hide the navigation header
    navigation.setOptions({
      headerShown: false,
    });

    // Run entrance animations
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
        easing: Easing.out(Easing.cubic),
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 600,
        useNativeDriver: true,
        easing: Easing.out(Easing.cubic),
      }),
    ]).start();

    // Edit mode needs the entry from the previous screen
    if (isEditing && !existingEntry) {
      logger.warn('Entry not found in existingEntries', { entryId });
      Alert.alert('Error', 'Could not find the entry to edit');
      navigation.goBack();
    }
    // Runs once; the animation refs are stable for the screen's life
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing, entryId, navigation]);

  /**
   * Parse a strict YYYY-MM-DD string to a local Date
   */
  const parseDate = (dateStr: string): Date | null => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
    return parseDateOnly(dateStr);
  };

  /**
   * Handle date text change and validate format
   */
  const handleDateTextChange = (text: string) => {
    setDateText(text);
    const parsedDate = parseDate(text);
    if (parsedDate) {
      setDate(parsedDate);
    }
  };

  const handleCalendarPress = () => {
    setPickerDate(date);
    setShowDatePicker(true);
  };

  /**
   * Handle date change from the date picker
   */
  const handleDateChange = (event: any, selectedDate?: Date) => {
    if (Platform.OS === 'android') {
      // Android shows a dialog: it closes itself, and cancel gives no date
      setShowDatePicker(false);
      if (event?.type !== 'dismissed' && selectedDate) {
        setDate(selectedDate);
        setDateText(formatDateOnly(selectedDate));
      }
      return;
    }

    // iOS spinner: hold the value until the user taps Done
    if (selectedDate) setPickerDate(selectedDate);
  };

  const confirmPickerDate = () => {
    setDate(pickerDate);
    setDateText(formatDateOnly(pickerDate));
    setShowDatePicker(false);
  };

  /**
   * Returns a message if the date contradicts another recorded milestone
   */
  const getOrderProblem = (type: EntryType, day: string): string | null => {
    const dayOf = (other: EntryType): string | null => {
      const entry = existingEntries.find((e) => e.entry_type === other && e.id !== entryId);
      return entry ? toDateOnly(entry.entry_date) : null;
    };

    for (const [earlier, later] of ORDERED_PAIRS) {
      if (type === later) {
        const earlierDay = dayOf(earlier);
        if (earlierDay && day < earlierDay) {
          return `${getMilestoneName(later)} cannot be before ${getMilestoneName(earlier)} (${formatDisplayDate(earlierDay)}).`;
        }
      }
      if (type === earlier) {
        const laterDay = dayOf(later);
        if (laterDay && day > laterDay) {
          return `${getMilestoneName(earlier)} cannot be after ${getMilestoneName(later)} (${formatDisplayDate(laterDay)}).`;
        }
      }
    }
    return null;
  };

  const save = async (replace: boolean) => {
    // Ignore a second tap while the first save is in flight
    if (savingRef.current) return;
    savingRef.current = true;

    try {
      setSubmitting(true);

      if (isEditing && entryId) {
        await timelineService.updateEntry(entryId, {
          entry_type: entryType,
          entry_date: dateText,
          notes,
        });
      } else {
        await timelineService.addEntry(entryType, dateText, notes, { replace });
      }

      if (onComplete) {
        onComplete();
      }

      navigation.goBack();
    } catch (error) {
      if (error instanceof DuplicateEntryError) {
        Alert.alert(
          'Milestone already recorded',
          `You already have a ${getMilestoneName(entryType)} entry. Edit that entry instead.`
        );
        return;
      }
      if (error instanceof ApiError && error.code === 'mock_read_only') {
        Alert.alert('Mock data is read-only', error.message);
        return;
      }
      logger.error('Error submitting entry', { error });
      Alert.alert('Error', 'There was a problem saving your entry. Please try again.');
    } finally {
      savingRef.current = false;
      setSubmitting(false);
    }
  };

  /**
   * Validate, then save the entry
   */
  const handleSubmit = () => {
    const parsedDate = parseDate(dateText);
    if (!parsedDate) {
      Alert.alert('Invalid Date', 'Please enter a valid date in YYYY-MM-DD format');
      return;
    }

    // Compare calendar days as strings; YYYY-MM-DD sorts chronologically
    if (dateText > todayDateOnly()) {
      Alert.alert('Future Date', 'The date cannot be in the future');
      return;
    }

    if (dateText < '2015-01-01') {
      Alert.alert('Invalid Date', 'Please check the year of this date');
      return;
    }

    const orderProblem = getOrderProblem(entryType, dateText);
    if (orderProblem) {
      Alert.alert('Check the date', orderProblem);
      return;
    }

    const duplicate = existingEntries.find((e) => e.entry_type === entryType && e.id !== entryId);
    if (duplicate) {
      if (isEditing) {
        Alert.alert(
          'Milestone already recorded',
          `You already have a ${getMilestoneName(entryType)} entry. Edit or delete that one first.`
        );
        return;
      }
      Alert.alert(
        'Replace existing entry?',
        `You already recorded ${getMilestoneName(entryType)} on ${formatDisplayDate(duplicate.entry_date)}. Replace its date and notes?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Replace', style: 'destructive', onPress: () => save(true) },
        ]
      );
      return;
    }

    save(false);
  };

  /**
   * Delete the entry being edited, after confirmation
   */
  const handleDelete = () => {
    if (!entryId) return;
    Alert.alert(
      'Delete entry?',
      `This removes your ${getMilestoneName(entryType)} entry. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              setSubmitting(true);
              await timelineService.deleteEntry(entryId);
              navigation.goBack();
            } catch (error) {
              logger.error('Error deleting entry', { error });
              Alert.alert('Error', 'There was a problem deleting your entry. Please try again.');
            } finally {
              setSubmitting(false);
            }
          },
        },
      ]
    );
  };

  return (
    <ScreenContent scrollable>
      <Animated.View
        style={{
          opacity: fadeAnim,
          transform: [{ translateY: slideAnim }],
        }}
        className="flex-1 py-6">
        <SectionHeader
          title={isEditing ? 'Edit Timeline Entry' : 'Add Timeline Entry'}
          description="Record your PR journey milestones"
          size="lg"
          className="mb-6"
        />

        <ThemedCard className="mb-6">
          {/* Entry Type Selection */}
          <View className="mb-4">
            <Text className="mb-2 text-sm font-medium text-text-primary">Milestone Type</Text>
            <TouchableOpacity
              onPress={() => setShowEntryTypeSelection(!showEntryTypeSelection)}
              accessibilityRole="button"
              accessibilityLabel="Milestone type"
              accessibilityState={{ expanded: showEntryTypeSelection }}
              className="flex-row items-center justify-between rounded-lg border border-frost bg-pure-white p-3">
              <View className="flex-1 flex-row items-center">
                <View
                  className={`mr-3 rounded-full p-2 ${ENTRY_TYPE_OPTIONS.find((opt) => opt.value === entryType)?.color}`}>
                  <Ionicons
                    name={ENTRY_TYPE_OPTIONS.find((opt) => opt.value === entryType)?.icon as any}
                    size={20}
                    color="#FFFFFF"
                  />
                </View>
                <View className="flex-1">
                  <Text className="text-base font-medium text-text-primary">
                    {ENTRY_TYPE_OPTIONS.find((opt) => opt.value === entryType)?.label}
                  </Text>
                  <Text className="text-sm text-text-secondary">
                    {ENTRY_TYPE_OPTIONS.find((opt) => opt.value === entryType)?.description}
                  </Text>
                </View>
              </View>
              <Ionicons
                name={showEntryTypeSelection ? 'chevron-up' : 'chevron-down'}
                size={20}
                color="#6C757D"
              />
            </TouchableOpacity>

            {/* Entry Type Options */}
            {showEntryTypeSelection && (
              <View className="mt-2 rounded-lg border border-frost bg-pure-white">
                {ENTRY_TYPE_OPTIONS.map((option, index) => (
                  <TouchableOpacity
                    key={option.value}
                    onPress={() => {
                      setEntryType(option.value);
                      setShowEntryTypeSelection(false);
                    }}
                    className={`flex-row items-center border-frost p-3 ${
                      index !== ENTRY_TYPE_OPTIONS.length - 1 ? 'border-b' : ''
                    }`}>
                    <View className={`mr-3 rounded-full p-2 ${option.color}`}>
                      <Ionicons name={option.icon as any} size={20} color="#FFFFFF" />
                    </View>
                    <View className="flex-1">
                      <Text className="text-base font-medium text-text-primary">
                        {option.label}
                      </Text>
                      <Text className="text-sm text-text-secondary">{option.description}</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>

          {/* Date Input */}
          <View className="mb-4">
            <Text className="mb-2 text-sm font-medium text-text-primary">Date Received</Text>
            <View className="flex-row items-center">
              <View className="flex-1">
                <DateInput
                  onChangeText={handleDateTextChange}
                  value={dateText}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor="#6C757D"
                  keyboardType="numeric"
                  accessibilityLabel="Date received, year month day"
                  className="rounded-lg border border-frost bg-pure-white px-4 text-base text-text-primary"
                  style={{
                    backgroundColor: '#FFFFFF',
                    height: 56, // Match ThemedInput height
                    fontSize: 16,
                    paddingVertical: 16,
                    paddingHorizontal: 16,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: '#E0E0E0',
                  }}
                />
              </View>
              <TouchableOpacity
                onPress={handleCalendarPress}
                accessibilityRole="button"
                accessibilityLabel="Choose date from calendar"
                className="ml-2 rounded-lg border border-frost bg-pure-white"
                style={{
                  height: 56, // Match the input height
                  width: 56,
                  justifyContent: 'center',
                  alignItems: 'center',
                }}>
                <Ionicons name="calendar-outline" size={24} color="#D10024" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Notes Input */}
          <ThemedInput
            label="Notes (Optional)"
            value={notes}
            onChangeText={setNotes}
            maxLength={MAX_NOTES_LENGTH}
            placeholder="Add any additional details..."
            multiline
            numberOfLines={4}
            className="h-24"
          />
        </ThemedCard>

        {/* Action Buttons */}
        <View className="w-full flex-row items-center justify-end gap-4 space-x-3">
          {isEditing && entryId && (
            <TouchableOpacity
              onPress={handleDelete}
              disabled={submitting}
              accessibilityRole="button"
              accessibilityLabel="Delete this entry"
              hitSlop={8}
              className="mr-auto flex-row items-center px-2 py-3">
              <Ionicons name="trash-outline" size={18} color="#B91C1C" />
              <Text className="ml-1 text-sm font-medium text-[#B91C1C]">Delete</Text>
            </TouchableOpacity>
          )}
          <ThemedButton variant="secondary" onPress={() => navigation.goBack()}>
            Cancel
          </ThemedButton>
          <ThemedButton variant="primary" onPress={handleSubmit} loading={submitting}>
            {isEditing ? 'Save Changes' : 'Add Entry'}
          </ThemedButton>
        </View>

        {/* Date Picker */}
        {showDatePicker &&
          (Platform.OS === 'ios' ? (
            <Modal
              animationType="slide"
              transparent
              visible={showDatePicker}
              onRequestClose={() => setShowDatePicker(false)}>
              <View className="flex-1 justify-end bg-black/50">
                <View className="rounded-t-xl bg-white p-4">
                  <View className="mb-4 flex-row items-center justify-between">
                    <ThemedButton
                      variant="secondary"
                      size="sm"
                      onPress={() => setShowDatePicker(false)}>
                      Cancel
                    </ThemedButton>
                    <Text className="text-lg font-medium">Select Date</Text>
                    <ThemedButton variant="primary" size="sm" onPress={confirmPickerDate}>
                      Done
                    </ThemedButton>
                  </View>

                  <DateTimePicker
                    value={pickerDate}
                    mode="date"
                    display="spinner"
                    onChange={handleDateChange}
                    textColor="#D10024"
                    accentColor="#D10024"
                    maximumDate={new Date()}
                  />
                </View>
              </View>
            </Modal>
          ) : (
            <DateTimePicker
              value={date}
              mode="date"
              display="default"
              onChange={handleDateChange}
              maximumDate={new Date()}
            />
          ))}
      </Animated.View>
    </ScreenContent>
  );
}
