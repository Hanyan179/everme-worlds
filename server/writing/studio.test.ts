import { expect, it } from 'vite-plus/test';
import { composeStudio } from './studio';
import type { AiChatRequest, AiWritingTarget } from '@everme/api-types';

it('writes from the original source with the selected model when a planning step fails', async () => {
  const messages = [{ role: 'user' as const, content: '  Keep the original wording and indentation.\n' }];
  const target: AiWritingTarget = {
    protocol: 'openai_chat',
    model: 'alternative',
    model_selection: { provider_id: 'p', model_id: 'other' },
    images: false,
  };
  const events: Record<string, unknown>[] = [];
  const paths: string[] = [];
  await composeStudio(
    { messages, skill_id: 'research' },
    target,
    'Follow the evidence.',
    async (path, body) => {
      paths.push(path);
      if (path.endsWith('/step')) return Response.json({ code: 'ai_upstream_rejected' }, { status: 400 });
      const request = body as AiChatRequest;
      expect(request.messages).toEqual(messages);
      expect(request.model_selection).toEqual(target.model_selection);
      expect(request.skill_id).toBe('research');
      return new Response('data: {"type":"delta","text":"A complete manuscript."}\n\ndata: {"type":"done"}\n\n');
    },
    new AbortController().signal,
    (event) => events.push(event),
  );
  expect(paths).toEqual(['/api/admin/ai/writing/step', '/api/admin/ai/chat']);
  expect(events).toContainEqual({ type: 'warning', code: 'ai_layout_partial' });
  expect(events).toContainEqual({ type: 'delta', text: 'A complete manuscript.' });
  expect(events.at(-1)).toEqual({ type: 'done' });
});

it('repairs a malformed final manuscript using the completed interactive view before signaling completion', async () => {
  const view={kind:'explore',title:'Choose a stage',items:[{label:'Draft',title:'Write',body:'Keep the source.'},{label:'Review',title:'Check',body:'Verify the source.'}]};
  const source='<Interactive view={'+JSON.stringify(view)+'} />';
  const events:Record<string,unknown>[]=[];
  let requests=0;
  await composeStudio({messages:[{role:'user',content:'Write using the sources.'}],skill_id:'studio',resume:[{kind:'view',label:'Choose a stage',source,token:'[[everme-1]]'}]},
    {protocol:'openai_chat',model:'sample',model_selection:{provider_id:'p',model_id:'m'},images:false},'Use working controls.',
    async(path,body)=>{
      expect(path).toBe('/api/admin/ai/chat');
      const request=body as AiChatRequest;
      const text=requests++===0?'<Interactive kind="explore" />':'# Complete manuscript\n\nKeep the source.\n\n[[everme-1]]';
      if(requests===2)expect(request.layout_plan).toContain('repair');
      return new Response('data: '+JSON.stringify({type:'delta',text})+'\n\ndata: {"type":"done"}\n\n');
    },new AbortController().signal,event=>events.push(event));
  expect(requests).toBe(2);
  expect(events.some(event=>event.type==='activity'&&event.task==='repair')).toBe(true);
  expect(events.find(event=>event.type==='replace')?.text).toBe('# Complete manuscript\n\nKeep the source.\n\n\n\n'+source+'\n\n');
  expect(events.filter(event=>event.type==='done')).toHaveLength(1);
});
