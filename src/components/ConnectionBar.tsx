import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Modal, StatusBar, Platform } from 'react-native';

interface Props {
  connected: boolean;
  mode: string;
  model: string;
  workspace: string;
  url: string;
  error?: string;
  onConnect: (url: string) => void;
  onDisconnect: () => void;
  onOpenSessions: () => void;
  onOpenWorkspaces: () => void;
  onOpenFiles: () => void;
  onOpenModels: () => void;
}

const STATUS_BAR_HEIGHT = Platform.OS === 'ios' ? 44 : StatusBar.currentHeight || 24;

export function ConnectionBar({
  connected,
  mode,
  model,
  workspace,
  url,
  error,
  onConnect,
  onDisconnect,
  onOpenSessions,
  onOpenWorkspaces,
  onOpenFiles,
  onOpenModels,
}: Props) {
  const [modalVisible, setModalVisible] = useState(false);
  const [inputUrl, setInputUrl] = useState(url);

  return (
    <View style={[styles.container, { paddingTop: STATUS_BAR_HEIGHT + 8 }]}>
      {/* Row 1: connection + workspace */}
      <View style={styles.row}>
        <View style={styles.left}>
          <View style={[styles.dot, { backgroundColor: connected ? '#10b981' : '#ef4444' }]} />
          <Text style={styles.status}>{connected ? '已连接' : '未连接'}</Text>
          {connected && (
            <TouchableOpacity style={styles.wsBtn} onPress={onOpenWorkspaces}>
              <Text style={styles.wsText} numberOfLines={1}>
                📁 {workspace || '未知工作区'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
        <TouchableOpacity
          style={styles.btn}
          onPress={() => {
            if (connected) onDisconnect();
            else setModalVisible(true);
          }}
        >
          <Text style={styles.btnText}>{connected ? '断开' : '连接'}</Text>
        </TouchableOpacity>
      </View>

      {/* Row 2: mode/model + action buttons */}
      {connected && (
        <View style={styles.row2}>
          <View style={styles.infoPills}>
            <Text style={styles.pill}>{mode || 'TRAE'}</Text>
            <TouchableOpacity onPress={onOpenModels} style={styles.modelPill}>
              <Text style={styles.pillText} numberOfLines={1}>{model || 'Auto'} ▼</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.actionBtns}>
            <TouchableOpacity style={styles.iconBtn} onPress={onOpenSessions}>
              <Text style={styles.iconBtnText}>💬 历史</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.iconBtn} onPress={onOpenFiles}>
              <Text style={styles.iconBtnText}>📂 文件</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Row 3: connection error */}
      {error ? (
        <View style={styles.errorRow}>
          <Text style={styles.errorText} numberOfLines={2}>{error}</Text>
        </View>
      ) : null}

      <Modal visible={modalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>连接 Relay Server</Text>
            <Text style={styles.modalHint}>
              格式: ws://电脑的Tailscale IP:3000{'\n'}例如: ws://100.64.0.1:3000
            </Text>
            <TextInput
              style={styles.input}
              value={inputUrl}
              onChangeText={setInputUrl}
              placeholder="ws://100.x.x.x:3000"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity style={[styles.modalBtn, styles.cancelBtn]} onPress={() => setModalVisible(false)}>
                <Text style={styles.cancelText}>取消</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, styles.connectBtn]}
                onPress={() => {
                  onConnect(inputUrl);
                  setModalVisible(false);
                }}
              >
                <Text style={styles.connectText}>连接</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 12,
    paddingBottom: 10,
    backgroundColor: '#1e293b',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 40,
  },
  row2: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  status: {
    color: '#e2e8f0',
    fontSize: 13,
    fontWeight: '600',
    marginRight: 8,
  },
  wsBtn: {
    flex: 1,
    backgroundColor: '#334155',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginRight: 8,
  },
  wsText: {
    color: '#e2e8f0',
    fontSize: 12,
  },
  btn: {
    backgroundColor: '#6366f1',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  btnText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 14,
  },
  infoPills: {
    flexDirection: 'row',
    gap: 6,
  },
  pill: {
    backgroundColor: '#334155',
    color: '#e2e8f0',
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
  },
  modelPill: {
    maxWidth: 180,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: '#334155',
  },
  pillText: {
    color: '#e2e8f0',
    fontSize: 11,
  },
  actionBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  errorRow: {
    marginTop: 6,
    backgroundColor: '#7f1d1d',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  errorText: {
    color: '#fecaca',
    fontSize: 12,
  },
  iconBtn: {
    backgroundColor: '#475569',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  iconBtnText: {
    color: '#e2e8f0',
    fontSize: 12,
    fontWeight: '500',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modal: {
    width: '85%',
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
    color: '#1e293b',
  },
  modalHint: {
    fontSize: 12,
    color: '#64748b',
    marginBottom: 12,
    lineHeight: 18,
  },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    marginBottom: 16,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalBtn: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 8,
  },
  cancelBtn: {
    backgroundColor: '#f1f5f9',
  },
  connectBtn: {
    backgroundColor: '#6366f1',
  },
  cancelText: {
    color: '#475569',
    fontWeight: '600',
  },
  connectText: {
    color: '#fff',
    fontWeight: '600',
  },
});
