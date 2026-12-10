import React from 'react';
import { View, TextInput, TouchableOpacity, Text, StyleSheet } from 'react-native';

interface Props {
  disabled: boolean;
  isGenerating: boolean;
  value: string;
  onChangeText: (text: string) => void;
  onSend: (text: string) => void;
  onStop: () => void;
  onPressMention: () => void;
}

export function InputBar({
  disabled,
  isGenerating,
  value,
  onChangeText,
  onSend,
  onStop,
  onPressMention,
}: Props) {
  const handleSend = () => {
    const trimmed = value.trim();
    if (!trimmed) return;
    onSend(trimmed);
    onChangeText('');
  };

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={[styles.mentionBtn, disabled && styles.mentionBtnDisabled]}
        onPress={onPressMention}
        disabled={disabled}
        accessibilityLabel="引用工作区文件"
      >
        <Text style={styles.mentionText}>@</Text>
      </TouchableOpacity>
      <TextInput
        style={[styles.input, disabled && styles.inputDisabled]}
        value={value}
        onChangeText={onChangeText}
        placeholder={disabled ? '未连接到 Relay Server' : '输入消息...'}
        multiline
        editable={!disabled}
        maxLength={2000}
      />
      {isGenerating ? (
        <TouchableOpacity style={[styles.btn, styles.stopBtn]} onPress={onStop}>
          <Text style={styles.btnText}>停止</Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          style={[styles.btn, (disabled || !value.trim()) && styles.btnDisabled]}
          onPress={handleSend}
          disabled={disabled || !value.trim()}
        >
          <Text style={styles.btnText}>发送</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 8,
    backgroundColor: '#f8fafc',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    paddingBottom: 12,
  },
  mentionBtn: {
    width: 40,
    height: 40,
    marginRight: 6,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#eef2ff',
    borderWidth: 1,
    borderColor: '#c7d2fe',
  },
  mentionBtnDisabled: {
    opacity: 0.5,
  },
  mentionText: {
    color: '#4f46e5',
    fontSize: 19,
    fontWeight: '700',
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    backgroundColor: '#fff',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  inputDisabled: {
    backgroundColor: '#f1f5f9',
    color: '#94a3b8',
  },
  btn: {
    marginLeft: 8,
    backgroundColor: '#6366f1',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    minHeight: 40,
    justifyContent: 'center',
  },
  stopBtn: {
    backgroundColor: '#ef4444',
  },
  btnDisabled: {
    backgroundColor: '#cbd5e1',
  },
  btnText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 14,
  },
});
