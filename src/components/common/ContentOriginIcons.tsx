import { MessageCircle, BookOpen, NotebookPen, Music2 } from 'lucide-react';
import SystemLogo from './SystemLogo';
import './ContentOriginBadge.css';

interface IconProps {
  className?: string;
}
export function SiteIcon({ className = '' }: IconProps) {
  return <SystemLogo className={`origin-icon ${className}`} />;
}
export function XIcon({ className = '' }: IconProps) {
  return <MessageCircle className={`origin-icon ${className}`} />;
}
export function RedNoteIcon({ className = '' }: IconProps) {
  return <BookOpen className={`origin-icon ${className}`} />;
}
export function FeishuIcon({ className = '' }: IconProps) {
  return <NotebookPen className={`origin-icon ${className}`} />;
}
export function DouyinIcon({ className = '' }: IconProps) {
  return <Music2 className={`origin-icon ${className}`} />;
}
