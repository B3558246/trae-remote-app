import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, FlatList, ActivityIndicator } from 'react-native';
import { Workspace } from '../types';

interface Props {
  visible: boolean;
  workspaces: Workspace[];
  currentWorkspace: string;
  loading: boolean;
  onClose: () => void;
  onSelect: (workspace: Workspace) => void;
  onRefresh: () => void;
}

export function WorkspacePanel({ visible, workspaces, currentWorkspace, loading, onClose, onSelect, onRefresh }: Props) {
  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={styles.overlay}>
        <View style={styles.panel}>
          <View style={styles.header}>
            <Text style={styles.title}>切换工作区</Text>
            <TouchableOpacity onPress={onRefresh} style={styles.refreshBtn}>
              <Text style={styles.refreshText}>刷新</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          {currentWorkspace ? (
            <View style={styles.currentBar}>
              <Text style={styles.currentLabel}>当前：</Text>
              <Text style={styles.currentName} numberOfLines={1}>{currentWorkspace}</Text>
            </View>
          ) : null}

          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator size="large" color="#6366f1" />
              <Text style={styles.loadingText}>加载中...</Text>
            </View>
          ) : workspaces.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>暂无最近工作区</Text>
              <Text style={styles.emptyHint}>点击“刷新”从电脑获取</Text>
            </View>
          ) : (
            <FlatList
              data={workspaces}
              keyExtractor={(item, i) => item.name + i}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[styles.item, item.isActive && styles.itemActive]}
                  onPress={() => onSelect(item)}
                >
                  <View style={styles.itemRow}>
                    <Text style={styles.itemName} numberOfLines={1}>{item.name}</Text>
                    {item.isActive ? <Text style={styles.itemActiveTag}>当前</Text> : null}
                  </View>
                  {item.path ? <Text style={styles.itemPath} numberOfLines={1}>{item.path}</Text> : null}
                </TouchableOpacity>
              )}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  panel: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '75%',
    paddingBottom: 30,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1e293b',
    flex: 1,
  },
  refreshBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#eef2ff',
    borderRadius: 6,
    marginRight: 8,
  },
  refreshText: {
    color: '#6366f1',
    fontSize: 13,
    fontWeight: '600',
  },
  closeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  closeText: {
    fontSize: 18,
    color: '#94a3b8',
  },
  currentBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#f1f5f9',
  },
  currentLabel: {
    fontSize: 13,
    color: '#64748b',
  },
  currentName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#1e293b',
  },
  loading: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  loadingText: {
    marginTop: 12,
    color: '#94a3b8',
    fontSize: 14,
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    color: '#64748b',
    fontSize: 15,
    marginBottom: 6,
  },
  emptyHint: {
    color: '#94a3b8',
    fontSize: 13,
  },
  item: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  itemActive: {
    backgroundColor: '#eef2ff',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  itemActiveTag: {
    marginLeft: 8,
    fontSize: 11,
    color: '#6366f1',
    fontWeight: '600',
  },
  itemName: {
    fontSize: 15,
    color: '#1e293b',
    fontWeight: '500',
  },
  itemPath: {
    fontSize: 12,
    color: '#94a3b8',
    marginTop: 2,
  },
});
