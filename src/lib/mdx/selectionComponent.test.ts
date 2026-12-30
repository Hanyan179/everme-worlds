import { expect, it } from 'vite-plus/test';
import { validateSelectionComponentSource } from './selectionComponent';

it('accepts a complete registered component and removes an enclosing MDX fence', async () => {
  expect(await validateSelectionComponentSource('```mdx\n<Note title="A">New</Note>\n```')).toBe(
    '<Note title="A">New</Note>',
  );
});
it.each([
  '<Note>One</Note>\n\nExtra prose',
  '<Note>One</Note><Note>Two</Note>',
  '<Note>Unclosed',
  '<UnknownWidget />',
  '<Note>{fetch("/api/admin/posts")}</Note>',
  '<Note><script>alert(1)</script></Note>',
  '<Chart type="bar" data={[1]} />',
  '<Interactive spec={{"kind":"calculator","inputs":[]}} />',
  '<Interactive kind="explore" view={{"title":"Compare","items":[{"label":"A","title":"80 minutes","body":"A takes 80 minutes."}]}} />',
])('rejects malformed, executable or multiple-block output before preview: %s', async (source) => {
  await expect(validateSelectionComponentSource(source)).rejects.toThrow();
});
