// 无第三方依赖。运行：node --input-type=module -e "import('./docs/dev-ops/nginx/tests/ui-contract.mjs').then(m => m.runChecks()).then(console.log)"
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { ReadableStream } from 'node:stream/web';
import { TextEncoder, TextDecoder } from 'node:util';

const root = new URL('../html/', import.meta.url);
class Element {
  constructor(tag = 'div') {
    this.tag = tag;
    this.children = [];
    this.events = {};
    this.value = '';
    this.textContent = '';
    this.dataset = {};
    this.attributes = {};
    this.classes = new Set();
    this.classList = {
      toggle: (name, enabled) => enabled ? this.classes.add(name) : this.classes.delete(name),
      contains: name => this.classes.has(name),
      add: name => this.classes.add(name),
      remove: name => this.classes.delete(name),
    };
  }
  set innerHTML(value) { throw new Error(`不可通过 HTML 插入接口返回内容：${value}`); }
  get firstElementChild() { return this.children[0]; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; this.value = ''; }
  add(option) { this.children.push(option); if (!this.value) this.value = option.value; }
  addEventListener(name, handler) { this.events[name] = handler; }
  setAttribute(name, value) { this.attributes[name] = value; }
  querySelectorAll(selector) { return this.children.flatMap(child => [...(child.tag === selector ? [child] : []), ...child.querySelectorAll(selector)]); }
  querySelector(selector) { return this.querySelectorAll(selector)[0]; }
  focus() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
  async fire(name, overrides = {}) {
    return this.events[name]?.({ preventDefault() {}, currentTarget: this, ...overrides });
  }
}
async function fixture({ loggedIn = true, agents = [{ agentId: '100003', agentName: '测试搭档', agentDesc: '说明' }, { agentId: '100001', agentName: '第二搭档' }], fail = '', content = '连接成功', streamFactory = null, href = 'http://127.0.0.1:8088/index.html' } = {}) {
  const html = await readFile(new URL('index.html', root), 'utf8');
  const ids = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(match => [match[1], new Element()]));
  const requests = [];
  let cookie = loggedIn ? `ai_agent_login=${encodeURIComponent(JSON.stringify({ user: 'admin', ts: Date.now() }))}` : '';
  const document = {
    get cookie() { return cookie; },
    set cookie(value) { cookie = value.includes('Max-Age=0') ? '' : value.split(';')[0]; },
    getElementById: id => ids[id],
    createElement: tag => new Element(tag),
    createElementNS: (_, tag) => new Element(tag),
    addEventListener() {},
  };
  let session = 0;
  const context = vm.createContext({
    document, console, setTimeout, clearTimeout, AbortController, TextDecoder, URL,
    addEventListener() {},
    location: { href, hostname: new URL(href).hostname, protocol: 'http:', replace(url) { this.redirect = url; } },
    navigator: { clipboard: { async writeText() {} } },
    Option: function(text, value) { return Object.assign(new Element('option'), { textContent: text, value }); },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    fetch: async (url, options) => {
      const path = url.split('/').pop();
      const body = options.body ? JSON.parse(options.body) : null;
      requests.push({ path, method: options.method, body });
      if (fail === 'network') throw new TypeError('Failed to fetch');
      if (fail === path) return { ok: false, status: 500, json: async () => ({ code: '9999', info: '测试业务失败' }) };
      if (path === 'chat_stream') {
        if (streamFactory) return streamFactory(options);
        const text = `event: delta\ndata: ${JSON.stringify({ text: content })}\n\nevent: done\ndata: ${JSON.stringify({ content })}\n\n`;
        return new Response(text, { headers: { 'content-type': 'text/event-stream' } });
      }
      const data = path === 'query_ai_agent_config_list'  ? agents : path === 'create_session' ? { sessionId: `session-${++session}` } : { content };
      return { ok: true, status: 200, json: async () => ({ code: '0000', data }) };
    },
  });
  context.window = context;
  for (const file of ['config.js', 'shared.js', 'stream.js', 'starters.js', 'chat.js']) vm.runInContext(await readFile(new URL(`js/${file}`, root), 'utf8'), context, { filename: file });
  // 等待启动时的列表请求与页面状态更新，不依赖时钟延时。
  for (let i = 0; i < 20; i++) await Promise.resolve();
  return { ids, requests, context, send: async text => { ids.message.value = text; await ids.composer.fire('submit'); } };
}

export async function runChecks() {
  const passed = [];
  const unauthenticated = await fixture({ loggedIn: false });
  assert.equal(unauthenticated.context.location.redirect, 'login.html');
  assert.equal(unauthenticated.requests.length, 0);
  passed.push('未登录跳转，且不调用后端');

  const normal = await fixture();
  assert.equal(normal.requests[0].method, 'GET');
  assert.equal(normal.ids.agentSelect.value, '100003');
  assert.equal(normal.ids.apiAddress.textContent, 'http://127.0.0.1:8091/api/v1/');
  const mobile = await fixture({ href: 'http://192.168.1.8:8088/preview/index.html' });
  assert.equal(mobile.ids.apiAddress.textContent, 'http://192.168.1.8:8088/preview/api/v1/');
  passed.push('桌面直连 Java，局域网预览跟随页面目录且保留前缀');

  await mobile.ids.agentsTab.fire('click');
  assert.equal(mobile.ids.agentsPanel.hidden, false);
  assert.equal(mobile.ids.chatPanel.hidden, true);
  await mobile.ids.agents.querySelectorAll('button')[1].fire('click');
  assert.equal(mobile.ids.chatPanel.hidden, false);
  assert.equal(mobile.ids.agentSelect.value, '100001');
  await mobile.ids.suggestions.children[0].fire('click');
  assert.match(mobile.ids.message.value, /偶数/);
  await mobile.ids.shuffle.fire('click');
  await mobile.ids.suggestions.children[0].fire('click');
  assert.match(mobile.ids.message.value, /二分查找/);
  assert.equal(mobile.requests.length, 1);
  passed.push('目录切换智能体、匹配示例和换一组只填入草稿，不调用模型');

  const custom = await fixture({ agents: [{ agentId: 'constructor', agentName: '自定义名称' }] });
  await custom.ids.suggestions.children[0].fire('click');
  assert.match(custom.ids.message.value, /任务/);
  assert.equal(custom.ids.agentSelect.value, 'constructor');
  passed.push('新智能体可直接加载并使用通用示例');
  await normal.send('第一个问题');
  await normal.send('第二个问题');
  assert.equal(normal.requests.filter(item => item.path === 'create_session').length, 1);
  const chats = normal.requests.filter(item => item.path === 'chat_stream');
  assert.deepEqual(chats[0], { path: 'chat_stream', method: 'POST', body: { agentId: '100003', userId: 'admin', sessionId: 'session-1', message: '第一个问题' } });
  assert.equal(chats[1].body.sessionId, 'session-1');
  passed.push('接口方法、字段、登录用户与连续问答会话复用');

  normal.ids.agentSelect.value = '100001';
  await normal.ids.agentSelect.fire('change');
  await normal.send('切换搭档后的问题');
  assert.equal(normal.requests.at(-1).body.agentId, '100001');
  assert.equal(normal.requests.at(-1).body.sessionId, 'session-2');
  await normal.ids.newChat.fire('click');
  await normal.send('新建后的问题');
  assert.equal(normal.requests.at(-1).body.sessionId, 'session-3');
  assert.equal(normal.requests.filter(item => item.path === 'create_session').length, 3);
  const oldHistory = normal.ids.history.children.at(-1);
  await oldHistory.fire('click');
  await normal.send('回到旧对话');
  assert.equal(normal.requests.at(-1).body.sessionId, 'session-1');
  assert.equal(normal.requests.at(-1).body.agentId, '100003');
  passed.push('切换智能体隔离会话、新建会话与返回旧会话');

  await normal.ids.historyTab.fire('click');
  assert.equal(normal.ids.historyPanel.hidden, false);
  normal.ids.historySearch.value = '回到旧对话';
  await normal.ids.historySearch.fire('input');
  assert.equal(normal.ids.history.querySelectorAll('button').length, 1);
  await normal.ids.history.children[0].fire('click');
  assert.equal(normal.ids.historyPanel.hidden, true);
  assert.equal(normal.ids.messages.children.length, 6);
  assert.equal(normal.ids.starter.hidden, true);
  passed.push('搜索对话正文并恢复整段历史');

  const before = normal.requests.length;
  await normal.send('   ');
  assert.equal(normal.requests.length, before);
  normal.ids.message.value = '输入法选词';
  let submitted = false;
  normal.ids.composer.requestSubmit = () => { submitted = true; };
  await normal.ids.message.fire('keydown', { key: 'Enter', isComposing: true });
  assert.equal(submitted, false);
  await normal.ids.message.fire('keydown', { key: 'Enter', shiftKey: true });
  assert.equal(submitted, false);
  await normal.ids.message.fire('keydown', { key: 'Enter' });
  assert.equal(submitted, true);
  passed.push('空白消息、中文输入法回车与换行保护');

  const empty = await fixture({ agents: [] });
  assert.equal(empty.ids.newChat.disabled, true);
  assert.equal(empty.ids.send.disabled, true);
  assert.match(empty.ids.status.textContent, /没有可用智能体/);
  passed.push('空智能体列表禁用发送与新建');

  const offline = await fixture({ fail: 'network' });
  assert.equal(offline.ids.backendDialog.open, true);
  assert.equal(offline.ids.send.disabled, true);
  passed.push('网络不可用弹窗与禁用发送');

  const failedSession = await fixture({ fail: 'create_session' });
  await failedSession.send('请保留这个问题');
  assert.equal(failedSession.ids.message.value, '请保留这个问题');
  assert.equal(failedSession.requests.filter(item => item.path === 'chat_stream').length, 0);
  assert.equal(failedSession.ids.historyCount.textContent, '0');
  passed.push('创建会话失败保留草稿，不发出无效对话请求');

  const failedChat = await fixture({ fail: 'chat_stream' });
  await failedChat.send('失败后重试');
  const retry = failedChat.ids.messages.querySelectorAll('button')[0];
  assert.equal(retry.textContent, '重新发送');
  await retry.fire('click');
  assert.equal(failedChat.ids.message.value, '失败后重试');
  assert.match(failedChat.ids.status.textContent, /确认后发送/);
  passed.push('业务失败显示原因，重试恢复原问题');

  const unsafe = '<img src=x onerror=alert(1)>\n第二行';
  const safe = await fixture({ content: unsafe });
  await safe.send('返回安全展示测试');
  const response = safe.ids.messages.children[1].children[1].children[0];
  assert.equal(response.textContent, unsafe);
  passed.push('接口内容以纯文本展示，保留换行且不解析 HTML');

  const code = await fixture({ content: '```html\n' + unsafe + '\n```' });
  await code.send('测试代码');
  const copy = code.ids.messages.querySelector('button');
  assert.equal(copy.textContent, '复制代码');
  assert.equal(code.ids.messages.querySelector('pre').textContent, unsafe);
  let copied;
  code.context.navigator.clipboard.writeText = async value => { copied = value; };
  await copy.fire('click');
  assert.equal(copied, unsafe);
  passed.push('单个代码块去掉围栏后按文本展示并只复制代码');

  let selected;
  code.context.navigator.clipboard = undefined;
  code.context.getSelection = () => ({ selectAllChildren(item) { selected = item; } });
  await copy.fire('click');
  assert.equal(selected.textContent, unsafe);
  assert.match(code.ids.status.textContent, /已选中回答/);
  passed.push('手机 HTTP 没有剪贴板权限时选中回答');

  function controlledStream() {
    let writer;
    let aborted = false;
    return {
      factory(options) {
        return new Response(new ReadableStream({ start(controller) {
          writer = controller;
          options.signal.addEventListener('abort', () => { aborted = true; controller.error(options.signal.reason); });
        } }), { headers: { 'content-type': 'text/event-stream' } });
      },
      ready: () => !!writer,
      aborted: () => aborted,
      emit(type, data) { writer.enqueue(new TextEncoder().encode(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`)); },
    };
  }
  async function until(condition) {
    for (let i = 0; i < 100 && !condition(); i++) await Promise.resolve();
    assert.ok(condition(), '流式状态应在完成前可观察');
  }
  const live = controlledStream();
  const incremental = await fixture({ streamFactory: live.factory });
  const completion = incremental.send('流式问题');
  await until(live.ready);
  live.emit('delta', { text: '你好。' });
  const answerText = () => incremental.ids.messages.children[1].children[1].children[0].textContent;
  await until(() => answerText() === '你好。');
  assert.equal(incremental.ids.stop.hidden, false);
  assert.equal(incremental.ids.agentSelect.disabled, true);
  assert.equal(incremental.ids.send.hidden, true);
  assert.equal(incremental.ids.historyTab.disabled, true);
  assert.equal(incremental.ids.agentsTab.disabled, true);
  live.emit('delta', { text: '\n世界' });
  live.emit('snapshot', { content: '你好。\n世界' });
  live.emit('done', { content: '你好。\n世界' });
  await completion;
  assert.equal(answerText(), '你好。\n世界');
  assert.equal(incremental.ids.stop.hidden, true);
  assert.equal(incremental.ids.agentSelect.disabled, false);
  assert.equal(incremental.ids.send.hidden, false);
  assert.equal(incremental.ids.historyTab.disabled, false);
  passed.push('UI 在完成前显示增量，快照不重复追加，完成后恢复操作');

  const cancellable = controlledStream();
  const stopped = await fixture({ streamFactory: cancellable.factory });
  const stopping = stopped.send('停止测试');
  await until(cancellable.ready);
  cancellable.emit('delta', { text: '已收到的部分回答' });
  const stoppedText = () => stopped.ids.messages.children[1].children[1].children[0].textContent;
  await until(() => stoppedText() === '已收到的部分回答');
  await stopped.ids.stop.fire('click');
  await stopping;
  assert.ok(cancellable.aborted());
  assert.equal(stoppedText(), '已收到的部分回答');
  assert.match(stopped.ids.status.textContent, /已停止生成/);
  assert.equal(stopped.ids.stop.hidden, true);
  passed.push('停止生成发送 AbortSignal，保留部分回答并恢复操作');

  const interrupted = controlledStream();
  const failed = await fixture({ streamFactory: interrupted.factory });
  const failing = failed.send('中断测试');
  await until(interrupted.ready);
  interrupted.emit('delta', { text: '已收到的内容' });
  interrupted.emit('error', { message: '模型中断' });
  await failing;
  assert.equal(failed.ids.messages.children[1].children[1].children[0].textContent, '已收到的内容');
  assert.match(failed.ids.status.textContent, /模型中断/);
  passed.push('中途失败保留部分正文，并提示失败原因');
  return { passed: passed.length, checks: passed };
}
