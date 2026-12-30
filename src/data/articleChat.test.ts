// @vitest-environment node
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { sendArticleChat } from './articleChat';
afterEach(() => vi.unstubAllGlobals());
const request = { messages: [{ role: 'user' as const, content: 'hello' }], article: null, purpose: 'basic' as const };
it('reads a UTF-8 delta across transport boundaries before the stream finishes', async () => {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(stream, { headers: { 'content-type': 'text/event-stream' } })),
  );
  const events: string[] = [];
  const pending = sendArticleChat(request, undefined, (delta) => events.push(delta));
  const encoder = new TextEncoder();
  const first = encoder.encode(
    'data: {"type":"start","model":"m","provider":"p"}\n\ndata: {"type":"delta","text":"文稿"}\n\n',
  );
  controller.enqueue(first.subarray(0, first.length - 7));
  controller.enqueue(first.subarray(first.length - 7));
  await vi.waitFor(() => expect(events).toEqual(['文稿']));
  controller.enqueue(encoder.encode('data: {"type":"done"}\n\n'));
  controller.close();
  expect(await pending).toEqual({ text: '文稿', model: 'm', provider: 'p' });
});
it('rejects interrupted text, rather than accepting it as a full manuscript', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response('data: {"type":"delta","text":"partial"}\n\n', {
        headers: { 'content-type': 'text/event-stream' },
      }),
    ),
  );
  await expect(sendArticleChat(request, undefined, vi.fn())).rejects.toMatchObject({ code: 'ai_chat_incomplete' });
});

it('uses a repaired final document instead of appending it to the malformed partial response',async()=>{
  const wire=[
    {type:'start',provider:'p',model:'m'},
    {type:'delta',text:'<Interactive kind="explore" />'},
    {type:'replace',text:'# Corrected manuscript\n\nWorking view.'},
    {type:'done'},
  ].map(event=>'data: '+JSON.stringify(event)+'\n\n').join('');
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(wire,{headers:{'content-type':'text/event-stream'}})));
  const onText=vi.fn();
  const result=await sendArticleChat(request,undefined,onText);
  expect(result.text).toBe('# Corrected manuscript\n\nWorking view.');
  expect(onText).toHaveBeenLastCalledWith(result.text,true);
});
