import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Approval } from '../types';

interface Props {
  approval: Approval;
  onApprove: () => void;
  onReject: () => void;
  onSelectOption: (label: string) => void;
}

export function ApprovalCard({ approval, onApprove, onReject, onSelectOption }: Props) {
  const options = approval.options || [];
  const isQuestion = options.length > 0 || (!approval.hasApprove && !approval.hasReject);
  return (
    <View style={[styles.container, isQuestion && styles.questionContainer]}>
      <View style={styles.header}>
        <Text style={[styles.title, isQuestion && styles.questionTitle]}>
          {isQuestion ? 'AI 需要你选择' : '需要审批'}
        </Text>
      </View>
      {!!approval.text && <Text style={styles.text}>{approval.text}</Text>}
      {!!options.length && (
        <View style={styles.options}>
          {options.map((option) => (
            <TouchableOpacity
              key={option}
              style={styles.optionBtn}
              onPress={() => onSelectOption(option)}
            >
              <Text style={styles.optionText}>{option}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      {approval.hasInput && (
        <Text style={styles.hint}>可直接在下方输入框回复内容</Text>
      )}
      {(approval.hasApprove || approval.hasReject) && (
        <View style={styles.buttons}>
          {approval.hasReject && (
            <TouchableOpacity style={[styles.btn, styles.rejectBtn]} onPress={onReject}>
              <Text style={styles.rejectText}>拒绝</Text>
            </TouchableOpacity>
          )}
          {approval.hasApprove && (
            <TouchableOpacity style={[styles.btn, styles.approveBtn]} onPress={onApprove}>
              <Text style={styles.approveText}>批准</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    margin: 12,
    padding: 14,
    backgroundColor: '#fef3c7',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#fbbf24',
  },
  questionContainer: {
    backgroundColor: '#eef2ff',
    borderColor: '#a5b4fc',
  },
  header: {
    marginBottom: 6,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: '#92400e',
  },
  questionTitle: {
    color: '#3730a3',
  },
  text: {
    fontSize: 13,
    color: '#78350f',
    lineHeight: 18,
  },
  options: {
    marginTop: 10,
    gap: 8,
  },
  optionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#c7d2fe',
  },
  optionText: {
    color: '#3730a3',
    fontSize: 13,
    fontWeight: '600',
  },
  hint: {
    marginTop: 8,
    fontSize: 12,
    color: '#6366f1',
  },
  buttons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 10,
    gap: 8,
  },
  btn: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 8,
  },
  approveBtn: {
    backgroundColor: '#10b981',
  },
  rejectBtn: {
    backgroundColor: '#ef4444',
  },
  approveText: {
    color: '#fff',
    fontWeight: '600',
  },
  rejectText: {
    color: '#fff',
    fontWeight: '600',
  },
});
