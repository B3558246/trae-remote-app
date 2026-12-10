import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SafeAreaView, FlatList, StyleSheet, View, Text } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { File } from 'expo-file-system';
import { ConnectionBar } from './src/components/ConnectionBar';
import { MessageBubble } from './src/components/MessageBubble';
import { ApprovalCard } from './src/components/ApprovalCard';
import { InputBar } from './src/components/InputBar';
import { SessionPanel } from './src/components/SessionPanel';
import { WorkspacePanel } from './src/components/WorkspacePanel';
import { ModelPanel } from './src/components/ModelPanel';
import { WorkspaceFilesPanel } from './src/components/WorkspaceFilesPanel';
import { MentionPicker } from './src/components/MentionPicker';
import { relay } from './src/services/relay';
import { downloadAndPreviewFile } from './src/services/file-download';
import {
  ChatState,
  ChatSession,
  Workspace,
  FileChange,
  ModelOption,
  UploadedWorkspaceFile,
} from './src/types';

const DEFAULT_URL = '';
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export default function App() {
  const [connected, setConnected] = useState(false);
  const [state, setState] = useState<ChatState | null>(null);
  const [url, setUrl] = useState(DEFAULT_URL);
  const [connError, setConnError] = useState('');
  const [sessionPanelVisible, setSessionPanelVisible] = useState(false);
  const [workspacePanelVisible, setWorkspacePanelVisible] = useState(false);
  const [workspaceFilesPanelVisible, setWorkspaceFilesPanelVisible] = useState(false);
  const [modelPanelVisible, setModelPanelVisible] = useState(false);
  const [mentionPickerVisible, setMentionPickerVisible] = useState(false);
  const [inputText, setInputText] = useState('');
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [workspacesLoading, setWorkspacesLoading] = useState(false);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [models, setModels] = useState<ModelOption[]>([]);
  const flatListRef = useRef<FlatList>(null);
  const nearBottomRef = useRef(true);
  const scrollFrameRef = useRef<number | null>(null);
  // 按工作区缓存最近一次状态，切换工作区时立即恢复该工作区自己的消息与文件卡片。
  const stateCacheRef = useRef<Map<string, ChatState>>(new Map());
  const displayWorkspaceRef = useRef('');
  const switchDeadlineRef = useRef(0);

  useEffect(() => {
    const unsubState = relay.onState((s) => {
      stateCacheRef.current.set(s.workspace, s);
      // 仅在收到当前所看工作区的状态时刷新界面，避免切回瞬间被旧工作区的状态覆盖。
      if (!displayWorkspaceRef.current) displayWorkspaceRef.current = s.workspace;
      if (s.workspace === displayWorkspaceRef.current) {
        switchDeadlineRef.current = 0;
        setState(s);
      } else if (Date.now() > switchDeadlineRef.current) {
        // 等待超时后跟随 Relay 实际连接的工作区，避免名称不一致时卡住。
        displayWorkspaceRef.current = s.workspace;
        setState(s);
      }
    });
    const unsubConn = relay.onConnection((c) => {
      setConnected(c);
      if (c) setConnError('');
    });
    const unsubError = relay.onError((m) => setConnError(m));
    const unsubResult = relay.onResult((msg) => {
      if (!msg.ok && msg.error) {
        setConnError(msg.error);
      } else if (msg.ok) {
        setConnError('');
      }
      if (msg.sessions) {
        setSessions(msg.sessions);
        setSessionsLoading(false);
      }
      if (msg.workspaces) {
        setWorkspaces(msg.workspaces);
        setWorkspacesLoading(false);
      }
      if (msg.models) {
        setModels(msg.models);
        setModelsLoading(false);
      }
      if (msg.error) setModelsLoading(false);
    });
    return () => {
      unsubState();
      unsubConn();
      unsubError();
      unsubResult();
    };
  }, []);

  const handleConnect = (u: string) => {
    setUrl(u);
    relay.connect(u);
  };

  const handleDisconnect = () => {
    relay.disconnect();
  };

  const handleSend = (text: string) => {
    relay.send({ type: 'send', text });
  };

  const handleStop = () => {
    relay.send({ type: 'stop' });
  };

  const handleApprove = (index: number) => {
    relay.send({ type: 'approve', index });
  };

  const handleReject = (index: number) => {
    relay.send({ type: 'reject', index });
  };

  const handleSelectOption = (index: number, label: string) => {
    relay.send({ type: 'selectOption', index, label });
  };

  const handleOpenSessions = () => {
    setSessionPanelVisible(true);
    if (sessions.length === 0) {
      setSessionsLoading(true);
      relay.refreshSessions();
    }
  };

  const handleRefreshSessions = () => {
    setSessionsLoading(true);
    relay.refreshSessions();
  };

  const handleSelectSession = (session: ChatSession) => {
    relay.switchSession(session.title);
    setSessionPanelVisible(false);
  };

  const handleOpenWorkspaces = () => {
    setWorkspacePanelVisible(true);
    if (workspaces.length === 0) {
      setWorkspacesLoading(true);
      relay.refreshWorkspaces();
    }
  };

  const handleRefreshWorkspaces = () => {
    setWorkspacesLoading(true);
    relay.refreshWorkspaces();
  };

  const handleSelectWorkspace = (workspace: Workspace) => {
    displayWorkspaceRef.current = workspace.name;
    switchDeadlineRef.current = Date.now() + 15000;
    // 立即恢复该工作区缓存的消息与文件卡片；若尚未访问过则先显示等待提示。
    setState(stateCacheRef.current.get(workspace.name) || null);
    relay.switchWorkspace(workspace.path || workspace.name);
    setWorkspacePanelVisible(false);
  };

  const handleOpenModels = () => {
    setModelPanelVisible(true);
    setModelsLoading(true);
    if (!relay.getModels()) {
      setModelsLoading(false);
      setConnError('Relay 未连接，无法读取模型列表');
    }
  };

  const handleRefreshModels = () => {
    setModelsLoading(true);
    if (!relay.getModels()) setModelsLoading(false);
  };

  const handleSelectModel = (model: ModelOption) => {
    relay.setModel(model.value);
    setModelPanelVisible(false);
  };

  const handleDownloadFile = async (file: FileChange) => {
    const downloaded = await relay.downloadFile(file.path);
    await downloadAndPreviewFile(downloaded);
  };

  const handleUploadWorkspaceFile = useCallback(async (
    targetPath: string
  ): Promise<UploadedWorkspaceFile | null> => {
    const expectedWorkspace = state?.workspace || '';
    const selection = await File.pickFileAsync();
    if (selection.canceled || !selection.result) return null;

    const file = selection.result;
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error('文件超过 5 MB，暂不支持上传');
    }

    const contentBase64 = await file.base64();
    if (contentBase64.length > Math.ceil(MAX_UPLOAD_BYTES / 3) * 4) {
      throw new Error('文件超过 5 MB，暂不支持上传');
    }
    return relay.uploadWorkspaceFile(targetPath, file.name, contentBase64, expectedWorkspace);
  }, [state?.workspace]);

  const handleListWorkspaceDirectory = useCallback((folderPath: string) => {
    return relay.listWorkspaceDirectory(folderPath, state?.workspace || '');
  }, [state?.workspace]);

  const handleOpenWorkspaceFile = useCallback(async (filePath: string) => {
    const downloaded = await relay.downloadFile(filePath);
    await downloadAndPreviewFile(downloaded);
  }, []);

  const handleMentionSelect = (filePath: string) => {
    setInputText((prev) => {
      const prefix = prev && !prev.endsWith(' ') && !prev.endsWith('\n') ? `${prev} ` : prev;
      return `${prefix}@${filePath} `;
    });
    setMentionPickerVisible(false);
  };

  const handleContentSizeChange = () => {
    if (!nearBottomRef.current) return;
    if (scrollFrameRef.current !== null) cancelAnimationFrame(scrollFrameRef.current);
    scrollFrameRef.current = requestAnimationFrame(() => {
      flatListRef.current?.scrollToEnd({ animated: false });
      scrollFrameRef.current = null;
    });
  };

  const messages = state?.messages || [];
  const approvals = state?.approvals || [];
  const isGenerating = state?.isGenerating || false;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <ConnectionBar
        connected={connected}
        mode={state?.mode || ''}
        model={state?.model || ''}
        workspace={state?.workspace || ''}
        url={url}
        error={connError}
        onConnect={handleConnect}
        onDisconnect={handleDisconnect}
        onOpenSessions={handleOpenSessions}
        onOpenWorkspaces={handleOpenWorkspaces}
        onOpenFiles={() => setWorkspaceFilesPanelVisible(true)}
        onOpenModels={handleOpenModels}
      />

      <FlatList
        ref={flatListRef}
        style={styles.list}
        data={messages}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <MessageBubble message={item} onDownloadFile={handleDownloadFile} />
        )}
        onScroll={({ nativeEvent }) => {
          const distanceFromBottom = nativeEvent.contentSize.height
            - nativeEvent.contentOffset.y
            - nativeEvent.layoutMeasurement.height;
          nearBottomRef.current = distanceFromBottom < 120;
        }}
        scrollEventThrottle={16}
        onContentSizeChange={handleContentSizeChange}
        ListFooterComponent={
          approvals.length > 0 ? (
            <View>
              {approvals.map((a, i) => (
                <ApprovalCard
                  key={i}
                  approval={a}
                  onApprove={() => handleApprove(i)}
                  onReject={() => handleReject(i)}
                  onSelectOption={(label) => handleSelectOption(i, label)}
                />
              ))}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              {connected ? '等待消息...' : '请先连接 Relay Server'}
            </Text>
          </View>
        }
      />

      <InputBar
        disabled={!connected}
        isGenerating={isGenerating}
        value={inputText}
        onChangeText={setInputText}
        onSend={handleSend}
        onStop={handleStop}
        onPressMention={() => setMentionPickerVisible(true)}
      />

      <SessionPanel
        visible={sessionPanelVisible}
        sessions={sessions}
        loading={sessionsLoading}
        onClose={() => setSessionPanelVisible(false)}
        onSelect={handleSelectSession}
        onRefresh={handleRefreshSessions}
      />

      <WorkspacePanel
        visible={workspacePanelVisible}
        workspaces={workspaces}
        currentWorkspace={state?.workspace || ''}
        loading={workspacesLoading}
        onClose={() => setWorkspacePanelVisible(false)}
        onSelect={handleSelectWorkspace}
        onRefresh={handleRefreshWorkspaces}
      />

      <WorkspaceFilesPanel
        key={state?.workspace || '__unknown__'}
        visible={workspaceFilesPanelVisible}
        connected={connected}
        workspace={state?.workspace || ''}
        onClose={() => setWorkspaceFilesPanelVisible(false)}
        onList={handleListWorkspaceDirectory}
        onUpload={handleUploadWorkspaceFile}
        onOpenFile={handleOpenWorkspaceFile}
      />

      <ModelPanel
        visible={modelPanelVisible}
        models={models}
        currentModel={state?.model || ''}
        loading={modelsLoading}
        onClose={() => setModelPanelVisible(false)}
        onSelect={handleSelectModel}
        onRefresh={handleRefreshModels}
      />

      {mentionPickerVisible && (
        <MentionPicker
          connected={connected}
          workspace={state?.workspace || ''}
          onClose={() => setMentionPickerVisible(false)}
          onList={handleListWorkspaceDirectory}
          onSelect={handleMentionSelect}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#fff',
  },
  list: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 100,
  },
  emptyText: {
    color: '#94a3b8',
    fontSize: 15,
  },
});
