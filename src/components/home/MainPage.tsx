import { useRouterState } from '@tanstack/react-router';
import UniverseHome from '@/components/worlds/UniverseHome';

// 這裡刻意不是 <main>：AppShell 已經把整頁內容包在一個 <main> 裡了，巢狀的 main 會讓
// 螢幕閱讀器拿到兩個「主要內容」地標。
export default function MainPage() {
  // The sky, the atlas and the harbour share a route. A new visit
  // must release the controls of the last boat, not the shared canvas.
  const location = useRouterState({ select: (s) => (s.isLoading ? (s.resolvedLocation ?? s.location) : s.location) });
  const entry = location.state.__TSR_key ?? location.state.key ?? location.href;
  return <UniverseHome key={entry} visit={entry} query={location.searchStr} />;
}
