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
import { WorkspaceDirectory, WorkspaceFileEntry, UploadedWorkspaceFile } from '../types';

interface Props {
  visible: boolean;
  connected: boolean;
  workspace: string;
  onClose: () => void;
  onList: (path: string) => Promise<WorkspaceDirectory>;
  onUpload: (targetPath: string) => Promise<UploadedWorkspaceFile | null>;
  onOpenFile: (path: string) => Promise<void>;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parentPath(value: string) {
  return value.split('/').filter(Boolean).slice(0, -1).join('/');
}

export function WorkspaceFilesPanel({
  visible,
  connected,
  workspace,
  onClose,
  onList,
  onUpload,
  onOpenFile,
}: Props) {
  const [currentPath, setCurrentPath] = useState('');
  const [directory, setDirectory] = useState<WorkspaceDirectory | null>(null);
  const [uploading, setUploading] = useState(false);
  const [openingPath, setOpeningPath] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);
  const requestId = useRef(0);

  useEffect(() => {
    if (!visible || !connected) {
      requestId.current += 1;
      return;
    }

    const currentRequest = ++requestId.current;
    onList(currentPath)
      .then((result) => {
        if (currentRequest === requestId.current) setDirectory(result);
      })
      .catch((e: unknown) => {
        if (currentRequest === requestId.current) {
          setError(e instanceof Error ? e.message : '无法读取工作区目录');
        }
      });

    return () => {
      if (currentRequest === requestId.current) requestId.current += 1;
    };
  }, [visible, connected, workspace, currentPath, onList, refreshVersion]);

  const loading = visible && connected
    && (!directory || directory.currentPath !== currentPath || directory.workspace !== workspace);

  const handleUpload = async () => {
    setError('');
    setSuccess('');
    setUploading(true);
    try {
      const uploaded = await onUpload(currentPath);
      if (uploaded) {
        setSuccess(`已上传：${uploaded.path}\n请在 Trae 对话框中手动应用此文件。`);
        setRefreshVersion((version) => version + 1);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '上传失败');
    } finally {
      setUploading(false);
    }
  };

  const handleOpenFile = async (filePath: string) => {
    setError('');
    setSuccess('');
    setOpeningPath(filePath);
    try {
      await onOpenFile(filePath);
    } catch (e) {
      setError(e instanceof Error ? e.message : '打开文件失败');
    } finally {
      setOpeningPath('');
    }
  };

  const renderEntry = ({ item }: { item: WorkspaceFileEntry }) => {
    const isDirectory = item.type === 'directory';
    const isOpening = openingPath === item.path;
    return (
      <TouchableOpacity
        style={styles.entry}
        disabled={isDirectory ? (loading || uploading) : (isOpening || !connected)}
        onPress={() => {
          if (isDirectory) {
            setCurrentPath(item.path);
                setError('');
          setSuccess('');
          } else {
            void handleOpenFile(item.path);
          }
        }}
      >
        <Text style={styles.entryIcon}>{isDirectory ? '📁' : '📄'}</Text>
        <View style={styles.entryDetails}>
          <Text style={styles.entryName} numberOfLines={1}>{item.name}</Text>
          <Text style={styles.entryMeta}>{isDirectory ? '文件夹' : formatSize(item.size)}</Text>
        </View>
        {isDirectory ? (
          <Text style={styles.chevron}>›</Text>
        ) : isOpening ? (
          <ActivityIndicator size="small" color="#6366f1" />
        ) : (
          <Text style={styles.openHint}>下载</Text>
        )}
      </TouchableOpacity>
    );
  };

  const visiblePath = currentPath ? `/${currentPath}` : '/';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.panel}>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.title}>工作区文件</Text>
              <Text style={styles.workspace} numberOfLines={1}>{workspace || '未知工作区'}</Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                setError('');
                setRefreshVersion((version) => version + 1);
              }}
              style={styles.refreshButton}
            >
              <Text style={styles.refreshText}>刷新</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.pathBar}>
            {currentPath ? (
              <TouchableOpacity
                style={styles.backButton}
                onPress={() => {
            setCurrentPath(parentPath(currentPath));
            setError('');
                  setSuccess('');
                }}
              >
                <Text style={styles.backText}>‹ 上级</Text>
              </TouchableOpacity>
            ) : null}
            <Text style={styles.pathText} numberOfLines={1}>当前目录：{visiblePath}</Text>
          </View>

          {!connected ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>请先连接 Relay Server</Text>
            </View>
        ) : loading ? (
            <View style={styles.loading}>
              <ActivityIndicator size="large" color="#6366f1" />
              <Text style={styles.hint}>正在读取工作区结构...</Text>
            </View>
          ) : error && !directory ? (
            <View style={styles.empty}>
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity
                onPress={() => {
                  setError('');
                  setRefreshVersion((version) => version + 1);
                }}
                style={styles.retryButton}
              >
                <Text style={styles.retryText}>重试</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <FlatList
              data={directory?.entries || []}
              keyExtractor={(item) => `${item.type}:${item.path}`}
              renderItem={renderEntry}
              contentContainerStyle={styles.listContent}
              ListEmptyComponent={
                <View style={styles.emptyList}>
                  <Text style={styles.emptyText}>此文件夹为空</Text>
                </View>
              }
              ListFooterComponent={
                directory?.truncated ? (
                  <Text style={styles.listNotice}>目录内容较多，仅显示前 500 项</Text>
                ) : undefined
              }
            />
          )}

          {error && directory ? <Text style={styles.inlineError}>{error}</Text> : null}
          {success ? <Text style={styles.successText}>{success}</Text> : null}

          <View style={styles.footer}>
            <TouchableOpacity
              style={[styles.uploadButton, (!connected || uploading) && styles.disabledButton]}
              disabled={!connected || uploading || loading || !directory}
              onPress={() => void handleUpload()}
            >
              {uploading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.uploadButtonText}>上传到此文件夹</Text>
              )}
            </TouchableOpacity>
            <Text style={styles.footerHint}>
              {uploading ? '正在选择或上传文件...' : `目标：${visiblePath} · 单个文件最多 5 MB`}
            </Text>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
  },
  panel: {
    height: '88%',
    backgroundColor: '#f8fafc',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  headerText: {
    flex: 1,
    marginRight: 8,
  },
  title: {
    color: '#1e293b',
    fontSize: 18,
    fontWeight: '700',
  },
  workspace: {
    marginTop: 3,
    color: '#64748b',
    fontSize: 12,
  },
  refreshButton: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 7,
    backgroundColor: '#eef2ff',
  },
  refreshText: {
    color: '#4f46e5',
    fontSize: 13,
    fontWeight: '600',
  },
  closeButton: {
    marginLeft: 8,
    paddingHorizontal: 7,
    paddingVertical: 5,
  },
  closeText: {
    color: '#64748b',
    fontSize: 18,
  },
  pathBar: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  backButton: {
    marginRight: 12,
    paddingVertical: 7,
  },
  backText: {
    color: '#4f46e5',
    fontSize: 13,
    fontWeight: '600',
  },
  pathText: {
    flex: 1,
    color: '#475569',
    fontSize: 13,
  },
  listContent: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    paddingBottom: 20,
  },
  entry: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#e9eef5',
  },
  entryIcon: {
    width: 34,
    fontSize: 19,
  },
  entryDetails: {
    flex: 1,
  },
  entryName: {
    color: '#1e293b',
    fontSize: 14,
    fontWeight: '500',
  },
  entryMeta: {
    marginTop: 3,
    color: '#94a3b8',
    fontSize: 11,
  },
  chevron: {
    paddingHorizontal: 8,
    color: '#94a3b8',
    fontSize: 24,
  },
  openHint: {
    paddingHorizontal: 8,
    color: '#4f46e5',
    fontSize: 12,
    fontWeight: '600',
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: {
    marginTop: 10,
    color: '#64748b',
    fontSize: 13,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  emptyList: {
    alignItems: 'center',
    paddingVertical: 36,
  },
  emptyText: {
    color: '#64748b',
    fontSize: 14,
    textAlign: 'center',
  },
  errorText: {
    color: '#b91c1c',
    fontSize: 13,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 7,
    backgroundColor: '#eef2ff',
  },
  retryText: {
    color: '#4f46e5',
    fontWeight: '600',
  },
  listNotice: {
    paddingVertical: 10,
    color: '#94a3b8',
    fontSize: 12,
    textAlign: 'center',
  },
  inlineError: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    color: '#b91c1c',
    fontSize: 12,
    backgroundColor: '#fef2f2',
  },
  successText: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    color: '#047857',
    fontSize: 12,
    lineHeight: 18,
    backgroundColor: '#ecfdf5',
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
  },
  uploadButton: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: '#4f46e5',
  },
  disabledButton: {
    opacity: 0.55,
  },
  uploadButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
  footerHint: {
    marginTop: 7,
    color: '#64748b',
    fontSize: 11,
    textAlign: 'center',
  },
});
