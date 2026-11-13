import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { ReadableStream } from 'node:stream/web';
import { TextEncoder, TextDecoder } from 'node:util';

const source = await readFile(new URL('../html/js/stream.js', import.meta.url), 'utf8');
const encoder = new TextEncoder();
const frame = (type, data) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
function client(responseFactory) {
  const context = vm.createContext({ TextDecoder, fetch: responseFactory });
  context.window = context;
  vm.runInContext(source, context);
  return context.StudioStream;
}
function response(wire, size = 1) {
  const bytes = encoder.encode(wire);
  let offset = 0;
  return new Response(new ReadableStream({ pull(controller) {
    if (offset === bytes.length) { controller.close(); return; }
    controller.enqueue(bytes.slice(offset, offset + size));
    offset = Math.min(offset + size, bytes.length);
  } }), { headers: { 'content-type': 'text/event-stream;charset=UTF-8' } });
}

export async function runChecks() {
  const passed = [];
  const received = [];
  const wire = ': heartbeat\r\nevent: delta\r\ndata: {"text":\r\ndata: "你好😀\\n世界"}\r\n\r\n'
    + frame('snapshot', { content: '你好😀\n世界' }) + frame('done', { content: '你好😀\n世界' });
  await client(async () => response(wire)).read('/chat_stream', {}, { onEvent: (type, data) => received.push([type, data]) });
  assert.deepEqual(JSON.parse(JSON.stringify(received)), [
    ['delta', { text: '你好😀\n世界' }], ['snapshot', { content: '你好😀\n世界' }], ['done', { content: '你好😀\n世界' }],
  ]);
  passed.push('单字节分块、中文/emoji、CRLF 跨块、多行 data、心跳与快照');

  let controller;
  let completed = false;
  const events = [];
  const streaming = client(async () => new Response(new ReadableStream({ start(value) { controller = value; } }),
    { headers: { 'content-type': 'text/event-stream' } }));
  const pending = streaming.read('/chat_stream', {}, { onEvent: (type, data) => events.push([type, data]) }).then(() => { completed = true; });
  for (let i = 0; i < 30 && !controller; i++) await Promise.resolve();
  controller.enqueue(encoder.encode(frame('delta', { text: '前半段' })));
  for (let i = 0; i < 30 && !events.length; i++) await Promise.resolve();
  assert.equal(events[0][1].text, '前半段');
  assert.equal(completed, false);
  controller.enqueue(encoder.encode(frame('delta', { text: '后半段' }) + frame('done', { content: '前半段后半段' })));
  await pending;
  assert.equal(completed, true);
  passed.push('执行尚未结束时已交付首段正文，同一分块可包含多个事件');

  await assert.rejects(client(async () => response(frame('delta', { text: '保留部分' })))
    .read('/chat_stream', {}, { onEvent() {} }), /连接已中断/);
  passed.push('缺少 done 的 EOF 被识别为中断');

  await assert.rejects(client(async () => response(frame('error', { message: '模型失败' })))
    .read('/chat_stream', {}, { onEvent() {} }), /模型失败/);
  passed.push('结构化服务端错误');

  await assert.rejects(client(async () => response('event: delta\ndata: invalid\n\n'))
    .read('/chat_stream', {}, { onEvent() {} }), /格式不正确/);
  passed.push('损坏的 JSON 事件');

  await assert.rejects(client(async () => new Response('{}', { headers: { 'content-type': 'application/json' } }))
    .read('/chat_stream', {}, { onEvent() {} }), /重启 Java 后端/);
  passed.push('旧版非 SSE 后端被明确识别');

  await assert.rejects(client(async () => new Response('{"info":"服务繁忙"}', { status: 503 }))
    .read('/chat_stream', {}, { onEvent() {} }), /服务繁忙/);
  passed.push('HTTP 错误响应');

  await assert.rejects(client(async () => response(frame('done', { content: '' })))
    .read('/chat_stream', {}, { onEvent() {} }), /没有返回回答/);
  passed.push('空最终回答被识别为失败');
  return { passed: passed.length, checks: passed };
}
