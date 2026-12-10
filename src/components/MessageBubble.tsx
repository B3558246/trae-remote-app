import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { ChatMessage, FileChange } from '../types';

interface Props {
  message: ChatMessage;
  onDownloadFile: (file: FileChange) => Promise<void>;
}

export function MessageBubble({ message, onDownloadFile }: Props) {
  const isUser = message.role === 'user';
  const isStreaming = message.status === 'streaming';
  const [expandedFiles, setExpandedFiles] = useState<Record<string, boolean>>({});
  const [downloadingPath, setDownloadingPath] = useState('');
  const [downloadErrors, setDownloadErrors] = useState<Record<string, string>>({});

  const downloadFile = async (file: FileChange) => {
    setDownloadingPath(file.path);
    setDownloadErrors((current) => ({ ...current, [file.path]: '' }));
    try {
      await onDownloadFile(file);
    } catch (error) {
      setDownloadErrors((current) => ({
        ...current,
        [file.path]: error instanceof Error ? error.message : '下载失败',
      }));
    } finally {
      setDownloadingPath('');
    }
  };

  return (
    <View style={[styles.container, isUser ? styles.userContainer : styles.assistantContainer]}>
      {!isUser && (
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{message.model?.charAt(0) || 'A'}</Text>
        </View>
      )}
      <View style={[styles.bubble, isUser ? styles.userBubble : styles.assistantBubble]}>
        {!isUser && message.model && (
          <Text style={styles.modelLabel}>{message.model}</Text>
        )}
        <Text style={[styles.text, isUser ? styles.userText : styles.assistantText]}>
          {message.text || (isStreaming ? '...' : '')}
        </Text>
        {!!message.files?.length && (
          <View style={styles.files}>
            {message.files.map((file) => {
              const expanded = !!expandedFiles[file.path];
              const fileName = file.path.split(/[\\/]/).pop() || file.path;
              return (
                <View key={file.path} style={styles.fileCard}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => setExpandedFiles((current) => ({
                      ...current,
                      [file.path]: !current[file.path],
                    }))}
                  >
                    <Text style={styles.fileName}>{expanded ? '▼' : '▶'} {fileName}</Text>
                    <Text style={styles.filePath}>{file.path}</Text>
                  </TouchableOpacity>
                  {expanded && (
                    <View style={styles.fileContent}>
                      <Text style={styles.contentLabel}>
                        {file.contentSource === 'diff' ? '修改差异' : '当前文件内容'}
                      </Text>
                      <Text selectable style={styles.code}>
                        {file.content === undefined
                          ? '暂时无法读取文件内容'
                          : `${file.content}${file.contentTruncated ? '\n\n…内容过长，已截断' : ''}`}
                      </Text>
                    </View>
                  )}
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={downloadingPath === file.path}
                    style={styles.downloadButton}
                    onPress={() => downloadFile(file)}
                  >
                    {downloadingPath === file.path ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Text style={styles.downloadText}>下载到手机并查看</Text>
                    )}
                  </TouchableOpacity>
                  {!!downloadErrors[file.path] && (
                    <Text style={styles.downloadError}>{downloadErrors[file.path]}</Text>
                  )}
                </View>
              );
            })}
          </View>
        )}
        {isStreaming && <Text style={styles.streaming}>● 生成中</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 6,
    maxWidth: '100%',
  },
  userContainer: {
    justifyContent: 'flex-end',
  },
  assistantContainer: {
    justifyContent: 'flex-start',
  },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#6366f1',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    marginTop: 4,
  },
  avatarText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  bubble: {
    maxWidth: '80%',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
  },
  userBubble: {
    backgroundColor: '#6366f1',
    borderBottomRightRadius: 4,
  },
  assistantBubble: {
    backgroundColor: '#f1f5f9',
    borderBottomLeftRadius: 4,
  },
  modelLabel: {
    fontSize: 11,
    color: '#6366f1',
    fontWeight: '600',
    marginBottom: 2,
  },
  text: {
    fontSize: 15,
    lineHeight: 21,
  },
  userText: {
    color: '#fff',
  },
  assistantText: {
    color: '#1e293b',
  },
  files: {
    marginTop: 8,
  },
  fileCard: {
    marginTop: 6,
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#e2e8f0',
  },
  fileName: {
    color: '#334155',
    fontSize: 13,
    fontWeight: '700',
  },
  filePath: {
    color: '#64748b',
    fontSize: 11,
    marginTop: 2,
  },
  fileContent: {
    marginTop: 8,
  },
  downloadButton: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 6,
    backgroundColor: '#6366f1',
    minWidth: 112,
    alignItems: 'center',
  },
  downloadText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  downloadError: {
    color: '#b91c1c',
    fontSize: 11,
    marginTop: 5,
  },
  contentLabel: {
    color: '#64748b',
    fontSize: 11,
    marginBottom: 5,
  },
  code: {
    color: '#0f172a',
    fontFamily: 'monospace',
    fontSize: 11,
    lineHeight: 16,
  },
  streaming: {
    fontSize: 12,
    color: '#6366f1',
    marginTop: 4,
    fontStyle: 'italic',
  },
});
