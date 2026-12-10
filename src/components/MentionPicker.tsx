import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { WorkspaceDirectory, WorkspaceFileEntry } from '../types';

interface Props {
  connected: boolean;
  workspace: string;
  onClose: () => void;
  onList: (path: string) => Promise<WorkspaceDirectory>;
  onSelect: (path: string) => void;
}

function parentPath(value: string) {
  return value.split('/').filter(Boolean).slice(0, -1).join('/');
}

/** 选择当前工作区文件，回传相对路径，供输入框以「@路径」形式引用。 */
export function MentionPicker({
  connected,
  workspace,
  onClose,
  onList,
  onSelect,
}: Props) {
  const [currentPath, setCurrentPath] = useState('');
  const [directory, setDirectory] = useState<WorkspaceDirectory | null>(null);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  useEffect(() => {
    if (!connected) return;

    const currentRequest = ++requestId.current;
    onList(currentPath)
      .then((result) => {
        if (currentRequest === requestId.current) {
          setDirectory(result);
          setError('');
        }
      })
      .catch((e: unknown) => {
        if (currentRequest === requestId.current) {
          setError(e instanceof Error ? e.message : '无法读取工作区目录');
        }
      });

    return () => {
      if (currentRequest === requestId.current) requestId.current += 1;
    };
  }, [connected, workspace, currentPath, onList]);

  const loading = connected
    && (!directory || directory.currentPath !== currentPath || directory.workspace !== workspace);
  const errorText = connected ? error : '未连接到 Relay Server';

  const renderEntry = ({ item }: { item: WorkspaceFileEntry }) => {
    const isDirectory = item.type === 'directory';
    return (
      <TouchableOpacity
        style={styles.entry}
        disabled={loading}
        onPress={() => {
          if (isDirectory) {
            setCurrentPath(item.path);
            setError('');
          } else {
            onSelect(item.path);
          }
        }}
      >
        <Text style={styles.entryIcon}>{isDirectory ? '📁' : '📄'}</Text>
        <Text style={styles.entryName} numberOfLines={1}>{item.name}</Text>
        {isDirectory && <Text style={styles.chevron}>›</Text>}
      </TouchableOpacity>
    );
  };

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <TouchableOpacity
              style={styles.backBtn}
              disabled={!currentPath}
              onPress={() => {
                setCurrentPath(parentPath(currentPath));
                setError('');
              }}
            >
              <Text style={[styles.backText, !currentPath && styles.backTextDisabled]}>‹ 上级</Text>
            </TouchableOpacity>
            <Text style={styles.title} numberOfLines={1}>
              {currentPath ? `/${currentPath}` : '工作区根目录'}
            </Text>
            <TouchableOpacity onPress={onClose}>
              <Text style={styles.close}>关闭</Text>
            </TouchableOpacity>
          </View>

          {!!errorText && <Text style={styles.error}>{errorText}</Text>}

          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator color="#6366f1" />
            </View>
          ) : (
            <FlatList
              data={directory?.entries || []}
              keyExtractor={(item) => item.path}
              renderItem={renderEntry}
              ListEmptyComponent={
                <View style={styles.center}>
                  <Text style={styles.emptyText}>该目录没有文件</Text>
                </View>
              }
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '75%',
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  backBtn: {
    minWidth: 48,
  },
  backText: {
    color: '#4f46e5',
    fontSize: 14,
    fontWeight: '600',
  },
  backTextDisabled: {
    color: '#cbd5e1',
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '700',
    color: '#0f172a',
    marginHorizontal: 8,
  },
  close: {
    color: '#6366f1',
    fontSize: 14,
    fontWeight: '600',
  },
  error: {
    color: '#dc2626',
    fontSize: 13,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  center: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  emptyText: {
    color: '#94a3b8',
    fontSize: 14,
  },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  entryIcon: {
    fontSize: 16,
    marginRight: 10,
  },
  entryName: {
    flex: 1,
    fontSize: 15,
    color: '#0f172a',
  },
  chevron: {
    color: '#94a3b8',
    fontSize: 18,
  },
});
