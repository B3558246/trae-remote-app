/**
 * Test client - connects to relay server, prints state, optionally sends a message.
 */
const ws = new WebSocket('ws://127.0.0.1:3000');
let stateCount = 0;

ws.addEventListener('open', () => {
  console.log('[Test] Connected to relay');
});

ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data);
  if (msg.type === 'state') {
    stateCount++;
    const s = msg.state;
    console.log(`\n[State #${stateCount}] mode=${s.mode} model=${s.model} generating=${s.isGenerating} msgs=${s.messages?.length || 0} approvals=${s.approvals?.length || 0}`);
    if (s.messages) {
      for (const m of s.messages.slice(-3)) {
        console.log(`  [${m.role}] ${m.text.substring(0, 80).replace(/\n/g, ' ')}${m.status === 'streaming' ? ' ⏳' : ''}`);
      }
    }
    if (s.approvals?.length) {
      console.log('  APPROVALS:', JSON.stringify(s.approvals));
    }
    // After 2 states, send a test message
    if (stateCount === 2) {
      console.log('\n[Test] Sending test message...');
      ws.send(JSON.stringify({ type: 'send', text: '你好，这是一条来自手机远程控制的测试消息，请回复"收到"即可。', id: 1 }));
    }
  } else if (msg.type === 'result') {
    console.log('[Result]', JSON.stringify(msg));
  } else {
    console.log('[Msg]', msg.type);
  }
});

ws.addEventListener('error', (e) => console.error('[Error]', e.error || e));

setTimeout(() => {
  console.log('\n[Test] Done, closing.');
  ws.close();
  process.exit(0);
}, 8000);
