/** Quick state check - connect, print once, close. */
const ws = new WebSocket('ws://127.0.0.1:3000');
ws.addEventListener('open', () => console.log('[check] connected'));
ws.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data);
  if (msg.type === 'state') {
    const s = msg.state;
    console.log(`mode=${s.mode} model=${s.model} generating=${s.isGenerating} msgs=${s.messages?.length || 0}`);
    const last = s.messages?.[s.messages.length - 1];
    if (last) console.log(`LAST [${last.role}]: ${last.text.substring(0, 120).replace(/\n/g, ' ')}`);
    ws.close();
    process.exit(0);
  }
});
setTimeout(() => { console.log('timeout'); process.exit(1); }, 5000);
