import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, FlatList, ActivityIndicator } from 'react-native';
import { ModelOption } from '../types';

interface Props {
  visible: boolean;
  models: ModelOption[];
  currentModel: string;
  loading: boolean;
  onClose: () => void;
  onSelect: (model: ModelOption) => void;
  onRefresh: () => void;
}

export function ModelPanel({ visible, models, currentModel, loading, onClose, onSelect, onRefresh }: Props) {
  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={styles.overlay}>
        <View style={styles.panel}>
          <View style={styles.header}>
            <Text style={styles.title}>选择模型</Text>
            <TouchableOpacity onPress={onRefresh} style={styles.refreshButton}>
              <Text style={styles.refreshText}>刷新</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>
          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator size="large" color="#6366f1" />
              <Text style={styles.hint}>正在读取 Trae 可选模型...</Text>
            </View>
          ) : models.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.hint}>没有读取到模型选项</Text>
              <Text style={styles.hint}>请确认电脑端模型选择菜单可正常打开，再点刷新</Text>
            </View>
          ) : (
            <FlatList
              data={models}
              keyExtractor={(item) => item.value}
              renderItem={({ item }) => {
                const active = item.isCurrent || item.label === currentModel
                  || (currentModel === 'Auto' && item.value === '__ai_chat_auto_mode__');
                return (
                  <TouchableOpacity
                    style={[styles.item, active && styles.activeItem]}
                    onPress={() => onSelect(item)}
                  >
                    <Text style={styles.itemText}>{item.label}</Text>
                    {active && <Text style={styles.activeTag}>当前</Text>}
                  </TouchableOpacity>
                );
              }}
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
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  panel: {
    maxHeight: '75%',
    paddingBottom: 30,
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  title: {
    flex: 1,
    color: '#1e293b',
    fontSize: 17,
    fontWeight: '700',
  },
  refreshButton: {
    marginRight: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#eef2ff',
  },
  refreshText: {
    color: '#6366f1',
    fontSize: 13,
    fontWeight: '600',
  },
  closeButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  closeText: {
    color: '#94a3b8',
    fontSize: 18,
  },
  loading: {
    alignItems: 'center',
    paddingVertical: 50,
  },
  empty: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 50,
  },
  hint: {
    marginTop: 8,
    color: '#64748b',
    fontSize: 13,
    textAlign: 'center',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  activeItem: {
    backgroundColor: '#eef2ff',
  },
  itemText: {
    flex: 1,
    color: '#1e293b',
    fontSize: 14,
  },
  activeTag: {
    marginLeft: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#e0e7ff',
    color: '#6366f1',
    fontSize: 11,
  },
});
